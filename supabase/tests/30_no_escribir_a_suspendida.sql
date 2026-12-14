-- =============================================================================
-- 30 · No se escribe a una empresa suspendida en la plataforma (`0106`)
-- =============================================================================
-- Change `block-writes-to-suspended-org` (PO, 14-dic-2026). Escenarios de
-- messaging-and-negotiation/suspended-counterparty: #1 (no se escribe, se sigue leyendo), #2 (el estado que la
-- pantalla anuncia) y #3 (al reactivarla se vuelve a escribir).
--
-- Como un miembro de verdad (rol `authenticated`, RLS encendida). Fixture `30a` (empresas), `30b` (personas),
-- dentro de una transacción que se deshace. Norte se monta como `postgres`, ya ACTIVO.
--
--   A Alpha (p1) · B Beta (p2) · Norte = A, B
--   Hilos A–B: `m` (mercado) y `n` (Norte). B tiene una oferta Pendiente en cada uno (`bm`, `bn`) y una línea
--   publicada para que A la consulte en Norte.
--
-- La suspensión de plataforma es `organizations.status = 'SUSPENDED'` (0034); no toca `circle_members`.
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '30a00000-0000-4000-8000-000000000001';
  b uuid := '30a00000-0000-4000-8000-000000000002';
  norte uuid := '30c00000-0000-4000-8000-000000000001';
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Treinta Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Treinta Beta', 'ES', 'EU', 'APPROVED');
  for i in 1 .. 2 loop
    insert into auth.users (id, email)
    values (format('30b00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@treinta.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (format('30b00000-0000-4000-8000-00000000000%s', i)::uuid,
            format('30a00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@treinta.test', i),
            'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '30b00000-%';

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version) values
    (norte, 'Norte', 'ACTIVO', a, now(), 0);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at) values
    (norte, a, 'ACTIVA', 'FUNDADORA', now()), (norte, b, 'ACTIVA', 'FUNDADORA', now());

  insert into public.inventory_lines (id, org_id, part_number, brand, quantity, status, location_country) values
    ('30e00000-0000-4000-8000-000000000001', b, '6205-2RS', 'SKF', 100, 'PUBLISHED', 'ES');

  perform set_config('t30.norte', norte::text, false);
end
$$;

