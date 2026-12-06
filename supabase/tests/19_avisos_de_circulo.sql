-- =============================================================================
-- 19 · Avisos de círculo (`0091`, `circle-notifications`)
-- =============================================================================
-- `add-trade-circles` tarea 7.1. Los siete escenarios de `circle-notifications`: rechazo, voto sin sentido,
-- resultado al cerrar, admisión aprobada, constitución parcial y total, disolución, y quién ve los avisos.
-- Además: una votación retirada no avisa, y la tabla no se escribe desde la API.
--
-- Se prueba como un miembro de verdad (rol `authenticated`, RLS encendida). Fixture propia (prefijo `19a`
-- organizaciones, `19b` personas) dentro de una transacción que se deshace; como todo ocurre en ella, `now()`
-- es el mismo en todo el fichero.
--
--   A Alpha (ADMIN aA, EDITOR eA) · B Beta (aB) · C Gamma (aC) · D Delta (aD) · E Épsilon (aE) · op
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

-- -----------------------------------------------------------------------------
-- 0 · Catálogo: solo lectura con política, sin anon, sin Realtime, internas cerradas, sin el sentido del voto
-- -----------------------------------------------------------------------------
do $$
declare f text;
begin
  assert (select relrowsecurity from pg_class where oid = 'public.circle_events'::regclass), 'RLS encendida';
  assert (select count(*) from pg_policies where schemaname = 'public' and tablename = 'circle_events') = 1,
    'una sola política';
  assert (select cmd from pg_policies where schemaname = 'public' and tablename = 'circle_events') = 'SELECT',
    'la única política es de lectura';
  assert not has_table_privilege('anon', 'public.circle_events', 'SELECT'), 'anon no lee avisos';
  assert has_table_privilege('authenticated', 'public.circle_events', 'SELECT'), 'authenticated lee (con la política)';
  assert not has_table_privilege('authenticated', 'public.circle_events', 'INSERT'), 'authenticated no inserta';
  assert not has_table_privilege('authenticated', 'public.circle_events', 'UPDATE'), 'authenticated no actualiza';
  assert not has_table_privilege('authenticated', 'public.circle_events', 'DELETE'), 'authenticated no borra';
  assert not exists (select 1 from pg_publication_tables where schemaname = 'public' and tablename = 'circle_events'),
    'circle_events no está en ninguna publicación de Realtime';
  assert not exists (select 1 from information_schema.columns
                      where table_schema = 'public' and table_name = 'circle_events'
                        and (column_name ilike '%vote%' or column_name ilike '%sentido%')),
    'ninguna columna guarda el sentido de un voto';
  foreach f in array array[
    'app.circle_event_audience(uuid,boolean,boolean,uuid)',
    'app.circle_event_add(uuid,text,uuid,uuid,text,uuid,text,uuid[])',
    'app.circle_event_total_if_complete(uuid)', 'app.circle_event_on_vote()',
    'app.circle_event_on_motion_close()', 'app.circle_event_on_status()', 'app.circle_event_on_founder_accept()'] loop
    assert not has_function_privilege('anon', f, 'EXECUTE'), format('anon ejecuta %s', f);
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), format('authenticated ejecuta %s', f);
  end loop;
  assert not has_function_privilege('anon', 'public.decline_circle(uuid)', 'EXECUTE'), 'anon no rechaza';
  assert has_function_privilege('authenticated', 'public.decline_circle(uuid)', 'EXECUTE'), 'decline_circle conserva su grant';
  raise notice 'OK · catálogo de circle_events: solo SELECT con política, sin anon, sin Realtime, sin sentido del voto';
end
$$;

begin;

do $$
declare
  orgs uuid[] := array[
    '19a00000-0000-4000-8000-000000000001', '19a00000-0000-4000-8000-000000000002',
    '19a00000-0000-4000-8000-000000000003', '19a00000-0000-4000-8000-000000000004',
    '19a00000-0000-4000-8000-000000000005']::uuid[];
  nombres text[] := array['Diecinueve Alpha', 'Diecinueve Beta', 'Diecinueve Gamma', 'Diecinueve Delta',
                          'Diecinueve Epsilon'];
  -- (persona, organización) en el orden de alta: la primera de cada empresa es ADMIN (0001).
  gente text[][] := array[
    ['19b00000-0000-4000-8000-000000000001', '1'], ['19b00000-0000-4000-8000-000000000002', '1'],
    ['19b00000-0000-4000-8000-000000000003', '2'], ['19b00000-0000-4000-8000-000000000004', '3'],
    ['19b00000-0000-4000-8000-000000000005', '4'], ['19b00000-0000-4000-8000-000000000006', '5']];
  i int;
