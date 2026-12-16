-- =============================================================================
-- 0115 · 4B.2 · Lo que hace una persona con sus integraciones (ADR-006 D-2, D-5, D-9)
-- =============================================================================
-- Crear una credencial, ampliar su mandato, renovarla o dar de alta un webhook lo hace un ADMIN, en persona, habiendo
-- escrito su contraseña en los últimos 10 minutos. Reducir permisos y retirar no la piden: cortar tiene que ser fácil.
--
-- El secreto lo genera el navegador y aquí solo llega su SHA-256: la base no lo ve nunca.
--
-- «Contraseña reciente» sale del testigo de la sesión: GoTrue anota en `amr` cada forma de entrar con su hora.
--
-- Escrita por Claude Code (Sonnet 5.5); no pasa por el arnés. Banco: `37_webhooks_e_integraciones.sql`.
-- =============================================================================

create function app.password_recent()
returns boolean
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select exists (
    select 1
      from jsonb_array_elements(
             case when jsonb_typeof(nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'amr') = 'array'
                  then nullif(current_setting('request.jwt.claims', true), '')::jsonb -> 'amr'
                  else '[]'::jsonb end) a
     where a->>'method' = 'password'
       and (a->>'timestamp')::double precision > extract(epoch from now()) - 600);
$$;

create function app.require_integration_admin(p_password boolean)
returns uuid
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  org uuid := app.current_org_id();
begin
  if not app.is_org_admin() or not app.person_of(org) then
    raise exception 'Solo un administrador de la empresa gestiona las integraciones.' using errcode = '42501';
  end if;
  if p_password and not app.password_recent() then
    raise exception 'Escribe tu contraseña para dar este permiso: vale durante 10 minutos.'
      using errcode = '42501', hint = 'password_required';
  end if;
  return org;
end;
$$;

-- Lee un mandato de lo que manda la pantalla. Lista cerrada de campos; lo que no venga toma el valor por defecto, y
-- sin nada el mandato es de solo lectura (D-9).
create function app.mandate_from_json(p_org uuid, p_principal uuid, p_version integer, p jsonb)
returns public.principal_mandates
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  m public.principal_mandates%rowtype;
begin
  p := coalesce(p, '{}'::jsonb);
  if exists (select 1 from jsonb_object_keys(p) k
              where k not in ('actions','market','circle_ids','counterparty_ids','max_quantity',
                              'ops_per_hour','ops_per_day','searches_per_day')) then
    raise exception 'El mandato trae un campo que no existe.';
  end if;
  m.principal_id := p_principal;
  m.version := p_version;
  m.actions := case when p ? 'actions'
                    then coalesce((select array_agg(distinct a order by a) from jsonb_array_elements_text(p->'actions') a), '{}')
                    else array['read','search'] end;
  m.market := coalesce((p->>'market')::boolean, true);
  m.circle_ids := case when jsonb_typeof(p->'circle_ids') = 'array'
                       then coalesce((select array_agg(distinct c::uuid) from jsonb_array_elements_text(p->'circle_ids') c), '{}') end;
  m.counterparty_ids := case when jsonb_typeof(p->'counterparty_ids') = 'array'
                       then coalesce((select array_agg(distinct c::uuid) from jsonb_array_elements_text(p->'counterparty_ids') c), '{}') end;
  m.max_quantity := (p->>'max_quantity')::integer;
  m.ops_per_hour := coalesce((p->>'ops_per_hour')::integer, 600);
  m.ops_per_day := coalesce((p->>'ops_per_day')::integer, 5000);
  m.searches_per_day := coalesce((p->>'searches_per_day')::integer, 500);
  m.created_by_member_id := auth.uid();
  m.created_at := now();
  return m;
end;
$$;

-- ¿`n` permite algo que `o` no permitía?
create function app.mandate_widens(o public.principal_mandates, n public.principal_mandates)
returns boolean
language sql
immutable
as $$
  select not (n.actions <@ o.actions)
      or (n.market and not o.market)
      or (o.circle_ids is not null and (n.circle_ids is null or not (n.circle_ids <@ o.circle_ids)))
      or (o.counterparty_ids is not null and (n.counterparty_ids is null or not (n.counterparty_ids <@ o.counterparty_ids)))
      or (o.max_quantity is not null and (n.max_quantity is null or n.max_quantity > o.max_quantity))
      or n.ops_per_hour > o.ops_per_hour
      or n.ops_per_day > o.ops_per_day
      or n.searches_per_day > o.searches_per_day;
$$;

-- ── Lo que llama la pantalla ─────────────────────────────────────────────────

