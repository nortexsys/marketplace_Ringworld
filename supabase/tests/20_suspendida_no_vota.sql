-- =============================================================================
-- 20 · Una empresa suspendida en un círculo no propone, no vota y no cuenta (`0092`)
-- =============================================================================
-- Enmienda del PO del 6-dic-2026 sobre `trade-circles/circle-admission` (escenario «una empresa suspendida no vota
-- ni cuenta») y `circle-exit` (expulsión). Se prueba como un miembro de verdad (rol `authenticated`, RLS
-- encendida), en una transacción que se deshace. Fixture propia: prefijo `20a` organizaciones, `20b` personas.
--
--   A Alpha · B Beta · C Gamma · D Delta · E Épsilon · F Fi (un ADMIN cada una) · op
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  nombres text[] := array['Veinte Alpha', 'Veinte Beta', 'Veinte Gamma', 'Veinte Delta', 'Veinte Epsilon', 'Veinte Fi'];
  i int;
begin
  for i in 1 .. 6 loop
    insert into public.organizations (id, name, country, continent, status)
    values (format('20a00000-0000-4000-8000-00000000000%s', i)::uuid, nombres[i], 'ES', 'EU', 'APPROVED');
    insert into auth.users (id, email)
    values (format('20b00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@veinte.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (format('20b00000-0000-4000-8000-00000000000%s', i)::uuid,
            format('20a00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@veinte.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex') where id::text like '20b00000-%';
  insert into auth.users (id, email) values ('20b00000-0000-4000-8000-0000000000ff', 'op@veinte.test');
  insert into public.platform_operators (id, full_name) values ('20b00000-0000-4000-8000-0000000000ff', 'Operador Veinte');
  for i in 1 .. 6 loop
    assert (select role from public.members where id = format('20b00000-0000-4000-8000-00000000000%s', i)::uuid) = 'ADMIN',
      format('la persona %s es ADMIN', i);
  end loop;
end
$$;

-- Persona i (ADMIN de la empresa i), con RLS; `op` es el operador.
create function public.t20_como(p_i text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub',
                      case when p_i = 'op' then '20b00000-0000-4000-8000-0000000000ff'
                           else format('20b00000-0000-4000-8000-00000000000%s', p_i) end, true);
  execute 'set local role authenticated';
end;
$$;
create function public.t20_org(p_i int) returns uuid language sql as $$
  select format('20a00000-0000-4000-8000-00000000000%s', p_i)::uuid;
$$;
create function public.t20_falla(p_sql text, p_que text) returns void language plpgsql as $$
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
create function public.t20_c(p_clave text) returns uuid language sql as $$
  select current_setting('t20.' || p_clave)::uuid;
$$;
create function public.t20_adm(p_clave text) returns text language sql as $$
  select status from public.circle_admissions where id = public.t20_c(p_clave);
$$;
create function public.t20_susp(p_i int) returns boolean language sql as $$
  select suspended_since is not null from public.circle_members
   where circle_id = public.t20_c('norte') and org_id = public.t20_org(p_i);
$$;

-- Norte: A y B al día; C acepta después de activarse, sin pagar: ACTIVA y suspendida.
select public.t20_como('1');
select set_config('t20.norte', public.create_circle('Norte', array[public.t20_org(2), public.t20_org(3)])::text, false);
reset role;
select public.t20_como('op');
select public.confirm_circle_payment(public.t20_c('norte'), public.t20_org(1), current_date, null);
select public.confirm_circle_payment(public.t20_c('norte'), public.t20_org(2), current_date, null);
reset role;
select public.t20_como('2');
select public.accept_circle(public.t20_c('norte'));
reset role;
select public.t20_como('3');
select public.accept_circle(public.t20_c('norte'));
reset role;
do $$
begin
  assert (select status from public.circles where id = public.t20_c('norte')) = 'ACTIVO', 'Norte ACTIVO';
  assert public.t20_susp(3), 'C, sin pagar, ACTIVA y suspendida';
  assert not public.t20_susp(1) and not public.t20_susp(2), 'A y B al día';
end
$$;

-- -----------------------------------------------------------------------------
-- 1 · La suspendida no propone
-- -----------------------------------------------------------------------------
select public.t20_como('3');
select public.t20_falla($q$select public.propose_admission(public.t20_c('norte'), public.t20_org(4))$q$,
                        'una suspendida no propone una admisión');
select public.t20_falla($q$select public.propose_expulsion(public.t20_c('norte'), public.t20_org(2))$q$,
                        'una suspendida no propone una expulsión');
reset role;

-- -----------------------------------------------------------------------------
-- 2 · La suspendida no vota y no hace falta: con A y B, D entra
-- -----------------------------------------------------------------------------
select public.t20_como('1');
select set_config('t20.adm_d', public.propose_admission(public.t20_c('norte'), public.t20_org(4))::text, false);
select public.cast_admission_vote(public.t20_c('adm_d'), 'SI');
reset role;
select public.t20_como('3');
select public.t20_falla($q$select public.cast_admission_vote(public.t20_c('adm_d'), 'NO')$q$,
                        'una suspendida no vota (ni siquiera NO)');
reset role;
do $$
begin
  assert public.t20_adm('adm_d') = 'ABIERTA', 'el NO de la suspendida no la ha rechazado';
  assert not exists (select 1 from public.circle_admission_votes
                      where admission_id = public.t20_c('adm_d') and voter_org_id = public.t20_org(3)),
    'el voto rechazado no queda guardado';
end
$$;
select public.t20_como('2');
select public.cast_admission_vote(public.t20_c('adm_d'), 'SI');
reset role;
do $$
begin
  assert public.t20_adm('adm_d') = 'APROBADA', 'con A y B al día, D entra sin esperar a C';
  assert (select status from public.circle_members
           where circle_id = public.t20_c('norte') and org_id = public.t20_org(4)) = 'ACTIVA', 'D ACTIVA';
  assert public.t20_susp(4), 'D entra sin pagar: suspendida';
  raise notice 'OK · la suspendida no vota ni hace falta: D admitida con A y B';
end
$$;

-- -----------------------------------------------------------------------------
-- 3 · Si la suspendida paga con la votación abierta, su voto vuelve a hacer falta
-- -----------------------------------------------------------------------------
select public.t20_como('1');
select set_config('t20.adm_e', public.propose_admission(public.t20_c('norte'), public.t20_org(5))::text, false);
select public.cast_admission_vote(public.t20_c('adm_e'), 'SI');
reset role;
select public.t20_como('op');
select public.confirm_circle_payment(public.t20_c('norte'), public.t20_org(3), current_date, null);
reset role;
select public.t20_como('2');
select public.cast_admission_vote(public.t20_c('adm_e'), 'SI');
reset role;
do $$
begin
  assert not public.t20_susp(3), 'C ya al día';
  assert public.t20_adm('adm_e') = 'ABIERTA', 'C pagó: ahora falta su voto';
end
$$;
select public.t20_como('3');
select public.cast_admission_vote(public.t20_c('adm_e'), 'SI');
reset role;
do $$
begin
  assert public.t20_adm('adm_e') = 'APROBADA', 'con el SI de C, ya al día, E entra';
  assert public.t20_susp(5), 'E entra sin pagar: suspendida';
  raise notice 'OK · al pagar, la que estaba suspendida vuelve a votar y su voto vuelve a hacer falta';
end
$$;

-- -----------------------------------------------------------------------------
-- 4 · Expulsión: la suspendida no vota ni cuenta
-- -----------------------------------------------------------------------------
-- Al día: A, B, C. Suspendidas: D y E. Se expulsa a E; D no vota.
select public.t20_como('1');
select set_config('t20.exp_e', public.propose_expulsion(public.t20_c('norte'), public.t20_org(5))::text, false);
select public.cast_expulsion_vote(public.t20_c('exp_e'), 'SI');
reset role;
select public.t20_como('4');
select public.t20_falla($q$select public.cast_expulsion_vote(public.t20_c('exp_e'), 'NO')$q$,
                        'una suspendida no vota una expulsión');
reset role;
select public.t20_como('2');
select public.cast_expulsion_vote(public.t20_c('exp_e'), 'SI');
reset role;
do $$
begin
  assert (select status from public.circle_expulsions where id = public.t20_c('exp_e')) = 'ABIERTA', 'falta C';
end
$$;
select public.t20_como('3');
select public.cast_expulsion_vote(public.t20_c('exp_e'), 'SI');
reset role;
do $$
begin
  assert (select status from public.circle_expulsions where id = public.t20_c('exp_e')) = 'APROBADA',
    'A, B y C al día bastan; D, suspendida, no cuenta';
  assert (select status from public.circle_members
           where circle_id = public.t20_c('norte') and org_id = public.t20_org(5)) = 'SALIDA', 'E en SALIDA';
  raise notice 'OK · expulsión: la suspendida no vota ni cuenta';
end
$$;

-- -----------------------------------------------------------------------------
-- 5 · La caducidad diaria cierra la votación que deja de esperar a una recién suspendida
-- -----------------------------------------------------------------------------
-- A y B votan SI a F; falta C (al día). Vence la suscripción de C y corre la caducidad: F entra.
select public.t20_como('1');
select set_config('t20.adm_f', public.propose_admission(public.t20_c('norte'), public.t20_org(6))::text, false);
select public.cast_admission_vote(public.t20_c('adm_f'), 'SI');
reset role;
select public.t20_como('2');
select public.cast_admission_vote(public.t20_c('adm_f'), 'SI');
reset role;
do $$
begin
  assert public.t20_adm('adm_f') = 'ABIERTA', 'falta el voto de C, al día';
end
$$;
update public.circle_subscriptions set paid_until = now() - interval '1 day'
 where circle_id = public.t20_c('norte') and org_id = public.t20_org(3);
select app.circle_evaluate_expirations();
do $$
begin
  assert public.t20_susp(3), 'C suspendida por la caducidad';
  assert public.t20_adm('adm_f') = 'APROBADA', 'la caducidad vuelve a mirar las votaciones: F entra sin C';
  assert (select count(*) from public.circle_events
           where circle_id = public.t20_c('norte') and kind = 'ADMITIDA' and org_id = public.t20_org(6)) = 1,
    'y el aviso de admisión sale (0091)';
  raise notice 'OK · la caducidad cierra lo que ya no espera a la recién suspendida';
end
$$;

-- -----------------------------------------------------------------------------
-- 6 · Si no queda ninguna al día además de la afectada, la votación sigue abierta
-- -----------------------------------------------------------------------------
-- Sur: A y B al día; B propone a D; A no vota. Vencen A y B: nadie al día y la votación no se cierra sola.
select public.t20_como('1');
select set_config('t20.sur', public.create_circle('Sur', array[public.t20_org(2)])::text, false);
reset role;
select public.t20_como('op');
select public.confirm_circle_payment(public.t20_c('sur'), public.t20_org(1), current_date, null);
select public.confirm_circle_payment(public.t20_c('sur'), public.t20_org(2), current_date, null);
reset role;
select public.t20_como('2');
select public.accept_circle(public.t20_c('sur'));
select set_config('t20.adm_sur', public.propose_admission(public.t20_c('sur'), public.t20_org(4))::text, false);
select public.cast_admission_vote(public.t20_c('adm_sur'), 'SI');
reset role;
update public.circle_subscriptions set paid_until = now() - interval '1 day' where circle_id = public.t20_c('sur');
select app.circle_evaluate_expirations();
do $$
begin
  assert (select status from public.circles where id = public.t20_c('sur')) = 'SUSPENDIDO', 'Sur SUSPENDIDO';
  assert public.t20_adm('adm_sur') = 'ABIERTA', 'sin ninguna al día, nadie decide: sigue abierta';
  raise notice 'OK · sin ninguna empresa al día, la votación no se cierra sola';
end
$$;

rollback;
