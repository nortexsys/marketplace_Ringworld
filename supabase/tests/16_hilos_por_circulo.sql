-- =============================================================================
-- 16 · Hilos por círculo (`0086`, ADR-004)
-- =============================================================================
-- `add-trade-circles` tarea 1.4. Invariantes de ADR-004 §6 que prueba la base:
--   I-C1 quien no lee el círculo no obtiene hilos, elementos ni claves, por SELECT ni por RPC (ADMIN incluido);
--   I-C2 nadie escribe en un hilo de círculo salvo que las dos empresas puedan;
--   I-C3 `circle_id`, `org_low_id` y `org_high_id` no cambian;
--   I-C4 en un hilo de mercado, la etiqueta no valida contra líneas que no se ven en el mercado;
--   I-C5 salir no borra ni modifica ninguna fila de mensajería.
-- I-C6 (lo de mercado se comporta como antes) son los bancos 01-15, sin tocar. La parte de Realtime de
-- I-C1 (T-39) es de Playwright con dos cuentas (tarea 3.1).
--
-- Escenarios: circle-thread-scope #1-#3, circle-thread-access #1, #2, #4, #5, market-access #2,
-- single-thread-model #4-#5, thread-rate-limiting #1-#2, message-reference-tag #6; ADR-004 Q-1, Q-2, Q-3.
--
-- Como un miembro de verdad (rol `authenticated`, RLS encendida). Fixture `16a` (empresas), `16b`
-- (personas), `16e` (líneas), dentro de una transacción que se deshace. Los círculos se montan como
-- `postgres`, ya ACTIVOS: la formación la prueba `15_circulos.sql`.
--
--   A Alpha (ADMIN aA, EDITOR eA) · B Beta (ADMIN aB, EDITOR eB) · C Gamma (aC)
--   E Épsilon (aE), sin permiso de mercado
--   Norte = A, B, C · Sur = A, B · Este = A, E
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