create function public.integration_create_credential(p_name text, p_secret_hash text, p_mandate jsonb default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  org   uuid := app.require_integration_admin(true);
  nuevo uuid;
  m     public.principal_mandates%rowtype;
begin
  if p_secret_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'El resumen del secreto no tiene la forma esperada.';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'El nombre va de 1 a 60 caracteres.';
  end if;
  perform 1 from public.organizations where id = org for update;
  if (select count(*) from public.technical_principals
       where org_id = org and kind = 'CREDENCIAL' and state = 'ACTIVO') >= 10 then
    raise exception 'Como mucho diez credenciales activas por empresa: retira alguna antes.';
  end if;

  insert into public.technical_principals
    (org_id, kind, name, state, secret_hash, expires_at, approved_by_member_id, approved_at)
  values
    (org, 'CREDENCIAL', btrim(p_name), 'ACTIVO', decode(p_secret_hash, 'hex'), now() + interval '1 year', auth.uid(), now())
  returning id into nuevo;

  m := app.mandate_from_json(org, nuevo, 1, p_mandate);
  insert into public.principal_mandates select (m).*;
  insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
  values (org, nuevo, 1, auth.uid(), 'credential.created', 200, 'ok');
  return nuevo;
end;
$$;

create function public.integration_set_mandate(p_principal uuid, p_mandate jsonb)
returns integer
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  org   uuid := app.require_integration_admin(false);
  viejo public.principal_mandates%rowtype;
  m     public.principal_mandates%rowtype;
begin
  -- Bloqueo exclusivo: espera a las peticiones en curso, que lo tienen compartido.
  perform 1 from public.technical_principals
    where id = p_principal and org_id = org and state = 'ACTIVO' for update;
  if not found then
    raise exception 'Esa credencial no existe o está retirada.';
  end if;
  viejo := app.mandate_of(p_principal);
  m := app.mandate_from_json(org, p_principal, coalesce(viejo.version, 0) + 1, p_mandate);
  if viejo.principal_id is null or app.mandate_widens(viejo, m) then
    perform app.require_integration_admin(true);
  end if;

  insert into public.principal_mandates select (m).*;
  insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
  values (org, p_principal, m.version, auth.uid(),
          case when viejo.principal_id is null or app.mandate_widens(viejo, m) then 'mandate.widened' else 'mandate.reduced' end,
          200, 'ok');
  return m.version;
end;
$$;

create function public.integration_rotate_credential(p_principal uuid, p_secret_hash text)
returns timestamptz
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  org uuid := app.require_integration_admin(true);
  v   timestamptz;
begin
  if p_secret_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'El resumen del secreto no tiene la forma esperada.';
  end if;
  update public.technical_principals
     set secret_hash = decode(p_secret_hash, 'hex'), expires_at = now() + interval '1 year'
   where id = p_principal and org_id = org and kind = 'CREDENCIAL' and state = 'ACTIVO'
  returning expires_at into v;
  if not found then
    raise exception 'Esa credencial no existe o está retirada.';
  end if;
  insert into public.integration_audit (org_id, principal_id, member_id, action, status, code)
  values (org, p_principal, auth.uid(), 'credential.renewed', 200, 'ok');
  return v;
end;
$$;

create function public.integration_revoke_principal(p_principal uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  org uuid := app.require_integration_admin(false);
begin
  update public.technical_principals
     set state = 'REVOCADO', revoked_at = now()
   where id = p_principal and org_id = org and state <> 'REVOCADO';
  if not found then
    raise exception 'Esa credencial no existe o ya está retirada.';
  end if;
  insert into public.integration_audit (org_id, principal_id, member_id, action, status, code)
  values (org, p_principal, auth.uid(), 'credential.revoked', 200, 'ok');
end;
$$;

create function public.integration_create_webhook(p_url text)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  org   uuid := app.require_integration_admin(true);
  nuevo uuid;
begin
  if p_url is null or char_length(p_url) > 500 or p_url !~ '^https://[^/@\s?#]+([/?#]\S*)?$' then
    raise exception 'La dirección tiene que empezar por https:// y no llevar usuario ni contraseña.';
  end if;
  perform 1 from public.organizations where id = org for update;
  if (select count(*) from public.webhook_endpoints where org_id = org and state = 'ACTIVO') >= 5 then
    raise exception 'Como mucho cinco avisos activos por empresa: retira alguno antes.';
  end if;
  insert into public.webhook_endpoints (org_id, url, created_by_member_id) values (org, p_url, auth.uid())
  returning id into nuevo;
  insert into public.integration_audit (org_id, member_id, action, object_id, status, code)
  values (org, auth.uid(), 'webhook.created', nuevo, 200, 'ok');
  return nuevo;
end;
$$;

create function public.integration_revoke_webhook(p_endpoint uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  org uuid := app.require_integration_admin(false);
begin
  update public.webhook_endpoints
     set state = 'RETIRADO', revoked_at = now()
   where id = p_endpoint and org_id = org and state = 'ACTIVO';
  if not found then
    raise exception 'Ese aviso no existe o ya está retirado.';
  end if;
  insert into public.integration_audit (org_id, member_id, action, object_id, status, code)
  values (org, auth.uid(), 'webhook.revoked', p_endpoint, 200, 'ok');
end;
$$;

-- Todo lo que pinta la pantalla, de una vez. Solo ADMIN. Sin ningún resumen de secreto.
create function public.integration_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  org uuid := app.require_integration_admin(false);
begin
  return jsonb_build_object(
    'credentials', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', tp.id, 'name', tp.name, 'kind', tp.kind, 'state', tp.state,
               'created_at', tp.created_at, 'expires_at', tp.expires_at, 'revoked_at', tp.revoked_at,
               'mandate', (select to_jsonb(m) - 'principal_id' - 'created_by_member_id'
                             from public.principal_mandates m
                            where m.principal_id = tp.id order by m.version desc limit 1))
             order by tp.created_at desc)
        from public.technical_principals tp
       where tp.org_id = org), '[]'::jsonb),
    'webhooks', coalesce((
      select jsonb_agg(jsonb_build_object(
               'id', w.id, 'url', w.url, 'state', w.state, 'created_at', w.created_at,
               'pending', (select count(*) from public.webhook_deliveries d
                            where d.endpoint_id = w.id and d.delivered_at is null and d.failed_at is null),
               'failed', (select count(*) from public.webhook_deliveries d
                           where d.endpoint_id = w.id and d.failed_at is not null),
               'last_delivered_at', (select max(d.delivered_at) from public.webhook_deliveries d where d.endpoint_id = w.id))
             order by w.created_at desc)
        from public.webhook_endpoints w
       where w.org_id = org and w.state = 'ACTIVO'), '[]'::jsonb),
    'activity', coalesce((
      select jsonb_agg(x.j order by x.id desc)
        from (select a.id, jsonb_build_object(
                       'id', a.id, 'occurred_at', a.occurred_at, 'action', a.action, 'status', a.status, 'code', a.code,
                       'credential', tp.name,
                       'member', coalesce(nullif(btrim(me.full_name), ''), me.email)) as j
                from public.integration_audit a
                left join public.technical_principals tp on tp.id = a.principal_id
                left join public.members me on me.id = a.member_id
               where a.org_id = org
               order by a.id desc
               limit 100) x), '[]'::jsonb));
