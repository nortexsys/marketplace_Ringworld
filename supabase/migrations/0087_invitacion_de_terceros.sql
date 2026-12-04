-- =============================================================================
-- 0087 · Invitación de terceros a un círculo (`CIRCLE_INVITE`) y tipo de empresa en el alta
-- =============================================================================
-- `add-trade-circles` tarea 1.5. Diseño: `design.md` §3.4 y §4; spec `trade-circles`
-- (third-party-invitation #1-#3, market-access). Reutiliza el alta heredada: solicitud (`0028`), token de
-- un solo uso y 7 días (`0040`) y `register_organization` (`0041`-`0043`). Banco:
-- `supabase/tests/15b_invitacion_de_terceros.sql`.
--
-- El camino:
--   1. Un ADMIN de una empresa ACTIVA del círculo pide `issue_circle_invitation(círculo)` y recibe el
--      token una sola vez (solo se guarda su sha256, como 0040).
--   2. El tercero rellena el formulario de solicitud; la función de servicio que lo recibe
--      (`access-request`) inserta la solicitud con el tipo declarado y llama a
--      `attach_circle_invitation(solicitud, token)`, que canjea el token y apunta círculo e invitante.
--   3. El operador la revisa como cualquier otra: confirma o corrige el tipo y la aprueba.
--   4. Con el enlace de registro de siempre, `register_organization` crea la empresa con su tipo (una
--      `OTRA` nace sin permiso de mercado) y la deja PROPUESTA en el círculo: fundadora que tiene que
--      aceptar si el círculo se está formando, o con una admisión abierta a nombre de la invitante, que
--      cuenta como su SI, si está activo.
--
-- Decisiones de esta migración que el diseño no fijaba a este nivel (se citan en el banco):
--   1. El token se canjea al enviar la solicitud, no al registrarse: es entonces cuando el tercero lo usa,
--      y así un enlace usado, caducado o de un círculo disuelto se rechaza antes de que el operador vea
--      nada (third-party-invitation#3). El error no nombra el círculo.
--   2. Se invita desde un círculo FORMANDOSE o ACTIVO (no SUSPENDIDO ni DISUELTO), por un ADMIN de una
--      empresa ACTIVA, al día o no: es la misma regla que proponer una admisión (design §3), salvo que
--      `propose_admission` exige ACTIVO porque en formación no hay votación.
--   3. Si, cuando la empresa se registra, el círculo ya no admite (disuelto, o la invitante ya no está
--      ACTIVA), la empresa se crea igual —el operador la aprobó— y no entra en ningún círculo. No se le
--      dice por qué: no es de ese círculo.
--   4. **Para la revisión de Fable (fase 6):** en un círculo FORMANDOSE la invitada entra como fundadora
--      por la decisión de UNA empresa, la invitante; las demás fundadoras que ya aceptaron no la vieron en
--      la lista. Es lo que dice design §3.4. La clave del círculo no se reparte hasta la activación y a quien
--      vote (ADR-005 D-3), pero queda anotado frente a T-03.
--   5. El tipo lo declara la solicitud (`org_kind`, por defecto `DISTRIBUIDOR`) y el operador puede
--      corregirlo mientras está en revisión; el círculo y la invitante no los toca nadie desde el cliente.
--
-- Escrito por Claude Code (Opus 5.5), a mano (`CLAUDE.md` §3).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1 · La solicitud lleva el tipo declarado y, si viene invitada, el círculo y quién la invitó
-- -----------------------------------------------------------------------------
alter table public.registration_requests
  add column if not exists org_kind             text not null default 'DISTRIBUIDOR',
  add column if not exists origin_circle_id     uuid references public.circles (id),
  add column if not exists invited_by_org_id    uuid references public.organizations (id),
  add column if not exists invited_by_member_id uuid;

alter table public.registration_requests drop constraint if exists registration_requests_org_kind_chk;
alter table public.registration_requests
  add constraint registration_requests_org_kind_chk check (org_kind in ('DISTRIBUIDOR', 'OTRA'));
alter table public.registration_requests drop constraint if exists registration_requests_invite_chk;
alter table public.registration_requests
  add constraint registration_requests_invite_chk check (
    (origin_circle_id is null and invited_by_org_id is null and invited_by_member_id is null)
    or (origin_circle_id is not null and invited_by_org_id is not null and invited_by_member_id is not null));

comment on column public.registration_requests.org_kind is
  'add-trade-circles (0087): tipo declarado en el formulario; el operador lo confirma o lo corrige en revisión.';
comment on column public.registration_requests.origin_circle_id is
  'add-trade-circles (0087): círculo desde el que se invitó (CIRCLE_INVITE). Lo pone attach_circle_invitation.';

-- La guardia de 0028, con dos reglas más: el operador corrige el tipo solo en revisión, y la invitación no
-- la toca nadie desde el cliente. El cuerpo no nombra tablas (F-155).
create or replace function app.guard_registration_request()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
begin
  if current_user in ('service_role','postgres') or auth.uid() is null then
    return new;
  end if;

  if not app.is_platform_operator() then
    raise exception 'Solo un Operador de Plataforma decide una solicitud de registro (operator-approval).';
  end if;

  if new.state is distinct from old.state then
    if not (
         (old.state = 'PENDING_REVIEW' and new.state in ('INVITED_APPROVED','REJECTED','CANCELLED'))
      or (old.state = 'REJECTED'       and new.state = 'PENDING_REVIEW')
    ) then
      raise exception
        'Transicion no permitida: % -> %. Desde PENDING_REVIEW se aprueba, se rechaza o se cancela; un rechazo se puede devolver a revision, y nada mas.',
        old.state, new.state;
    end if;
  end if;

  if new.org_name            is distinct from old.org_name
  or new.country             is distinct from old.country
  or new.applicant_full_name is distinct from old.applicant_full_name
  or new.applicant_email     is distinct from old.applicant_email
  or new.applicant_phone     is distinct from old.applicant_phone
  or new.website             is distinct from old.website
  or new.submitted_at        is distinct from old.submitted_at then
    raise exception 'Los datos del formulario de solicitud no se editan desde el panel: el Operador decide, no corrige.';
  end if;

  -- 0087: la invitación es del canje, no del panel.
  if new.origin_circle_id     is distinct from old.origin_circle_id
  or new.invited_by_org_id    is distinct from old.invited_by_org_id
  or new.invited_by_member_id is distinct from old.invited_by_member_id then
    raise exception 'El círculo de origen y la empresa que invitó no se editan desde el panel.';
  end if;

  -- 0087: el tipo de empresa lo confirma el Operador mientras revisa, no después.
  if new.org_kind is distinct from old.org_kind and old.state <> 'PENDING_REVIEW' then
    raise exception 'El tipo de empresa se confirma durante la revisión de la solicitud.';
  end if;

  if new.state is distinct from old.state then
    if new.state = 'PENDING_REVIEW' then
      new.decided_by      := null;
      new.decided_at      := null;
      new.rejection_reason := null;
    else
      new.decided_by := auth.uid();
      new.decided_at := now();
    end if;
  else
    new.decided_by := old.decided_by;
    new.decided_at := old.decided_at;
  end if;

  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 2 · El token `CIRCLE_INVITE` (como 0040: hash, 7 días, un uso)
-- -----------------------------------------------------------------------------
alter table public.access_tokens
  add column if not exists circle_id uuid references public.circles (id),
  add column if not exists inviter_org_id uuid references public.organizations (id);

alter table public.access_tokens drop constraint if exists access_tokens_purpose_chk;
alter table public.access_tokens
  add constraint access_tokens_purpose_chk
  check (purpose in ('REGISTRATION', 'MEMBER_INVITATION', 'CIRCLE_INVITE'));

alter table public.access_tokens drop constraint if exists access_tokens_target_chk;
alter table public.access_tokens
  add constraint access_tokens_target_chk check (
    case purpose
      when 'REGISTRATION'      then registration_request_id is not null and member_invitation_id is null
                                    and circle_id is null
      when 'MEMBER_INVITATION' then member_invitation_id is not null and registration_request_id is null
                                    and circle_id is null
      when 'CIRCLE_INVITE'     then circle_id is not null and inviter_org_id is not null
                                    and created_by is not null and member_invitation_id is null
      else false
    end
  );

-- El ADMIN de una empresa ACTIVA de un círculo FORMANDOSE o ACTIVO (decisión 2). Devuelve el token una sola
-- vez; la base guarda solo su sha256.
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
                    and c.status in ('FORMANDOSE', 'ACTIVO')) then
    raise exception 'Solo una empresa ACTIVA de un círculo que se forma o está activo invita a un tercero';
  end if;

  v_token := replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', '');

  insert into public.access_tokens (purpose, token_hash, circle_id, inviter_org_id, created_by)
  values ('CIRCLE_INVITE', encode(sha256(convert_to(v_token, 'UTF8')), 'hex'), p_circle_id, v_org, auth.uid())
  returning access_tokens.expires_at into v_exp;

  return query select v_token, v_exp;
end;
$$;

revoke execute on function public.issue_circle_invitation(uuid) from public, anon;
grant  execute on function public.issue_circle_invitation(uuid) to authenticated;

-- La función de servicio del formulario la llama tras insertar la solicitud (decisión 1). Un error único
-- que no nombra el círculo para el token que no existe, ya usado, revocado, caducado, de un círculo que ya
-- no admite o de una invitante que ya no está ACTIVA (third-party-invitation#3).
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
                    and c.status in ('FORMANDOSE', 'ACTIVO')
                    and m.org_id = t.inviter_org_id
                    and m.status = 'ACTIVA')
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

revoke execute on function public.attach_circle_invitation(uuid, text) from public, anon, authenticated;
grant  execute on function public.attach_circle_invitation(uuid, text) to service_role;

-- -----------------------------------------------------------------------------
-- 3 · Al crear la empresa: su tipo y su entrada en el círculo de origen
-- -----------------------------------------------------------------------------
-- Interna: la llama `register_organization`. Decisión 3: si el círculo ya no admite, no hace nada.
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
  if v_estado not in ('FORMANDOSE', 'ACTIVO')
     or not exists (select 1 from public.circle_members
                     where circle_id = r.origin_circle_id and org_id = r.invited_by_org_id and status = 'ACTIVA') then
    return;
  end if;

  if v_estado = 'FORMANDOSE' then
    -- Fundadora que tiene que aceptar ella (accept_circle), como las demás (decisión 4).
    insert into public.circle_members (circle_id, org_id, status, via)
    values (r.origin_circle_id, p_org, 'PROPUESTA', 'FUNDADORA');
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

revoke execute on function app.circle_admit_invited(uuid, uuid) from public, anon, authenticated;

-- `register_organization`: la firma y las validaciones de 0043, sin cambios; al final, el tipo de la
-- solicitud y la entrada en el círculo.
create or replace function public.register_organization(
  p_token                text,
  p_user_id              uuid,
  p_admin_email          text,
  p_admin_name           text,
  p_legal_name           text,
  p_tax_id               text,
  p_address              text,
  p_postal_code          text,
  p_country              text,
  p_contact_email        text,
  p_contact_phone        text,
  p_website              text,
  p_operating_countries  text[],
  p_brands               text[],
  p_inventory_visibility text
)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_email     text := lower(btrim(coalesce(p_admin_email, '')));
  v_contact   text := lower(btrim(coalesce(p_contact_email, '')));
  v_legal     text := btrim(coalesce(p_legal_name, ''));
  v_tax       text := btrim(coalesce(p_tax_id, ''));
  v_address   text := btrim(coalesce(p_address, ''));
  v_postal    text := btrim(coalesce(p_postal_code, ''));
  v_phone     text := btrim(coalesce(p_contact_phone, ''));
  v_website   text := nullif(btrim(coalesce(p_website, '')), '');
  v_name      text := btrim(coalesce(p_admin_name, ''));
  v_country   text := upper(btrim(coalesce(p_country, '')));
  v_countries text[];
  v_brands    text[];
  v_request   uuid;
  v_org       uuid;
  v_kind      text;
  c           text;
  b           text;
begin
  if char_length(v_legal) not between 5 and 120 then
    raise exception 'Datos no validos: el nombre legal tiene entre 5 y 120 caracteres.';
  end if;
  if char_length(v_tax) not between 1 and 20 then
    raise exception 'Datos no validos: el NIF/CIF tiene entre 1 y 20 caracteres.';
  end if;
  if char_length(v_address) not between 1 and 150 then
    raise exception 'Datos no validos: la direccion tiene entre 1 y 150 caracteres.';
  end if;
  if char_length(v_postal) not between 1 and 10 then
    raise exception 'Datos no validos: el codigo postal tiene entre 1 y 10 caracteres.';
  end if;
  if app.continent_of(v_country) is null then
    raise exception 'Datos no validos: el pais de sede no existe.';
  end if;
  if v_contact !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' or char_length(v_contact) > 30 then
    raise exception 'Datos no validos: el email de contacto no es valido o pasa de 30 caracteres.';
  end if;
  if v_phone !~ '^\+[0-9]{1,4}[0-9 -]{4,}$' then
    raise exception 'Datos no validos: el telefono no es valido.';
  end if;
  if v_website is not null and (v_website !~ '^https://[^[:space:]]+$' or char_length(v_website) > 200) then
    raise exception 'Datos no validos: la web tiene que empezar por https://.';
  end if;
  if v_email !~ '^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$' then
    raise exception 'Datos no validos: el email del administrador no es valido.';
  end if;
  if char_length(v_name) not between 6 and 50 then
    raise exception 'Datos no validos: el nombre del administrador tiene entre 6 y 50 caracteres.';
  end if;
  if p_inventory_visibility is null or p_inventory_visibility not in ('VISIBLE_TODOS', 'RESTRINGIDA') then
    raise exception 'Datos no validos: la visibilidad del inventario no es valida.';
  end if;

  select coalesce(array_agg(distinct upper(btrim(x))), '{}') into v_countries
    from unnest(coalesce(p_operating_countries, '{}')) as x;
  if cardinality(v_countries) < 1 then
    raise exception 'Datos no validos: hay que indicar al menos un pais de operacion.';
  end if;
  foreach c in array v_countries loop
    if app.continent_of(c) is null then
      raise exception 'Datos no validos: el pais de operacion % no existe.', c;
    end if;
  end loop;

  select coalesce(array_agg(distinct btrim(x)) filter (where btrim(x) <> ''), '{}') into v_brands
    from unnest(coalesce(p_brands, '{}')) as x;
  if cardinality(v_brands) > 20 then
    raise exception 'Datos no validos: como mucho 20 marcas.';
  end if;
  foreach b in array v_brands loop
    if char_length(b) > 60 then
      raise exception 'Datos no validos: una marca pasa de 60 caracteres.';
    end if;
  end loop;

  if p_user_id is null or not exists (select 1 from auth.users where id = p_user_id) then
    raise exception 'Datos no validos: la cuenta de acceso no existe.';
  end if;
  if exists (select 1 from public.members where lower(email) = v_email) then
    raise exception 'Este email ya tiene cuenta en Bearingworld.io.';
  end if;
  if not public.contact_email_available(v_contact, v_email) then
    raise exception 'Este email de contacto ya pertenece a otra organizacion.';
  end if;

  v_request := app.redeem_registration_token(p_token);
  if v_request is null then
    raise exception 'El enlace no es valido o ha caducado.';
  end if;

  -- 0087: el tipo que confirmó el operador; una OTRA nace sin permiso de mercado.
  select org_kind into v_kind from public.registration_requests where id = v_request;

  insert into public.organizations
    (name, legal_name, country, continent, status, inventory_visibility_mode,
     contact_phone, contact_email, address, postal_code, website,
     operating_countries, brands, org_kind, market_access)
  values
    (v_legal, v_legal, v_country, app.continent_of(v_country), 'APPROVED', p_inventory_visibility,
     v_phone, v_contact, v_address, v_postal, v_website,
     v_countries, v_brands, coalesce(v_kind, 'DISTRIBUIDOR'), coalesce(v_kind, 'DISTRIBUIDOR') = 'DISTRIBUIDOR')
  returning id into v_org;

  insert into public.organization_internal (org_id, tax_id) values (v_org, v_tax);

  insert into public.members (id, org_id, email, full_name, state)
  values (p_user_id, v_org, v_email, v_name, 'REGISTERED');

  -- 0087: si vino invitada, queda PROPUESTA en el círculo de origen.
  perform app.circle_admit_invited(v_request, v_org);

  return v_org;
end;
$$;
