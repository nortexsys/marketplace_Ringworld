-- =============================================================================
-- 15 · Círculos de comercio: formación, admisión, salida, suscripción y permisos (`0084`)
-- =============================================================================
-- `add-trade-circles` tarea 1.2. Escenarios de `trade-circles` que prueba la base en la 0084:
-- circle-lifecycle #1-#4, circle-formation #1-#3, circle-admission #1-#5, circle-exit #1-#3 (sin la
-- rotación de la clave ni el borrado de precios, que llegan con la 0088), circle-subscription #1-#2,
-- market-access #1 y #4, circle-inventory-scope #5, y las funciones del embudo (`partner_org_ids`,
-- `partner_circle_scopes`, `market_visible_org_ids`, `circle_access`) sobre las que la 0085 monta la
-- visibilidad. Lo que ve cada empresa del inventario y del Directorio se prueba con la 0085.
--
-- Se prueba como un miembro de verdad (rol `authenticated`, RLS encendida), no como `postgres`.
-- Fixture propia (prefijo `15a` organizaciones, `15b` personas) dentro de una transacción que se
-- deshace. Los identificadores de los círculos se guardan en `t15.*` con `set_config`.
--
--   A Alpha (ADMIN aA, EDITOR eA) · B Beta (ADMIN aB, EDITOR eB) · C Gamma · D Delta
--   E Épsilon (sin permiso de mercado) · X Xi · op, Operador de Plataforma
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

