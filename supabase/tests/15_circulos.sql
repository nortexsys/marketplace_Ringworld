-- =============================================================================
-- 15 · Círculos de comercio: formación, admisión, salida, suscripción y permisos (`0084`)
-- =============================================================================
-- `add-trade-circles` tarea 1.2. Escenarios de `trade-circles` que prueba la base en la 0084:
-- circle-lifecycle #1-#4, circle-formation #1-#3, circle-admission #1-#5, circle-exit #1-#3 (sin la
-- rotación de la clave ni el borrado de precios, que llegan con la 0088), circle-subscription #1-#2,
-- market-access #1 y #4, circle-inventory-scope #5, y las funciones del embudo (`partner_org_ids`,
-- `partner_circle_scopes`, `market_visible_org_ids`, `circle_access`) sobre las que la 0085 monta la
-- visibilidad. Lo que ve cada empresa del inventario y del Directorio (tarea 1.3, `0085`), en §11-§20.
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

-- =============================================================================
-- 11-20 · Guardias de visibilidad (`0085`, `add-trade-circles` tarea 1.3)
-- =============================================================================
-- Escenarios: partner-visibility #1-#5, partners-only-lines #1-#2, circle-inventory-scope #1-#5 (la rama
-- TARIFA con la tarifa vacía: las filas de `circle_prices` llegan con la 0088), market-access #3,
-- organization-directory/directory-table #4, y el oráculo de la etiqueta (message-reference-tag#6) en lo que
-- la 0085 ya puede cerrar sin `threads.circle_id`.
--
-- Fixture propia (prefijo `15c` organizaciones, `15d` personas) en otra transacción que se deshace. Los
-- círculos y sus miembros se insertan como `postgres`: aquí se prueba qué ve cada una, no cómo se llega
-- ahí (eso es la primera mitad del fichero).
--
--   A Alpha (aA ADMIN, eA EDITOR) · B Beta · C Gamma · F Phi · G Ge: distribuidoras con mercado
--   D Delta · E Épsilon: OTRA, sin permiso de mercado
--   Norte: A (TODO), B, E · Sur: A (TARIFA), D · Oeste: A, B, C suspendida
--   Líneas de A: 6205-2RS SKF, 30204 TIMKEN (mercado), NU216 FAG («solo socios»), 6000 SKF (borrador)
--   Hilos: E–F (mercado, E sin permiso), A–F, A–B
-- =============================================================================

begin;

do $$
declare
  orgs uuid[] := array[
    '15c00000-0000-4000-8000-000000000001', '15c00000-0000-4000-8000-000000000002',
    '15c00000-0000-4000-8000-000000000003', '15c00000-0000-4000-8000-000000000004',
    '15c00000-0000-4000-8000-000000000005', '15c00000-0000-4000-8000-000000000006',
    '15c00000-0000-4000-8000-000000000007']::uuid[];
  nombres text[] := array['Vis Alpha', 'Vis Beta', 'Vis Gamma', 'Vis Delta', 'Vis Epsilon', 'Vis Phi', 'Vis Ge'];
  gente text[][] := array[
    ['15d00000-0000-4000-8000-000000000001', '1'], ['15d00000-0000-4000-8000-000000000002', '1'],
    ['15d00000-0000-4000-8000-000000000003', '2'], ['15d00000-0000-4000-8000-000000000004', '3'],
    ['15d00000-0000-4000-8000-000000000005', '4'], ['15d00000-0000-4000-8000-000000000006', '5'],
    ['15d00000-0000-4000-8000-000000000007', '6'], ['15d00000-0000-4000-8000-000000000008', '7']];
  i int;
  c_norte uuid := '15e00000-0000-4000-8000-000000000001';
  c_sur   uuid := '15e00000-0000-4000-8000-000000000002';
  c_oeste uuid := '15e00000-0000-4000-8000-000000000003';
