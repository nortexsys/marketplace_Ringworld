-- =============================================================================
-- 15b · Invitación de terceros a un círculo (`0087`)
-- =============================================================================
-- `add-trade-circles` tarea 1.5. Escenarios de `trade-circles`: third-party-invitation #1 (alta de un tercero
-- invitado: PROPUESTA con admisión abierta y el SI de la invitante), #2 (la no distribuidora nace sin
-- mercado), #3 (el enlace es de un solo uso, caduca, y el de un círculo disuelto no vale, sin decir a qué
-- círculo pertenecía); y la entrada como fundadora en un círculo que se forma (design §3.4).
--
-- Cada paso, con el rol que lo hace en producción: el ADMIN (`authenticated`) emite la invitación; la
-- función del formulario (`service_role`) inserta la solicitud y ata el token; el operador
-- (`authenticated`, Operador de Plataforma) decide; `register_organization` (`service_role`) crea la empresa.
-- Fixture `15ba` (empresas), `15bb` (personas), `15bc` (círculos), `15bd` (solicitudes), en una transacción que se deshace.
--
--   A Alpha (ADMIN aA, EDITOR eA) · B Beta (ADMIN aB) · op, Operador de Plataforma
--   Norte = A, B, ACTIVO · Sur = A ACTIVA y B PROPUESTA, FORMANDOSE · Viejo = A, B, DISUELTO
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '15ba0000-0000-4000-8000-000000000001';
  b uuid := '15ba0000-0000-4000-8000-000000000002';
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Quince-b Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Quince-b Beta', 'ES', 'EU', 'APPROVED');
  insert into auth.users (id, email) values
    ('15bb0000-0000-4000-8000-000000000001', 'aa@quinceb.test'), ('15bb0000-0000-4000-8000-000000000002', 'ea@quinceb.test'),
    ('15bb0000-0000-4000-8000-000000000003', 'ab@quinceb.test'), ('15bb0000-0000-4000-8000-0000000000ff', 'op@quinceb.test');
  insert into public.members (id, org_id, email, role, state) values
    ('15bb0000-0000-4000-8000-000000000001', a, 'aa@quinceb.test', 'EDITOR', 'PENDING_REVIEW'),
    ('15bb0000-0000-4000-8000-000000000002', a, 'ea@quinceb.test', 'EDITOR', 'PENDING_REVIEW'),
    ('15bb0000-0000-4000-8000-000000000003', b, 'ab@quinceb.test', 'EDITOR', 'PENDING_REVIEW');
  update public.members set state = 'ACTIVE' where id::text like '15bb0000-%';
  insert into public.platform_operators (id, full_name) values ('15bb0000-0000-4000-8000-0000000000ff', 'Operador Quince-b');
  assert (select role from public.members where id = '15bb0000-0000-4000-8000-000000000001') = 'ADMIN', 'aA es ADMIN';
  assert (select role from public.members where id = '15bb0000-0000-4000-8000-000000000002') = 'EDITOR', 'eA es EDITOR';

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version) values
    ('15bc0000-0000-4000-8000-000000000001', 'Norte', 'ACTIVO', a, now(), 0),
    ('15bc0000-0000-4000-8000-000000000002', 'Sur', 'FORMANDOSE', a, null, null),
    ('15bc0000-0000-4000-8000-000000000003', 'Viejo', 'ACTIVO', a, now(), 0);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at) values
    ('15bc0000-0000-4000-8000-000000000001', a, 'ACTIVA', 'FUNDADORA', now()),
    ('15bc0000-0000-4000-8000-000000000001', b, 'ACTIVA', 'FUNDADORA', now()),
    ('15bc0000-0000-4000-8000-000000000002', a, 'ACTIVA', 'FUNDADORA', now()),
    ('15bc0000-0000-4000-8000-000000000003', a, 'ACTIVA', 'FUNDADORA', now()),
    ('15bc0000-0000-4000-8000-000000000003', b, 'ACTIVA', 'FUNDADORA', now());
  insert into public.circle_members (circle_id, org_id, status, via) values
    ('15bc0000-0000-4000-8000-000000000002', b, 'PROPUESTA', 'FUNDADORA');