-- -----------------------------------------------------------------------------
-- 0 · Las empresas heredadas son distribuidoras con permiso de mercado (market-access#1)
-- -----------------------------------------------------------------------------
-- Antes de crear la fixture: lo que hay en la base lo dejaron las migraciones y los ficheros anteriores.
do $$
declare n int; total int;
begin
  select count(*) into total from public.organizations;
  assert total > 0, 'el ancla: tiene que haber organizaciones heredadas que revisar';
  select count(*) into n from public.organizations where org_kind <> 'DISTRIBUIDOR' or not market_access;
  assert n = 0, format('%s organizaciones heredadas no son DISTRIBUIDOR con permiso de mercado', n);
  select count(*) into n from public.organizations where market_inventory_hidden;
  assert n = 0, format('%s organizaciones heredadas nacen ocultas al mercado', n);
  raise notice 'OK · market-access#1: las % organizaciones heredadas, DISTRIBUIDOR con mercado', total;
end
$$;

begin;

do $$
declare
  orgs uuid[] := array[
    '15a00000-0000-4000-8000-000000000001', '15a00000-0000-4000-8000-000000000002',
    '15a00000-0000-4000-8000-000000000003', '15a00000-0000-4000-8000-000000000004',
    '15a00000-0000-4000-8000-000000000005', '15a00000-0000-4000-8000-000000000006']::uuid[];
  nombres text[] := array['Quince Alpha', 'Quince Beta', 'Quince Gamma', 'Quince Delta', 'Quince Epsilon', 'Quince Xi'];
  -- (persona, organización) en el orden de alta: la primera de cada empresa es ADMIN (0001).
  gente text[][] := array[
    ['15b00000-0000-4000-8000-000000000001', '1'], ['15b00000-0000-4000-8000-000000000002', '1'],
    ['15b00000-0000-4000-8000-000000000003', '2'], ['15b00000-0000-4000-8000-000000000004', '2'],
    ['15b00000-0000-4000-8000-000000000005', '3'], ['15b00000-0000-4000-8000-000000000006', '4'],
    ['15b00000-0000-4000-8000-000000000007', '5'], ['15b00000-0000-4000-8000-000000000008', '6']];
  i int;
begin
  for i in 1 .. 6 loop
    insert into public.organizations (id, name, country, continent, status)
    values (orgs[i], nombres[i], 'ES', 'EU', 'APPROVED');
  end loop;
  for i in 1 .. 8 loop
    insert into auth.users (id, email) values (gente[i][1]::uuid, format('p%s@quince.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (gente[i][1]::uuid, orgs[gente[i][2]::int], format('p%s@quince.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '15b00000-%';

  insert into auth.users (id, email) values ('15b00000-0000-4000-8000-0000000000ff', 'op@quince.test');
  insert into public.platform_operators (id, full_name) values ('15b00000-0000-4000-8000-0000000000ff', 'Operador Quince');

  assert (select role from public.members where id = '15b00000-0000-4000-8000-000000000001') = 'ADMIN', 'aA es ADMIN';
  assert (select role from public.members where id = '15b00000-0000-4000-8000-000000000002') = 'EDITOR', 'eA es EDITOR';
  assert (select role from public.members where id = '15b00000-0000-4000-8000-000000000004') = 'EDITOR', 'eB es EDITOR';
end
$$;

-- Actúa como la persona indicada, con RLS. Se vuelve a `postgres` con `reset role`.
create function public.t15_como(p_member uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_member::text, true);
  execute 'set local role authenticated';
end;
$$;

-- La sentencia tiene que fallar; si pasa, el test falla con `p_que`.
create function public.t15_falla(p_sql text, p_que text) returns void language plpgsql as $$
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

-- Atajos de lectura como `postgres` (sin RLS) para comprobar el estado.
create function public.t15_c(p_clave text) returns uuid language sql as $$
  select current_setting('t15.' || p_clave)::uuid;
$$;
create function public.t15_estado(p_circulo uuid) returns text language sql as $$
  select status from public.circles where id = p_circulo;
$$;
create function public.t15_miembro(p_circulo uuid, p_org uuid) returns text language sql as $$
  select status from public.circle_members where circle_id = p_circulo and org_id = p_org;
$$;

-- -----------------------------------------------------------------------------
-- 1 · Privilegios: anon no ejecuta nada; authenticated no escribe en las tablas (security-definer-hygiene#2)
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
  f text;
begin
  foreach f in array array[
    'public.create_circle(text,uuid[])', 'public.accept_circle(uuid)', 'public.decline_circle(uuid)',
    'public.withdraw_circle(uuid)', 'public.propose_admission(uuid,uuid)',
    'public.cast_admission_vote(uuid,text)', 'public.withdraw_admission(uuid)', 'public.leave_circle(uuid)',
    'public.propose_expulsion(uuid,uuid)', 'public.cast_expulsion_vote(uuid,text)',
    'public.withdraw_expulsion(uuid)', 'public.set_circle_inventory_scope(uuid,text)',
    'public.set_market_inventory_hidden(boolean)', 'public.set_org_market_access(uuid,boolean,text)',
    'public.confirm_circle_payment(uuid,uuid,date,text)'] loop
    assert not has_function_privilege('anon', f, 'EXECUTE'), format('anon ejecuta %s', f);
    assert has_function_privilege('authenticated', f, 'EXECUTE'), format('authenticated no ejecuta %s', f);
  end loop;
  assert not has_function_privilege('authenticated', 'app.circle_evaluate_expirations()', 'EXECUTE'),
    'authenticated no debe poder lanzar el vencimiento de suscripciones';

  foreach t in array array['circles', 'circle_members', 'circle_formation_acceptances', 'circle_admissions',
    'circle_admission_votes', 'circle_expulsions', 'circle_expulsion_votes', 'circle_subscriptions',
    'circle_subscription_payments', 'market_access_events'] loop
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), format('anon lee %s', t);
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), format('authenticated inserta en %s', t);
    assert not has_table_privilege('authenticated', 'public.' || t, 'UPDATE'), format('authenticated actualiza %s', t);
    assert not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), format('authenticated borra de %s', t);
  end loop;
  raise notice 'OK · privilegios: diez tablas solo legibles y quince RPC sin anon';
end
$$;

-- -----------------------------------------------------------------------------
-- 2 · Permiso de mercado: solo el operador, con registro (market-access#4)
-- -----------------------------------------------------------------------------
select public.t15_como('15b00000-0000-4000-8000-000000000007');  -- aE
select public.t15_falla($q$select public.set_org_market_access('15a00000-0000-4000-8000-000000000005', false, null)$q$,
                        'un ADMIN no cambia el permiso de mercado');
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
select public.t15_falla($q$update public.organizations set market_access = false
                           where id = '15a00000-0000-4000-8000-000000000001'$q$,
                        'el permiso de mercado no se cambia con un UPDATE directo');
select public.t15_falla($q$update public.organizations set org_kind = 'OTRA'
                           where id = '15a00000-0000-4000-8000-000000000001'$q$,
                        'el tipo de empresa no se cambia con un UPDATE directo');
reset role;

select public.t15_como('15b00000-0000-4000-8000-0000000000ff');  -- op
select public.set_org_market_access('15a00000-0000-4000-8000-000000000005', false, 'invitada no distribuidora');
reset role;

do $$
declare r record;
begin
  assert not (select market_access from public.organizations where id = '15a00000-0000-4000-8000-000000000005'),
    'E tendría que haber quedado sin permiso de mercado';
  select * into r from public.market_access_events where org_id = '15a00000-0000-4000-8000-000000000005';
  assert r.changed_by = '15b00000-0000-4000-8000-0000000000ff', 'el registro guarda al operador';
  assert r.from_access and not r.to_access, 'el registro guarda de dónde a dónde';
  assert r.changed_at is not null, 'el registro guarda la hora';
  raise notice 'OK · market-access#4: solo el operador cambia el permiso, y queda registrado';
end
$$;

-- E sin mercado no ve el mercado, y el mercado no la ve a ella (las dos funciones del embudo).
select public.t15_como('15b00000-0000-4000-8000-000000000007');  -- aE
do $$
begin
  assert (select count(*) from app.market_visible_org_ids()) = 0, 'E sin permiso no ve el mercado';
  raise notice 'OK · market_visible_org_ids: una empresa sin permiso no ve el mercado';
end
$$;
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
do $$
begin
  assert '15a00000-0000-4000-8000-000000000002' in (select app.market_visible_org_ids()), 'A ve a B en el mercado';
  assert '15a00000-0000-4000-8000-000000000005' not in (select app.market_visible_org_ids()), 'A no ve a E en el mercado';
  raise notice 'OK · market_visible_org_ids: el mercado de A tiene a B y no a E';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 3 · Formación (circle-formation#1-#3, circle-lifecycle#1)
-- -----------------------------------------------------------------------------
select public.t15_como('15b00000-0000-4000-8000-000000000002');  -- eA
select public.t15_falla($q$select public.create_circle('Norte', array['15a00000-0000-4000-8000-000000000002']::uuid[])$q$,
                        'un EDITOR no crea un círculo');
select public.t15_falla($q$insert into public.circles (name, created_by_org_id)
                           values ('Directo', '15a00000-0000-4000-8000-000000000001')$q$,
                        'un círculo no se crea con un INSERT directo');
reset role;

select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
select public.t15_falla($q$select public.create_circle('Norte', array['15a00000-0000-4000-8000-000000000002',
                           '15a00000-0000-4000-8000-000000000005']::uuid[])$q$,
                        'no se propone a una empresa que no es visible (E, sin mercado ni círculo con A)');
select public.t15_falla($q$select public.create_circle('Solo', array['15a00000-0000-4000-8000-000000000001']::uuid[])$q$,
                        'un círculo necesita al menos otra empresa');
select set_config('t15.norte', public.create_circle('Norte', array[
  '15a00000-0000-4000-8000-000000000002', '15a00000-0000-4000-8000-000000000003',
  '15a00000-0000-4000-8000-000000000006']::uuid[])::text, false);
reset role;

do $$
declare c uuid := public.t15_c('norte');
begin
  assert public.t15_estado(c) = 'FORMANDOSE', 'Norte nace FORMANDOSE';
  assert (select key_version from public.circles where id = c) is null, 'sin clave hasta activarse';
  assert public.t15_miembro(c, '15a00000-0000-4000-8000-000000000001') = 'ACTIVA', 'A, creadora, ACTIVA';
  assert public.t15_miembro(c, '15a00000-0000-4000-8000-000000000002') = 'PROPUESTA', 'B PROPUESTA';
  assert public.t15_miembro(c, '15a00000-0000-4000-8000-000000000003') = 'PROPUESTA', 'C PROPUESTA';
  assert public.t15_miembro(c, '15a00000-0000-4000-8000-000000000006') = 'PROPUESTA', 'X PROPUESTA';
  assert exists (select 1 from public.circle_formation_acceptances
                  where circle_id = c and org_id = '15a00000-0000-4000-8000-000000000001'
                    and member_id = '15b00000-0000-4000-8000-000000000001'), 'crear cuenta como la aceptación de A';
  raise notice 'OK · circle-formation#1: Norte FORMANDOSE, A ACTIVA, B, C y X PROPUESTA';
end
$$;

-- B, propuesta, ve el círculo y las cuatro fundadoras con su estado; D, ajena, nada.
select public.t15_como('15b00000-0000-4000-8000-000000000003');  -- aB
do $$
begin
  assert (select count(*) from public.circles where id = public.t15_c('norte')) = 1, 'B ve la propuesta';
  assert (select count(*) from public.circle_members where circle_id = public.t15_c('norte')) = 4,
    'B ve a las cuatro fundadoras';
  assert (select count(*) from public.circle_members where circle_id = public.t15_c('norte') and status = 'ACTIVA') = 1,
    'B ve el estado de cada fundadora';
  assert (select cardinality(lectura) from app.circle_access()) = 0, 'B propuesta no lee nada del círculo';
  raise notice 'OK · circle-formation#2: B ve el círculo y sus fundadoras con su estado';
end
$$;
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000006');  -- aD
do $$
begin
  assert (select count(*) from public.circles) = 0, 'D no ve ningún círculo';
  assert (select count(*) from public.circle_members) = 0, 'D no ve ninguna fila de miembros';
  raise notice 'OK · una empresa ajena no ve nada de Norte';
end
$$;
reset role;

select public.t15_como('15b00000-0000-4000-8000-000000000004');  -- eB
select public.t15_falla($q$select public.accept_circle(public.t15_c('norte'))$q$, 'un EDITOR no acepta la formación');
reset role;

-- El pago lo confirma solo el operador.
select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
select public.t15_falla($q$select public.confirm_circle_payment(public.t15_c('norte'),
                           '15a00000-0000-4000-8000-000000000001', current_date, null)$q$,
                        'un ADMIN no confirma el pago de un círculo');
reset role;
select public.t15_como('15b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t15_c('norte'), '15a00000-0000-4000-8000-000000000001', current_date, null);
select public.confirm_circle_payment(public.t15_c('norte'), '15a00000-0000-4000-8000-000000000002', current_date, null);
select public.t15_falla($q$select public.confirm_circle_payment(public.t15_c('norte'),
                           '15a00000-0000-4000-8000-000000000004', current_date, null)$q$,
                        'no se cobra un círculo a una empresa que no está en él');
select public.t15_falla($q$select public.confirm_circle_payment(public.t15_c('norte'),
                           '15a00000-0000-4000-8000-000000000001', current_date + 1, null)$q$,
                        'la fecha del pago no puede ser futura');
reset role;

select public.t15_como('15b00000-0000-4000-8000-000000000003');  -- aB
select public.accept_circle(public.t15_c('norte'));
reset role;

do $$
declare c uuid := public.t15_c('norte'); r record;
begin
  select * into r from public.circles where id = c;
  assert r.status = 'ACTIVO', format('Norte tendría que estar ACTIVO, está %s', r.status);
  assert r.key_version = 0 and r.key_rotation_pending, 'al activarse: key_version 0 y rotación pendiente';
  assert public.t15_miembro(c, '15a00000-0000-4000-8000-000000000002') = 'ACTIVA', 'B ACTIVA';
  assert (select suspended_since from public.circle_members
           where circle_id = c and org_id = '15a00000-0000-4000-8000-000000000002') is null, 'B al día';
  assert exists (select 1 from public.circle_formation_acceptances
                  where circle_id = c and org_id = '15a00000-0000-4000-8000-000000000002'
                    and member_id = '15b00000-0000-4000-8000-000000000003' and accepted_at is not null),
    'la aceptación de B queda con su persona y su hora';
  raise notice 'OK · circle-lifecycle#1: con A y B al día Norte pasa a ACTIVO, key_version 0, rotación pendiente';
end
$$;

-- C acepta después de activarse (todas las ACTIVA son fundadoras): entra sin pagar, suspendida.
select public.t15_como('15b00000-0000-4000-8000-000000000005');  -- aC
select public.accept_circle(public.t15_c('norte'));
reset role;
do $$
declare c uuid := public.t15_c('norte');
begin
  assert public.t15_miembro(c, '15a00000-0000-4000-8000-000000000003') = 'ACTIVA', 'C ACTIVA';
  assert (select suspended_since from public.circle_members
           where circle_id = c and org_id = '15a00000-0000-4000-8000-000000000003') is not null,
    'C sin pagar entra suspendida';
  assert public.t15_estado(c) = 'ACTIVO', 'Norte sigue ACTIVO';
  raise notice 'OK · una fundadora acepta tras la activación; sin pago entra suspendida';
end
$$;
select public.t15_como('15b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t15_c('norte'), '15a00000-0000-4000-8000-000000000003', current_date, null);
reset role;

select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
do $$
declare a record;
begin
  assert (select array_agg(o order by o) from app.partner_org_ids() o)
       = array['15a00000-0000-4000-8000-000000000002', '15a00000-0000-4000-8000-000000000003']::uuid[],
    'las socias de A son B y C';
  select * into a from app.circle_access();
  assert public.t15_c('norte') = any(a.lectura) and public.t15_c('norte') = any(a.escritura)
     and public.t15_c('norte') = any(a.precio), 'A lee, escribe y tiene precio en Norte';
  raise notice 'OK · partner_org_ids y circle_access de A tras la formación';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 4 · Admisión (circle-admission#1-#5)
-- -----------------------------------------------------------------------------
select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t15.adm_d', public.propose_admission(public.t15_c('norte'),
                  '15a00000-0000-4000-8000-000000000004')::text, false);
select public.t15_falla($q$select public.propose_admission(public.t15_c('norte'), '15a00000-0000-4000-8000-000000000004')$q$,
                        'una segunda admisión abierta de la misma empresa');
reset role;

select public.t15_como('15b00000-0000-4000-8000-000000000004');  -- eB
select public.t15_falla($q$select public.cast_admission_vote(public.t15_c('adm_d'), 'SI')$q$,
                        'un EDITOR no vota (circle-admission#3)');
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000008');  -- aX, PROPUESTA en Norte
select public.t15_falla($q$select public.cast_admission_vote(public.t15_c('adm_d'), 'SI')$q$,
                        'una empresa PROPUESTA no vota');
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000006');  -- aD, la candidata
select public.t15_falla($q$select public.cast_admission_vote(public.t15_c('adm_d'), 'SI')$q$,
                        'la candidata no vota su propia admisión');
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000007');  -- aE, ajena
select public.t15_falla($q$select public.cast_admission_vote(public.t15_c('adm_d'), 'SI')$q$,
                        'una empresa no miembro no vota');
reset role;

select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
select public.cast_admission_vote(public.t15_c('adm_d'), 'SI');
select public.t15_falla($q$select public.cast_admission_vote(public.t15_c('adm_d'), 'NO')$q$,
                        'un segundo voto de la misma empresa');
select public.t15_falla($q$insert into public.circle_admission_votes (admission_id, circle_id, voter_org_id, voter_member_id, vote)
                           values (public.t15_c('adm_d'), public.t15_c('norte'), '15a00000-0000-4000-8000-000000000002',
                                   '15b00000-0000-4000-8000-000000000003', 'SI')$q$,
                        'un voto no se mete con un INSERT directo');
select public.t15_falla($q$update public.circle_admission_votes set vote = 'NO'$q$, 'un voto no se cambia');
select public.t15_falla($q$delete from public.circle_admission_votes$q$, 'un voto no se borra');
reset role;
select public.t15_falla($q$update public.circle_admission_votes set vote = 'NO'$q$,
                        'ni siquiera postgres cambia un voto emitido');

select public.t15_como('15b00000-0000-4000-8000-000000000003');  -- aB
select public.cast_admission_vote(public.t15_c('adm_d'), 'SI');
reset role;
do $$
begin
  assert (select status from public.circle_admissions where id = public.t15_c('adm_d')) = 'ABIERTA', 'falta el voto de C';
  assert public.t15_miembro(public.t15_c('norte'), '15a00000-0000-4000-8000-000000000004') = 'PROPUESTA', 'D sigue PROPUESTA';
end
$$;
select public.t15_como('15b00000-0000-4000-8000-000000000005');  -- aC
select public.cast_admission_vote(public.t15_c('adm_d'), 'SI');
reset role;
do $$
begin
  assert (select status from public.circle_admissions where id = public.t15_c('adm_d')) = 'APROBADA', 'admisión APROBADA';
  assert public.t15_miembro(public.t15_c('norte'), '15a00000-0000-4000-8000-000000000004') = 'ACTIVA',
    'D ACTIVA con el último SI, en la misma transacción';
  raise notice 'OK · circle-admission#1: D entra con el SI que completa la unanimidad';
end
$$;

-- Registro del voto: un ADMIN miembro ve empresa, persona y hora de cada voto.
select public.t15_como('15b00000-0000-4000-8000-000000000003');  -- aB
do $$
declare n int;
begin
  select count(*) into n from public.circle_admission_votes
   where admission_id = public.t15_c('adm_d') and vote = 'SI' and voter_member_id is not null and cast_at is not null;
  assert n = 3, format('B tendría que ver los tres votos con persona y hora, ve %s', n);
  raise notice 'OK · circle-admission#5: tres votos con empresa, persona y hora';
end
$$;
reset role;

-- X, fundadora pendiente, ya no puede aceptar: D entró por admisión y no votó a X.
select public.t15_como('15b00000-0000-4000-8000-000000000008');  -- aX
select public.t15_falla($q$select public.accept_circle(public.t15_c('norte'))$q$,
                        'una fundadora pendiente no acepta cuando ya hay una socia que no la votó');
select public.decline_circle(public.t15_c('norte'));
reset role;
do $$
begin
  assert public.t15_miembro(public.t15_c('norte'), '15a00000-0000-4000-8000-000000000006') is null, 'X rechazó: sin fila';
end
$$;

select public.t15_como('15b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t15_c('norte'), '15a00000-0000-4000-8000-000000000004', current_date, null);
reset role;

-- Un NO la rechaza (circle-admission#2) y la candidata no ve quién votó qué.
select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t15.adm_x', public.propose_admission(public.t15_c('norte'),
                  '15a00000-0000-4000-8000-000000000006')::text, false);
select public.cast_admission_vote(public.t15_c('adm_x'), 'SI');
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000008');  -- aX, candidata con la votación abierta
do $$
begin
  assert (select count(*) from public.circle_admission_votes) = 0, 'la candidata no ve los votos';
  assert (select count(*) from public.circle_admissions where id = public.t15_c('adm_x')) = 1,
    'la candidata ve su propia admisión';
end
$$;
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000003');  -- aB
select public.cast_admission_vote(public.t15_c('adm_x'), 'no');
reset role;
do $$
begin
  assert (select status from public.circle_admissions where id = public.t15_c('adm_x')) = 'RECHAZADA', 'un NO la rechaza';
  assert public.t15_miembro(public.t15_c('norte'), '15a00000-0000-4000-8000-000000000006') is null, 'X no entra';
end
$$;
select public.t15_como('15b00000-0000-4000-8000-000000000008');  -- aX
do $$
begin
  assert (select count(*) from public.circle_admission_votes) = 0, 'X no ve quién votó qué';
  raise notice 'OK · circle-admission#2: un NO rechaza y la candidata no ve los votos';
end
$$;
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000005');  -- aC
select public.t15_falla($q$select public.cast_admission_vote(public.t15_c('adm_x'), 'SI')$q$,
                        'no se vota en una admisión cerrada');
reset role;

-- -----------------------------------------------------------------------------
-- 5 · Ámbito del inventario por círculo y «el mercado no ve mi inventario» (circle-inventory-scope#5)
-- -----------------------------------------------------------------------------
select public.t15_como('15b00000-0000-4000-8000-000000000004');  -- eB
select public.t15_falla($q$select public.set_circle_inventory_scope(public.t15_c('norte'), 'TARIFA')$q$,
                        'un EDITOR no cambia el ámbito de su empresa en un círculo');
select public.t15_falla($q$update public.circle_members set inventory_scope = 'TARIFA'$q$,
                        'el ámbito no se cambia con un UPDATE directo');
select public.t15_falla($q$select public.set_market_inventory_hidden(true)$q$,
                        'un EDITOR no oculta el inventario al mercado');
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000003');  -- aB
select public.t15_falla($q$select public.set_circle_inventory_scope(public.t15_c('norte'), 'NADA')$q$,
                        'un ámbito que no existe');
select public.set_circle_inventory_scope(public.t15_c('norte'), 'TARIFA');
select public.t15_falla($q$update public.organizations set market_inventory_hidden = true
                           where id = '15a00000-0000-4000-8000-000000000002'$q$,
                        '«el mercado no ve mi inventario» no se cambia con un UPDATE directo');
select public.set_market_inventory_hidden(true);
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
do $$
begin
  assert exists (select 1 from app.partner_circle_scopes()
                  where org_id = '15a00000-0000-4000-8000-000000000002' and circle_id = public.t15_c('norte')
                    and inventory_scope = 'TARIFA'), 'A ve a B en Norte con ámbito TARIFA';
  assert exists (select 1 from app.partner_circle_scopes()
                  where org_id = '15a00000-0000-4000-8000-000000000003' and circle_id = public.t15_c('norte')
                    and inventory_scope = 'TODO'), 'C sigue con TODO, el valor por defecto';
end
$$;
reset role;
do $$
begin
  assert (select market_inventory_hidden from public.organizations where id = '15a00000-0000-4000-8000-000000000002'),
    'B queda oculta al mercado';
  raise notice 'OK · circle-inventory-scope#5: solo el ADMIN cambia el ámbito y la ocultación';
end
$$;

-- -----------------------------------------------------------------------------
-- 6 · Suscripción por círculo (circle-subscription#1-#2, circle-lifecycle#2)
-- -----------------------------------------------------------------------------
select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t15.sur', public.create_circle('Sur', array['15a00000-0000-4000-8000-000000000003']::uuid[])::text, false);
reset role;
select public.t15_como('15b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t15_c('sur'), '15a00000-0000-4000-8000-000000000001', current_date, null);
select public.confirm_circle_payment(public.t15_c('sur'), '15a00000-0000-4000-8000-000000000003', current_date, null);
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000005');  -- aC
select public.accept_circle(public.t15_c('sur'));
reset role;

-- Se da la clave por rotada (lo hará la 0088) para ver que la suspensión no la toca.
update public.circles set key_rotation_pending = false where id in (public.t15_c('norte'), public.t15_c('sur'));
update public.circle_subscriptions set paid_until = now() - interval '1 day'
 where circle_id = public.t15_c('norte') and org_id = '15a00000-0000-4000-8000-000000000003';
select app.circle_evaluate_expirations();

do $$
declare n uuid := public.t15_c('norte'); s uuid := public.t15_c('sur'); r record;
begin
  assert (select suspended_since from public.circle_members
           where circle_id = n and org_id = '15a00000-0000-4000-8000-000000000003') is not null, 'C suspendida en Norte';
  assert (select suspended_since from public.circle_members
           where circle_id = s and org_id = '15a00000-0000-4000-8000-000000000003') is null, 'C al día en Sur';
  assert public.t15_estado(n) = 'ACTIVO', 'Norte sigue ACTIVO con A, B y D al día';
  select * into r from public.circles where id = n;
  assert r.key_version = 0 and not r.key_rotation_pending, 'la clave de Norte no rota por un impago';
end
$$;
select public.t15_como('15b00000-0000-4000-8000-000000000005');  -- aC
do $$
declare a record;
begin
  select * into a from app.circle_access();
  assert public.t15_c('norte') = any(a.lectura), 'C suspendida sigue leyendo Norte';
  assert not public.t15_c('norte') = any(a.escritura), 'C suspendida no escribe en Norte';
  assert not public.t15_c('norte') = any(a.precio), 'C suspendida no ve precios de Norte';
  assert public.t15_c('sur') = any(a.escritura) and public.t15_c('sur') = any(a.precio), 'en Sur, igual que antes';
  assert (select array_agg(o) from app.partner_org_ids() o) = array['15a00000-0000-4000-8000-000000000001']::uuid[],
    'las socias de C son solo A (por Sur): suspendida en Norte deja de ser socia de B y D';
  raise notice 'OK · circle-subscription#1: C suspendida solo en Norte, lee y no escribe ni ve precios';
end
$$;
reset role;

select public.t15_como('15b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t15_c('norte'), '15a00000-0000-4000-8000-000000000003', current_date, 'transferencia');
reset role;
do $$
declare n int;
begin
  assert (select suspended_since from public.circle_members
           where circle_id = public.t15_c('norte') and org_id = '15a00000-0000-4000-8000-000000000003') is null,
    'el pago reactiva a C en Norte';
  select count(*) into n from public.circle_subscription_payments
   where circle_id = public.t15_c('norte') and org_id = '15a00000-0000-4000-8000-000000000003'
     and recorded_by = '15b00000-0000-4000-8000-0000000000ff' and recorded_at is not null;
  assert n = 2, format('dos confirmaciones de C en Norte, con operador y hora; hay %s', n);
  raise notice 'OK · circle-subscription#2: el pago reactiva y queda registrado';
end
$$;

-- El círculo se suspende cuando quedan menos de dos al día, y vuelve sin cambiar de clave.
update public.circle_subscriptions set paid_until = now() - interval '1 day'
 where circle_id = public.t15_c('sur') and org_id = '15a00000-0000-4000-8000-000000000001';
select app.circle_evaluate_expirations();
do $$
begin
  assert public.t15_estado(public.t15_c('sur')) = 'SUSPENDIDO', 'Sur SUSPENDIDO con una sola empresa al día';
end
$$;
select public.t15_como('15b00000-0000-4000-8000-000000000005');  -- aC
do $$
declare a record;
begin
  select * into a from app.circle_access();
  assert public.t15_c('sur') = any(a.lectura) and not public.t15_c('sur') = any(a.escritura),
    'en un círculo SUSPENDIDO se lee y no se escribe';
end
$$;
reset role;
select public.t15_como('15b00000-0000-4000-8000-0000000000ff');  -- op
select public.confirm_circle_payment(public.t15_c('sur'), '15a00000-0000-4000-8000-000000000001', current_date, null);
reset role;
do $$
declare r record;
begin
  select * into r from public.circles where id = public.t15_c('sur');
  assert r.status = 'ACTIVO', format('Sur tendría que volver a ACTIVO, está %s', r.status);
  assert r.key_version = 0 and not r.key_rotation_pending, 'vuelve a ACTIVO sin cambiar de clave';
  raise notice 'OK · circle-lifecycle#2: SUSPENDIDO con menos de dos al día, ACTIVO al pagar, misma clave';
end
$$;

-- -----------------------------------------------------------------------------
-- 7 · Expulsión por unanimidad de las demás (circle-exit#2)
-- -----------------------------------------------------------------------------
select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t15.exp_c', public.propose_expulsion(public.t15_c('norte'),
                  '15a00000-0000-4000-8000-000000000003')::text, false);
select public.cast_expulsion_vote(public.t15_c('exp_c'), 'SI');
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000005');  -- aC, la afectada
select public.t15_falla($q$select public.cast_expulsion_vote(public.t15_c('exp_c'), 'NO')$q$,
                        'la afectada no vota su expulsión');
do $$
begin
  assert (select count(*) from public.circle_expulsions) = 0, 'la afectada no ve la votación';
  assert (select count(*) from public.circle_expulsion_votes) = 0, 'ni sus votos';
end
$$;
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000003');  -- aB
select public.cast_expulsion_vote(public.t15_c('exp_c'), 'SI');
reset role;
do $$
begin
  assert (select status from public.circle_expulsions where id = public.t15_c('exp_c')) = 'ABIERTA', 'falta el voto de D';
end
$$;
select public.t15_como('15b00000-0000-4000-8000-000000000006');  -- aD
select public.cast_expulsion_vote(public.t15_c('exp_c'), 'SI');
reset role;
do $$
declare r record;
begin
  select * into r from public.circle_members where circle_id = public.t15_c('norte') and org_id = '15a00000-0000-4000-8000-000000000003';
  assert r.status = 'SALIDA' and r.exit_reason = 'EXPULSION' and r.left_at is not null, 'C expulsada, en SALIDA';
  assert (select key_rotation_pending from public.circles where id = public.t15_c('norte')), 'la expulsión marca la rotación';
  assert public.t15_miembro(public.t15_c('sur'), '15a00000-0000-4000-8000-000000000003') = 'ACTIVA', 'C sigue en Sur';
end
$$;
select public.t15_como('15b00000-0000-4000-8000-000000000005');  -- aC
do $$
declare a record;
begin
  select * into a from app.circle_access();
  assert not public.t15_c('norte') = any(a.lectura), 'C expulsada deja de leer Norte';
  assert public.t15_c('sur') = any(a.lectura), 'y sigue leyendo Sur';
  raise notice 'OK · circle-exit#2: expulsión por unanimidad de las demás, con el efecto de una salida';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 8 · Salida, unanimidad al cerrar y readmisión (circle-exit#1, #3)
-- -----------------------------------------------------------------------------
update public.circles set key_rotation_pending = false where id = public.t15_c('norte');
select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t15.adm_c', public.propose_admission(public.t15_c('norte'),
                  '15a00000-0000-4000-8000-000000000003')::text, false);
select public.cast_admission_vote(public.t15_c('adm_c'), 'SI');
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000003');  -- aB
select public.cast_admission_vote(public.t15_c('adm_c'), 'SI');
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000004');  -- eB
select public.t15_falla($q$select public.leave_circle(public.t15_c('norte'))$q$, 'un EDITOR no saca a su empresa');
reset role;
-- D, la única que no ha votado, sale: las que quedan ACTIVA ya votaron SI y C entra.
select public.t15_como('15b00000-0000-4000-8000-000000000006');  -- aD
select public.leave_circle(public.t15_c('norte'));
reset role;
do $$
declare r record;
begin
  select * into r from public.circle_members where circle_id = public.t15_c('norte') and org_id = '15a00000-0000-4000-8000-000000000004';
  assert r.status = 'SALIDA' and r.exit_reason = 'SALIDA', 'D en SALIDA por salida propia';
  assert (select key_rotation_pending from public.circles where id = public.t15_c('norte')), 'la salida marca la rotación';
  raise notice 'OK · circle-exit#1: D sale y Norte queda con la rotación pendiente';

  assert (select status from public.circle_admissions where id = public.t15_c('adm_c')) = 'APROBADA',
    'la unanimidad se cuenta sobre las ACTIVA al cerrar';
  select * into r from public.circle_members where circle_id = public.t15_c('norte') and org_id = '15a00000-0000-4000-8000-000000000003';
  assert r.status = 'ACTIVA' and r.left_at is null and r.exit_reason is null, 'C readmitida';
end
$$;
select public.t15_como('15b00000-0000-4000-8000-000000000005');  -- aC
do $$
begin
  assert public.t15_c('norte') = any((select lectura from app.circle_access())::uuid[]), 'C readmitida vuelve a leer Norte';
  raise notice 'OK · circle-exit#3: readmitida, vuelve a leer Norte (la clave, con la 0088)';
end
$$;
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000006');  -- aD
do $$
begin
  assert not public.t15_c('norte') = any((select lectura from app.circle_access())::uuid[]), 'D fuera no lee Norte';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 9 · Disolución (circle-lifecycle#3)
-- -----------------------------------------------------------------------------
select public.t15_como('15b00000-0000-4000-8000-000000000005');  -- aC
select public.leave_circle(public.t15_c('sur'));
reset role;
do $$
begin
  assert public.t15_estado(public.t15_c('sur')) = 'DISUELTO', 'Sur se disuelve con una sola empresa ACTIVA';
  assert (select count(*) from public.circle_members where circle_id = public.t15_c('sur')) = 2, 'no se borra ninguna fila';
end
$$;
select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
do $$
declare a record;
begin
  select * into a from app.circle_access();
  assert public.t15_c('sur') = any(a.lectura), 'A conserva Sur en lectura';
  assert not public.t15_c('sur') = any(a.escritura) and not public.t15_c('sur') = any(a.precio), 'y no escribe';
end
$$;
select public.t15_falla($q$select public.propose_admission(public.t15_c('sur'), '15a00000-0000-4000-8000-000000000002')$q$,
                        'no se admite en un círculo DISUELTO');
reset role;
do $$ begin raise notice 'OK · circle-lifecycle#3: DISUELTO, definitivo, sin borrar filas, A lee en solo lectura'; end $$;

-- -----------------------------------------------------------------------------
-- 10 · Caducidad y retirada de un círculo que no se forma (circle-lifecycle#4)
-- -----------------------------------------------------------------------------
select public.t15_como('15b00000-0000-4000-8000-000000000003');  -- aB
select set_config('t15.oeste', public.create_circle('Oeste', array['15a00000-0000-4000-8000-000000000006']::uuid[])::text, false);
reset role;
update public.circles set created_at = now() - interval '31 days' where id = public.t15_c('oeste');
select app.circle_evaluate_expirations();
do $$
begin
  assert public.t15_estado(public.t15_c('oeste')) = 'DISUELTO', 'Oeste caduca a los 30 días';
end
$$;
select public.t15_como('15b00000-0000-4000-8000-000000000008');  -- aX
select public.t15_falla($q$select public.accept_circle(public.t15_c('oeste'))$q$, 'la invitación de un círculo caducado no vale');
reset role;

select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
select set_config('t15.este', public.create_circle('Este', array['15a00000-0000-4000-8000-000000000006']::uuid[])::text, false);
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000002');  -- eA
select public.t15_falla($q$select public.withdraw_circle(public.t15_c('este'))$q$, 'un EDITOR no retira el círculo');
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000008');  -- aX
select public.t15_falla($q$select public.withdraw_circle(public.t15_c('este'))$q$, 'solo la creadora retira el círculo');
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000001');  -- aA
select public.withdraw_circle(public.t15_c('este'));
reset role;
select public.t15_como('15b00000-0000-4000-8000-000000000008');  -- aX
select public.t15_falla($q$select public.accept_circle(public.t15_c('este'))$q$, 'la invitación de un círculo retirado no vale');
reset role;
do $$
begin
  assert public.t15_estado(public.t15_c('este')) = 'DISUELTO', 'Este, retirado por la creadora';
  raise notice 'OK · circle-lifecycle#4: caduca a los 30 días o lo retira la creadora, y la invitación deja de valer';
end
$$;

rollback;

\echo '15 · CIRCULOS VERDE'