create function public.t30_como(p_i int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', format('30b00000-0000-4000-8000-00000000000%s', p_i), true);
  execute 'set local role authenticated';
end;
$$;
create function public.t30_org(p_i int) returns uuid language sql as $$
  select format('30a00000-0000-4000-8000-00000000000%s', p_i)::uuid;
$$;
create function public.t30_c(p_clave text) returns uuid language sql as $$
  select current_setting('t30.' || p_clave)::uuid;
$$;
create function public.t30_claves() returns jsonb language sql security definer
  set search_path = public, pg_temp as $$
  select jsonb_agg(jsonb_build_object(
           'member_id', m.id, 'wrapped_cek', repeat('cd', 40), 'wrap_iv', repeat('2b', 12),
           'ephemeral_pubkey', repeat('ef', 32)))
    from public.members m
   where m.org_id in (public.t30_org(1), public.t30_org(2)) and m.state = 'ACTIVE';
$$;
create function public.t30_falla(p_sql text, p_que text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'OK · rechazado: % (%)', p_que, sqlerrm;
    return;
  end;
  raise exception 'DEBIA FALLAR y paso: %', p_que;
end;
$$;
-- Huella de la mensajería, leída como `postgres` (sin RLS): un rechazo no deja filas.
create function public.t30_huella() returns text language sql security definer
  set search_path = public, pg_temp as $$
  select (select count(*) || ':' || coalesce(md5(string_agg(t::text, '|' order by t.id)), '') from public.threads t)
      || '/' ||
         (select count(*) || ':' || coalesce(md5(string_agg(i::text, '|' order by i.id)), '') from public.thread_items i)
      || '/' ||
         (select count(*) || ':' || coalesce(md5(string_agg(k::text, '|' order by k.item_id, k.recipient_member_id)), '')
            from public.thread_item_keys k);
$$;

-- -----------------------------------------------------------------------------
-- 1 · Con las dos al día: A abre los dos hilos y B pone una oferta en cada uno
-- -----------------------------------------------------------------------------
select public.t30_como(1);
select set_config('t30.m', public.open_thread(public.t30_org(2), repeat('ab', 48), repeat('1a', 12),
  public.t30_claves())::text, false);
select set_config('t30.n', public.open_circle_thread(public.t30_c('norte'), public.t30_org(2), repeat('ab', 48),
  repeat('1a', 12), public.t30_claves())::text, false);
reset role;
select public.t30_como(2);
select set_config('t30.bm', public.create_offer(public.t30_c('m'), null, '6205-2RS', 'SKF', repeat('ab', 48),
  repeat('1a', 12), public.t30_claves(), 5)::text, false);
select set_config('t30.bn', public.create_offer(public.t30_c('n'), null, '6205-2RS', 'SKF', repeat('ab', 48),
  repeat('1a', 12), public.t30_claves(), 5)::text, false);
reset role;
select public.t30_como(1);
do $$ begin
  assert public.thread_write_state(public.t30_c('m')) = 'ESCRIBE', 'al día, el mercado se escribe';
  assert public.thread_write_state(public.t30_c('n')) = 'ESCRIBE', 'al día, Norte se escribe';
  raise notice 'OK · al día, ESCRIBE en mercado y en Norte';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 2 · B suspendida en la plataforma (suspended-counterparty#1): ninguna vía de A pasa, A sigue leyendo
-- -----------------------------------------------------------------------------
update public.organizations set status = 'SUSPENDED' where id = public.t30_org(2);

create function public.t30_rechazos() returns void language plpgsql as $$
declare
  antes text := public.t30_huella();
  h text;
begin
  perform public.t30_como(1);
  foreach h in array array['m', 'n'] loop
    perform public.t30_falla(format($q$select public.create_thread_item(public.t30_c(%L), 'MENSAJE', repeat('ab', 48),
      repeat('1a', 12), public.t30_claves())$q$, h), format('mensaje a B suspendida (%s)', h));
    perform public.t30_falla(format($q$insert into public.thread_items (thread_id, sender_org_id, sender_member_id,
        item_type, content_ciphertext, content_iv)
      values (public.t30_c(%L), public.t30_org(1), auth.uid(), 'MENSAJE',
              decode(repeat('bb', 48), 'hex'), decode(repeat('05', 12), 'hex'))$q$, h),
      format('INSERT directo a B suspendida (%s)', h));
    perform public.t30_falla(format($q$select public.create_offer(public.t30_c(%L), null, '6205-2RS', 'SKF',
      repeat('ab', 48), repeat('1a', 12), public.t30_claves(), 3)$q$, h), format('oferta a B suspendida (%s)', h));
    perform public.t30_falla(format($q$select public.counter_offer(public.t30_c(%L), repeat('ab', 48), repeat('1a', 12),
      public.t30_claves())$q$, 'b' || h), format('contraoferta a B suspendida (%s)', h));
    -- Aceptar es un UPDATE bajo RLS: o falla o no toca la fila; en los dos casos la oferta sigue Pendiente.
    begin
      execute format($q$update public.thread_items set estado_oferta = 'Aceptada' where id = public.t30_c(%L)$q$, 'b' || h);
    exception when others then
      raise notice 'OK · rechazado: aceptar la oferta de B suspendida (%) (%)', h, sqlerrm;
    end;
  end loop;
  perform public.t30_falla($q$select public.create_circle_inquiry(public.t30_c('norte'),
    '30e00000-0000-4000-8000-000000000001', repeat('ab', 48), repeat('1a', 12), public.t30_claves(), 2)$q$,
    'consulta en Norte a la línea de B suspendida');
  perform public.t30_falla($q$select public.open_circle_thread(public.t30_c('norte'), public.t30_org(2),
    repeat('ab', 48), repeat('1a', 12), public.t30_claves())$q$, 'abrir hilo de Norte con B suspendida');
  perform public.t30_falla($q$select public.open_thread(public.t30_org(2), repeat('ab', 48), repeat('1a', 12),
    public.t30_claves())$q$, 'abrir hilo de mercado con B suspendida');

  assert (select count(*) from public.threads where id in (public.t30_c('m'), public.t30_c('n'))) = 2,
    'A sigue leyendo los dos hilos';
  assert (select count(*) from public.thread_items where thread_id in (public.t30_c('m'), public.t30_c('n'))) >= 4,
    'y sus elementos';
  reset role;
  assert public.t30_huella() = antes, 'los rechazos han dejado filas de mensajería';
  assert (select estado_oferta from public.thread_items where id = public.t30_c('bm')) = 'Pendiente', 'bm sigue Pendiente';
  assert (select estado_oferta from public.thread_items where id = public.t30_c('bn')) = 'Pendiente', 'bn sigue Pendiente';
  assert not exists (select 1 from public.orders where offer_item_id in (public.t30_c('bm'), public.t30_c('bn'))),
    'ningún pedido nace de una oferta de B suspendida';
end;
$$;
select public.t30_rechazos();
do $$ begin
  raise notice 'OK · suspended-counterparty#1: con la otra suspendida no se escribe por ninguna vía y se sigue leyendo';
end $$;

-- -----------------------------------------------------------------------------
-- 3 · Lo que la pantalla anuncia (suspended-counterparty#2): el mismo motivo en mercado y en círculo
-- -----------------------------------------------------------------------------
select public.t30_como(1);
do $$ begin
  assert public.thread_write_state(public.t30_c('m')) = 'OTRA_NO_DISPONIBLE',
    format('mercado con B suspendida: %s', public.thread_write_state(public.t30_c('m')));
  assert public.thread_write_state(public.t30_c('n')) = 'OTRA_NO_DISPONIBLE',
    format('Norte con B suspendida: %s', public.thread_write_state(public.t30_c('n')));
  assert (select count(*) from public.thread_write_states(array[public.t30_c('m'), public.t30_c('n')])
           where state = 'OTRA_NO_DISPONIBLE') = 2, 'en lote, lo mismo';
  raise notice 'OK · suspended-counterparty#2: OTRA_NO_DISPONIBLE en mercado y en Norte, también en lote';
end $$;
reset role;
-- La suspendida no lee nada (0069): ni el estado.
select public.t30_como(2);
do $$ begin
  assert public.thread_write_state(public.t30_c('m')) is distinct from 'ESCRIBE', 'B suspendida no escribe en mercado';
  assert public.thread_write_state(public.t30_c('n')) is distinct from 'ESCRIBE', 'B suspendida no escribe en Norte';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 4 · Al reactivarla se vuelve a escribir (suspended-counterparty#3): las mismas vías, ahora pasan (ANCLA, F-047)
-- -----------------------------------------------------------------------------
update public.organizations set status = 'APPROVED' where id = public.t30_org(2);
select public.t30_como(1);
do $$ begin
  assert public.thread_write_state(public.t30_c('m')) = 'ESCRIBE', 'reactivada, el mercado se escribe';
  assert public.thread_write_state(public.t30_c('n')) = 'ESCRIBE', 'reactivada, Norte se escribe';
  perform public.create_thread_item(public.t30_c('m'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12), public.t30_claves());
  perform public.create_thread_item(public.t30_c('n'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12), public.t30_claves());
  perform public.create_offer(public.t30_c('m'), null, '6205-2RS', 'SKF', repeat('ab', 48), repeat('1a', 12),
    public.t30_claves(), 3);
  perform public.counter_offer(public.t30_c('bn'), repeat('ab', 48), repeat('1a', 12), public.t30_claves());
  assert (select thread_id from public.create_circle_inquiry(public.t30_c('norte'), '30e00000-0000-4000-8000-000000000001',
    repeat('ab', 48), repeat('1a', 12), public.t30_claves(), 2)) = public.t30_c('n'), 'reactivada, A consulta en Norte';
  update public.thread_items set estado_oferta = 'Aceptada' where id = public.t30_c('bm');
  assert (select estado_oferta from public.thread_items where id = public.t30_c('bm')) = 'Aceptada',
    'reactivada, A acepta la oferta de B';
  raise notice 'OK · suspended-counterparty#3: reactivada, las mismas vías pasan';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 5 · Orden de los motivos: un círculo disuelto se anuncia antes que la suspensión de la otra
-- -----------------------------------------------------------------------------
select app.circle_dissolve(public.t30_c('norte'));
update public.organizations set status = 'SUSPENDED' where id = public.t30_org(2);
select public.t30_como(1);
do $$ begin
  assert public.thread_write_state(public.t30_c('n')) = 'CIRCULO_DISUELTO',
    format('Norte disuelto y B suspendida: %s', public.thread_write_state(public.t30_c('n')));
  assert public.thread_write_state(public.t30_c('m')) = 'OTRA_NO_DISPONIBLE', 'el mercado sigue diciendo OTRA_NO_DISPONIBLE';
  raise notice 'OK · CIRCULO_DISUELTO antes que OTRA_NO_DISPONIBLE';
end $$;
reset role;

rollback;

do $$ begin raise notice 'OK · 30_no_escribir_a_suspendida: todo en verde'; end $$;
