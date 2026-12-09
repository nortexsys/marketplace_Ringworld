-- =============================================================================
-- 23 · Hallazgos de la revisión de seguridad de los círculos (`0096`; F-301 a F-304)
-- =============================================================================
-- Revisión de Opus 5.5 aparte del 9-dic-2026 (`openspec/v1/revisiones/REVISION-SEGURIDAD-CIRCULOS-2026-12-09.md`),
-- con las decisiones del PO del mismo día:
--   F-301 · solo se invita a un tercero desde un círculo ACTIVO («Solo invitar con el círculo activo»).
--   F-302 · la caducidad diaria no cierra expulsiones («Que no cierre expulsiones»).
--   F-303 · la candidata, ya dentro, no lee quién votó qué en sus propias admisiones.
--   F-304 · una empresa suspendida no invita, y una invitación de quien ya no está al día no abre admisión.
-- Se prueba como un miembro de verdad (rol `authenticated`, RLS encendida), en una transacción que se deshace.
-- Fixture propia: prefijo `23a` organizaciones, `23b` personas.
--
--   A Alpha · B Beta · C Gamma · D Delta · E Épsilon · G Geta (la invitada) (un ADMIN cada una) · op
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  nombres text[] := array['Veintitres Alpha', 'Veintitres Beta', 'Veintitres Gamma', 'Veintitres Delta',
                          'Veintitres Epsilon', 'Veintitres Geta'];
  i int;