end
$$;

create function public.t15b_como(p_member uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_member::text, true);
  execute 'set local role authenticated';
end;
$$;

create function public.t15b_falla(p_sql text, p_que text) returns void language plpgsql as $$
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

create function public.t15b_error(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end;
$$;

create function public.t15b_t(p_clave text) returns text language sql as $$
  select current_setting('t15b.' || p_clave);
$$;

-- La solicitud del formulario, como la inserta `access-request` (service_role).
create function public.t15b_solicitud(p_id uuid, p_nombre text, p_email text, p_tipo text) returns void
  language sql as $$
  insert into public.registration_requests (id, org_name, country, applicant_full_name, applicant_email, org_kind)
  values (p_id, p_nombre, 'ES', 'Persona ' || p_nombre, p_email, p_tipo);
$$;

-- -----------------------------------------------------------------------------
-- 1 · Privilegios (security-definer-hygiene#2)
-- -----------------------------------------------------------------------------
do $$
begin
  assert not has_function_privilege('anon', 'public.issue_circle_invitation(uuid)', 'EXECUTE'), 'anon invita';
  assert has_function_privilege('authenticated', 'public.issue_circle_invitation(uuid)', 'EXECUTE'), 'authenticated no invita';
  assert not has_function_privilege('anon', 'public.attach_circle_invitation(uuid,text)', 'EXECUTE'), 'anon ata';
  assert not has_function_privilege('authenticated', 'public.attach_circle_invitation(uuid,text)', 'EXECUTE'),
    'authenticated no puede atar una invitación a una solicitud: es de la función del formulario';
  assert has_function_privilege('service_role', 'public.attach_circle_invitation(uuid,text)', 'EXECUTE'), 'service_role no ata';
  assert not has_function_privilege('authenticated', 'app.circle_admit_invited(uuid,uuid)', 'EXECUTE'),
    'authenticated mete empresas en un círculo saltándose el alta';
  assert not has_table_privilege('authenticated', 'public.access_tokens', 'SELECT'), 'authenticated lee tokens';
  raise notice 'OK · privilegios: invitar es de authenticated; atar, solo de service_role';
end
$$;

-- -----------------------------------------------------------------------------
-- 2 · Quién invita, y desde qué círculo (decisión 2)
-- -----------------------------------------------------------------------------
select public.t15b_como('15bb0000-0000-4000-8000-000000000002');  -- eA, EDITOR
select public.t15b_falla($q$select public.issue_circle_invitation('15bc0000-0000-4000-8000-000000000001')$q$,
  'un EDITOR invita a un tercero');
reset role;
select public.t15b_como('15bb0000-0000-4000-8000-000000000003');  -- aB, PROPUESTA en Sur
select public.t15b_falla($q$select public.issue_circle_invitation('15bc0000-0000-4000-8000-000000000002')$q$,
  'una empresa PROPUESTA invita a un tercero');
reset role;
select public.t15b_como('15bb0000-0000-4000-8000-000000000001');  -- aA
select set_config('t15b.norte', (select token from public.issue_circle_invitation('15bc0000-0000-4000-8000-000000000001')), false);
select set_config('t15b.norte2', (select token from public.issue_circle_invitation('15bc0000-0000-4000-8000-000000000001')), false);
select set_config('t15b.sur', (select token from public.issue_circle_invitation('15bc0000-0000-4000-8000-000000000002')), false);
select set_config('t15b.viejo', (select token from public.issue_circle_invitation('15bc0000-0000-4000-8000-000000000003')), false);
reset role;
do $$
begin
  assert length(public.t15b_t('norte')) = 64, 'el token tiene 64 caracteres';
  assert (select count(*) from public.access_tokens where purpose = 'CIRCLE_INVITE'
           and circle_id = '15bc0000-0000-4000-8000-000000000001'
           and inviter_org_id = '15ba0000-0000-4000-8000-000000000001'
           and created_by = '15bb0000-0000-4000-8000-000000000001'
           and expires_at between now() + interval '7 days' - interval '1 minute' and now() + interval '7 days') = 2,
    'dos invitaciones de Norte, de A, firmadas por aA, a 7 días';
  assert not exists (select 1 from public.access_tokens where token_hash = public.t15b_t('norte')),
    'la base no guarda el token en claro';
  raise notice 'OK · issue_circle_invitation: ADMIN de una ACTIVA; el token se guarda como hash, 7 días';
end
$$;

-- Viejo se disuelve con la invitación viva.
update public.circles set status = 'DISUELTO' where id = '15bc0000-0000-4000-8000-000000000003';
select public.t15b_como('15bb0000-0000-4000-8000-000000000001');  -- aA
select public.t15b_falla($q$select public.issue_circle_invitation('15bc0000-0000-4000-8000-000000000003')$q$,
  'se invita desde un círculo disuelto');
reset role;

-- -----------------------------------------------------------------------------
-- 3 · El enlace es de un solo uso (third-party-invitation#3)
-- -----------------------------------------------------------------------------
select public.t15b_solicitud('15bd0000-0000-4000-8000-000000000001', 'Epsilon Invitada', 'ana@epsilon.test', 'OTRA');
select public.t15b_solicitud('15bd0000-0000-4000-8000-000000000002', 'Zeta Invitada', 'zoe@zeta.test', 'DISTRIBUIDOR');
select public.t15b_solicitud('15bd0000-0000-4000-8000-000000000003', 'Eta Tardia', 'eva@eta.test', 'DISTRIBUIDOR');

set local role service_role;
select public.attach_circle_invitation('15bd0000-0000-4000-8000-000000000001', public.t15b_t('norte'));
select public.attach_circle_invitation('15bd0000-0000-4000-8000-000000000002', public.t15b_t('sur'));
reset role;

-- Caducado: el segundo de Norte se envejece ocho días.
update public.access_tokens set created_at = now() - interval '9 days', expires_at = now() - interval '2 days'
 where token_hash = encode(sha256(convert_to(public.t15b_t('norte2'), 'UTF8')), 'hex');

set local role service_role;
do $$
declare
  e_basura text; e_usado text; e_caducado text; e_disuelto text;
begin
  e_basura   := public.t15b_error(format('select public.attach_circle_invitation(%L, %L)',
                  '15bd0000-0000-4000-8000-000000000003', repeat('0', 64)));
  e_usado    := public.t15b_error(format('select public.attach_circle_invitation(%L, %L)',
                  '15bd0000-0000-4000-8000-000000000003', public.t15b_t('norte')));
  e_caducado := public.t15b_error(format('select public.attach_circle_invitation(%L, %L)',
                  '15bd0000-0000-4000-8000-000000000003', public.t15b_t('norte2')));
  e_disuelto := public.t15b_error(format('select public.attach_circle_invitation(%L, %L)',
                  '15bd0000-0000-4000-8000-000000000003', public.t15b_t('viejo')));
  assert e_usado is not null and e_caducado is not null and e_disuelto is not null and e_basura is not null,
    format('los cuatro tenían que fallar: %s / %s / %s / %s', e_basura, e_usado, e_caducado, e_disuelto);
  assert e_usado = e_basura and e_caducado = e_basura and e_disuelto = e_basura,
    format('el mismo error para todos: %s / %s / %s / %s', e_basura, e_usado, e_caducado, e_disuelto);
  assert e_disuelto !~* '(viejo|norte|sur|15bc0)', 'el error dice a qué círculo pertenecía: ' || e_disuelto;
  assert (select origin_circle_id from public.registration_requests
           where id = '15bd0000-0000-4000-8000-000000000003') is null, 'la solicitud tardía no lleva círculo';
  raise notice 'OK · third-party-invitation#3: usado, caducado, de un círculo disuelto o falso: el mismo error, sin el círculo';
end
$$;
reset role;

do $$
declare r record;
begin
  select * into r from public.registration_requests where id = '15bd0000-0000-4000-8000-000000000001';
  assert r.origin_circle_id = '15bc0000-0000-4000-8000-000000000001' and r.invited_by_org_id = '15ba0000-0000-4000-8000-000000000001'
     and r.invited_by_member_id = '15bb0000-0000-4000-8000-000000000001',
    'la solicitud de Épsilon lleva Norte, Alpha y aA';
  assert r.state = 'PENDING_REVIEW', 'y espera al operador como cualquier otra';
end
$$;

-- -----------------------------------------------------------------------------
-- 4 · El operador decide; la invitación no se toca desde el cliente (decisión 5)
-- -----------------------------------------------------------------------------
select public.t15b_como('15bb0000-0000-4000-8000-0000000000ff');  -- op
select public.t15b_falla($q$update public.registration_requests set origin_circle_id = '15bc0000-0000-4000-8000-000000000002'
  where id = '15bd0000-0000-4000-8000-000000000001'$q$, 'el operador cambia el círculo de origen');
select public.t15b_falla($q$update public.registration_requests set invited_by_org_id = null, origin_circle_id = null,
  invited_by_member_id = null where id = '15bd0000-0000-4000-8000-000000000001'$q$, 'el operador quita la invitación');
-- Confirma el tipo de Zeta: la corrige a DISTRIBUIDOR (ya lo era) y aprueba las dos.
update public.registration_requests set org_kind = 'DISTRIBUIDOR' where id = '15bd0000-0000-4000-8000-000000000002';
update public.registration_requests set state = 'INVITED_APPROVED'
 where id in ('15bd0000-0000-4000-8000-000000000001', '15bd0000-0000-4000-8000-000000000002');
select public.t15b_falla($q$update public.registration_requests set org_kind = 'DISTRIBUIDOR'
  where id = '15bd0000-0000-4000-8000-000000000001'$q$, 'el tipo se cambia después de aprobar');
select set_config('t15b.reg_e', (select token from public.issue_registration_link('15bd0000-0000-4000-8000-000000000001')), false);
select set_config('t15b.reg_z', (select token from public.issue_registration_link('15bd0000-0000-4000-8000-000000000002')), false);
reset role;
select public.t15b_como('15bb0000-0000-4000-8000-000000000001');  -- aA
-- La RLS no le enseña la solicitud: el UPDATE no toca nada.
update public.registration_requests set org_kind = 'OTRA' where id = '15bd0000-0000-4000-8000-000000000002';
reset role;
do $$ begin
  assert (select org_kind from public.registration_requests where id = '15bd0000-0000-4000-8000-000000000002') = 'DISTRIBUIDOR',
    'un ADMIN de empresa ha cambiado el tipo de una solicitud';
  raise notice 'OK · decisión 5: la invitación no la toca el operador; el tipo, solo él y en revisión';
end $$;

-- -----------------------------------------------------------------------------
-- 5 · Alta del tercero (third-party-invitation#1, #2)
-- -----------------------------------------------------------------------------
insert into auth.users (id, email) values
  ('15bb0000-0000-4000-8000-000000000011', 'ana@epsilon.test'), ('15bb0000-0000-4000-8000-000000000012', 'zoe@zeta.test');

set local role service_role;
select set_config('t15b.e', public.register_organization(public.t15b_t('reg_e'), '15bb0000-0000-4000-8000-000000000011',
  'ana@epsilon.test', 'Ana Epsilon', 'Epsilon Invitada SL', 'B15000001', 'Calle Uno 1', '28001', 'ES',
  'c@epsilon.test', '+34 600000001', null, array['ES'], array[]::text[], 'VISIBLE_TODOS')::text, false);
select set_config('t15b.z', public.register_organization(public.t15b_t('reg_z'), '15bb0000-0000-4000-8000-000000000012',
  'zoe@zeta.test', 'Zoe Zetaaa', 'Zeta Invitada SL', 'B15000002', 'Calle Dos 2', '28002', 'ES',
  'c@zeta.test', '+34 600000002', null, array['ES'], array[]::text[], 'VISIBLE_TODOS')::text, false);
reset role;

do $$
declare e uuid := current_setting('t15b.e')::uuid; z uuid := current_setting('t15b.z')::uuid; adm record;
begin
  -- #2: OTRA, sin mercado; Zeta, distribuidora con mercado.
  assert (select (org_kind, market_access)::text from public.organizations where id = e) = '(OTRA,f)',
    'Épsilon, no distribuidora, tiene que nacer OTRA y sin permiso de mercado';
  assert (select (org_kind, market_access)::text from public.organizations where id = z) = '(DISTRIBUIDOR,t)',
    'Zeta, distribuidora, nace con permiso de mercado';

  -- #1: Épsilon PROPUESTA en Norte, con admisión abierta de A y el SI de A.
  assert (select (status, via)::text from public.circle_members
           where circle_id = '15bc0000-0000-4000-8000-000000000001' and org_id = e) = '(PROPUESTA,ADMISION)',
    'Épsilon queda PROPUESTA en Norte por admisión';
  select * into adm from public.circle_admissions where circle_id = '15bc0000-0000-4000-8000-000000000001' and org_id = e;
  assert adm.status = 'ABIERTA' and adm.proposed_by_org_id = '15ba0000-0000-4000-8000-000000000001'
     and adm.proposed_by_member_id = '15bb0000-0000-4000-8000-000000000001',
    'la admisión está abierta a nombre de Alpha, propuesta por aA';
  assert (select count(*) from public.circle_admission_votes where admission_id = adm.id) = 1
     and (select vote from public.circle_admission_votes
           where admission_id = adm.id and voter_org_id = '15ba0000-0000-4000-8000-000000000001') = 'SI',
    'Alpha ya cuenta como SI, y nadie más ha votado';

  -- Zeta, fundadora PROPUESTA de Sur, que se está formando.
  assert (select (status, via)::text from public.circle_members
           where circle_id = '15bc0000-0000-4000-8000-000000000002' and org_id = z) = '(PROPUESTA,FUNDADORA)',
    'Zeta queda fundadora PROPUESTA en Sur';
  raise notice 'OK · third-party-invitation#1-#2: OTRA sin mercado; PROPUESTA con el SI de la invitante, o fundadora';
end
$$;

-- Épsilon no entra hasta que vota B; con el SI de B, entra.
do $$
begin
  assert (select status from public.circle_members where circle_id = '15bc0000-0000-4000-8000-000000000001'
           and org_id = current_setting('t15b.e')::uuid) = 'PROPUESTA', 'Épsilon todavía no está dentro';
end
$$;
select public.t15b_como('15bb0000-0000-4000-8000-000000000003');  -- aB
select public.cast_admission_vote((select id from public.circle_admissions
  where circle_id = '15bc0000-0000-4000-8000-000000000001' and status = 'ABIERTA'), 'SI');
reset role;
do $$
begin
  assert (select status from public.circle_members where circle_id = '15bc0000-0000-4000-8000-000000000001'
           and org_id = current_setting('t15b.e')::uuid) = 'ACTIVA', 'con el SI de B, Épsilon entra en Norte';
  raise notice 'OK · third-party-invitation#1: no entra hasta que votan SI las demás ACTIVA';
end
$$;

rollback;

\echo '15b · INVITACION DE TERCEROS VERDE'