-- -----------------------------------------------------------------------------
-- 0 · Los hilos heredados son de mercado (single-thread-model#5)
-- -----------------------------------------------------------------------------
do $$
declare n int;
begin
  select count(*) into n from public.threads where circle_id is not null;
  assert n = 0, format('%s hilos heredados tienen círculo', n);
  assert exists (select 1 from pg_indexes where indexname = 'threads_pair_scope_uniq'),
    'falta la unicidad por pareja y ámbito';
  assert not exists (select 1 from pg_indexes where indexname = 'threads_pair_uniq'),
    'la unicidad vieja por pareja sigue puesta: no dejaría un hilo por círculo';
  raise notice 'OK · single-thread-model#5: los hilos heredados son de mercado; unicidad por pareja y ámbito';
end
$$;

begin;

do $$
declare
  a uuid := '16a00000-0000-4000-8000-000000000001';
  b uuid := '16a00000-0000-4000-8000-000000000002';
  c uuid := '16a00000-0000-4000-8000-000000000003';
  e uuid := '16a00000-0000-4000-8000-000000000005';
  norte uuid := '16c00000-0000-4000-8000-000000000001';
  sur   uuid := '16c00000-0000-4000-8000-000000000002';
  este  uuid := '16c00000-0000-4000-8000-000000000003';
  gente text[][] := array[
    ['16b00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000001'],
    ['16b00000-0000-4000-8000-000000000002', '16a00000-0000-4000-8000-000000000001'],
    ['16b00000-0000-4000-8000-000000000003', '16a00000-0000-4000-8000-000000000002'],
    ['16b00000-0000-4000-8000-000000000004', '16a00000-0000-4000-8000-000000000002'],
    ['16b00000-0000-4000-8000-000000000005', '16a00000-0000-4000-8000-000000000003'],
    ['16b00000-0000-4000-8000-000000000007', '16a00000-0000-4000-8000-000000000005']];
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Dieciseis Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Dieciseis Beta', 'ES', 'EU', 'APPROVED'),
    (c, 'Dieciseis Gamma', 'FR', 'EU', 'APPROVED'), (e, 'Dieciseis Epsilon', 'PT', 'EU', 'APPROVED');
  update public.organizations set org_kind = 'OTRA', market_access = false where id = e;

  for i in 1 .. 6 loop
    insert into auth.users (id, email) values (gente[i][1]::uuid, format('p%s@dieciseis.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (gente[i][1]::uuid, gente[i][2]::uuid, format('p%s@dieciseis.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '16b00000-%';
  -- Dentro de la transacción `now()` no avanza: con el alta un día antes, lo escrito hoy cuenta como sin leer.
  update public.members set created_at = now() - interval '1 day' where id::text like '16b00000-%';
  assert (select role from public.members where id = '16b00000-0000-4000-8000-000000000001') = 'ADMIN', 'aA es ADMIN';
  assert (select role from public.members where id = '16b00000-0000-4000-8000-000000000003') = 'ADMIN', 'aB es ADMIN';
  assert (select role from public.members where id = '16b00000-0000-4000-8000-000000000004') = 'EDITOR', 'eB es EDITOR';

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version) values
    (norte, 'Norte', 'ACTIVO', a, now(), 0), (sur, 'Sur', 'ACTIVO', a, now(), 0), (este, 'Este', 'ACTIVO', a, now(), 0);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at) values
    (norte, a, 'ACTIVA', 'FUNDADORA', now()), (norte, b, 'ACTIVA', 'FUNDADORA', now()),
    (norte, c, 'ACTIVA', 'FUNDADORA', now()),
    (sur, a, 'ACTIVA', 'FUNDADORA', now()), (sur, b, 'ACTIVA', 'FUNDADORA', now()),
    (este, a, 'ACTIVA', 'FUNDADORA', now()), (este, e, 'ACTIVA', 'FUNDADORA', now());

  -- De Alpha: una línea de mercado y una «solo socios».
  insert into public.inventory_lines (id, org_id, part_number, brand, quantity, status, location_country) values
    ('16e00000-0000-4000-8000-000000000001', a, '6205-2RS', 'SKF', 100, 'PUBLISHED', 'ES'),
    ('16e00000-0000-4000-8000-000000000002', a, '6306', 'FAG', 30, 'PUBLISHED', 'ES');
  update public.inventory_lines set partners_only = true where id = '16e00000-0000-4000-8000-000000000002';

  perform set_config('t16.norte', norte::text, false);
  perform set_config('t16.sur', sur::text, false);
  perform set_config('t16.este', este::text, false);
end
$$;

create function public.t16_como(p_member uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_member::text, true);
  execute 'set local role authenticated';
end;
$$;

create function public.t16_falla(p_sql text, p_que text) returns void language plpgsql as $$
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

-- El texto del error, o null si no falla.
create function public.t16_error(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end;
$$;

create function public.t16_c(p_clave text) returns uuid language sql as $$
  select current_setting('t16.' || p_clave)::uuid;
$$;

-- Una CEK (de mentira) para cada miembro activo de las dos empresas: es lo que pide `guard_cek_recipients`.
create function public.t16_claves(p_org1 uuid, p_org2 uuid) returns jsonb language sql security definer
  set search_path = public, pg_temp as $$
  select jsonb_agg(jsonb_build_object(
           'member_id', m.id, 'wrapped_cek', repeat('cd', 40), 'wrap_iv', repeat('2b', 12),
           'ephemeral_pubkey', repeat('ef', 32)))
    from public.members m
   where m.org_id in (p_org1, p_org2) and m.state = 'ACTIVE';
$$;

-- Huella de la mensajería, como `postgres` (I-C5).
create function public.t16_huella() returns text language sql as $$
  select (select count(*) || ':' || coalesce(md5(string_agg(t::text, '|' order by t.id)), '') from public.threads t)
      || '/' ||
         (select count(*) || ':' || coalesce(md5(string_agg(i::text, '|' order by i.id)), '') from public.thread_items i)
      || '/' ||
         (select count(*) || ':' || coalesce(md5(string_agg(k::text, '|' order by k.item_id, k.recipient_member_id)), '')
            from public.thread_item_keys k);
$$;

-- -----------------------------------------------------------------------------
-- 1 · Privilegios de lo nuevo (security-definer-hygiene#2)
-- -----------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array[
    'public.open_circle_thread(uuid,uuid,text,text,jsonb,text,text)',
    'public.create_circle_inquiry(uuid,uuid,text,text,jsonb,integer)'] loop
    assert not has_function_privilege('anon', f, 'EXECUTE'), format('anon ejecuta %s', f);
    assert has_function_privilege('authenticated', f, 'EXECUTE'), format('authenticated no ejecuta %s', f);
  end loop;
  foreach f in array array[
    'app.resolve_thread(uuid,uuid,uuid)', 'app.thread_scope_writable(uuid,uuid,uuid)',
    'app.can_write_thread(uuid)', 'app.can_access_item(uuid)', 'app.circle_read_ids()',
    'app.circle_write_ids()', 'app.line_visible_in_scope(uuid,uuid)'] loop
    assert not has_function_privilege('anon', f, 'EXECUTE'), format('anon ejecuta %s', f);
  end loop;
  assert not has_function_privilege('authenticated', 'app.guard_thread_scope()', 'EXECUTE'),
    'authenticated no debe ejecutar el disparador del ámbito';
  assert (select count(*) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'app' and p.proname = 'resolve_thread') = 1,
    'queda una sola firma de app.resolve_thread';
  assert (select count(*) from pg_proc where proname = 'create_inquiry') = 1, 'queda una sola firma de create_inquiry';
  raise notice 'OK · privilegios: dos RPC nuevas sin anon; una sola firma de resolve_thread y create_inquiry';
end
$$;

-- -----------------------------------------------------------------------------
-- 2 · Un hilo por pareja y ámbito (circle-thread-scope#1, single-thread-model#4)
-- -----------------------------------------------------------------------------
select public.t16_como('16b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t16.m', public.open_thread('16a00000-0000-4000-8000-000000000002', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))::text, false);
select set_config('t16.n', public.open_circle_thread(public.t16_c('norte'), '16a00000-0000-4000-8000-000000000002',
  repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))::text, false);
select set_config('t16.s', public.open_circle_thread(public.t16_c('sur'), '16a00000-0000-4000-8000-000000000002',
  repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))::text, false);
do $$
declare otra uuid;
begin
  assert public.t16_c('m') <> public.t16_c('n') and public.t16_c('n') <> public.t16_c('s')
     and public.t16_c('m') <> public.t16_c('s'), 'mercado, Norte y Sur tienen que ser tres hilos distintos';
  assert (select circle_id from public.threads where id = public.t16_c('m')) is null, 'el de mercado no tiene círculo';
  assert (select circle_id from public.threads where id = public.t16_c('n')) = public.t16_c('norte'), 'el de Norte es de Norte';
  assert (select circle_id from public.threads where id = public.t16_c('s')) = public.t16_c('sur'), 'el de Sur es de Sur';
  otra := public.open_circle_thread(public.t16_c('norte'), '16a00000-0000-4000-8000-000000000002',
    repeat('ab', 48), repeat('1a', 12),
    public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'));
  assert otra = public.t16_c('n'), 'un segundo mensaje en Norte va al mismo hilo de Norte';
  assert (select count(*) from public.threads
           where org_low_id = least('16a00000-0000-4000-8000-000000000001'::uuid, '16a00000-0000-4000-8000-000000000002'::uuid)
             and org_high_id = greatest('16a00000-0000-4000-8000-000000000001'::uuid, '16a00000-0000-4000-8000-000000000002'::uuid)) = 3,
    'A y B ven sus tres hilos: mercado, Norte y Sur';
  raise notice 'OK · circle-thread-scope#1: un hilo por pareja y ámbito, reutilizado en el mismo ámbito';
end
$$;
reset role;

select public.t16_falla($q$insert into public.threads (org_low_id, org_high_id, created_by_org_id)
  select org_low_id, org_high_id, created_by_org_id from public.threads where id = public.t16_c('m')$q$,
  'un segundo hilo de mercado entre la misma pareja (nulls not distinct)');
select public.t16_falla($q$insert into public.threads (org_low_id, org_high_id, created_by_org_id, circle_id)
  select org_low_id, org_high_id, created_by_org_id, circle_id from public.threads where id = public.t16_c('n')$q$,
  'un segundo hilo del mismo círculo entre la misma pareja');

-- -----------------------------------------------------------------------------
-- 3 · El ámbito no cambia (circle-thread-scope#2, I-C3)
-- -----------------------------------------------------------------------------
select public.t16_como('16b00000-0000-4000-8000-000000000001');  -- aA, ADMIN
select public.t16_falla($q$update public.threads set circle_id = public.t16_c('sur') where id = public.t16_c('n')$q$,
  'un ADMIN mueve un hilo de Norte a Sur');
select public.t16_falla($q$update public.threads set circle_id = null where id = public.t16_c('n')$q$,
  'un ADMIN pasa un hilo de Norte al mercado');
select public.t16_falla($q$update public.threads set circle_id = public.t16_c('norte') where id = public.t16_c('m')$q$,
  'un ADMIN pasa el hilo de mercado a Norte');
reset role;
select public.t16_falla($q$update public.threads set circle_id = null where id = public.t16_c('n')$q$,
  'ni siquiera postgres cambia el ámbito');
select public.t16_falla($q$update public.threads set org_high_id = '16a00000-0000-4000-8000-000000000003'
  where id = public.t16_c('n')$q$, 'ni siquiera postgres cambia la pareja');

-- -----------------------------------------------------------------------------
-- 4 · Sin permiso de mercado no se abre ni se escribe un hilo de mercado (market-access#2)
-- -----------------------------------------------------------------------------
select public.t16_como('16b00000-0000-4000-8000-000000000007');  -- aE
select public.t16_falla($q$select public.open_thread('16a00000-0000-4000-8000-000000000001', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000005'))$q$,
  'E, sin mercado, abre un hilo de mercado con open_thread');
select public.t16_falla($q$insert into public.threads (org_low_id, org_high_id, created_by_org_id)
  values ('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000005', '16a00000-0000-4000-8000-000000000005')$q$,
  'E, sin mercado, abre un hilo de mercado con un INSERT directo');
select public.t16_falla($q$select public.create_inquiry('16e00000-0000-4000-8000-000000000001', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000005'))$q$,
  'E, sin mercado, consulta una línea de mercado');
select set_config('t16.e', public.open_circle_thread(public.t16_c('este'), '16a00000-0000-4000-8000-000000000001',
  repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000005'))::text, false);
reset role;
select public.t16_como('16b00000-0000-4000-8000-000000000001');  -- aA
select public.t16_falla($q$select public.open_thread('16a00000-0000-4000-8000-000000000005', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000005'))$q$,
  'A abre un hilo de mercado con E, que no tiene mercado');
do $$
begin
  assert (select circle_id from public.threads where id = public.t16_c('e')) = public.t16_c('este'),
    'el hilo de E con A es de Este';
  perform public.create_thread_item(public.t16_c('e'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
    public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000005'));
  raise notice 'OK · market-access#2: E no abre hilos de mercado (en ningún sentido) y escribe con normalidad en Este';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 5 · Una consulta sobre una línea «solo socios» va a un círculo (circle-thread-scope#3)
-- -----------------------------------------------------------------------------
select public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB
do $$
declare
  e_no_existe text;
  e_solo_socios text;
begin
  e_no_existe := public.t16_error($q$select public.create_inquiry('16e00000-0000-4000-8000-0000000000ff', repeat('ab', 48),
    repeat('1a', 12), public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))$q$);
  e_solo_socios := public.t16_error($q$select public.create_inquiry('16e00000-0000-4000-8000-000000000002', repeat('ab', 48),
    repeat('1a', 12), public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))$q$);
  assert e_solo_socios is not null, 'la consulta de mercado sobre una línea «solo socios» tenía que fallar';
  assert e_solo_socios = e_no_existe,
    format('el rechazo no puede decir si la línea existe: «%s» frente a «%s»', e_solo_socios, e_no_existe);
  raise notice 'OK · circle-thread-scope#3: create_inquiry rechaza la línea «solo socios» con el error de «no existe»';
end
$$;
select set_config('t16.q', (select thread_id from public.create_circle_inquiry(public.t16_c('norte'),
  '16e00000-0000-4000-8000-000000000002', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'), 3))::text, false);
do $$
begin
  assert public.t16_c('q') = public.t16_c('n'), 'la consulta en Norte va al hilo de Norte entre A y B';
  assert exists (select 1 from public.thread_items where thread_id = public.t16_c('n') and item_type = 'CONSULTA'
                    and inventory_line_id = '16e00000-0000-4000-8000-000000000002' and sender_member_id = auth.uid()
                    and estado_consulta = 'Pendiente' and quantity = 3),
    'la consulta queda en Norte, Pendiente, de quien la hizo';
  raise notice 'OK · circle-thread-scope#3: la consulta «solo socios» va al hilo del círculo elegido';
end
$$;
select public.t16_falla($q$select public.create_circle_inquiry(public.t16_c('este'), '16e00000-0000-4000-8000-000000000001',
  repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))$q$,
  'B consulta en Este, un círculo del que no es');
select public.t16_falla($q$select public.create_circle_inquiry(null, '16e00000-0000-4000-8000-000000000001',
  repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))$q$,
  'create_circle_inquiry sin círculo');
reset role;
select public.t16_como('16b00000-0000-4000-8000-000000000005');  -- aC
select public.t16_falla($q$select public.create_circle_inquiry(public.t16_c('sur'), '16e00000-0000-4000-8000-000000000001',
  repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000003'))$q$,
  'C consulta en Sur, un círculo del que no es');
select public.t16_falla($q$select public.open_circle_thread(public.t16_c('sur'), '16a00000-0000-4000-8000-000000000001',
  repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000003'))$q$,
  'C abre un hilo en Sur, un círculo del que no es');
reset role;

-- -----------------------------------------------------------------------------
-- 6 · La etiqueta no es un oráculo de líneas «solo socios» (message-reference-tag#6, I-C4)
-- -----------------------------------------------------------------------------
select public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB
do $$
declare
  e_no_existe text;
  e_solo_socios text;
begin
  e_no_existe := public.t16_error($q$select public.create_thread_item(public.t16_c('m'), 'MENSAJE', repeat('ab', 48),
    repeat('1a', 12), public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'),
    '9999-XX', 'NADA')$q$);
  e_solo_socios := public.t16_error($q$select public.create_thread_item(public.t16_c('m'), 'MENSAJE', repeat('ab', 48),
    repeat('1a', 12), public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'),
    '6306', 'FAG')$q$);
  assert e_solo_socios is not null, 'en el hilo de mercado, la etiqueta «solo socios» tenía que fallar';
  assert replace(e_solo_socios, '6306 · FAG', '?') = replace(e_no_existe, '9999-XX · NADA', '?'),
    format('el rechazo no puede decir si la línea existe: «%s» frente a «%s»', e_solo_socios, e_no_existe);
  -- En Sur, que A y B comparten, la misma etiqueta vale.
  perform public.create_thread_item(public.t16_c('s'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
    public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'), '6306', 'FAG');
  -- Y la de mercado vale en el hilo de mercado, como antes (I-C6).
  perform public.create_thread_item(public.t16_c('m'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
    public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'), '6205-2RS', 'SKF');
  raise notice 'OK · message-reference-tag#6: «solo socios» rechazada en mercado con el error de «no existe», válida en el círculo';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 7 · El límite de 25 cuenta solo los hilos de mercado (thread-rate-limiting#1-#2)
-- -----------------------------------------------------------------------------
-- A ya ha abierto hoy un hilo de mercado (con B); se le añaden 24 más, como `postgres`.
do $$
declare i int; o uuid;
begin
  for i in 1 .. 24 loop
    o := ('16d00000-0000-4000-8000-' || lpad(i::text, 12, '0'))::uuid;
    insert into public.organizations (id, name, country, continent, status)
    values (o, 'Dieciseis relleno ' || i, 'ES', 'EU', 'APPROVED');
    insert into public.threads (org_low_id, org_high_id, created_by_org_id)
    values (least(o, '16a00000-0000-4000-8000-000000000001'::uuid), greatest(o, '16a00000-0000-4000-8000-000000000001'::uuid),
            '16a00000-0000-4000-8000-000000000001');
  end loop;
  assert (select count(*) from public.threads where created_by_org_id = '16a00000-0000-4000-8000-000000000001'
           and circle_id is null and created_at >= date_trunc('day', now())) = 25, 'A lleva 25 hilos de mercado hoy';
end
$$;
select public.t16_como('16b00000-0000-4000-8000-000000000001');  -- aA
select public.t16_falla($q$select public.open_thread('16a00000-0000-4000-8000-000000000003', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000003'))$q$,
  'el hilo de mercado número 26 del día');
select set_config('t16.nc', public.open_circle_thread(public.t16_c('norte'), '16a00000-0000-4000-8000-000000000003',
  repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000003'))::text, false);
do $$
begin
  assert (select circle_id from public.threads where id = public.t16_c('nc')) = public.t16_c('norte'),
    'con 25 de mercado, el hilo de Norte con C se crea';
  perform public.create_thread_item(public.t16_c('m'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
    public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'));
  raise notice 'OK · thread-rate-limiting#1-#2: el 26 de mercado se bloquea; el de círculo no cuenta; los existentes siguen';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 8 · Quién escribe (circle-thread-access#1, I-C2)
-- -----------------------------------------------------------------------------
-- A suspendida en Sur por impago: lee, pero ni ella ni B escriben (ADR-004 D-3, filas 3 y 2).
update public.circle_members set suspended_since = now()
 where circle_id = public.t16_c('sur') and org_id = '16a00000-0000-4000-8000-000000000001';
select public.t16_como('16b00000-0000-4000-8000-000000000001');  -- aA, suspendida en Sur
do $$
begin
  assert (select count(*) from public.threads where id = public.t16_c('s')) = 1, 'suspendida, A sigue leyendo Sur';
  assert (select count(*) from public.thread_items where thread_id = public.t16_c('s')) > 0, 'y sus elementos';
end
$$;
select public.t16_falla($q$select public.create_thread_item(public.t16_c('s'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))$q$,
  'A, suspendida en Sur, escribe en Sur');
reset role;
select public.t16_como('16b00000-0000-4000-8000-000000000004');  -- eB
select public.t16_falla($q$select public.create_thread_item(public.t16_c('s'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))$q$,
  'B escribe en Sur con A suspendida');
select public.t16_falla($q$insert into public.thread_items (thread_id, sender_org_id, sender_member_id, item_type,
    content_ciphertext, content_iv)
  values (public.t16_c('s'), '16a00000-0000-4000-8000-000000000002', auth.uid(), 'MENSAJE',
          decode(repeat('bb', 48), 'hex'), decode(repeat('05', 12), 'hex'))$q$,
  'B escribe en Sur con A suspendida, por INSERT directo');
reset role;
update public.circle_members set suspended_since = null
 where circle_id = public.t16_c('sur') and org_id = '16a00000-0000-4000-8000-000000000001';
-- Al día otra vez, A escribe en Sur.
select public.t16_como('16b00000-0000-4000-8000-000000000002');  -- eA
select public.create_thread_item(public.t16_c('s'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'));
reset role;

-- Círculo SUSPENDIDO (sin dos empresas al día): se lee y no se escribe.
update public.circles set status = 'SUSPENDIDO' where id = public.t16_c('sur');
select public.t16_como('16b00000-0000-4000-8000-000000000002');  -- eA
do $$ begin
  assert (select count(*) from public.threads where id = public.t16_c('s')) = 1, 'con Sur suspendido, A lee el hilo';
end $$;
select public.t16_falla($q$select public.create_thread_item(public.t16_c('s'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))$q$,
  'A escribe en Sur suspendido');
reset role;
update public.circles set status = 'ACTIVO' where id = public.t16_c('sur');
do $$ begin
  raise notice 'OK · circle-thread-access#1: suspendida una de las dos, o el círculo, se lee y no se escribe (RPC e INSERT)';
end $$;

-- -----------------------------------------------------------------------------
-- 8b · Escribir es también consultar y ofertar: `create_circle_inquiry`, `create_offer` y sus respuestas
--      (`counter_offer`) se rechazan en un hilo de círculo que no se escribe (circle-thread-access#1, I-C2)
-- -----------------------------------------------------------------------------
-- Con Sur escribible hay una consulta de B (sq), una oferta de A (so) y una consulta pendiente más por hacer:
-- son el ANCLA de cada rechazo (F-047). Si no pasaran con Sur al día, los rechazos de abajo no medirían nada.
insert into public.inventory_lines (id, org_id, part_number, brand, quantity, status, location_country) values
  ('16e00000-0000-4000-8000-000000000003', '16a00000-0000-4000-8000-000000000001', '6310', 'NSK', 20, 'PUBLISHED', 'ES');
select public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB
select set_config('t16.sq', (select item_id from public.create_circle_inquiry(public.t16_c('sur'),
  '16e00000-0000-4000-8000-000000000001', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'), 2))::text, false);
reset role;
select public.t16_como('16b00000-0000-4000-8000-000000000002');  -- eA
select set_config('t16.so', public.create_offer(public.t16_c('s'), null, '6205-2RS', 'SKF', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'), 5)::text, false);
do $$ begin
  assert (select thread_id from public.thread_items where id = public.t16_c('sq')) = public.t16_c('s'), 'la consulta de B está en Sur';
  assert (select estado_consulta from public.thread_items where id = public.t16_c('sq')) = 'Pendiente', 'y Pendiente';
  assert (select estado_oferta from public.thread_items where id = public.t16_c('so')) = 'Pendiente', 'la oferta de A está en Sur, Pendiente';
end $$;
reset role;

-- Las cuatro vías de escritura de arriba, con el hilo de Sur en el estado que toque. `p_que` va en el mensaje.
create function public.t16_cuatro_rechazos(p_que text) returns void language plpgsql as $$
declare
  claves jsonb := public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002');
  antes text := public.t16_huella();
begin
  perform public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB
  perform public.t16_falla(format($q$select public.create_circle_inquiry(public.t16_c('sur'),
    '16e00000-0000-4000-8000-000000000003', repeat('ab', 48), repeat('1a', 12), %L::jsonb)$q$, claves),
    format('B consulta en Sur: %s', p_que));
  perform public.t16_falla(format($q$select public.counter_offer(public.t16_c('so'), repeat('ab', 48), repeat('1a', 12), %L::jsonb)$q$,
    claves), format('B contraoferta en Sur: %s', p_que));
  reset role;
  perform public.t16_como('16b00000-0000-4000-8000-000000000002');  -- eA
  perform public.t16_falla(format($q$select public.create_offer(null, public.t16_c('sq'), null, null, repeat('ab', 48),
    repeat('1a', 12), %L::jsonb, 2)$q$, claves), format('A responde con una oferta a la consulta de B en Sur: %s', p_que));
  perform public.t16_falla(format($q$select public.create_offer(public.t16_c('s'), null, '6205-2RS', 'SKF', repeat('ab', 48),
    repeat('1a', 12), %L::jsonb, 5)$q$, claves), format('A hace una oferta directa en Sur: %s', p_que));
  reset role;
  assert public.t16_huella() = antes, format('los rechazos han dejado filas de mensajería (%s)', p_que);
  assert (select estado_consulta from public.thread_items where id = public.t16_c('sq')) = 'Pendiente', 'sq sigue Pendiente';
  assert (select estado_oferta from public.thread_items where id = public.t16_c('so')) = 'Pendiente', 'so sigue Pendiente';
end;
$$;

-- (a) Una de las dos suspendida por impago.
update public.circle_members set suspended_since = now()
 where circle_id = public.t16_c('sur') and org_id = '16a00000-0000-4000-8000-000000000001';
select public.t16_cuatro_rechazos('A suspendida en Sur');
update public.circle_members set suspended_since = null
 where circle_id = public.t16_c('sur') and org_id = '16a00000-0000-4000-8000-000000000001';
-- (b) La otra suspendida.
update public.circle_members set suspended_since = now()
 where circle_id = public.t16_c('sur') and org_id = '16a00000-0000-4000-8000-000000000002';
select public.t16_cuatro_rechazos('B suspendida en Sur');
update public.circle_members set suspended_since = null
 where circle_id = public.t16_c('sur') and org_id = '16a00000-0000-4000-8000-000000000002';
-- (c) El círculo SUSPENDIDO.
update public.circles set status = 'SUSPENDIDO' where id = public.t16_c('sur');
select public.t16_cuatro_rechazos('Sur SUSPENDIDO');
update public.circles set status = 'ACTIVO' where id = public.t16_c('sur');
-- (d) Una de las dos fuera (SALIDA): el hilo queda en solo lectura para la que se queda.
update public.circle_members set status = 'SALIDA', left_at = now(), exit_reason = 'SALIDA'
 where circle_id = public.t16_c('sur') and org_id = '16a00000-0000-4000-8000-000000000002';
select public.t16_cuatro_rechazos('B en SALIDA de Sur');
update public.circle_members set status = 'ACTIVA', left_at = null, exit_reason = null
 where circle_id = public.t16_c('sur') and org_id = '16a00000-0000-4000-8000-000000000002';

-- ANCLA: al día otra vez, las cuatro vías pasan con las mismas llamadas.
select public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB
do $$
declare claves jsonb := public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002');
begin
  assert (select thread_id from public.create_circle_inquiry(public.t16_c('sur'), '16e00000-0000-4000-8000-000000000003',
    repeat('ab', 48), repeat('1a', 12), claves)) = public.t16_c('s'), 'con Sur al día, B consulta';
  perform public.counter_offer(public.t16_c('so'), repeat('ab', 48), repeat('1a', 12), claves);
  assert (select estado_oferta from public.thread_items where id = public.t16_c('so')) = 'Superada por contraoferta',
    'con Sur al día, B contraoferta y la oferta queda superada';
end $$;
reset role;
select public.t16_como('16b00000-0000-4000-8000-000000000002');  -- eA
do $$
begin
  perform public.create_offer(null, public.t16_c('sq'), null, null, repeat('ab', 48), repeat('1a', 12),
    public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'), 2);
  perform public.create_offer(public.t16_c('s'), null, '6205-2RS', 'SKF', repeat('ab', 48), repeat('1a', 12),
    public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'), 5);
  raise notice 'OK · circle-thread-access#1: create_circle_inquiry, create_offer y counter_offer se rechazan con una suspendida, con el círculo SUSPENDIDO o con una en SALIDA, y pasan al volver';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 8c · Una empresa SUSPENDED (la organización, no el círculo) en un círculo ACTIVO y al día no lee ni escribe,
--      y pagar la suscripción del círculo no la reactiva (circle-subscription#3, T-34; 0069)
-- -----------------------------------------------------------------------------
insert into auth.users (id, email) values ('16b00000-0000-4000-8000-0000000000ff', 'op@dieciseis.test');
insert into public.platform_operators (id, full_name) values ('16b00000-0000-4000-8000-0000000000ff', 'Operador Dieciseis');
-- Beta al día en Norte y en Sur: la suscripción es del círculo, no de la organización.
insert into public.circle_subscriptions (circle_id, org_id, paid_until, last_payment_at, confirmed_by)
select circle_id, org_id, now() + interval '200 days', now(), '16b00000-0000-4000-8000-0000000000ff'
  from public.circle_members where org_id = '16a00000-0000-4000-8000-000000000002' and circle_id in (public.t16_c('norte'), public.t16_c('sur'))
on conflict (circle_id, org_id) do update set paid_until = excluded.paid_until;

-- ANCLA: aB, aprobada y al día, lee y escribe en Sur y en Norte.
select public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB
do $$
declare a record;
begin
  select * into a from app.circle_access();
  assert public.t16_c('sur') = any(a.lectura) and public.t16_c('sur') = any(a.escritura), 'el ancla: aB lee y escribe en Sur';
  assert (select count(*) from public.thread_items where thread_id = public.t16_c('s')) > 0, 'el ancla: aB lee los elementos de Sur';
  perform public.create_thread_item(public.t16_c('s'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
    public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'));
end $$;
reset role;

update public.organizations set status = 'SUSPENDED' where id = '16a00000-0000-4000-8000-000000000002';
select set_config('t16.huella_susp', public.t16_huella(), false);

create function public.t16_susp_no_lee_ni_escribe(p_que text) returns void language plpgsql as $$
declare a record; claves jsonb := public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002');
begin
  perform public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB, ADMIN de la suspendida
  select * into a from app.circle_access();
  assert coalesce(cardinality(a.lectura), 0) = 0 and coalesce(cardinality(a.escritura), 0) = 0
     and coalesce(cardinality(a.precio), 0) = 0, format('%s: circle_access de una empresa SUSPENDED tiene que ser vacío', p_que);
  assert (select count(*) from public.threads where circle_id is not null) = 0, format('%s: lee hilos de círculo', p_que);
  assert (select count(*) from public.thread_items where thread_id in (public.t16_c('s'), public.t16_c('n'))) = 0,
    format('%s: lee elementos de círculo', p_que);
  assert (select count(*) from public.thread_item_keys where item_id = public.t16_c('sq')) = 0, format('%s: lee claves de círculo', p_que);
  assert not app.can_access_thread(public.t16_c('s')), format('%s: can_access_thread', p_que);
  assert public.thread_write_state(public.t16_c('s')) is null, format('%s: thread_write_state no es null', p_que);
  perform public.t16_falla(format($q$select public.create_thread_item(public.t16_c('s'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12), %L::jsonb)$q$, claves),
    format('%s: escribe en Sur por RPC', p_que));
  perform public.t16_falla($q$insert into public.thread_items (thread_id, sender_org_id, sender_member_id, item_type,
      content_ciphertext, content_iv)
    values (public.t16_c('s'), '16a00000-0000-4000-8000-000000000002', auth.uid(), 'MENSAJE',
            decode(repeat('bb', 48), 'hex'), decode(repeat('05', 12), 'hex'))$q$, format('%s: escribe en Sur por INSERT directo', p_que));
  perform public.t16_falla(format($q$select public.create_circle_inquiry(public.t16_c('sur'), '16e00000-0000-4000-8000-000000000001',
    repeat('ab', 48), repeat('1a', 12), %L::jsonb)$q$, claves), format('%s: consulta en Sur', p_que));
  perform public.t16_falla(format($q$select public.open_circle_thread(public.t16_c('norte'), '16a00000-0000-4000-8000-000000000001',
    repeat('ab', 48), repeat('1a', 12), %L::jsonb)$q$, claves), format('%s: abre un hilo en Norte', p_que));
  reset role;
  assert public.t16_huella() = current_setting('t16.huella_susp'), format('%s: ha cambiado la mensajería', p_que);
end;
$$;
select public.t16_susp_no_lee_ni_escribe('SUSPENDED con la suscripción al día');

-- Vencida y pagada: pagar la suscripción DEL CÍRCULO no reactiva la cuenta.
update public.circle_subscriptions set paid_until = now() - interval '1 day'
 where org_id = '16a00000-0000-4000-8000-000000000002' and circle_id = public.t16_c('sur');
select public.t16_como('16b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t16_c('sur'), '16a00000-0000-4000-8000-000000000002', current_date, 'transferencia');
reset role;
do $$
begin
  assert (select paid_until from public.circle_subscriptions where org_id = '16a00000-0000-4000-8000-000000000002'
                                                              and circle_id = public.t16_c('sur')) > now(),
    'el pago del círculo queda registrado y la suscripción, al día';
  assert (select suspended_since from public.circle_members where org_id = '16a00000-0000-4000-8000-000000000002'
                                                              and circle_id = public.t16_c('sur')) is null,
    'y la pertenencia al círculo ya no está suspendida';
  assert (select status from public.organizations where id = '16a00000-0000-4000-8000-000000000002') = 'SUSPENDED',
    'pero la organización sigue SUSPENDED: el pago del círculo no la reactiva';
end $$;
select public.t16_susp_no_lee_ni_escribe('SUSPENDED con la suscripción del círculo pagada');

-- ANCLA: solo aprobar la cuenta devuelve el acceso (la causa era la suspensión de la empresa).
update public.organizations set status = 'APPROVED' where id = '16a00000-0000-4000-8000-000000000002';
select public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB
do $$
declare a record;
begin
  select * into a from app.circle_access();
  assert public.t16_c('sur') = any(a.lectura) and public.t16_c('sur') = any(a.escritura), 'aprobada otra vez, aB lee y escribe en Sur';
  perform public.create_thread_item(public.t16_c('s'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
    public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'));
  raise notice 'OK · circle-subscription#3: una empresa SUSPENDED, miembro de un círculo ACTIVO y al día, no lee ni escribe; pagar el círculo no la reactiva';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 9 · B sale de Norte: no lee nada; A conserva el hilo en solo lectura; no cambia ninguna fila
--     (circle-thread-access#2, #4, #5; I-C1, I-C2, I-C5; ADR-004 Q-2)
-- -----------------------------------------------------------------------------
-- Los elementos y claves de Norte entre A y B, para buscarlos después por id.
select set_config('t16.n_item', (select id::text from public.thread_items where thread_id = public.t16_c('n')
                                  order by created_at, id limit 1), false);
select set_config('t16.n_consulta', (select id::text from public.thread_items where thread_id = public.t16_c('n')
                                      and item_type = 'CONSULTA'), false);
select set_config('t16.huella', public.t16_huella(), false);

select public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB, ADMIN
do $$ begin
  assert (select count(*) from public.thread_item_keys where item_id = public.t16_c('n_item')) > 0,
    'el ancla: antes de salir, aB lee sus claves de Norte';
  assert exists (select 1 from public.unread_threads() where thread_id = public.t16_c('n')),
    'el ancla: antes de salir, Norte sale en los sin leer de aB';
end $$;
select public.leave_circle(public.t16_c('norte'));
reset role;

do $$
begin
  assert public.t16_huella() = current_setting('t16.huella'),
    'salir de Norte ha cambiado filas de threads, thread_items o thread_item_keys';
  assert (select status from public.circle_members where circle_id = public.t16_c('norte')
           and org_id = '16a00000-0000-4000-8000-000000000002') = 'SALIDA', 'B está en SALIDA de Norte';
  raise notice 'OK · circle-thread-access#5 (I-C5): salir no toca ninguna fila de mensajería';
end
$$;

-- I-C1: cada miembro de B, ADMIN incluido, por cada vía.
select public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB, ADMIN
do $$
begin
  assert (select count(*) from public.threads where circle_id = public.t16_c('norte')) = 0, 'aB ve hilos de Norte';
  assert (select count(*) from public.threads where id = public.t16_c('n')) = 0, 'aB ve el hilo de Norte por id';
  assert (select count(*) from public.thread_items where thread_id = public.t16_c('n')) = 0, 'aB ve elementos de Norte';
  assert (select count(*) from public.thread_items where id = public.t16_c('n_consulta')) = 0, 'aB ve su consulta de Norte';
  assert (select count(*) from public.thread_item_keys where item_id = public.t16_c('n_item')) = 0,
    'aB ve claves envueltas de Norte (D-4.4)';
  assert (select count(*) from public.thread_public_keys(public.t16_c('n'))) = 0, 'thread_public_keys da algo de Norte a aB';
  assert not exists (select 1 from public.unread_threads() where thread_id = public.t16_c('n')), 'unread_threads da Norte a aB';
  assert not app.can_access_thread(public.t16_c('n')), 'can_access_thread deja a aB en Norte';
  -- Sigue en Sur con A: salir de un círculo no arrastra los demás.
  assert (select count(*) from public.threads where id = public.t16_c('s')) = 1, 'aB ha perdido Sur al salir de Norte';
  assert (select count(*) from public.threads where id = public.t16_c('m')) = 1, 'aB ha perdido el hilo de mercado';
end
$$;
select public.t16_falla($q$select public.create_thread_item(public.t16_c('n'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))$q$,
  'B escribe en Norte después de salir');
select public.t16_falla($q$select public.open_circle_thread(public.t16_c('norte'), '16a00000-0000-4000-8000-000000000001',
  repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))$q$,
  'B abre Norte después de salir');
reset role;
select public.t16_como('16b00000-0000-4000-8000-000000000004');  -- eB
do $$
begin
  assert (select count(*) from public.threads where circle_id = public.t16_c('norte')) = 0, 'eB ve hilos de Norte';
  assert (select count(*) from public.thread_items where thread_id = public.t16_c('n')) = 0, 'eB ve elementos de Norte';
  assert (select count(*) from public.thread_item_keys where item_id = public.t16_c('n_item')) = 0, 'eB ve claves de Norte';
  raise notice 'OK · circle-thread-access#2 (I-C1): ningún miembro de B, ADMIN incluido, obtiene hilos, elementos ni claves de Norte';
end
$$;
reset role;

-- Q-2: A conserva el hilo en solo lectura; nadie escribe ni cambia de estado lo pendiente.
select public.t16_como('16b00000-0000-4000-8000-000000000001');  -- aA
do $$
begin
  assert (select count(*) from public.threads where id = public.t16_c('n')) = 1, 'A ha perdido el hilo de Norte con B';
  assert (select count(*) from public.thread_items where thread_id = public.t16_c('n')) >= 3, 'A no lee los elementos';
  assert (select count(*) from public.thread_item_keys where item_id = public.t16_c('n_item')) > 0, 'A no lee sus claves';
  assert (select count(*) from public.threads where id = public.t16_c('nc')) = 1, 'A ha perdido Norte con C';
end
$$;
select public.t16_falla($q$select public.create_thread_item(public.t16_c('n'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))$q$,
  'A escribe en Norte con B, que ha salido');
select public.t16_falla($q$update public.thread_items set estado_consulta = 'Sin stock' where id = public.t16_c('n_consulta')$q$,
  'A responde «sin stock» a una consulta pendiente de un hilo en solo lectura');
do $$
begin
  assert (select estado_consulta from public.thread_items where id = public.t16_c('n_consulta')) = 'Pendiente',
    'la consulta pendiente sigue Pendiente';
  -- Norte con C sigue vivo.
  perform public.create_thread_item(public.t16_c('nc'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
    public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000003'));
  raise notice 'OK · circle-thread-access#4 (Q-2): A lee Norte con B en solo lectura, lo pendiente no cambia; Norte con C sigue';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 10 · Readmisión (Q-1) y disolución (Q-3)
-- -----------------------------------------------------------------------------
update public.circle_members set status = 'ACTIVA', left_at = null, exit_reason = null
 where circle_id = public.t16_c('norte') and org_id = '16a00000-0000-4000-8000-000000000002';
select public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB
do $$
begin
  assert (select count(*) from public.thread_items where thread_id = public.t16_c('n')) >= 3,
    'readmitida, B tiene que recuperar las conversaciones de Norte';
  raise notice 'OK · ADR-004 Q-1: la readmitida recupera sus hilos';
end
$$;
reset role;

select app.circle_dissolve(public.t16_c('sur'));
select public.t16_como('16b00000-0000-4000-8000-000000000003');  -- aB
do $$ begin
  assert (select count(*) from public.threads where id = public.t16_c('s')) = 1, 'disuelto Sur, B lee su hilo';
end $$;
select public.t16_falla($q$select public.create_thread_item(public.t16_c('s'), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
  public.t16_claves('16a00000-0000-4000-8000-000000000001', '16a00000-0000-4000-8000-000000000002'))$q$,
  'B escribe en Sur disuelto');
reset role;
do $$ begin
  raise notice 'OK · ADR-004 Q-3: disuelto el círculo, sus miembros leen y nadie escribe';
end $$;

rollback;

do $$ begin raise notice 'OK · 16_hilos_por_circulo: todo en verde'; end $$;