begin
  for i in 1 .. 6 loop
    insert into public.organizations (id, name, country, continent, status)
    values (format('23a00000-0000-4000-8000-00000000000%s', i)::uuid, nombres[i], 'ES', 'EU', 'APPROVED');
    insert into auth.users (id, email)
    values (format('23b00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@veintitres.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (format('23b00000-0000-4000-8000-00000000000%s', i)::uuid,
            format('23a00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@veintitres.test', i), 'EDITOR',
            'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex') where id::text like '23b00000-%';
  insert into auth.users (id, email) values ('23b00000-0000-4000-8000-0000000000ff', 'op@veintitres.test');
  insert into public.platform_operators (id, full_name) values ('23b00000-0000-4000-8000-0000000000ff', 'Operador Veintitres');
end
$$;

create function public.t23_como(p_i text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub',
                      case when p_i = 'op' then '23b00000-0000-4000-8000-0000000000ff'
                           else format('23b00000-0000-4000-8000-00000000000%s', p_i) end, true);
  execute 'set local role authenticated';
end;
$$;
create function public.t23_org(p_i int) returns uuid language sql as $$
  select format('23a00000-0000-4000-8000-00000000000%s', p_i)::uuid;
$$;
create function public.t23_falla(p_sql text, p_que text) returns void language plpgsql as $$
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
create function public.t23_c(p_clave text) returns uuid language sql as $$
  select current_setting('t23.' || p_clave)::uuid;
$$;
create function public.t23_vence(p_circulo text, p_i int) returns void language sql as $$
  update public.circle_subscriptions set paid_until = now() - interval '1 day'
   where circle_id = public.t23_c(p_circulo) and org_id = public.t23_org(p_i);
$$;
-- La solicitud del formulario, como la inserta `access-request` (service_role).
create function public.t23_solicitud(p_id uuid, p_nombre text) returns void language sql as $$
  insert into public.registration_requests (id, org_name, country, applicant_full_name, applicant_email, org_kind)
  values (p_id, p_nombre, 'ES', 'Persona ' || p_nombre, lower(replace(p_nombre, ' ', '')) || '@veintitres.test',
          'DISTRIBUIDOR');
$$;

-- Un círculo creado por A con las demás de `p_otras`, pagado por todas y aceptado por todas: ACTIVO y al día.
create function public.t23_circulo(p_clave text, p_nombre text, p_otras int[]) returns void language plpgsql as $$
declare i int;
begin
  perform public.t23_como('1');
  perform set_config('t23.' || p_clave,
                     public.create_circle(p_nombre, (select array_agg(public.t23_org(x)) from unnest(p_otras) x))::text,
                     false);
  reset role;
  perform public.t23_como('op');
  perform public.confirm_circle_payment(public.t23_c(p_clave), public.t23_org(1), current_date, null);
  foreach i in array p_otras loop
    perform public.confirm_circle_payment(public.t23_c(p_clave), public.t23_org(i), current_date, null);
  end loop;
  reset role;
  foreach i in array p_otras loop
    perform public.t23_como(i::text);
    perform public.accept_circle(public.t23_c(p_clave));
    reset role;
  end loop;
end;
$$;

select public.t23_circulo('norte', 'Norte', array[2, 3]);
select public.t23_circulo('este', 'Este', array[2, 3, 4]);
-- Forma: A la crea con B propuesta y nadie acepta: FORMANDOSE.
select public.t23_como('1');
select set_config('t23.forma', public.create_circle('Forma', array[public.t23_org(2)])::text, false);
reset role;
do $$
begin
  assert (select status from public.circles where id = public.t23_c('norte')) = 'ACTIVO', 'Norte ACTIVO';
  assert (select status from public.circles where id = public.t23_c('este')) = 'ACTIVO', 'Este ACTIVO';
  assert (select status from public.circles where id = public.t23_c('forma')) = 'FORMANDOSE', 'Forma FORMANDOSE';
end
$$;

-- -----------------------------------------------------------------------------
-- 1 · F-303 · La admitida no lee quién votó qué en sus propias admisiones
-- -----------------------------------------------------------------------------
-- Norte: A propone a D y vota SI; B vota NO: rechazada. A la propone otra vez; A, B y C votan SI: D entra.
select public.t23_como('1');
select set_config('t23.adm1', public.propose_admission(public.t23_c('norte'), public.t23_org(4))::text, false);
select public.cast_admission_vote(public.t23_c('adm1'), 'SI');
reset role;
select public.t23_como('2');
select public.cast_admission_vote(public.t23_c('adm1'), 'NO');
reset role;
select public.t23_como('1');
select set_config('t23.adm2', public.propose_admission(public.t23_c('norte'), public.t23_org(4))::text, false);
select public.cast_admission_vote(public.t23_c('adm2'), 'SI');
reset role;
select public.t23_como('2');
select public.cast_admission_vote(public.t23_c('adm2'), 'SI');
reset role;
select public.t23_como('3');
select public.cast_admission_vote(public.t23_c('adm2'), 'SI');
reset role;
do $$
begin
  assert (select status from public.circle_admissions where id = public.t23_c('adm1')) = 'RECHAZADA', 'la 1.ª, rechazada';
  assert (select status from public.circle_members
           where circle_id = public.t23_c('norte') and org_id = public.t23_org(4)) = 'ACTIVA', 'D dentro';
end
$$;
select public.t23_como('4');
do $$
begin
  assert (select count(*) from public.circle_admission_votes
           where admission_id in (public.t23_c('adm1'), public.t23_c('adm2'))) = 0,
    'F-303: D, ya dentro, lee los votos de sus propias admisiones (y con ellos quién la vetó)';
  raise notice 'OK · F-303: la admitida no lee los votos de sus propias admisiones';
end
$$;
reset role;
select public.t23_como('3');
do $$
begin
  assert (select count(*) from public.circle_admission_votes
           where admission_id in (public.t23_c('adm1'), public.t23_c('adm2'))) = 5,
    'las demás ACTIVA siguen leyendo los votos';
  raise notice 'OK · F-303: las demás siguen leyendo los votos';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 2 · F-301 · No se invita desde un círculo que se está formando
-- -----------------------------------------------------------------------------
select public.t23_como('1');
select public.t23_falla($q$select public.issue_circle_invitation(public.t23_c('forma'))$q$,
                        'F-301: invitar a un tercero desde un círculo FORMANDOSE');
reset role;

-- Una solicitud que ya llevaba un círculo en formación (de antes de la 0096) no hace fundadora a nadie.
select public.t23_solicitud('23d00000-0000-4000-8000-000000000001', 'Geta Forma');
update public.registration_requests
   set origin_circle_id = public.t23_c('forma'), invited_by_org_id = public.t23_org(1),
       invited_by_member_id = '23b00000-0000-4000-8000-000000000001'
 where id = '23d00000-0000-4000-8000-000000000001';
select app.circle_admit_invited('23d00000-0000-4000-8000-000000000001', public.t23_org(6));
do $$
begin
  assert not exists (select 1 from public.circle_members
                      where circle_id = public.t23_c('forma') and org_id = public.t23_org(6)),
    'F-301: la invitada entra como fundadora de un círculo que se forma';
  raise notice 'OK · F-301: una invitación no hace fundadora a nadie';
end
$$;

-- Desde un círculo ACTIVO, sí.
select public.t23_como('1');
select set_config('t23.tok', (select token from public.issue_circle_invitation(public.t23_c('norte'))), false);
reset role;

-- -----------------------------------------------------------------------------
-- 3 · F-304 · Una suspendida no invita, y una invitación de quien ya no está al día no abre admisión
-- -----------------------------------------------------------------------------
select public.t23_vence('norte', 3);
select app.circle_evaluate_expirations();
do $$
begin
  assert (select suspended_since is not null from public.circle_members
           where circle_id = public.t23_c('norte') and org_id = public.t23_org(3)), 'C suspendida en Norte';
end
$$;
select public.t23_como('3');
select public.t23_falla($q$select public.issue_circle_invitation(public.t23_c('norte'))$q$,
                        'F-304: una suspendida invita a un tercero');
reset role;

-- A invitó estando al día; deja de estarlo antes de que el tercero envíe el formulario.
select public.t23_vence('norte', 1);
select app.circle_evaluate_expirations();
select public.t23_solicitud('23d00000-0000-4000-8000-000000000002', 'Geta Norte');
set local role service_role;
select public.t23_falla($q$select public.attach_circle_invitation('23d00000-0000-4000-8000-000000000002', current_setting('t23.tok'))$q$,
                        'F-304: canjear la invitación de una invitante suspendida');
reset role;

-- Y si la solicitud ya iba atada cuando la invitante quedó suspendida, al registrarse no se abre la admisión.
update public.registration_requests
   set origin_circle_id = public.t23_c('norte'), invited_by_org_id = public.t23_org(1),
       invited_by_member_id = '23b00000-0000-4000-8000-000000000001'
 where id = '23d00000-0000-4000-8000-000000000002';
select app.circle_admit_invited('23d00000-0000-4000-8000-000000000002', public.t23_org(6));
do $$
begin
  assert not exists (select 1 from public.circle_admissions
                      where circle_id = public.t23_c('norte') and org_id = public.t23_org(6)),
    'F-304: la invitación de una suspendida abre una admisión con su SI';
  assert not exists (select 1 from public.circle_members
                      where circle_id = public.t23_c('norte') and org_id = public.t23_org(6)),
    'F-304: y la invitada queda PROPUESTA';
  raise notice 'OK · F-304: la suspendida no invita y su invitación no abre admisión';
end
$$;

-- -----------------------------------------------------------------------------
-- 4 · F-302 · La caducidad diaria no cierra expulsiones
-- -----------------------------------------------------------------------------
-- Este: A, B, C, D al día. A propone expulsar a B y vota SI. Vencen C y D: la caducidad no expulsa a B.
select public.t23_como('1');
select set_config('t23.exp_b', public.propose_expulsion(public.t23_c('este'), public.t23_org(2))::text, false);
select public.cast_expulsion_vote(public.t23_c('exp_b'), 'SI');
reset role;
select public.t23_vence('este', 3);
select public.t23_vence('este', 4);
select app.circle_evaluate_expirations();
do $$
begin
  assert (select suspended_since is not null from public.circle_members
           where circle_id = public.t23_c('este') and org_id = public.t23_org(4)), 'D suspendida en Este';
  assert (select status from public.circle_expulsions where id = public.t23_c('exp_b')) = 'ABIERTA',
    'F-302: la caducidad cierra una expulsión (B fuera con el SI de A solo)';
  assert (select status from public.circle_members
           where circle_id = public.t23_c('este') and org_id = public.t23_org(2)) = 'ACTIVA', 'B sigue ACTIVA';
  raise notice 'OK · F-302: la caducidad no cierra expulsiones';
end
$$;

-- Y las admisiones las sigue cerrando: lo prueba `20_suspendida_no_vota.sql` §5.

rollback;

\echo '23 · REVISION DE SEGURIDAD DE LOS CIRCULOS VERDE'
