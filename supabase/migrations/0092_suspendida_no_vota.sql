-- =============================================================================
-- 0092 · Una empresa suspendida en un círculo no propone, no vota y no cuenta para la unanimidad
-- =============================================================================
-- Enmienda del PO del 6-dic-2026 («una empresa suspendida no pueda votar obvio»; `DECISIONES-V1.md`), sobre
-- `trade-circles/circle-admission` y `circle-exit`. Hasta aquí la suspensión por impago (`suspended_since`, 0084)
-- quitaba escribir y ver precios, pero no votar: una empresa que no pagaba bloqueaba todas las votaciones del
-- círculo con solo no votar (CIRCULO-1, admisión de Suministros Industriales Levante a la espera de JULSA).
--
-- Decisiones de detalle (para Fable 5.2, fase 6):
--   1. «Al día» es `status = 'ACTIVA' and suspended_since is null`, la misma condición con la que la 0084 cuenta
--      las empresas que activan un círculo (`circle_recompute_status`) y la 0085 da escritura y precio.
--   2. `cast_admission_vote` y `cast_expulsion_vote` rechazan el voto de una suspendida con su propio mensaje;
--      `propose_admission` y `propose_expulsion` rechazan la propuesta. Que tampoco proponga es lectura de Claude
--      Code sobre la decisión: proponer sin poder votar no tiene sentido.
--   3. `circle_close_motions` cuenta la unanimidad solo sobre las al día, y exige que haya al menos una al día
--      además de la afectada (si no, la votación sigue abierta: nadie puede decidir).
--   4. Cuando una empresa pasa a suspendida, una votación abierta puede quedar decidida sin ella: la caducidad
--      diaria (`circle_evaluate_expirations`) vuelve a mirar las votaciones de los círculos que tocó. Al revés,
--      si la suspendida paga con la votación abierta, su voto vuelve a hacer falta: no hay nada que mirar.
--   5. Los votos que una suspendida ya emitió antes de esta migración se quedan (las filas de voto no se tocan);
--      solo dejan de contar mientras esté suspendida. Un `NO` suyo ya cerró su votación en su momento.
--   6. Al final, una pasada por los círculos vivos con votaciones abiertas cierra las que la regla nueva ya da por
--      decididas, en la misma transacción. Los avisos de la 0091 salen solos (disparadores).
--
-- Escrita por Claude Code (Opus 5.5).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- Votar
-- -----------------------------------------------------------------------------
create or replace function public.cast_admission_vote(p_admission_id uuid, p_vote text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org    uuid := app.current_org_id();
  v_voto   text := upper(btrim(p_vote));
  v_circle uuid;
  v_adm    public.circle_admissions%rowtype;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN vota' using errcode = '42501';
  end if;
  if v_voto is null or v_voto not in ('SI', 'NO') then
    raise exception 'El voto es SI o NO';
  end if;
  select circle_id into v_circle from public.circle_admissions where id = p_admission_id;
  perform 1 from public.circles where id = v_circle for update;
  select * into v_adm from public.circle_admissions where id = p_admission_id;

  if v_adm.id is null or v_adm.status <> 'ABIERTA'
     or v_adm.org_id = v_org
     or not exists (select 1 from public.circle_members
                     where circle_id = v_adm.circle_id and org_id = v_org and status = 'ACTIVA') then
    raise exception 'Tu empresa no puede votar en esta admisión';
  end if;
  -- 0092: una suspendida por impago no vota.
  if exists (select 1 from public.circle_members
              where circle_id = v_adm.circle_id and org_id = v_org and status = 'ACTIVA'
                and suspended_since is not null) then
    raise exception 'Tu empresa está suspendida en este círculo por pago pendiente: no vota hasta estar al día';
  end if;
  if exists (select 1 from public.circle_admission_votes
              where admission_id = p_admission_id and voter_org_id = v_org) then
    raise exception 'Tu empresa ya ha votado en esta admisión';
  end if;

  insert into public.circle_admission_votes (admission_id, circle_id, voter_org_id, voter_member_id, vote)
  values (p_admission_id, v_adm.circle_id, v_org, auth.uid(), v_voto);

  if v_voto = 'NO' then
    update public.circle_admissions set status = 'RECHAZADA', closed_at = now() where id = p_admission_id;
    perform app.circle_revert_proposal(v_adm.circle_id, v_adm.org_id);
  else
    perform app.circle_close_motions(v_adm.circle_id);
  end if;
  return (select status from public.circle_admissions where id = p_admission_id);
end;
$$;

create or replace function public.cast_expulsion_vote(p_expulsion_id uuid, p_vote text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org    uuid := app.current_org_id();
  v_voto   text := upper(btrim(p_vote));
  v_circle uuid;
  v_exp    public.circle_expulsions%rowtype;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN vota' using errcode = '42501';
  end if;
  if v_voto is null or v_voto not in ('SI', 'NO') then
    raise exception 'El voto es SI o NO';
  end if;
  select circle_id into v_circle from public.circle_expulsions where id = p_expulsion_id;
  perform 1 from public.circles where id = v_circle for update;
  select * into v_exp from public.circle_expulsions where id = p_expulsion_id;

  if v_exp.id is null or v_exp.status <> 'ABIERTA'
     or v_exp.org_id = v_org
     or not exists (select 1 from public.circle_members
                     where circle_id = v_exp.circle_id and org_id = v_org and status = 'ACTIVA') then
    raise exception 'Tu empresa no puede votar en esta expulsión';
  end if;
  -- 0092: una suspendida por impago no vota.
  if exists (select 1 from public.circle_members
              where circle_id = v_exp.circle_id and org_id = v_org and status = 'ACTIVA'
                and suspended_since is not null) then
    raise exception 'Tu empresa está suspendida en este círculo por pago pendiente: no vota hasta estar al día';
  end if;
  if exists (select 1 from public.circle_expulsion_votes
              where expulsion_id = p_expulsion_id and voter_org_id = v_org) then
    raise exception 'Tu empresa ya ha votado en esta expulsión';
  end if;

  insert into public.circle_expulsion_votes (expulsion_id, circle_id, voter_org_id, voter_member_id, vote)
  values (p_expulsion_id, v_exp.circle_id, v_org, auth.uid(), v_voto);

  if v_voto = 'NO' then
    update public.circle_expulsions set status = 'RECHAZADA', closed_at = now() where id = p_expulsion_id;
  else
    perform app.circle_close_motions(v_exp.circle_id);
  end if;
  return (select status from public.circle_expulsions where id = p_expulsion_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Proponer
-- -----------------------------------------------------------------------------
create or replace function public.propose_admission(p_circle_id uuid, p_org_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org    uuid := app.current_org_id();
  v_estado text;
  v_previo text;
  v_id     uuid;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN propone una admisión' using errcode = '42501';
  end if;
  select status into v_estado from public.circles where id = p_circle_id for update;
  if v_estado is distinct from 'ACTIVO'
     or not exists (select 1 from public.circle_members
                     where circle_id = p_circle_id and org_id = v_org and status = 'ACTIVA') then
    raise exception 'Solo una empresa ACTIVA de un círculo ACTIVO propone una admisión';
  end if;
  -- 0092: una suspendida por impago no propone.
  if exists (select 1 from public.circle_members
              where circle_id = p_circle_id and org_id = v_org and status = 'ACTIVA'
                and suspended_since is not null) then
    raise exception 'Tu empresa está suspendida en este círculo por pago pendiente: no propone hasta estar al día';
  end if;

  select status into v_previo from public.circle_members where circle_id = p_circle_id and org_id = p_org_id;
  if p_org_id is null or p_org_id = v_org or v_previo in ('PROPUESTA', 'ACTIVA') then
    raise exception 'Esa empresa ya está en el círculo o tiene una propuesta abierta';
  end if;
  -- Visible para quien propone, o una ex-socia de este círculo (readmisión, ADR-004 Q-1).
  if v_previo is null
     and not exists (select 1 from app.market_visible_org_ids() v where v = p_org_id)
     and not exists (select 1 from app.partner_org_ids() p where p = p_org_id) then
    raise exception 'Esa empresa no se puede proponer desde tu empresa';
  end if;

  if v_previo = 'SALIDA' then
    update public.circle_members set status = 'PROPUESTA', via = 'ADMISION', proposed_at = now()
     where circle_id = p_circle_id and org_id = p_org_id;
  else
    insert into public.circle_members (circle_id, org_id, status, via)
    values (p_circle_id, p_org_id, 'PROPUESTA', 'ADMISION');
  end if;

  insert into public.circle_admissions (circle_id, org_id, proposed_by_org_id, proposed_by_member_id)
  values (p_circle_id, p_org_id, v_org, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.propose_expulsion(p_circle_id uuid, p_org_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org    uuid := app.current_org_id();
  v_estado text;
  v_id     uuid;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN propone una expulsión' using errcode = '42501';
  end if;
  select status into v_estado from public.circles where id = p_circle_id for update;
  if v_estado not in ('ACTIVO', 'SUSPENDIDO')
     or p_org_id = v_org
     or not exists (select 1 from public.circle_members
                     where circle_id = p_circle_id and org_id = v_org and status = 'ACTIVA')
     or not exists (select 1 from public.circle_members
                     where circle_id = p_circle_id and org_id = p_org_id and status = 'ACTIVA') then
    raise exception 'No se puede proponer esa expulsión';
  end if;
  -- 0092: una suspendida por impago no propone.
  if exists (select 1 from public.circle_members
              where circle_id = p_circle_id and org_id = v_org and status = 'ACTIVA'
                and suspended_since is not null) then
    raise exception 'Tu empresa está suspendida en este círculo por pago pendiente: no propone hasta estar al día';
  end if;
  insert into public.circle_expulsions (circle_id, org_id, proposed_by_org_id, proposed_by_member_id)
  values (p_circle_id, p_org_id, v_org, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- -----------------------------------------------------------------------------
-- Contar: la unanimidad es de las ACTIVA al día (decisión 3)
-- -----------------------------------------------------------------------------
create or replace function app.circle_close_motions(p_circle uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
  v_cambio boolean;
begin
  loop
    v_cambio := false;
    exit when (select status from public.circles where id = p_circle) = 'DISUELTO';

    for r in
      select a.id, a.org_id from public.circle_admissions a
       where a.circle_id = p_circle and a.status = 'ABIERTA'
         and exists (select 1 from public.circle_members m
                      where m.circle_id = p_circle and m.status = 'ACTIVA' and m.suspended_since is null
                        and m.org_id <> a.org_id)
         and not exists (select 1 from public.circle_members m
                          where m.circle_id = p_circle and m.status = 'ACTIVA' and m.suspended_since is null
                            and m.org_id <> a.org_id
                            and not exists (select 1 from public.circle_admission_votes v
                                             where v.admission_id = a.id and v.voter_org_id = m.org_id
                                               and v.vote = 'SI'))
    loop
      update public.circle_admissions set status = 'APROBADA', closed_at = now() where id = r.id;
      update public.circle_members
         set status = 'ACTIVA', joined_at = now(), left_at = null, exit_reason = null,
             suspended_since = app.circle_unpaid_since(p_circle, r.org_id)
       where circle_id = p_circle and org_id = r.org_id and status = 'PROPUESTA';
      perform app.circle_recompute_status(p_circle);
      v_cambio := true;
      exit;  -- el conjunto de ACTIVA ha cambiado: se vuelve a mirar todo
    end loop;

    if not v_cambio then
      for r in
        select e.id, e.org_id from public.circle_expulsions e
         where e.circle_id = p_circle and e.status = 'ABIERTA'
           and exists (select 1 from public.circle_members m
                        where m.circle_id = p_circle and m.status = 'ACTIVA' and m.suspended_since is null
                          and m.org_id <> e.org_id)
           and not exists (select 1 from public.circle_members m
                            where m.circle_id = p_circle and m.status = 'ACTIVA' and m.suspended_since is null
                              and m.org_id <> e.org_id
                              and not exists (select 1 from public.circle_expulsion_votes v
                                               where v.expulsion_id = e.id and v.voter_org_id = m.org_id
                                                 and v.vote = 'SI'))
      loop
        update public.circle_expulsions set status = 'APROBADA', closed_at = now() where id = r.id;
        perform app.circle_apply_exit(p_circle, r.org_id, 'EXPULSION');
        v_cambio := true;
        exit;
      end loop;
    end if;

    exit when not v_cambio;
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- La caducidad diaria vuelve a mirar las votaciones de los círculos que suspendió (decisión 4)
-- -----------------------------------------------------------------------------
create or replace function app.circle_evaluate_expirations()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
begin
  for r in
    with vencidas as (
      update public.circle_members m set suspended_since = now()
       where m.status = 'ACTIVA' and m.suspended_since is null
         and not exists (select 1 from public.circle_subscriptions s
                          where s.circle_id = m.circle_id and s.org_id = m.org_id and s.paid_until > now())
      returning m.circle_id
    )
    select distinct v.circle_id from vencidas v
  loop
    perform app.circle_recompute_status(r.circle_id);
    perform app.circle_close_motions(r.circle_id);  -- 0092
  end loop;

  for r in
    select id from public.circles
     where status = 'FORMANDOSE' and created_at <= now() - interval '30 days'
  loop
    perform app.circle_dissolve(r.id);
  end loop;
end;
$$;

-- Los privilegios de las seis funciones son los de la 0084: `create or replace` no los cambia.

-- -----------------------------------------------------------------------------
-- Las votaciones abiertas que la regla nueva ya da por decididas se cierran ahora (decisión 6)
-- -----------------------------------------------------------------------------
do $$
declare r record;
begin
  for r in
    select c.id from public.circles c
     where c.status in ('ACTIVO', 'SUSPENDIDO')
       and (exists (select 1 from public.circle_admissions a where a.circle_id = c.id and a.status = 'ABIERTA')
            or exists (select 1 from public.circle_expulsions e where e.circle_id = c.id and e.status = 'ABIERTA'))
  loop
    perform app.circle_close_motions(r.id);
  end loop;
end
$$;
