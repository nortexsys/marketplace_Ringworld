-- =============================================================================
-- 0130 · El alta usa los datos aprobados; cambiar el nombre o el país vuelve a revisión (PO, 25-dic-2026)
-- =============================================================================
-- El email del administrador, el nombre legal y el país de sede son los de la solicitud que aprobó el Operador. El
-- email no se cambia en el alta. El nombre y el país sí se pueden corregir, pero la solicitud vuelve a la cola: el
-- enlace que se tenía deja de valer y el Operador, si lo aprueba, genera otro.
--
-- Escrita por Claude Code (Opus 5.6); no pasa por el arnés. Banco: `51_alta_con_los_datos_aprobados.sql`.
-- =============================================================================

-- La de 0087 con una comprobación más, tras canjear el enlace. Mismos argumentos: conserva sus permisos.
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
  v_req       public.registration_requests%rowtype;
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

  -- 0130: lo que se da de alta es lo que se aprobó. Si algo no coincide, la excepción deshace también el canje.
  select * into v_req from public.registration_requests where id = v_request;
  if v_email <> lower(btrim(v_req.applicant_email)) then
    raise exception 'Datos no validos: el email del administrador es el de la solicitud aprobada.';
  end if;
  if v_legal <> btrim(v_req.org_name) or v_country <> v_req.country then
    raise exception 'Datos no validos: el nombre y el pais son los de la solicitud aprobada; para cambiarlos, pide una revision.';
  end if;

  -- 0087: el tipo que confirmó el operador; una OTRA nace sin permiso de mercado.
  v_kind := v_req.org_kind;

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

-- Lo llama la Edge Function `register-organization` con el token del enlace, como `registration_link_validate`: quien
-- pide el cambio no tiene sesión. `false` = el enlace no vale, sin decir por qué.
create function public.request_registration_change(p_token text, p_org_name text, p_country text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_name    text := btrim(coalesce(p_org_name, ''));
  v_country text := upper(btrim(coalesce(p_country, '')));
  v_token   uuid;
  r         public.registration_requests%rowtype;
begin
  if char_length(v_name) not between 5 and 120 then
    raise exception 'Datos no validos: el nombre legal tiene entre 5 y 120 caracteres.';
  end if;
  if app.continent_of(v_country) is null then
    raise exception 'Datos no validos: el pais de sede no existe.';
  end if;

  -- La solicitud primero, como `issue_registration_link`: el mismo orden de bloqueo en los dos sitios.
  select q.* into r
    from public.registration_requests q
    join public.access_tokens t on t.registration_request_id = q.id
   where t.purpose = 'REGISTRATION'
     and t.token_hash = encode(sha256(convert_to(coalesce(p_token, ''), 'UTF8')), 'hex')
     and q.state = 'INVITED_APPROVED'
     for update of q;
  if not found then
    return false;
  end if;
  if v_name = btrim(r.org_name) and v_country = r.country then
    raise exception 'Datos no validos: el nombre y el pais son los que ya estan aprobados.';
  end if;

  update public.access_tokens t
     set revoked_at = now()
   where t.registration_request_id = r.id
     and t.token_hash = encode(sha256(convert_to(p_token, 'UTF8')), 'hex')
     and t.used_at is null
     and t.revoked_at is null
     and t.expires_at > now()
  returning t.id into v_token;
  if v_token is null then
    return false;
  end if;

  update public.registration_requests
     set org_name = v_name, country = v_country,
         state = 'PENDING_REVIEW', decided_by = null, decided_at = null
   where id = r.id;

  -- El historial dice qué ha cambiado: el Operador ve los datos nuevos en la ficha y los anteriores aquí.
  update public.registration_request_events
     set note = format('El solicitante pide cambiar los datos aprobados. Antes: %s (%s). Ahora: %s (%s).',
                       r.org_name, r.country, v_name, v_country)
   where id = (select max(e.id) from public.registration_request_events e where e.request_id = r.id);

  return true;
end;
$$;

revoke execute on function public.request_registration_change(text, text, text) from public, anon, authenticated;
grant execute on function public.request_registration_change(text, text, text) to service_role;
