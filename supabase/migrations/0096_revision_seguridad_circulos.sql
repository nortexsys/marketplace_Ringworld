-- =============================================================================
-- 0096 · Hallazgos de la revisión de seguridad de los círculos (F-301 a F-304)
-- =============================================================================
-- Revisión de Opus 5.5 aparte del 9-dic-2026 (`openspec/v1/revisiones/REVISION-SEGURIDAD-CIRCULOS-2026-12-09.md`),
-- comprobada contra el `.sql` por Claude Code. Decisiones del PO del mismo día (`DECISIONES-V1.md`). Banco:
-- `supabase/tests/23_revision_seguridad_circulos.sql`.
--
--   F-301 · Solo se invita a un tercero desde un círculo ACTIVO («Solo invitar con el círculo activo»). Hasta
--           aquí, una invitada en formación entraba como fundadora por la decisión de UNA empresa y recibía la
--           clave v1 (`circle_org_legit`, 0088) sin que las demás la hubieran visto. Cambia design §3.4 y la
--           decisión 4 de la 0087. Una solicitud que ya llevaba un círculo en formación no hace fundadora a nadie.
--   F-302 · La caducidad diaria deja de cerrar expulsiones («Que no cierre expulsiones»); las admisiones las sigue
--           cerrando (0092, decisión 4). Una expulsión solo se cierra cuando alguien vota. La mayoría no cambia.
--   F-303 · La empresa admitida no lee los votos de sus propias admisiones (spec: «Delta no ve quién votó qué»);
--           la política de expulsiones ya excluía a la afectada.
--   F-304 · Una empresa suspendida no invita, ni canjea ni abre admisión con una invitación suya: es proponer
--           (0092). Y el SI que abre la admisión solo se apunta si quien firmó la invitación sigue siendo ADMIN.
--
-- Escrito por Claude Code (Opus 5.5), a mano (`CLAUDE.md` §3).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1 · F-301 y F-304 · Invitar, canjear y admitir
-- -----------------------------------------------------------------------------
create or replace function public.issue_circle_invitation(p_circle_id uuid)
returns table (token text, expires_at timestamptz)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_org   uuid := app.current_org_id();
  v_token text;
  v_exp   timestamptz;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN invita a un tercero a un círculo' using errcode = '42501';
  end if;
  if not exists (select 1
                   from public.circle_members m
                   join public.circles c on c.id = m.circle_id
                  where m.circle_id = p_circle_id
                    and m.org_id = v_org
                    and m.status = 'ACTIVA'
                    and m.suspended_since is null                -- 0096 · F-304
                    and c.status = 'ACTIVO') then                -- 0096 · F-301
    raise exception 'Solo una empresa ACTIVA y al día de un círculo activo invita a un tercero';
  end if;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  insert into public.access_tokens (purpose, token_hash, circle_id, inviter_org_id, created_by)
  values ('CIRCLE_INVITE', encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), p_circle_id, v_org, auth.uid())
  returning access_tokens.expires_at into v_exp;

  return query select v_token, v_exp;
end;
$$;

create or replace function public.attach_circle_invitation(p_request_id uuid, p_token text)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_tok record;
begin
  if not exists (select 1 from public.registration_requests r
                  where r.id = p_request_id and r.state = 'PENDING_REVIEW' and r.origin_circle_id is null) then
    raise exception 'La solicitud no existe, ya está decidida o ya lleva una invitación.';
  end if;

  update public.access_tokens t
     set used_at = now()
   where t.purpose = 'CIRCLE_INVITE'
     and t.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     and t.used_at is null
     and t.revoked_at is null
     and t.expires_at > now()
     and exists (select 1
                   from public.circles c
                   join public.circle_members m on m.circle_id = c.id
                  where c.id = t.circle_id
                    and c.status = 'ACTIVO'                      -- 0096 · F-301
                    and m.org_id = t.inviter_org_id
                    and m.status = 'ACTIVA'
                    and m.suspended_since is null)               -- 0096 · F-304
  returning t.circle_id, t.inviter_org_id, t.created_by into v_tok;

  if v_tok is null or v_tok.circle_id is null then
    raise exception 'El enlace de invitación no es válido o ha caducado.';
  end if;

  update public.registration_requests
     set origin_circle_id = v_tok.circle_id,
         invited_by_org_id = v_tok.inviter_org_id,
         invited_by_member_id = v_tok.created_by
   where id = p_request_id;