begin
  for i in 1 .. 7 loop
    insert into public.organizations (id, name, country, continent, status, org_kind, market_access)
    values (orgs[i], nombres[i], 'ES', 'EU', 'APPROVED',
            case when i in (4, 5) then 'OTRA' else 'DISTRIBUIDOR' end, i not in (4, 5));
  end loop;
  for i in 1 .. 8 loop
    insert into auth.users (id, email) values (gente[i][1]::uuid, format('v%s@quince.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (gente[i][1]::uuid, orgs[gente[i][2]::int], format('v%s@quince.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('cd', 32), 'hex')
   where id::text like '15d00000-%';
  assert (select role from public.members where id = '15d00000-0000-4000-8000-000000000001') = 'ADMIN', 'aA es ADMIN';
  assert (select role from public.members where id = '15d00000-0000-4000-8000-000000000002') = 'EDITOR', 'eA es EDITOR';

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version) values
    (c_norte, 'Norte', 'ACTIVO', orgs[1], now(), 0),
    (c_sur,   'Sur',   'ACTIVO', orgs[1], now(), 0),
    (c_oeste, 'Oeste', 'ACTIVO', orgs[1], now(), 0);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at, inventory_scope, suspended_since) values
    (c_norte, orgs[1], 'ACTIVA', 'FUNDADORA', now(), 'TODO',   null),
    (c_norte, orgs[2], 'ACTIVA', 'FUNDADORA', now(), 'TODO',   null),
    (c_norte, orgs[5], 'ACTIVA', 'FUNDADORA', now(), 'TODO',   null),
    (c_sur,   orgs[1], 'ACTIVA', 'FUNDADORA', now(), 'TARIFA', null),
    (c_sur,   orgs[4], 'ACTIVA', 'FUNDADORA', now(), 'TODO',   null),
    (c_oeste, orgs[1], 'ACTIVA', 'FUNDADORA', now(), 'TODO',   null),
    (c_oeste, orgs[2], 'ACTIVA', 'FUNDADORA', now(), 'TODO',   null),
    (c_oeste, orgs[3], 'ACTIVA', 'FUNDADORA', now(), 'TODO',   now());

  insert into public.inventory_lines (org_id, part_number, brand, quantity, location_country, product_family, status) values
    (orgs[1], '6205-2RS', 'SKF',    10, 'ES', 'Rodamiento rigido de bolas',         'PUBLISHED'),
    (orgs[1], '30204',    'TIMKEN',  4, 'ES', 'Rodamiento de rodillos conicos',     'PUBLISHED'),
    (orgs[1], 'NU216',    'FAG',     5, 'ES', 'Rodamiento de rodillos cilindricos', 'PUBLISHED'),
    (orgs[1], '6000',     'SKF',     7, 'ES', 'Rodamiento rigido de bolas',         'DRAFT'),
    (orgs[5], '6206',     'SKF',     3, 'ES', 'Rodamiento rigido de bolas',         'PUBLISHED'),
    (orgs[6], '7205',     'SKF',     2, 'ES', 'Rodamiento de bolas de contacto angular', 'PUBLISHED');
  -- «Solo socios» (0085). Con un UPDATE aparte para que el rojo sin la 0085 salga aquí, con su nombre.
  update public.inventory_lines set partners_only = true where org_id = orgs[1] and part_number = 'NU216';

  insert into public.threads (id, org_low_id, org_high_id, created_by_org_id) values
    ('15f00000-0000-4000-8000-000000000001', orgs[5], orgs[6], orgs[6]),   -- E–F
    ('15f00000-0000-4000-8000-000000000002', orgs[1], orgs[6], orgs[6]),   -- A–F
    ('15f00000-0000-4000-8000-000000000003', orgs[1], orgs[2], orgs[2]);   -- A–B
end
$$;

create function public.t15v_como(p_member uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_member::text, true);
  execute 'set local role authenticated';
end;
$$;
create function public.t15v_falla(p_sql text, p_que text) returns void language plpgsql as $$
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
-- Lo que ve quien actúa de las líneas de A, por SELECT directo (RLS). `{}` si nada.
create function public.t15v_lineas_de_a() returns text language sql as $$
  select coalesce(array_agg(part_number order by part_number), '{}')::text
    from public.inventory_lines where org_id = '15c00000-0000-4000-8000-000000000001';
