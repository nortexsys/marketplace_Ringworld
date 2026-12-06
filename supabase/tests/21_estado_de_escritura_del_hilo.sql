-- =============================================================================
-- 21 · Estado de escritura de un hilo (`0093`, `0094`; ADR-004 D-3, D-5, D-9)
-- =============================================================================
-- `add-trade-circles` tarea 4.2. `public.thread_write_state` dice lo mismo que la base hace: 'ESCRIBE' solo
-- donde `create_thread_item` pasa, y en los demás casos el motivo de D-3. null para quien no lee el hilo.
-- Escenarios: trade-circles/circle-thread-access#4 (lo que la pantalla necesita para el aviso) y
-- circle-thread-scope#1 (la pantalla del hilo).
--
-- Como un miembro de verdad (rol `authenticated`, RLS encendida). Fixture `21a` (empresas), `21b` (personas),
-- dentro de una transacción que se deshace. Los círculos se montan como `postgres`, ya ACTIVOS.
--
--   A Alpha (aA) · B Beta (aB) · C Gamma (aC) · D Delta (aD), sin permiso de mercado
--   Norte = A, B, C (con C, Norte sigue ACTIVO cuando sale B) · Sur = A, B
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '21a00000-0000-4000-8000-000000000001';
  b uuid := '21a00000-0000-4000-8000-000000000002';
  c uuid := '21a00000-0000-4000-8000-000000000003';
  d uuid := '21a00000-0000-4000-8000-000000000004';
  norte uuid := '21c00000-0000-4000-8000-000000000001';
  sur   uuid := '21c00000-0000-4000-8000-000000000002';
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Veintiuno Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Veintiuno Beta', 'ES', 'EU', 'APPROVED'),
    (c, 'Veintiuno Gamma', 'FR', 'EU', 'APPROVED'), (d, 'Veintiuno Delta', 'PT', 'EU', 'APPROVED');
  for i in 1 .. 4 loop
    insert into auth.users (id, email)
    values (format('21b00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@veintiuno.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (format('21b00000-0000-4000-8000-00000000000%s', i)::uuid,
            format('21a00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@veintiuno.test', i),
            'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '21b00000-%';

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version) values
    (norte, 'Norte', 'ACTIVO', a, now(), 0), (sur, 'Sur', 'ACTIVO', a, now(), 0);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at) values
    (norte, a, 'ACTIVA', 'FUNDADORA', now()), (norte, b, 'ACTIVA', 'FUNDADORA', now()),
    (norte, c, 'ACTIVA', 'FUNDADORA', now()),
    (sur, a, 'ACTIVA', 'FUNDADORA', now()), (sur, b, 'ACTIVA', 'FUNDADORA', now());

  perform set_config('t21.norte', norte::text, false);
  perform set_config('t21.sur', sur::text, false);
end
$$;