end;
$$;

create or replace function app.circle_admit_invited(p_request uuid, p_org uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r        record;
  v_estado text;
  v_adm    uuid;
begin
  select origin_circle_id, invited_by_org_id, invited_by_member_id into r
    from public.registration_requests where id = p_request;
  if r.origin_circle_id is null then
    return;
  end if;

  select status into v_estado from public.circles where id = r.origin_circle_id for update;
  -- 0096 · F-301: solo un círculo ACTIVO admite a una invitada; ya no se entra como fundadora por invitación.
  -- 0096 · F-304: la invitante tiene que seguir ACTIVA y al día, y quien firmó la invitación, ADMIN activo de
  -- ella: el SI que se apunta es suyo. Si no, decisión 3 de la 0087: la empresa se crea y no entra en el círculo.
  if v_estado <> 'ACTIVO'
     or not exists (select 1 from public.circle_members
                     where circle_id = r.origin_circle_id and org_id = r.invited_by_org_id and status = 'ACTIVA'
                       and suspended_since is null)
     or not exists (select 1 from public.members
                     where id = r.invited_by_member_id and org_id = r.invited_by_org_id
                       and role = 'ADMIN' and state = 'ACTIVE') then
    return;
  end if;

  -- ACTIVO: admisión abierta a nombre de la invitante, con su SI ya emitido (design §3.4).
  insert into public.circle_members (circle_id, org_id, status, via)
  values (r.origin_circle_id, p_org, 'PROPUESTA', 'ADMISION');
  insert into public.circle_admissions (circle_id, org_id, proposed_by_org_id, proposed_by_member_id)
  values (r.origin_circle_id, p_org, r.invited_by_org_id, r.invited_by_member_id)
  returning id into v_adm;
  insert into public.circle_admission_votes (admission_id, circle_id, voter_org_id, voter_member_id, vote)
  values (v_adm, r.origin_circle_id, r.invited_by_org_id, r.invited_by_member_id, 'SI');
  -- Si la invitante era la única ACTIVA que faltaba, la admisión se cierra ya.
  perform app.circle_close_motions(r.origin_circle_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- 2 · F-302 · La caducidad diaria no cierra expulsiones
-- -----------------------------------------------------------------------------
-- La versión de un argumento la siguen llamando votar, aceptar, pagar o admitir: cierra todo, como la 0092.

create or replace function app.circle_close_motions(p_circle uuid, p_expulsions boolean)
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

    if not v_cambio and p_expulsions then  -- 0096 · F-302: la caducidad no cierra expulsiones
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

create or replace function app.circle_close_motions(p_circle uuid)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  select app.circle_close_motions(p_circle, true);
$$;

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
    perform app.circle_close_motions(r.circle_id, false);  -- 0092; 0096 · F-302: sin expulsiones
  end loop;

  for r in
    select id from public.circles
     where status = 'FORMANDOSE' and created_at <= now() - interval '30 days'
  loop
    perform app.circle_dissolve(r.id);
  end loop;
end;
$$;

-- -----------------------------------------------------------------------------
-- 3 · F-303 · La admitida no lee los votos de sus propias admisiones
-- -----------------------------------------------------------------------------
drop policy if exists circle_admission_votes_select on public.circle_admission_votes;
create policy circle_admission_votes_select on public.circle_admission_votes
  for select to authenticated
  using (
    circle_id = any ((select app.my_active_circle_ids())::uuid[])
    and not exists (select 1 from public.circle_admissions a
                     where a.id = circle_admission_votes.admission_id
                       and a.org_id = (select app.current_org_id()))
  );

-- -----------------------------------------------------------------------------
-- 4 · Privilegios: los de las funciones que ya existían no cambian con `create or replace`; la nueva, interna
-- -----------------------------------------------------------------------------
revoke execute on function app.circle_close_motions(uuid, boolean) from public, anon, authenticated;