$$;
-- Lo mismo por la búsqueda (security invoker, `search_where` de 0076).
create function public.t15v_busca_en_a(p_ref text) returns int language sql as $$
  select count(*)::int from public.search_offers(p_ref => p_ref)
   where org_id = '15c00000-0000-4000-8000-000000000001';
$$;
create function public.t15v_ve_org(p_org uuid) returns boolean language sql as $$
  select exists (select 1 from public.organizations where id = p_org);
$$;
grant execute on function public.t15v_lineas_de_a(), public.t15v_busca_en_a(text), public.t15v_ve_org(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 11 · Una socia ve mi inventario, «solo socios» incluido (partner-visibility#1, partners-only-lines#2,
--      circle-inventory-scope#1)
-- -----------------------------------------------------------------------------
select public.t15v_como('15d00000-0000-4000-8000-000000000003');  -- aB, socia de A en Norte (TODO)
do $$
begin
  assert public.t15v_lineas_de_a() = '{30204,6205-2RS,NU216}',
    'B ve las tres líneas publicadas de A, la «solo socios» incluida: ' || public.t15v_lineas_de_a();
  assert public.t15v_busca_en_a('NU216') = 1, 'B encuentra NU216 de A por la búsqueda';
  assert public.t15v_busca_en_a('6205-2RS') = 1, 'B encuentra 6205-2RS de A por la búsqueda';
  raise notice 'OK · partner-visibility#1, partners-only-lines#2, circle-inventory-scope#1: la socia lo ve todo, sin borradores';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 12 · «Solo socios» no sale en el mercado (partners-only-lines#1)
-- -----------------------------------------------------------------------------
select public.t15v_como('15d00000-0000-4000-8000-000000000007');  -- aF, mercado, sin círculo con A
do $$
begin
  assert public.t15v_lineas_de_a() = '{30204,6205-2RS}', 'F no ve la línea «solo socios» de A: ' || public.t15v_lineas_de_a();
  assert public.t15v_busca_en_a('NU216') = 0, 'F no encuentra NU216 de A por la búsqueda';
  assert public.t15v_busca_en_a('30204') = 1, 'F sí encuentra las de mercado';
  raise notice 'OK · partners-only-lines#1: la línea «solo socios» no sale en el mercado, ni por SELECT ni por la búsqueda';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 13 · Ámbito TARIFA y la misma línea en dos círculos (circle-inventory-scope#2, #3)
-- -----------------------------------------------------------------------------
-- D solo comparte Sur con A, y A tiene Sur en TARIFA. Hasta la 0088 no hay tarifa: D no ve nada de A.
select public.t15v_como('15d00000-0000-4000-8000-000000000005');  -- aD
do $$
begin
  assert public.t15v_lineas_de_a() = '{}', 'D, socia solo en Sur (TARIFA, sin tarifa), no ve líneas de A: ' || public.t15v_lineas_de_a();
  assert public.t15v_busca_en_a('NU216') = 0, 'D no encuentra NU216 por la búsqueda';
  raise notice 'OK · circle-inventory-scope#2 y #3: Sur en TARIFA no ve lo que no tiene precio; Norte en TODO sí (§11)';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 14 · Suspendida deja de ser socia (partner-visibility#2)
-- -----------------------------------------------------------------------------
select public.t15v_como('15d00000-0000-4000-8000-000000000004');  -- aC, suspendida en Oeste
do $$
begin
  assert public.t15v_lineas_de_a() = '{30204,6205-2RS}', 'C suspendida ve solo las de mercado: ' || public.t15v_lineas_de_a();
  raise notice 'OK · partner-visibility#2: suspendida, pierde «solo socios» y conserva el mercado';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 15 · INV-07 no separa a dos socias (partner-visibility#3)
-- -----------------------------------------------------------------------------
update public.organizations set inventory_visibility_mode = 'RESTRINGIDA' where id = '15c00000-0000-4000-8000-000000000001';
insert into public.inventory_exclusions (owner_org_id, excluded_org_id) values
  ('15c00000-0000-4000-8000-000000000001', '15c00000-0000-4000-8000-000000000002'),
  ('15c00000-0000-4000-8000-000000000001', '15c00000-0000-4000-8000-000000000003');
select public.t15v_como('15d00000-0000-4000-8000-000000000003');  -- aB, excluida pero socia
do $$
begin
  assert public.t15v_lineas_de_a() = '{30204,6205-2RS,NU216}', 'B, excluida por INV-07 pero socia, lo ve todo: ' || public.t15v_lineas_de_a();
end
$$;
reset role;
select public.t15v_como('15d00000-0000-4000-8000-000000000004');  -- aC, excluida y no socia
do $$
begin
  assert public.t15v_lineas_de_a() = '{}', 'C, excluida y sin ser socia, no ve nada: ' || public.t15v_lineas_de_a();
end
$$;
reset role;
-- B deja de ser socia (suspendida en sus dos círculos con A): la exclusión vuelve a aplicarse.
update public.circle_members set suspended_since = now()
 where org_id = '15c00000-0000-4000-8000-000000000002';
select public.t15v_como('15d00000-0000-4000-8000-000000000003');  -- aB
do $$
begin
  assert public.t15v_lineas_de_a() = '{}', 'B, sin ser socia, vuelve a estar excluida: ' || public.t15v_lineas_de_a();
  raise notice 'OK · partner-visibility#3: INV-07 solo en el mercado; entre socias no separa';
end
$$;
reset role;
update public.circle_members set suspended_since = null
 where org_id = '15c00000-0000-4000-8000-000000000002';
delete from public.inventory_exclusions where owner_org_id = '15c00000-0000-4000-8000-000000000001';
update public.organizations set inventory_visibility_mode = 'VISIBLE_TODOS' where id = '15c00000-0000-4000-8000-000000000001';

-- -----------------------------------------------------------------------------
-- 16 · «El mercado no ve mi inventario» (circle-inventory-scope#4)
-- -----------------------------------------------------------------------------
update public.organizations set market_inventory_hidden = true where id = '15c00000-0000-4000-8000-000000000001';
select public.t15v_como('15d00000-0000-4000-8000-000000000007');  -- aF
do $$
begin
  assert public.t15v_lineas_de_a() = '{}', 'F, del mercado, no ve nada de A oculta: ' || public.t15v_lineas_de_a();
  assert public.t15v_busca_en_a('6205-2RS') = 0, 'ni por la búsqueda';
end
$$;
reset role;
select public.t15v_como('15d00000-0000-4000-8000-000000000003');  -- aB
do $$
begin
  assert public.t15v_lineas_de_a() = '{30204,6205-2RS,NU216}', 'B, socia en Norte (TODO), lo sigue viendo: ' || public.t15v_lineas_de_a();
end
$$;
reset role;
select public.t15v_como('15d00000-0000-4000-8000-000000000005');  -- aD
do $$
begin
  assert public.t15v_lineas_de_a() = '{}', 'D, socia en Sur (TARIFA), sigue sin ver lo que no tiene precio';
  raise notice 'OK · circle-inventory-scope#4: el mercado no ve nada; cada círculo, según su ámbito';
end
$$;
reset role;
update public.organizations set market_inventory_hidden = false where id = '15c00000-0000-4000-8000-000000000001';

-- -----------------------------------------------------------------------------
-- 17 · Sin permiso de mercado, fuera del mercado en los dos sentidos; el Directorio
--      (market-access#3, partner-visibility#5, directory-table#4)
-- -----------------------------------------------------------------------------
-- Lo que G debería ver: su empresa y las aprobadas con permiso de mercado. Se cuenta sin RLS.
select set_config('t15v.directorio_g',
  (select count(*) from public.organizations where status = 'APPROVED' and market_access)::text, false);

select public.t15v_como('15d00000-0000-4000-8000-000000000008');  -- aG, mercado, nada con E ni D
do $$
begin
  assert not public.t15v_ve_org('15c00000-0000-4000-8000-000000000005'), 'G no ve a E en el Directorio';
  assert not public.t15v_ve_org('15c00000-0000-4000-8000-000000000004'), 'G no ve a D en el Directorio';
  assert public.t15v_ve_org('15c00000-0000-4000-8000-000000000001'), 'G ve a A, del mercado';
  assert (select count(*) from public.organizations)::text = current_setting('t15v.directorio_g'),
    format('G ve %s organizaciones y debería ver %s (su empresa y el mercado)',
           (select count(*) from public.organizations), current_setting('t15v.directorio_g'));
  assert not exists (select 1 from public.inventory_lines where org_id = '15c00000-0000-4000-8000-000000000005'),
    'G no ve el stock de E';
  assert (select count(*) from public.search_offers(p_ref => '6206')
           where org_id = '15c00000-0000-4000-8000-000000000005') = 0, 'ni lo encuentra por la búsqueda';
  raise notice 'OK · market-access#3 y directory-table#4: E no existe para quien no es su socia';
end
$$;
reset role;

select public.t15v_como('15d00000-0000-4000-8000-000000000006');  -- aE, sin mercado, socia de A y B en Norte
do $$
declare vistas uuid[];
begin
  select array_agg(id order by id) into vistas from public.organizations;
  -- Su empresa, sus socias (A y B en Norte) y la contraparte del hilo que puede leer (F).
  assert vistas = array['15c00000-0000-4000-8000-000000000001', '15c00000-0000-4000-8000-000000000002',
                        '15c00000-0000-4000-8000-000000000005', '15c00000-0000-4000-8000-000000000006']::uuid[],
    'E ve su empresa, sus socias y la contraparte de su hilo, y ninguna otra: ' || vistas::text;
  assert not exists (select 1 from public.inventory_lines where org_id = '15c00000-0000-4000-8000-000000000006'),
    'E no ve el mercado: ni el stock de F';
  assert public.t15v_lineas_de_a() = '{30204,6205-2RS,NU216}', 'E ve lo de su socia A: ' || public.t15v_lineas_de_a();
  raise notice 'OK · market-access#3: E solo ve a sus socias (y la contraparte de su hilo), no el mercado';
end
$$;
reset role;

select public.t15v_como('15d00000-0000-4000-8000-000000000001');  -- aA
select set_config('t15v.visto_a', (select count(*) from public.organizations)::text, false);
reset role;
do $$
declare n_esperado int;
begin
  -- A: su empresa, el mercado, sus socias (B y E en Norte, D en Sur; C no, suspendida) y sus hilos (F, B).
  select count(*) into n_esperado from public.organizations
   where (status = 'APPROVED' and market_access)
      or id in ('15c00000-0000-4000-8000-000000000004', '15c00000-0000-4000-8000-000000000005');
  assert current_setting('t15v.visto_a')::int = n_esperado,
    format('A ve %s organizaciones y debería ver %s', current_setting('t15v.visto_a'), n_esperado);
  raise notice 'OK · partner-visibility#5: el Directorio de A es su empresa, su mercado, sus socias y sus hilos';
end
$$;

-- -----------------------------------------------------------------------------
-- 18 · Claves públicas solo de quien puedo contactar (partner-visibility#4, T-36, A-5)
-- -----------------------------------------------------------------------------
select public.t15v_como('15d00000-0000-4000-8000-000000000008');  -- aG
do $$
begin
  assert (select count(*) from public.org_public_keys('15c00000-0000-4000-8000-000000000005')) = 0,
    'G no obtiene claves de E (sin mercado, sin círculo ni hilo)';
  assert (select count(*) from public.org_public_keys('15c00000-0000-4000-8000-000000000001')) = 2,
    'G sí obtiene las de A, de su mercado';
end
$$;
reset role;
select public.t15v_como('15d00000-0000-4000-8000-000000000003');  -- aB
do $$
begin
  assert (select count(*) from public.org_public_keys('15c00000-0000-4000-8000-000000000005')) = 1,
    'B obtiene las de E, su socia en Norte';
end
$$;
reset role;
select public.t15v_como('15d00000-0000-4000-8000-000000000007');  -- aF
do $$
begin
  assert (select count(*) from public.org_public_keys('15c00000-0000-4000-8000-000000000005')) = 0,
    'F no obtiene las de E: su hilo de mercado con E no se puede escribir';
  assert not exists (select 1 from public.thread_public_keys('15f00000-0000-4000-8000-000000000001')
                      where org_id = '15c00000-0000-4000-8000-000000000005'),
    'thread_public_keys del hilo E–F no da a F ninguna clave de E';
  assert exists (select 1 from public.thread_public_keys('15f00000-0000-4000-8000-000000000001')
                  where org_id = '15c00000-0000-4000-8000-000000000006'),
    'y sigue dando las de la propia F';
  assert (select count(*) from public.thread_public_keys('15f00000-0000-4000-8000-000000000002')
           where org_id = '15c00000-0000-4000-8000-000000000001') = 2,
    'en el hilo A–F, de mercado, F obtiene las dos de A';
  raise notice 'OK · partner-visibility#4: claves solo del mercado, de socias y de hilos que se pueden escribir';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 19 · Favoritos, etiqueta y quién cambia el ámbito (market-access#3, message-reference-tag#6 en mercado,
--      circle-inventory-scope#5 desde otra empresa)
-- -----------------------------------------------------------------------------
select public.t15v_como('15d00000-0000-4000-8000-000000000008');  -- aG
select public.t15v_falla($q$insert into public.favorite_distributors (member_id, distributor_org_id)
                           values ('15d00000-0000-4000-8000-000000000008', '15c00000-0000-4000-8000-000000000005')$q$,
                         'G no marca como favorita a E, fuera de su mercado');
insert into public.favorite_distributors (member_id, distributor_org_id)
values ('15d00000-0000-4000-8000-000000000008', '15c00000-0000-4000-8000-000000000001');
reset role;
select public.t15v_como('15d00000-0000-4000-8000-000000000003');  -- aB
insert into public.favorite_distributors (member_id, distributor_org_id)
values ('15d00000-0000-4000-8000-000000000003', '15c00000-0000-4000-8000-000000000005');
-- Otra empresa no toca el ámbito ni las líneas de A.
select public.t15v_falla($q$update public.circle_members set inventory_scope = 'TARIFA'
                            where org_id = '15c00000-0000-4000-8000-000000000001'$q$,
                         'B no cambia el ámbito de A con un UPDATE');
select public.t15v_falla($q$select public.set_circle_inventory_scope('15e00000-0000-4000-8000-000000000002', 'TODO')$q$,
                         'B no cambia el ámbito de Sur, donde no está');
do $$
declare n int;
begin
  update public.inventory_lines set partners_only = false where org_id = '15c00000-0000-4000-8000-000000000001';
  get diagnostics n = row_count;
  assert n = 0, format('B cambió «solo socios» en %s líneas de A', n);
end
$$;
reset role;
select public.t15v_como('15d00000-0000-4000-8000-000000000002');  -- eA, EDITOR de A
select public.t15v_falla($q$select public.set_circle_inventory_scope('15e00000-0000-4000-8000-000000000001', 'TARIFA')$q$,
                         'un EDITOR de A no cambia el ámbito de Norte');
reset role;
do $$
begin
  assert (select inventory_scope from public.circle_members
           where circle_id = '15e00000-0000-4000-8000-000000000001' and org_id = '15c00000-0000-4000-8000-000000000001') = 'TODO',
    'el ámbito de A en Norte sigue en TODO';
  assert (select partners_only from public.inventory_lines
           where org_id = '15c00000-0000-4000-8000-000000000001' and part_number = 'NU216'), 'NU216 sigue «solo socios»';
  raise notice 'OK · favoritos solo de empresas visibles; circle-inventory-scope#5 desde otra empresa y desde un EDITOR';
end
$$;

-- La etiqueta no es un oráculo de «solo socios»: F, en su hilo de mercado con A, no puede etiquetar NU216.
create function public.t15v_mensaje(p_hilo uuid, p_org uuid, p_member uuid, p_part text, p_brand text)
returns void language sql as $$
  insert into public.thread_items
    (thread_id, sender_org_id, sender_member_id, item_type, part_number, brand, content_ciphertext, content_iv)
  values (p_hilo, p_org, p_member, 'MENSAJE', p_part, p_brand,
          decode(repeat('bb', 48), 'hex'), decode(repeat('05', 12), 'hex'));
$$;
do $$
declare err_oculta text; err_nada text;
begin
  begin
    perform public.t15v_mensaje('15f00000-0000-4000-8000-000000000002', '15c00000-0000-4000-8000-000000000006',
                                '15d00000-0000-4000-8000-000000000007', 'NU216', 'FAG');
    raise exception 'DEBIA FALLAR y paso: F etiqueta la línea «solo socios» de A';
  exception when raise_exception then
    err_oculta := sqlerrm;
  end;
  begin
    perform public.t15v_mensaje('15f00000-0000-4000-8000-000000000002', '15c00000-0000-4000-8000-000000000006',
                                '15d00000-0000-4000-8000-000000000007', 'NU217', 'FAG');
    raise exception 'DEBIA FALLAR y paso: F etiqueta una referencia que no existe';
  exception when raise_exception then
    err_nada := sqlerrm;
  end;
  assert err_oculta not like 'DEBIA FALLAR%' and err_nada not like 'DEBIA FALLAR%', coalesce(err_oculta, '') || ' / ' || coalesce(err_nada, '');
  assert replace(err_oculta, 'NU216', 'X') = replace(err_nada, 'NU217', 'X'),
    'el error de la línea oculta tiene que ser el de la que no existe: ' || err_oculta || ' / ' || err_nada;
  -- La de mercado sí vale en el mismo hilo.
  perform public.t15v_mensaje('15f00000-0000-4000-8000-000000000002', '15c00000-0000-4000-8000-000000000006',
                              '15d00000-0000-4000-8000-000000000007', '6205-2RS', 'SKF');
  -- Desde la 0086 (D-7, su decisión 6 aquí) la «solo socios» tampoco vale para B, socia de A, en un hilo
  -- de MERCADO: vale en el hilo de un círculo que comparten (`16_hilos_por_circulo.sql` §6).
  begin
    perform public.t15v_mensaje('15f00000-0000-4000-8000-000000000003', '15c00000-0000-4000-8000-000000000002',
                                '15d00000-0000-4000-8000-000000000003', 'NU216', 'FAG');
    raise exception 'DEBIA FALLAR y paso: B etiqueta la «solo socios» de A en un hilo de mercado';
  exception when raise_exception then
    assert sqlerrm not like 'DEBIA FALLAR%', sqlerrm;
  end;
  raise notice 'OK · message-reference-tag#6 (parte de la 0085): «solo socios» no se confirma por la etiqueta en el mercado';
end
$$;

-- -----------------------------------------------------------------------------
-- 20 · Las funciones nuevas: definer con search_path, sin anon (T-21, T-22)
-- -----------------------------------------------------------------------------
do $$
declare f text;
begin
  foreach f in array array['app.market_inventory_owner_ids()', 'app.partner_inventory_owner_ids()',
                           'app.directory_org_ids()', 'app.visible_inventory_owner_ids()',
                           'app.can_view_inventory_of(uuid)'] loop
    assert not has_function_privilege('anon', f, 'EXECUTE'), format('anon ejecuta %s', f);
    assert has_function_privilege('authenticated', f, 'EXECUTE'), format('authenticated no ejecuta %s', f);
    assert (select p.prosecdef and p.proconfig::text like '%search_path%' from pg_proc p where p.oid = f::regprocedure),
      format('%s no es definer con search_path', f);
  end loop;
  raise notice 'OK · funciones de la 0085: definer, search_path fijo, sin anon';
end
$$;

rollback;

\echo '15 · CIRCULOS VERDE'