end;
$$;

-- «Avisa a toda la empresa» (D-5): cualquier miembro activo ve qué permisos se han dado a sistemas en los últimos
-- 30 días, con quién lo hizo. Mientras no haya proveedor de correo, el aviso es este.
create function public.integration_notices()
returns table (occurred_at timestamptz, action text, credential text, member text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.occurred_at, a.action, tp.name, coalesce(nullif(btrim(me.full_name), ''), me.email)
    from public.integration_audit a
    left join public.technical_principals tp on tp.id = a.principal_id
    left join public.members me on me.id = a.member_id
   where app.is_active_member()
     and a.org_id = app.current_org_id()
     and a.action in ('credential.created','credential.renewed','mandate.widened','webhook.created')
     and a.occurred_at > now() - interval '30 days'
   order by a.id desc
   limit 20;
$$;

-- Cómo se llama el sistema que firmó algo que puedo ver: la pantalla dice «Sistema de <empresa>», nunca una persona.
create function public.integration_principal_names(p_ids uuid[])
returns table (id uuid, name text, org_name text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select tp.id, tp.name, o.name
    from public.technical_principals tp
    join public.organizations o on o.id = tp.org_id
   where tp.id = any (p_ids)
     and app.is_active_member()
     and exists (select 1 from public.thread_items i
                  where i.sender_principal_id = tp.id and app.can_access_thread(i.thread_id));
$$;

-- ── Privilegios ──────────────────────────────────────────────────────────────

revoke execute on function
  app.password_recent(),
  app.require_integration_admin(boolean),
  app.mandate_from_json(uuid, uuid, integer, jsonb),
  app.mandate_widens(public.principal_mandates, public.principal_mandates)
  from public, anon, authenticated, service_role;

revoke execute on function
  public.integration_create_credential(text, text, jsonb),
  public.integration_set_mandate(uuid, jsonb),
  public.integration_rotate_credential(uuid, text),
  public.integration_revoke_principal(uuid),
  public.integration_create_webhook(text),
  public.integration_revoke_webhook(uuid),
  public.integration_overview(),
  public.integration_notices(),
  public.integration_principal_names(uuid[])
  from public, anon, service_role;

grant execute on function
  public.integration_create_credential(text, text, jsonb),
  public.integration_set_mandate(uuid, jsonb),
  public.integration_rotate_credential(uuid, text),
  public.integration_revoke_principal(uuid),
  public.integration_create_webhook(text),
  public.integration_revoke_webhook(uuid),
  public.integration_overview(),
  public.integration_notices(),
  public.integration_principal_names(uuid[])
  to authenticated;