begin
  for i in 1 .. 5 loop
    insert into public.organizations (id, name, country, continent, status)
    values (orgs[i], nombres[i], 'ES', 'EU', 'APPROVED');
  end loop;
  for i in 1 .. 6 loop
    insert into auth.users (id, email) values (gente[i][1]::uuid, format('p%s@diecinueve.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (gente[i][1]::uuid, orgs[gente[i][2]::int], format('p%s@diecinueve.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '19b00000-%';

  insert into auth.users (id, email) values ('19b00000-0000-4000-8000-0000000000ff', 'op@diecinueve.test');
  insert into public.platform_operators (id, full_name) values ('19b00000-0000-4000-8000-0000000000ff', 'Operador Diecinueve');

  assert (select role from public.members where id = '19b00000-0000-4000-8000-000000000001') = 'ADMIN', 'aA es ADMIN';
  assert (select role from public.members where id = '19b00000-0000-4000-8000-000000000002') = 'EDITOR', 'eA es EDITOR';
end
$$;

create function public.t19_como(p_member uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_member::text, true);
  execute 'set local role authenticated';
end;
$$;

create function public.t19_falla(p_sql text, p_que text) returns void language plpgsql as $$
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

create function public.t19_c(p_clave text) returns uuid language sql as $$
  select current_setting('t19.' || p_clave)::uuid;
$$;

-- Cuántos avisos de un tipo hay en un círculo, sin RLS (como `postgres`) o con ella (como quien llama).
create function public.t19_n(p_circulo uuid, p_kind text) returns int language sql as $$
  select count(*)::int from public.circle_events where circle_id = p_circulo and kind = p_kind;
$$;

-- -----------------------------------------------------------------------------
-- 1 · Rechazo (circle-notifications: rechazo)
-- -----------------------------------------------------------------------------
-- Uno: A crea con B, C y D propuestas. D rechaza: avisa a A (la única ACTIVA), no a B ni a C, propuestas.
select public.t19_como('19b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t19.uno', public.create_circle('Uno', array[
  '19a00000-0000-4000-8000-000000000002', '19a00000-0000-4000-8000-000000000003',
  '19a00000-0000-4000-8000-000000000004']::uuid[])::text, false);
reset role;

select public.t19_como('19b00000-0000-4000-8000-000000000005');  -- aD
select public.decline_circle(public.t19_c('uno'));
select public.t19_falla($q$select public.decline_circle(public.t19_c('uno'))$q$,
                        'no se rechaza dos veces (la RPC sigue igual que en la 0084)');
reset role;

do $$
declare r record;
begin
  assert public.t19_n(public.t19_c('uno'), 'RECHAZO') = 1, 'un aviso de rechazo';
  select * into r from public.circle_events where circle_id = public.t19_c('uno') and kind = 'RECHAZO';
  assert r.org_id = '19a00000-0000-4000-8000-000000000004' and r.org_name = 'Diecinueve Delta', 'habla de D, con su nombre';
  assert r.circle_name = 'Uno', 'con el nombre del círculo';
  assert r.audience = array['19a00000-0000-4000-8000-000000000001']::uuid[], 'solo para A';
  assert not exists (select 1 from public.circle_members
                      where circle_id = public.t19_c('uno') and org_id = '19a00000-0000-4000-8000-000000000004'),
    'D sigue fuera: el rechazo borra su fila como antes';
end
$$;

select public.t19_como('19b00000-0000-4000-8000-000000000001');  -- aA
do $$
begin
  assert public.t19_n(public.t19_c('uno'), 'RECHAZO') = 1, 'el ADMIN de A lee el rechazo';
  raise notice 'OK · rechazo: D rechaza y el ADMIN de A lo lee, con el nombre de D';
end
$$;
reset role;
select public.t19_como('19b00000-0000-4000-8000-000000000002');  -- eA
do $$
begin
  assert (select count(*) from public.circle_events) = 0, 'un EDITOR no lee avisos';
  raise notice 'OK · quién ve: un EDITOR de una empresa del círculo no lee nada';
end
$$;
reset role;
select public.t19_como('19b00000-0000-4000-8000-000000000003');  -- aB, propuesta
do $$
begin
  assert (select count(*) from public.circle_events) = 0, 'B, aún propuesta, no lee el rechazo';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 2 · Constitución parcial y después total (circle-notifications: constitución)
-- -----------------------------------------------------------------------------
select public.t19_como('19b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t19_c('uno'), '19a00000-0000-4000-8000-000000000001', current_date, null);
select public.confirm_circle_payment(public.t19_c('uno'), '19a00000-0000-4000-8000-000000000002', current_date, null);
reset role;
select public.t19_como('19b00000-0000-4000-8000-000000000003');  -- aB
select public.accept_circle(public.t19_c('uno'));
reset role;

do $$
declare r record;
begin
  assert (select status from public.circles where id = public.t19_c('uno')) = 'ACTIVO', 'Uno ACTIVO';
  assert public.t19_n(public.t19_c('uno'), 'CONSTITUIDO_PARCIAL') = 1, 'C sigue propuesta: constitución PARCIAL';
  assert public.t19_n(public.t19_c('uno'), 'CONSTITUIDO_TOTAL') = 0, 'aún no TOTAL';
  select * into r from public.circle_events where circle_id = public.t19_c('uno') and kind = 'CONSTITUIDO_PARCIAL';
  assert r.audience @> array['19a00000-0000-4000-8000-000000000001', '19a00000-0000-4000-8000-000000000002',
                             '19a00000-0000-4000-8000-000000000003']::uuid[]
     and cardinality(r.audience) = 3, 'A, B y C (la fundadora pendiente también se entera)';
end
$$;
select public.t19_como('19b00000-0000-4000-8000-000000000004');  -- aC, propuesta
do $$
begin
  assert public.t19_n(public.t19_c('uno'), 'CONSTITUIDO_PARCIAL') = 1, 'C, propuesta, lee la constitución parcial';
  assert public.t19_n(public.t19_c('uno'), 'RECHAZO') = 0, 'pero no el rechazo anterior';
end
$$;
select public.accept_circle(public.t19_c('uno'));
reset role;
select public.t19_como('19b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t19_c('uno'), '19a00000-0000-4000-8000-000000000003', current_date, null);
reset role;

do $$
begin
  assert public.t19_n(public.t19_c('uno'), 'CONSTITUIDO_TOTAL') = 1, 'C acepta: constitución TOTAL, una vez';
  assert public.t19_n(public.t19_c('uno'), 'CONSTITUIDO_PARCIAL') = 1, 'el PARCIAL sigue siendo uno';
  raise notice 'OK · constitución: PARCIAL al activarse con C pendiente, TOTAL cuando C acepta';
end
$$;

-- Dos: A con B; al activarse no queda nadie pendiente, así que TOTAL directo y sin PARCIAL.
select public.t19_como('19b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t19.dos', public.create_circle('Dos', array['19a00000-0000-4000-8000-000000000002']::uuid[])::text, false);
reset role;
select public.t19_como('19b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t19_c('dos'), '19a00000-0000-4000-8000-000000000001', current_date, null);
select public.confirm_circle_payment(public.t19_c('dos'), '19a00000-0000-4000-8000-000000000002', current_date, null);
reset role;
select public.t19_como('19b00000-0000-4000-8000-000000000003');  -- aB
select public.accept_circle(public.t19_c('dos'));
reset role;
do $$
begin
  assert (select status from public.circles where id = public.t19_c('dos')) = 'ACTIVO', 'Dos ACTIVO';
  assert public.t19_n(public.t19_c('dos'), 'CONSTITUIDO_TOTAL') = 1, 'Dos: TOTAL directo';
  assert public.t19_n(public.t19_c('dos'), 'CONSTITUIDO_PARCIAL') = 0, 'Dos: sin PARCIAL';
  raise notice 'OK · constitución: sin fundadoras pendientes, TOTAL directo';
end
$$;

-- Tres: A con B y C; se activa con C pendiente y C rechaza: RECHAZO y TOTAL.
select public.t19_como('19b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t19.tres', public.create_circle('Tres', array[
  '19a00000-0000-4000-8000-000000000002', '19a00000-0000-4000-8000-000000000003']::uuid[])::text, false);
reset role;
select public.t19_como('19b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t19_c('tres'), '19a00000-0000-4000-8000-000000000001', current_date, null);
select public.confirm_circle_payment(public.t19_c('tres'), '19a00000-0000-4000-8000-000000000002', current_date, null);
reset role;
select public.t19_como('19b00000-0000-4000-8000-000000000003');  -- aB
select public.accept_circle(public.t19_c('tres'));
reset role;
select public.t19_como('19b00000-0000-4000-8000-000000000004');  -- aC
select public.decline_circle(public.t19_c('tres'));
reset role;
do $$
begin
  assert public.t19_n(public.t19_c('tres'), 'CONSTITUIDO_PARCIAL') = 1, 'Tres: PARCIAL al activarse';
  assert public.t19_n(public.t19_c('tres'), 'RECHAZO') = 1, 'Tres: el rechazo de C';
  assert public.t19_n(public.t19_c('tres'), 'CONSTITUIDO_TOTAL') = 1, 'Tres: el rechazo de la última pendiente cierra en TOTAL';
  assert (select audience from public.circle_events where circle_id = public.t19_c('tres') and kind = 'RECHAZO')
       @> array['19a00000-0000-4000-8000-000000000001', '19a00000-0000-4000-8000-000000000002']::uuid[],
    'con el círculo activo, el rechazo llega a A y a B';
  raise notice 'OK · constitución: el rechazo de la última fundadora pendiente también cierra en TOTAL';
end
$$;

-- -----------------------------------------------------------------------------
-- 3 · Votos sin sentido, cierre con resultado y admisión aprobada
-- -----------------------------------------------------------------------------
-- Uno (A, B, C ACTIVA): A propone a E; votan SI las tres.
select public.t19_como('19b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t19.adm_e', public.propose_admission(public.t19_c('uno'),
                  '19a00000-0000-4000-8000-000000000005')::text, false);
select public.cast_admission_vote(public.t19_c('adm_e'), 'SI');
reset role;
select public.t19_como('19b00000-0000-4000-8000-000000000003');  -- aB
select public.cast_admission_vote(public.t19_c('adm_e'), 'SI');
reset role;

do $$
declare r record;
begin
  assert (select count(*) from public.circle_events where motion_id = public.t19_c('adm_e') and kind = 'VOTO') = 2,
    'un aviso por voto';
  for r in select * from public.circle_events where motion_id = public.t19_c('adm_e') and kind = 'VOTO' loop
    assert r.org_id = '19a00000-0000-4000-8000-000000000005' and r.motion_kind = 'ADMISION', 'voto sobre la admisión de E';
    assert r.actor_org_name in ('Diecinueve Alpha', 'Diecinueve Beta'), 'dice quién ha votado';
    assert r.result is null, 'un voto no lleva resultado';
    assert to_jsonb(r)::text !~ '"(SI|NO)"', 'el aviso no lleva el sentido del voto';
    assert not ('19a00000-0000-4000-8000-000000000005' = any(r.audience)), 'E no ve los votos sobre su admisión';
    assert cardinality(r.audience) = 3, 'A, B y C ven cada voto';
  end loop;
end
$$;
select public.t19_como('19b00000-0000-4000-8000-000000000004');  -- aC
do $$
begin
  assert (select count(*) from public.circle_events where kind = 'VOTO') = 2, 'C, que no ha votado, ve los dos votos';
  raise notice 'OK · voto: cada voto avisa a las ACTIVA, «X ha votado», sin el sentido';
end
$$;
select public.cast_admission_vote(public.t19_c('adm_e'), 'SI');
reset role;

do $$
declare r record;
begin
  assert (select status from public.circle_admissions where id = public.t19_c('adm_e')) = 'APROBADA', 'E admitida';
  select * into r from public.circle_events where motion_id = public.t19_c('adm_e') and kind = 'VOTACION_CERRADA';
  assert r.result = 'APROBADA', 'el cierre lleva el resultado';
  assert not ('19a00000-0000-4000-8000-000000000005' = any(r.audience)), 'el cierre de la votación es para las votantes';
  select * into r from public.circle_events where circle_id = public.t19_c('uno') and kind = 'ADMITIDA';
  assert r.org_id = '19a00000-0000-4000-8000-000000000005', 'ADMITIDA habla de E';
  assert r.audience @> array['19a00000-0000-4000-8000-000000000001', '19a00000-0000-4000-8000-000000000002',
                             '19a00000-0000-4000-8000-000000000003', '19a00000-0000-4000-8000-000000000005']::uuid[],
    'la admisión aprobada la leen las socias y la admitida';
end
$$;
select public.t19_como('19b00000-0000-4000-8000-000000000006');  -- aE
do $$
begin
  assert (select count(*) from public.circle_events where kind = 'ADMITIDA') = 1, 'E lee su admisión';
  assert (select count(*) from public.circle_events where kind in ('VOTO', 'VOTACION_CERRADA', 'RECHAZO',
                                                                   'CONSTITUIDO_PARCIAL', 'CONSTITUIDO_TOTAL')) = 0,
    'E no lee nada anterior a su entrada ni la votación sobre ella';
  raise notice 'OK · admisión aprobada: VOTACION_CERRADA APROBADA para las votantes y ADMITIDA también para E';
end
$$;
reset role;
select public.t19_como('19b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t19_c('uno'), '19a00000-0000-4000-8000-000000000005', current_date, null);
reset role;

-- Un NO rechaza: A propone a D; A vota SI y B vota NO.
select public.t19_como('19b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t19.adm_d', public.propose_admission(public.t19_c('uno'),
                  '19a00000-0000-4000-8000-000000000004')::text, false);
select public.cast_admission_vote(public.t19_c('adm_d'), 'SI');
reset role;
select public.t19_como('19b00000-0000-4000-8000-000000000003');  -- aB
select public.cast_admission_vote(public.t19_c('adm_d'), 'NO');
reset role;
do $$
begin
  assert (select status from public.circle_admissions where id = public.t19_c('adm_d')) = 'RECHAZADA', 'D rechazada';
  assert (select result from public.circle_events
           where motion_id = public.t19_c('adm_d') and kind = 'VOTACION_CERRADA') = 'RECHAZADA', 'cierre RECHAZADA';
  assert (select count(*) from public.circle_events
           where circle_id = public.t19_c('uno') and kind = 'ADMITIDA' and org_id = '19a00000-0000-4000-8000-000000000004') = 0,
    'sin ADMITIDA para D';
  assert (select count(*) from public.circle_events where motion_id = public.t19_c('adm_d') and kind = 'VOTO') = 2,
    'los dos votos avisan, el NO igual que el SI';
end
$$;
select public.t19_como('19b00000-0000-4000-8000-000000000005');  -- aD
do $$
begin
  assert (select count(*) from public.circle_events where circle_id = public.t19_c('uno')) = 0,
    'D, ni socia ni admitida, no lee nada de Uno';
  raise notice 'OK · resultado: un NO cierra la votación RECHAZADA, sin aviso de entrada y sin decir quién votó NO';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 4 · Expulsión: votos y cierre, sin la afectada
-- -----------------------------------------------------------------------------
select public.t19_como('19b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t19.exp_e', public.propose_expulsion(public.t19_c('uno'),
                  '19a00000-0000-4000-8000-000000000005')::text, false);
select public.cast_expulsion_vote(public.t19_c('exp_e'), 'SI');
reset role;
select public.t19_como('19b00000-0000-4000-8000-000000000003');  -- aB
select public.cast_expulsion_vote(public.t19_c('exp_e'), 'SI');
reset role;
select public.t19_como('19b00000-0000-4000-8000-000000000004');  -- aC
select public.cast_expulsion_vote(public.t19_c('exp_e'), 'SI');
reset role;
do $$
declare r record;
begin
  assert (select status from public.circle_expulsions where id = public.t19_c('exp_e')) = 'APROBADA', 'E expulsada';
  assert (select count(*) from public.circle_events where motion_id = public.t19_c('exp_e') and kind = 'VOTO') = 3,
    'tres votos, tres avisos';
  select * into r from public.circle_events where motion_id = public.t19_c('exp_e') and kind = 'VOTACION_CERRADA';
  assert r.result = 'APROBADA' and r.motion_kind = 'EXPULSION', 'cierre de la expulsión, APROBADA';
  assert not exists (select 1 from public.circle_events
                      where motion_id = public.t19_c('exp_e')
                        and '19a00000-0000-4000-8000-000000000005' = any(audience)),
    'la afectada no lee la votación sobre ella';
  raise notice 'OK · expulsión: votos y cierre avisan a las demás, nunca a la afectada';
end
$$;

-- -----------------------------------------------------------------------------
-- 5 · Una votación retirada no avisa del cierre
-- -----------------------------------------------------------------------------
select public.t19_como('19b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t19.adm_ret', public.propose_admission(public.t19_c('tres'),
                  '19a00000-0000-4000-8000-000000000004')::text, false);
select public.withdraw_admission(public.t19_c('adm_ret'));
reset role;
do $$
begin
  assert (select status from public.circle_admissions where id = public.t19_c('adm_ret')) = 'RETIRADA', 'retirada';
  assert (select count(*) from public.circle_events where motion_id = public.t19_c('adm_ret')) = 0,
    'una votación retirada no deja aviso';
  raise notice 'OK · una votación RETIRADA no es un resultado y no avisa';
end
$$;

-- -----------------------------------------------------------------------------
-- 6 · Disolución (circle-notifications: disolución)
-- -----------------------------------------------------------------------------
-- Dos (A y B): B sale y deja una sola ACTIVA; el círculo se disuelve y avisa también a B, que lo provoca.
select public.t19_como('19b00000-0000-4000-8000-000000000003');  -- aB
select public.leave_circle(public.t19_c('dos'));
reset role;
do $$
declare r record;
begin
  assert (select status from public.circles where id = public.t19_c('dos')) = 'DISUELTO', 'Dos DISUELTO';
  assert public.t19_n(public.t19_c('dos'), 'DISUELTO') = 1, 'un aviso de disolución';
  select * into r from public.circle_events where circle_id = public.t19_c('dos') and kind = 'DISUELTO';
  assert r.audience @> array['19a00000-0000-4000-8000-000000000001', '19a00000-0000-4000-8000-000000000002']::uuid[],
    'la disolución la leen A y B';
end
$$;
select public.t19_como('19b00000-0000-4000-8000-000000000003');  -- aB
do $$
begin
  assert (select count(*) from public.circle_events where circle_id = public.t19_c('dos') and kind = 'DISUELTO') = 1,
    'B, ya fuera, lee la disolución';
  raise notice 'OK · disolución: el aviso llega a las que estaban, también a la que sale y la provoca';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 7 · La tabla no se escribe desde la API
-- -----------------------------------------------------------------------------
select public.t19_como('19b00000-0000-4000-8000-000000000001');  -- aA
select public.t19_falla($q$insert into public.circle_events (circle_id, circle_name, kind, audience)
                           values (public.t19_c('uno'), 'x', 'CONSTITUIDO_TOTAL',
                                   array['19a00000-0000-4000-8000-000000000001']::uuid[])$q$,
                        'un ADMIN no inserta avisos');
select public.t19_falla($q$update public.circle_events set circle_name = 'x'$q$, 'un ADMIN no edita avisos');
select public.t19_falla($q$delete from public.circle_events$q$, 'un ADMIN no borra avisos');
select public.t19_falla($q$select app.circle_event_add(public.t19_c('uno'), 'CONSTITUIDO_TOTAL', null, null, null,
                           null, null, array['19a00000-0000-4000-8000-000000000001']::uuid[])$q$,
                        'un ADMIN no llama a la función interna');
reset role;
select public.t19_como('19b00000-0000-4000-8000-0000000000ff');  -- op
do $$
begin
  assert (select count(*) from public.circle_events) = 0, 'el operador no es ADMIN de ninguna empresa: no lee avisos';
  raise notice 'OK · quién ve: el operador de plataforma tampoco lee avisos de círculo';
end
$$;
reset role;

rollback;