create function public.t21_como(p_i int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', format('21b00000-0000-4000-8000-00000000000%s', p_i), true);
  execute 'set local role authenticated';
end;
$$;
create function public.t21_org(p_i int) returns uuid language sql as $$
  select format('21a00000-0000-4000-8000-00000000000%s', p_i)::uuid;
$$;
create function public.t21_c(p_clave text) returns uuid language sql as $$
  select current_setting('t21.' || p_clave)::uuid;
$$;
create function public.t21_claves(p_org1 uuid, p_org2 uuid) returns jsonb language sql security definer
  set search_path = public, pg_temp as $$
  select jsonb_agg(jsonb_build_object(
           'member_id', m.id, 'wrapped_cek', repeat('cd', 40), 'wrap_iv', repeat('2b', 12),
           'ephemeral_pubkey', repeat('ef', 32)))
    from public.members m
   where m.org_id in (p_org1, p_org2) and m.state = 'ACTIVE';
$$;
-- ¿Pasa `create_thread_item` en ese hilo? Es lo que el estado tiene que predecir.
create function public.t21_escribe(p_hilo text) returns boolean language plpgsql as $$
begin
  perform public.create_thread_item(public.t21_c(p_hilo), 'MENSAJE', repeat('ab', 48), repeat('1a', 12),
    public.t21_claves(public.t21_org(1), public.t21_org(2)));
  return true;
exception when others then
  return false;
end;
$$;
create function public.t21_estado(p_hilo text) returns text language sql as $$
  select public.thread_write_state(public.t21_c(p_hilo));
$$;

-- -----------------------------------------------------------------------------
-- 1 · Privilegios
-- -----------------------------------------------------------------------------
do $$
begin
  assert not has_function_privilege('anon', 'public.thread_write_state(uuid)', 'EXECUTE'), 'anon ejecuta thread_write_state';
  assert has_function_privilege('authenticated', 'public.thread_write_state(uuid)', 'EXECUTE'),
    'authenticated no ejecuta thread_write_state';
  assert (select prosecdef from pg_proc where oid = 'public.thread_write_state(uuid)'::regprocedure),
    'thread_write_state debe ser security definer';
  assert exists (select 1 from pg_proc where oid = 'public.thread_write_state(uuid)'::regprocedure
                  and proconfig::text like '%search_path%'), 'thread_write_state fija search_path (T-21)';
  assert not has_function_privilege('anon', 'public.thread_write_states(uuid[])', 'EXECUTE'), 'anon ejecuta thread_write_states';
  assert has_function_privilege('authenticated', 'public.thread_write_states(uuid[])', 'EXECUTE'),
    'authenticated no ejecuta thread_write_states';
  raise notice 'OK · privilegios: thread_write_state(s) sin anon, definer con search_path';
end
$$;

-- -----------------------------------------------------------------------------
-- 2 · Mercado, Norte y Sur entre A y B: se escribe en los tres
-- -----------------------------------------------------------------------------
select public.t21_como(1);
select set_config('t21.m', public.open_thread(public.t21_org(2), repeat('ab', 48), repeat('1a', 12),
  public.t21_claves(public.t21_org(1), public.t21_org(2)))::text, false);
select set_config('t21.n', public.open_circle_thread(public.t21_c('norte'), public.t21_org(2), repeat('ab', 48),
  repeat('1a', 12), public.t21_claves(public.t21_org(1), public.t21_org(2)))::text, false);
select set_config('t21.s', public.open_circle_thread(public.t21_c('sur'), public.t21_org(2), repeat('ab', 48),
  repeat('1a', 12), public.t21_claves(public.t21_org(1), public.t21_org(2)))::text, false);
do $$ begin
  assert public.t21_estado('m') = 'ESCRIBE', format('mercado: %s', public.t21_estado('m'));
  assert public.t21_estado('n') = 'ESCRIBE', format('Norte: %s', public.t21_estado('n'));
  assert public.t21_estado('s') = 'ESCRIBE', format('Sur: %s', public.t21_estado('s'));
  assert public.t21_escribe('n'), 'con ESCRIBE, create_thread_item pasa en Norte';
  raise notice 'OK · ESCRIBE en mercado y en los dos círculos, y la base deja escribir';
end $$;
reset role;

-- Quien no es del par no obtiene nada, ni sabe si el hilo existe.
select public.t21_como(3);
do $$ begin
  assert public.t21_estado('n') is null, 'C es de Norte pero no del par: null';
  assert public.t21_estado('m') is null, 'C no es del par, tampoco en mercado: null';
  assert public.thread_write_state('21ffffff-0000-4000-8000-000000000000') is null, 'un hilo que no existe: null';
  raise notice 'OK · fuera del par, null (igual que un hilo que no existe)';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 3 · Suspensión por impago: la mía y la de la otra (D-3 fila 3)
-- -----------------------------------------------------------------------------
update public.circle_members set suspended_since = now()
 where circle_id = public.t21_c('norte') and org_id = public.t21_org(2);
select public.t21_como(2);
do $$ begin
  assert public.t21_estado('n') = 'EMPRESA_SUSPENDIDA', format('B suspendida en Norte: %s', public.t21_estado('n'));
  assert public.t21_estado('s') = 'ESCRIBE', 'la suspensión en Norte no toca Sur';
end $$;
reset role;
select public.t21_como(1);
do $$ begin
  assert public.t21_estado('n') = 'OTRA_SUSPENDIDA', format('A, con B suspendida: %s', public.t21_estado('n'));
  assert not public.t21_escribe('n'), 'y la base no deja escribir';
  raise notice 'OK · EMPRESA_SUSPENDIDA para la suspendida, OTRA_SUSPENDIDA para la otra';
end $$;
reset role;
update public.circle_members set suspended_since = null
 where circle_id = public.t21_c('norte') and org_id = public.t21_org(2);

-- -----------------------------------------------------------------------------
-- 4 · Círculo SUSPENDIDO (D-3 fila 4)
-- -----------------------------------------------------------------------------
update public.circles set status = 'SUSPENDIDO' where id = public.t21_c('sur');
select public.t21_como(1);
do $$ begin
  assert public.t21_estado('s') = 'CIRCULO_SUSPENDIDO', format('Sur suspendido: %s', public.t21_estado('s'));
  assert not public.t21_escribe('s'), 'y la base no deja escribir';
  assert public.t21_estado('n') = 'ESCRIBE', 'Norte sigue escribiéndose';
  raise notice 'OK · CIRCULO_SUSPENDIDO';
end $$;
reset role;
update public.circles set status = 'ACTIVO' where id = public.t21_c('sur');

-- -----------------------------------------------------------------------------
-- 5 · La otra sale (D-3 fila 2, Q-2; circle-thread-access#4)
-- -----------------------------------------------------------------------------
select public.t21_como(2);
select public.leave_circle(public.t21_c('norte'));
do $$ begin
  assert public.t21_estado('n') is null, 'B salió de Norte: ni lo lee ni sabe su estado';
  assert public.t21_estado('m') = 'ESCRIBE', 'el mercado no cambia';
end $$;
reset role;
select public.t21_como(1);
do $$ begin
  assert public.t21_estado('n') = 'SALIDA', format('A, con B fuera de Norte: %s', public.t21_estado('n'));
  assert not public.t21_escribe('n'), 'y la base no deja escribir';
  raise notice 'OK · SALIDA para la que se queda; null para la que sale';
end $$;
reset role;

-- En lote (`0094`): la misma respuesta, solo para los hilos que leo, y con tope.
select public.t21_como(1);
do $$ begin
  assert (select state from public.thread_write_states(array[public.t21_c('n'), public.t21_c('m')])
           where thread_id = public.t21_c('n')) = 'SALIDA', 'en lote, Norte da SALIDA';
  assert (select state from public.thread_write_states(array[public.t21_c('n'), public.t21_c('m')])
           where thread_id = public.t21_c('m')) = 'ESCRIBE', 'en lote, el mercado da ESCRIBE';
  assert (select count(*) from public.thread_write_states(null)) = 0, 'sin ids, sin filas';
end $$;
reset role;
select public.t21_como(2);
do $$ begin
  assert (select count(*) from public.thread_write_states(array[public.t21_c('n'), public.t21_c('m')])) = 1,
    'en lote, B (fuera de Norte) solo obtiene el mercado';
end $$;
do $$
declare ok boolean := false;
begin
  begin
    perform public.thread_write_states(array(select gen_random_uuid() from generate_series(1, 101)));
  exception when others then ok := true;
  end;
  assert ok, 'más de 100 ids debe fallar';
  raise notice 'OK · thread_write_states: mismo estado, solo lo que leo, tope de 100';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 6 · Círculo DISUELTO (D-3 fila 5, Q-3)
-- -----------------------------------------------------------------------------
select app.circle_dissolve(public.t21_c('sur'));
select public.t21_como(1);
do $$ begin
  assert public.t21_estado('s') = 'CIRCULO_DISUELTO', format('Sur disuelto: %s', public.t21_estado('s'));
  assert not public.t21_escribe('s'), 'y la base no deja escribir';
end $$;
reset role;
select public.t21_como(2);
do $$ begin
  assert public.t21_estado('s') = 'CIRCULO_DISUELTO', format('B, Sur disuelto: %s', public.t21_estado('s'));
  raise notice 'OK · CIRCULO_DISUELTO para los dos miembros';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 7 · Mercado sin permiso (0086 decisión 3)
-- -----------------------------------------------------------------------------
update public.organizations set org_kind = 'OTRA', market_access = false where id = public.t21_org(2);
select public.t21_como(1);
do $$ begin
  assert public.t21_estado('m') = 'SIN_MERCADO', format('B sin permiso de mercado: %s', public.t21_estado('m'));
  assert not public.t21_escribe('m'), 'y la base no deja escribir';
  raise notice 'OK · SIN_MERCADO';
end $$;
reset role;

rollback;

do $$ begin raise notice 'OK · 21_estado_de_escritura_del_hilo: todo en verde'; end $$;
