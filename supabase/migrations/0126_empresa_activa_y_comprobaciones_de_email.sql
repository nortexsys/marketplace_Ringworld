-- =============================================================================
-- 0126 · VERA y las altas exigen una empresa aprobada, y las comprobaciones de email tienen límite por hora
-- =============================================================================
--   · `vera_abrir_turno` (0079): solo para miembros activos de una organización aprobada y para el operador.
--   · `is_onboarding_admin` (0038): el ADMIN lo es de una organización aprobada.
--   · Saber si un email ya tiene cuenta cuenta para un límite de 100 por hora y organización, se pregunte por donde se
--     pregunte: la comprobación en tiempo real, invitar o registrar a un usuario.
--   · `invite_member` (0050) devuelve `null` cuando el email ya tiene cuenta, en vez de un error.
-- =============================================================================

create table public.email_lookups (
  id         bigint generated always as identity primary key,
  org_id     uuid not null references public.organizations (id) on delete cascade,
  created_at timestamptz not null default now()
);
create index email_lookups_org_idx on public.email_lookups (org_id, created_at);
comment on table public.email_lookups is
  'Comprobaciones de email por organizacion en las ultimas 24 horas, sin el email. Solo la escribe app.note_email_lookup.';
alter table public.email_lookups enable row level security;
revoke all on public.email_lookups from public, anon, authenticated;

-- Anota una comprobación y dice si cabe. Interna.
create or replace function app.note_email_lookup(p_org uuid)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
begin
  perform pg_advisory_xact_lock(hashtext('email_lookups'), hashtext(p_org::text));
  delete from public.email_lookups where org_id = p_org and created_at < now() - interval '24 hours';
  if (select count(*) from public.email_lookups
       where org_id = p_org and created_at > now() - interval '1 hour') >= 100 then
    return false;
  end if;
  insert into public.email_lookups (org_id) values (p_org);
  return true;
end;
$$;
revoke execute on function app.note_email_lookup(uuid) from public, anon, authenticated;

-- Para la función de borde `register-additional-member`: `ok`, `limited` o `not_allowed`.
create or replace function public.member_registration_check(p_member uuid)
returns text
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
begin
  select m.org_id into v_org
    from public.members m
    join public.organizations o on o.id = m.org_id
   where m.id = p_member and m.role = 'ADMIN' and m.state in ('KEY_ACTIVE', 'ACTIVE') and o.status = 'APPROVED';
  if not found then
    return 'not_allowed';
  end if;
  return case when app.note_email_lookup(v_org) then 'ok' else 'limited' end;
end;
$$;
revoke execute on function public.member_registration_check(uuid) from public, anon, authenticated;
grant  execute on function public.member_registration_check(uuid) to service_role;

create or replace function app.is_onboarding_admin()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.members m
      join public.organizations o on o.id = m.org_id
     where m.id = auth.uid() and m.role = 'ADMIN' and m.state in ('KEY_ACTIVE', 'ACTIVE') and o.status = 'APPROVED'
  );
$$;

create or replace function public.email_has_account(p_email text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
begin
  if not app.is_onboarding_admin() then
    raise exception 'Solo el administrador de la organización puede comprobar emails.';
  end if;
  if not app.note_email_lookup(app.current_org_id()) then
    raise exception 'Tu organización ha hecho demasiadas comprobaciones de email en la última hora. Inténtalo más tarde.';
  end if;
  return exists (select 1 from public.members where lower(email) = v_email)
      or exists (select 1 from auth.users where lower(email) = v_email);
end;
$$;

create or replace function public.invite_member(p_email text)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_email    text := lower(btrim(coalesce(p_email, '')));
  v_org      uuid := app.current_org_id();
  v_existing public.member_invitations%rowtype;
  v_id       uuid;
begin
  if not app.is_org_admin() then
    raise exception 'Solo el administrador de la organización puede invitar usuarios.';
  end if;

  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'El email no tiene un formato válido.';
  end if;

  perform 1 from public.organizations where id = v_org for update;

  select * into v_existing from public.member_invitations
   where org_id = v_org and email = v_email;
  if found and v_existing.revoked_at is null then
    if v_existing.expires_at > now() then
      raise exception 'Ya hay una invitación pendiente para este email.';
    else
      raise exception 'Esa invitación ha expirado: usa Reenviar.';
    end if;
  end if;

  if app.org_seats_used(v_org) >= 5 then
    raise exception 'Tu organización ha alcanzado el límite de 5 usuarios, contando las invitaciones pendientes.';
  end if;

  -- 0126: `null` es «este email ya tiene cuenta». No es un error a propósito: un error desharía la cuenta de
  -- comprobaciones. Va lo último, cuando ya no queda nada más que pueda fallar.
  if not app.note_email_lookup(v_org) then
    raise exception 'Tu organización ha hecho demasiadas comprobaciones de email en la última hora. Inténtalo más tarde.';
  end if;
  if exists (select 1 from public.members where lower(email) = v_email)
     or exists (select 1 from auth.users where lower(email) = v_email) then
    return null;
  end if;

  if v_existing.id is not null then
    update public.member_invitations
       set sent_at = now(), expires_at = now() + interval '7 days', revoked_at = null,
           invited_by = auth.uid()
     where id = v_existing.id;
    return v_existing.id;
  end if;

  insert into public.member_invitations (org_id, email, invited_by)
  values (v_org, v_email, auth.uid())
  returning id into v_id;

  return v_id;
end;
$$;

create or replace function public.vera_abrir_turno(p_es_pregunta boolean default true)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_uid     uuid := auth.uid();
  v_cupo    integer := public.vera_cupo_por_hora();
  v_usados  integer;
  v_primero timestamptz;
  v_turno   uuid;
begin
  if v_uid is null then
    raise exception 'VERA necesita una sesión' using errcode = '28000';
  end if;

  -- 0126: solo un miembro activo de una organización aprobada, o el operador. Si no, no hay turno ni se cuenta cupo.
  if not (app.is_active_member() or app.is_platform_operator()) then
    return jsonb_build_object('permitido', false, 'motivo', 'organizacion_no_activa');
  end if;

  -- Dos peticiones a la vez del mismo usuario contarían las dos «149» y entrarían las dos. Un cerrojo por
  -- usuario, de transacción, las pone en fila; no bloquea a nadie más.
  perform pg_advisory_xact_lock(hashtext('vera_usage'), hashtext(v_uid::text));

  select count(*), min(created_at) into v_usados, v_primero
    from public.vera_usage
   where user_id = v_uid and created_at > now() - interval '1 hour';

  if v_usados >= v_cupo then
    -- La fila más antigua de la ventana es la primera que sale: a partir de ahí cabe una más.
    return jsonb_build_object(
      'permitido', false,
      'cupo', v_cupo,
      'reintentar_en_s', greatest(1, ceil(extract(epoch from (v_primero + interval '1 hour' - now())))::integer)
    );
  end if;

  insert into public.vera_usage (user_id, org_id, es_pregunta)
  values (v_uid, app.current_org_id(), coalesce(p_es_pregunta, true))
  returning id into v_turno;

  return jsonb_build_object('permitido', true, 'turno', v_turno, 'cupo', v_cupo, 'restantes', v_cupo - v_usados - 1);
end;
$$;
