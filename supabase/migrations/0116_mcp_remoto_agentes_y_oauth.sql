-- =============================================================================
-- 0116 · 4B.3 · El MCP remoto: clientes OAuth, consentimiento, testigos y el AGENTE en la API
-- =============================================================================
-- change `add-remote-mcp` (design §2, §2.1, §2.2, §3), ADR-006 D-2, D-5, D-10, D-12.
--
-- Una IA entra como un AGENTE (`technical_principals.kind = 'AGENTE'`, 0111) que actúa por la persona que lo aprobó
-- en la web. El agente ES la concesión: su `expires_at` (aprobación + 90 días) es la caducidad fija, que ni el uso ni
-- la rotación del refresco alargan; solo la mueve una persona al renovar.
--
--   · El servidor de autorización (api-publica, rol `ringworld_api`) solo llama a `api.oauth_*` y a `api.call`.
--   · La web llama a `public.oauth_consent_*` y a `public.integration_*_agent(s)` con la sesión de la persona.
--   · De códigos y testigos la base guarda solo el SHA-256. El código lo genera la base al aprobar; los testigos se
--     derivan del código (o del refresco que se rota) y de una sal aleatoria, y se devuelven una vez. Por eso, dentro
--     del periodo de gracia, repetir el refresco antiguo devuelve el mismo par sin guardarlo en claro (design §2.2).
--   · `api.call` admite el AGENTE por su testigo de acceso, con el mandato fijo {search, read, inquiry.create} y
--     filtrando por lo que ve su persona (ADR-002 D-8, I-P11), no solo por su empresa.
--
-- Escrita por Claude Code (Opus 5.5); no pasa por el arnés. Banco: `38_mcp_remoto.sql`.
-- =============================================================================

-- ── 1 · Ayudas puras ─────────────────────────────────────────────────────────

-- El mandato de un agente remoto (ADR-006 D-10, columna «AGENTE por MCP remoto»). Ordenado como lo guarda
-- `app.mandate_from_json` (0115).
create function app.agent_actions()
returns text[]
language sql
immutable
as $$
  select array['inquiry.create', 'read', 'search']::text[];
$$;

-- Las direcciones de vuelta que se admiten (design §2.2): las de Claude en la web y el bucle local de RFC 8252 con
-- camino `/callback`, en cualquier puerto. Ni consulta ni fragmento.
create function app.oauth_redirect_allowed(p_uri text)
returns boolean
language sql
immutable
as $$
  select coalesce(
           p_uri in ('https://claude.ai/api/mcp/auth_callback', 'https://claude.com/api/mcp/auth_callback')
           or (p_uri ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]{1,5})?/callback$'
               and coalesce(substring(p_uri from '^http://[^/:]+:([0-9]{1,5})/callback$')::integer, 80)
                   between 1 and 65535),
         false);
$$;

create function app.oauth_redirect_uris_ok(p_uris text[])
returns boolean
language sql
immutable
as $$
  select coalesce(bool_and(app.oauth_redirect_allowed(u)), false) from unnest(p_uris) u;
$$;

-- Un bucle local sin el puerto; nulo para cualquier otra dirección.
create function app.oauth_loopback_key(p_uri text)
returns text
language sql
immutable
as $$
  select case when p_uri ~ '^http://(localhost|127\.0\.0\.1)(:[0-9]{1,5})?/callback$'
              then regexp_replace(p_uri, '^(http://[^/:]+)(:[0-9]{1,5})?/callback$', '\1/callback') end;
$$;

-- ¿Pide el cliente una de sus direcciones? Exacta; en el bucle local, mismo anfitrión y camino con otro puerto.
create function app.oauth_redirect_matches(p_registered text[], p_uri text)
returns boolean
language sql
immutable
as $$
  select coalesce(
           app.oauth_redirect_allowed(p_uri)
           and (p_uri = any (p_registered)
                or (app.oauth_loopback_key(p_uri) is not null
                    and app.oauth_loopback_key(p_uri) = any (select app.oauth_loopback_key(r) from unnest(p_registered) r))),
         false);
$$;

-- PKCE S256 (RFC 7636): base64url sin relleno del SHA-256 del verificador.
create function app.oauth_s256(p_verifier text)
returns text
language sql
immutable
as $$
  select translate(rtrim(encode(sha256(convert_to(p_verifier, 'UTF8')), 'base64'), '='), '+/', '-_');
$$;

-- 32 bytes impredecibles. `gen_random_uuid` es del núcleo y usa el generador fuerte; en Supabase pgcrypto vive en
-- `extensions` y no se depende de él.
create function app.oauth_random()
returns bytea
language sql
volatile
as $$
  select sha256(convert_to(gen_random_uuid()::text || gen_random_uuid()::text || gen_random_uuid()::text, 'UTF8'));
$$;

create function app.try_uuid(p text)
returns uuid
language sql
immutable
as $$
  select case when p ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then p::uuid end;
$$;

-- La sesión de GoTrue de quien llama (claim `session_id`): enlaza el consentimiento a una sesión, no solo a una persona.
create function app.jwt_session_id()
returns text
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select nullif(btrim(coalesce(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id', '')), '');
$$;

-- ── 2 · Tablas ───────────────────────────────────────────────────────────────

-- Registro dinámico (RFC 7591), sin secreto. Un cliente no da ningún acceso: solo puede pedir consentimiento.
create table public.oauth_clients (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (char_length(btrim(name)) between 1 and 100 and name !~ '[[:cntrl:]]'),
  redirect_uris text[] not null check (cardinality(redirect_uris) between 1 and 5 and app.oauth_redirect_uris_ok(redirect_uris)),
  created_at    timestamptz not null default now()
);

comment on table public.oauth_clients is
  'Clientes OAuth del MCP remoto (add-remote-mcp). El nombre lo escribe el cliente: es dato ajeno.';

-- Una autorización pedida y aún sin decidir. La reclama la primera sesión de persona que la abre.
create table public.oauth_requests (
  id                uuid primary key default gen_random_uuid(),
  client_id         uuid not null references public.oauth_clients (id) on delete cascade,
  redirect_uri      text not null check (app.oauth_redirect_allowed(redirect_uri)),
  code_challenge    text not null check (code_challenge ~ '^[A-Za-z0-9_-]{43}$'),
  scope             text[] not null check (scope <@ array['mcp:read', 'offline_access'] and 'mcp:read' = any (scope)),
  resource          text check (resource is null or char_length(resource) between 1 and 500),
  client_state      text check (client_state is null or char_length(client_state) between 1 and 500),
  member_id         uuid references public.members (id) on delete cascade,
  session_id        text check (session_id is null or char_length(session_id) <= 200),
  screen_state_hash bytea check (screen_state_hash is null or octet_length(screen_state_hash) = 32),
  principal_id      uuid references public.technical_principals (id) on delete cascade,
  created_at        timestamptz not null default now(),
  expires_at        timestamptz not null default now() + interval '10 minutes',
  decided_at        timestamptz
);
create index oauth_requests_expires_idx on public.oauth_requests (expires_at);

-- La concesión: un agente, su cliente, su código de un solo uso y lo que se concedió.
create table public.oauth_grants (
  principal_id    uuid primary key references public.technical_principals (id) on delete cascade,
  client_id       uuid not null references public.oauth_clients (id) on delete restrict,
  redirect_uri    text not null,
  code_challenge  text not null,
  scope           text[] not null,
  resource        text,
  code_hash       bytea not null unique check (octet_length(code_hash) = 32),
  code_expires_at timestamptz not null,
  code_used_at    timestamptz,
  created_at      timestamptz not null default now()
);
create index oauth_grants_client_idx on public.oauth_grants (client_id);

-- Testigos: solo su SHA-256. El de acceso caduca a la hora (o antes, con la concesión); el de refresco vale mientras
-- valga la concesión y se usa una vez: `child_salt` es la sal de lo que se emitió al rotarlo.
create table public.oauth_tokens (
  token_hash   bytea primary key check (octet_length(token_hash) = 32),
  principal_id uuid not null references public.oauth_grants (principal_id) on delete cascade,
  kind         text not null check (kind in ('access', 'refresh')),
  expires_at   timestamptz,
  parent_hash  bytea check (parent_hash is null or octet_length(parent_hash) = 32),
  used_at      timestamptz,
  child_salt   bytea check (child_salt is null or octet_length(child_salt) = 32),
  created_at   timestamptz not null default now(),
  constraint oauth_tokens_shape_chk check (
    case kind when 'access' then expires_at is not null and used_at is null and child_salt is null
              else expires_at is null and (used_at is null) = (child_salt is null) end)
);
create index oauth_tokens_principal_idx on public.oauth_tokens (principal_id, kind);

comment on table public.oauth_tokens is
  'SHA-256 de los testigos de los agentes (ADR-006 D-2). Ningún testigo en claro.';

do $$
declare t text;
begin
  foreach t in array array['oauth_clients', 'oauth_requests', 'oauth_grants', 'oauth_tokens'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end
$$;

-- ── 3 · El agente: si vale, revocarlo, y lo que no cambia ────────────────────

-- Vale si está ACTIVO y sin caducar, su empresa está aprobada y su persona sigue activa en ella (I-P4, D-12).
create function app.agent_usable(p_p public.technical_principals)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((p_p).kind = 'AGENTE' and (p_p).state = 'ACTIVO' and (p_p).expires_at > now(), false)
     and exists (select 1 from public.organizations o where o.id = (p_p).org_id and o.status = 'APPROVED')
     and exists (select 1 from public.members m
                  where m.id = (p_p).acts_for_member_id and m.org_id = (p_p).org_id and m.state = 'ACTIVE');
$$;

-- Revoca la concesión entera y lo deja en la auditoría. `p_code` dice por qué.
create function app.agent_revoke(p_principal uuid, p_member uuid, p_code text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid;
begin
  update public.technical_principals
     set state = 'REVOCADO', revoked_at = now()
   where id = p_principal and kind = 'AGENTE' and state <> 'REVOCADO'
  returning org_id into v_org;
  if v_org is null then
    return false;
  end if;
  insert into public.integration_audit (org_id, principal_id, member_id, action, status, code)
  values (v_org, p_principal, p_member, 'agent.revoked', 200, p_code);
  return true;
end;
$$;

-- El mandato de un agente lo pone la base al aprobar y no cambia: ninguna petición, ni de un ADMIN, lo amplía.
create function app.guard_agent_mandate()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if exists (select 1 from public.technical_principals tp
                where tp.id in (new.principal_id, old.principal_id) and tp.kind = 'AGENTE') then
      raise exception 'El mandato de un agente de IA lo fija la base y no cambia (ADR-006 D-10, D-12).' using errcode = '42501';
    end if;
    return new;
  end if;
  if exists (select 1 from public.technical_principals tp where tp.id = new.principal_id and tp.kind = 'AGENTE')
     and (new.version <> 1 or new.actions is distinct from app.agent_actions() or not new.market
          or new.circle_ids is not null or new.counterparty_ids is not null or new.max_quantity is not null) then
    raise exception 'El mandato de un agente de IA lo fija la base y no cambia: buscar, leer y consultar sin comentario (ADR-006 D-10, D-12).'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger principal_mandates_agent_fixed before insert or update on public.principal_mandates
  for each row execute function app.guard_agent_mandate();

-- Si la persona deja de estar activa, sus agentes caen y no vuelven aunque se la reactive (design §3).
create function app.agents_fall_with_person()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.state = 'ACTIVE' and new.state is distinct from 'ACTIVE' then
    perform app.agent_revoke(tp.id, new.id, 'person_inactive')
       from public.technical_principals tp
      where tp.acts_for_member_id = new.id and tp.kind = 'AGENTE' and tp.state <> 'REVOCADO';
  end if;
  return null;
end;
$$;

create trigger members_agents_fall after update of state on public.members
  for each row execute function app.agents_fall_with_person();

-- ── 4 · Lo que ve una persona (ADR-002 D-8), para su agente (I-P11) ──────────
-- El mismo criterio que las políticas de la web, con el miembro como argumento: `thread_items_select_participant`
-- (0019, 0051) y `app.order_access` (0099). Que la empresa participe y el círculo se lea ya lo comprueba
-- `app.api_dispatch`.

create function app.member_sees_item_for(p_member uuid, p_item public.thread_items)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.members m
     where m.id = p_member
       and (not app.org_scope_on(m.org_id)
            or m.visibility_scope = 'ORG_METADATA'
            or exists (select 1 from public.thread_item_keys k
                        where k.item_id = (p_item).id and k.recipient_member_id = m.id)));
$$;

create function app.member_sees_order_for(p_member uuid, p_order public.orders)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.members m
     where m.id = p_member
       and m.org_id in ((p_order).customer_org_id, (p_order).supplier_org_id)
       and (not app.org_scope_on(m.org_id)
            or m.role = 'ADMIN'
            or m.visibility_scope = 'ORG_METADATA'
            or exists (select 1 from public.order_keys k
                        where k.order_id = (p_order).id and k.recipient_member_id = m.id)));
$$;

-- ── 5 · Las operaciones, con el filtro del miembro ───────────────────────────
-- El cuerpo de 0113 sin más cambio que `v_persona` y sus cinco condiciones: para una CREDENCIAL es nulo y todo
-- queda igual.

create or replace function app.api_dispatch(p_p public.technical_principals, p_m public.principal_mandates, p_op text, p_args jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  yo      uuid := (p_p).org_id;
  v_persona uuid := (p_p).acts_for_member_id;
  v_id    uuid;
  v_lim   integer := least(greatest(coalesce((p_args->>'limit')::integer, 50), 1), 100);
  v_ref   text;
  v_type  text;
  v_from  timestamptz;
  v_ped   public.orders%rowtype;
  v_item  public.thread_items%rowtype;
  v_hilo  public.threads%rowtype;
  v_linea public.inventory_lines%rowtype;
  v_circ  uuid;
  v_qty   integer;
  v_out   jsonb;
  v_new   record;
begin
  case p_op

  when 'me' then
    return jsonb_build_object('status', 200, 'body', jsonb_build_object(
      'credential', jsonb_build_object('id', (p_p).id, 'name', (p_p).name, 'expires_at', (p_p).expires_at),
      'organization', (select jsonb_build_object('id', o.id, 'name', o.name) from public.organizations o where o.id = yo),
      'mandate', jsonb_build_object(
        'version', (p_m).version, 'actions', to_jsonb((p_m).actions), 'market', (p_m).market,
        'circle_ids', to_jsonb((p_m).circle_ids), 'counterparty_ids', to_jsonb((p_m).counterparty_ids),
        'max_quantity', (p_m).max_quantity, 'operations_per_hour', (p_m).ops_per_hour,
        'operations_per_day', (p_m).ops_per_day, 'searches_per_day', (p_m).searches_per_day)));

  when 'search' then
    v_ref := coalesce(app.normalize_ref(p_args->>'ref'), '');
    -- Por referencia y con tope: tres caracteres como mínimo y 50 líneas como máximo (B-20).
    if char_length(v_ref) < 3 then
      raise exception 'La referencia necesita al menos 3 letras o cifras.' using errcode = 'RW422';
    end if;
    select coalesce(jsonb_agg(x.j order by x.quantity desc, x.id), '[]'::jsonb) into v_out
      from (
        select l.id, l.quantity, jsonb_build_object(
                 'line_id', l.id, 'part_number', l.part_number, 'brand', l.brand, 'quantity', l.quantity,
                 'lead_time_days', l.lead_time_days, 'location_country', l.location_country,
                 'last_upload_at', l.last_upload_at,
                 'organization', jsonb_build_object('id', o.id, 'name', o.name, 'country', o.country),
                 'scopes', jsonb_build_object(
                    'market', (p_m).market and app.mandate_allows(p_m, o.id, null)
                              and app.line_visible_in_scope(l.id, null)
                              and o.id in (select app.market_inventory_owner_ids_for(yo)),
                    'circle_ids', coalesce((
                       select jsonb_agg(distinct s.circle_id)
                         from app.partner_circle_scopes_for(yo) s
                        where s.org_id = o.id and app.mandate_allows(p_m, o.id, s.circle_id)
                          and app.line_visible_in_scope(l.id, s.circle_id)), '[]'::jsonb))) as j
          from public.inventory_lines l
          join public.organizations o on o.id = l.org_id
         where l.status = 'PUBLISHED'
           and l.part_key like v_ref || '%'
           and l.org_id <> yo
           and l.quantity >= coalesce((p_args->>'min_quantity')::integer, 0)
           and (nullif(btrim(p_args->>'brand'), '') is null or upper(btrim(l.brand)) = upper(btrim(p_args->>'brand')))
           and app.line_visible_to_org(l, yo)
         order by l.quantity desc, l.id
         limit least(v_lim, 50)
      ) x
     where (x.j->'scopes'->>'market')::boolean or jsonb_array_length(x.j->'scopes'->'circle_ids') > 0;
    return jsonb_build_object('status', 200, 'body', jsonb_build_object('items', v_out));

  when 'orders.list' then
    v_from := (p_args->>'changed_since')::timestamptz;
    select coalesce(jsonb_agg(app.api_order_json(x, yo) order by x.status_changed_at, x.id), '[]'::jsonb) into v_out
      from (
        select o.* from public.orders o
         where yo in (o.customer_org_id, o.supplier_org_id)
           and app.mandate_allows(p_m, case when o.customer_org_id = yo then o.supplier_org_id else o.customer_org_id end,
                                  o.circle_id)
           and (v_persona is null or app.member_sees_order_for(v_persona, o))
           and (v_from is null or o.status_changed_at >= v_from)
         order by o.status_changed_at, o.id
         limit v_lim
      ) x;
    return jsonb_build_object('status', 200, 'body', jsonb_build_object('items', v_out));

  when 'orders.get', 'orders.number', 'orders.deliver' then
    v_id := (p_args->>'id')::uuid;
    select * into v_ped from public.orders where id = v_id;
    if not found or yo not in (v_ped.customer_org_id, v_ped.supplier_org_id)
       or not app.mandate_allows(p_m, case when v_ped.customer_org_id = yo then v_ped.supplier_org_id
                                           else v_ped.customer_org_id end, v_ped.circle_id)
       or (v_persona is not null and not app.member_sees_order_for(v_persona, v_ped)) then
      raise exception 'Pedido no encontrado.' using errcode = 'RW404';
    end if;
    if p_op = 'orders.number' then
      if coalesce(p_args->>'field', '') <> (case when v_ped.customer_org_id = yo then 'customer_order_number'
                                                 else 'shipment_number' end) then
        raise exception 'Cada parte escribe solo su número: el cliente su Nº de pedido y el proveedor el Envío número.'
          using errcode = 'RW403';
      end if;
      if char_length(coalesce(btrim(p_args->>'value'), '')) not between 1 and 64 then
        raise exception 'El número va de 1 a 64 caracteres.' using errcode = 'RW422';
      end if;
      perform app.order_set_number_core(v_id, p_args->>'field', p_args->>'value', yo, null, (p_p).id);
    elsif p_op = 'orders.deliver' then
      select * into v_ped from public.orders where id = v_id for update;
      if v_ped.supplier_org_id <> yo then
        raise exception 'Solo la empresa proveedora marca un pedido como entregado.' using errcode = 'RW403';
      end if;
      if v_ped.status <> 'EN_CURSO' then
        raise exception 'El pedido está % y no puede pasar a ENTREGADO.', v_ped.status using errcode = 'RW409';
      end if;
      if v_ped.shipment_number is null then
        raise exception 'Para marcarlo entregado hace falta antes el número de envío.' using errcode = 'RW409';
      end if;
      perform app.order_set_status_core(v_id, 'ENTREGADO', null, yo, null, (p_p).id);
    end if;
    select * into v_ped from public.orders where id = v_id;
    return jsonb_build_object('status', 200, 'body', app.api_order_json(v_ped, yo));

  when 'inquiries.list', 'offers.list' then
    v_type := case p_op when 'offers.list' then 'OFERTA' else 'CONSULTA' end;
    v_from := (p_args->>'changed_since')::timestamptz;
    select coalesce(jsonb_agg(x.j order by x.t, x.id), '[]'::jsonb) into v_out
      from (
        select i.id, coalesce(i.estado_changed_at, i.created_at) as t, app.api_item_json(i, h, yo) as j
          from public.thread_items i
          join public.threads h on h.id = i.thread_id
         where i.item_type = v_type
           and yo in (h.org_low_id, h.org_high_id)
           and (h.circle_id is null or h.circle_id = any ((select a.lectura from app.circle_access_for(yo) a)::uuid[]))
           and app.mandate_allows(p_m, case when h.org_low_id = yo then h.org_high_id else h.org_low_id end, h.circle_id)
           and (v_persona is null or app.member_sees_item_for(v_persona, i))
           and (v_from is null or coalesce(i.estado_changed_at, i.created_at) >= v_from)
         order by 2, 1
         limit v_lim
      ) x;
    return jsonb_build_object('status', 200, 'body', jsonb_build_object('items', v_out));

  when 'inquiries.create' then
    v_id := (p_args->>'line_id')::uuid;
    v_circ := (p_args->>'circle_id')::uuid;
    v_qty := (p_args->>'quantity')::integer;
    if v_id is null then
      raise exception 'Falta line_id.' using errcode = 'RW422';
    end if;
    if p_args ?| array['comment','message','notes','text'] then
      raise exception 'Una consulta por la API va sin comentario.' using errcode = 'RW422';
    end if;
    if v_qty is null or v_qty < 1 then
      raise exception 'Una consulta dice cuántas unidades: quantity, mayor que cero.' using errcode = 'RW422';
    end if;
    if (p_m).max_quantity is not null and v_qty > (p_m).max_quantity then
      raise exception 'Esta credencial consulta hasta % unidades por operación.', (p_m).max_quantity
        using errcode = 'RW403';
    end if;
    select * into v_linea from public.inventory_lines where id = v_id;
    if not found or not app.line_visible_to_org(v_linea, yo) then
      raise exception 'Esta línea de inventario ya no está publicada o no existe.' using errcode = 'RW404';
    end if;
    if not app.mandate_allows(p_m, v_linea.org_id, v_circ) then
      raise exception 'El mandato de esta credencial no cubre esa empresa o ese ámbito.' using errcode = 'RW403';
    end if;
    select * into v_new from app.inquiry_create_core(yo, (p_p).id, v_id, v_circ, v_qty);
    select * into v_item from public.thread_items where id = v_new.item_id;
    select * into v_hilo from public.threads where id = v_new.thread_id;
    return jsonb_build_object('status', 201, 'body', app.api_item_json(v_item, v_hilo, yo));

  when 'inquiries.no_stock' then
    v_id := (p_args->>'id')::uuid;
    select i.* into v_item from public.thread_items i where i.id = v_id and i.item_type = 'CONSULTA';
    if not found then
      raise exception 'Consulta no encontrada.' using errcode = 'RW404';
    end if;
    select * into v_hilo from public.threads where id = v_item.thread_id;
    if yo not in (v_hilo.org_low_id, v_hilo.org_high_id)
       or not app.mandate_allows(p_m, case when v_hilo.org_low_id = yo then v_hilo.org_high_id else v_hilo.org_low_id end,
                                 v_hilo.circle_id)
       or (v_persona is not null and not app.member_sees_item_for(v_persona, v_item)) then
      raise exception 'Consulta no encontrada.' using errcode = 'RW404';
    end if;
    perform app.inquiry_no_stock_core(yo, v_id);
    select * into v_item from public.thread_items where id = v_id;
    return jsonb_build_object('status', 200, 'body', app.api_item_json(v_item, v_hilo, yo));

  when 'inventory.upsert' then
    if jsonb_typeof(p_args->'lines') is distinct from 'array'
       or jsonb_array_length(p_args->'lines') not between 1 and 5000 then
      raise exception '`lines` es una lista de 1 a 5000 líneas.' using errcode = 'RW422';
    end if;
    begin
      v_out := public.import_inventory_for_org(yo, p_args->'lines');
    exception when sqlstate '22023' or check_violation or not_null_violation or string_data_right_truncation then
      raise exception '%', sqlerrm using errcode = 'RW422';
    end;
    return jsonb_build_object('status', 200, 'body', v_out);

  when 'events.list' then
    return app.api_events(p_p, p_m, p_args, v_lim);

  else
    raise exception 'Operación desconocida.' using errcode = 'RW404';
  end case;
end;
$$;

-- ── 6 · La única puerta, ahora también para el AGENTE ────────────────────────
-- Lo de 0113 para una CREDENCIAL, igual. Un AGENTE entra con su testigo de acceso (nunca con el de refresco), con el
-- mismo 401 para uno que no existe, caducado, revocado, de una empresa suspendida o de una persona de baja. Su mandato
-- se comprueba antes que la idempotencia: lo que no le toca se rechaza sin más (D-10). La auditoría dice además por
-- qué persona actuaba (D-9).

create or replace function api.call(p_secret text, p_op text, p_idempotency_key text, p_args jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  p         public.technical_principals%rowtype;
  m         public.principal_mandates%rowtype;
  t         public.oauth_tokens%rowtype;
  accion    text;
  escribe   boolean;
  resumen   bytea;
  huella    bytea;
  guardado  public.api_idempotency%rowtype;
  res       jsonb;
  objeto    uuid;
  codigo    text;
  quien     uuid;
  rechazo   boolean;
  v_state   text;
  v_msg     text;
begin
  p_args := coalesce(p_args, '{}'::jsonb);

  accion := case p_op
    when 'me' then ''
    when 'search' then 'search'
    when 'orders.list' then 'read'
    when 'orders.get' then 'read'
    when 'inquiries.list' then 'read'
    when 'offers.list' then 'read'
    when 'events.list' then 'read'
    when 'inquiries.create' then 'inquiry.create'
    when 'inquiries.no_stock' then 'inquiry.no_stock'
    when 'inventory.upsert' then 'inventory.write'
    when 'orders.number' then 'order.number'
    when 'orders.deliver' then 'order.deliver'
  end;
  escribe := accion in ('inquiry.create','inquiry.no_stock','inventory.write','order.number','order.deliver');

  -- 1 · Quién es. Primero el secreto de una credencial; si no, el testigo de acceso de un agente.
  resumen := sha256(convert_to(coalesce(p_secret, ''), 'UTF8'));
  select tp.* into p
    from public.technical_principals tp
   where tp.secret_hash = resumen
     for share;
  if not found then
    select o.* into t from public.oauth_tokens o where o.token_hash = resumen and o.kind = 'access';
    if found then
      select tp.* into p from public.technical_principals tp where tp.id = t.principal_id for share;
    end if;
  end if;
  if p.id is null then
    return jsonb_build_object('status', 401, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'unauthorized', 'message', 'Credencial no válida.')));
  end if;
  quien := p.acts_for_member_id;
  if t.token_hash is null then
    rechazo := p.state <> 'ACTIVO' or p.kind <> 'CREDENCIAL' or p.expires_at <= now()
               or not exists (select 1 from public.organizations o where o.id = p.org_id and o.status = 'APPROVED');
  else
    rechazo := t.expires_at <= now() or not app.agent_usable(p);
  end if;
  if rechazo then
    insert into public.integration_audit (org_id, principal_id, member_id, action, status, code)
    values (p.org_id, p.id, quien, left(coalesce(p_op, '?'), 64), 401, 'unauthorized');
    return jsonb_build_object('status', 401, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'unauthorized', 'message', 'Credencial no válida.')));
  end if;

  m := app.mandate_of(p.id);

  -- Aceptar no es una acción que le falte al mandato: es de una persona, y se contesta diciéndolo (D-4, I-P2).
  if p_op = 'offers.accept' then
    insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
    values (p.org_id, p.id, m.version, quien, p_op, 403, 'person_required');
    return jsonb_build_object('status', 403, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'person_required',
                         'message', case when p.kind = 'AGENTE'
                                         then 'Aceptar una oferta lo decide una persona de la empresa, desde la web. Ningún agente de IA puede hacerlo.'
                                         else 'Aceptar una oferta lo decide una persona de la empresa, desde la web. Ninguna credencial puede hacerlo.' end)));
  end if;

  if accion is null then
    insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
    values (p.org_id, p.id, m.version, quien, left(coalesce(p_op, '?'), 64), 404, 'unknown_operation');
    return jsonb_build_object('status', 404, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'unknown_operation', 'message', 'Esa operación no existe en la API.')));
  end if;

  -- Un agente remoto busca, lee el estado y consulta sin comentario; nada más (D-10). Los eventos no: son de toda la
  -- empresa y no se filtran por persona (I-P11).
  if p.kind = 'AGENTE' and (p_op = 'events.list' or (accion <> '' and not accion = any (app.agent_actions()))) then
    insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
    values (p.org_id, p.id, m.version, quien, p_op, 403, 'action_not_allowed');
    return jsonb_build_object('status', 403, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'action_not_allowed',
                         'message', 'Un agente de IA solo busca, lee el estado y consulta sin comentario. Esto lo hace una persona desde la web o el sistema de la empresa.')));
  end if;

  -- 2 · Idempotencia. Dos peticiones con la misma clave se ponen en fila; la segunda recibe lo que se guardó.
  if escribe then
    if p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 255 then
      insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
      values (p.org_id, p.id, m.version, quien, p_op, 400, 'idempotency_key_required');
      return jsonb_build_object('status', 400, 'body', jsonb_build_object('error',
        jsonb_build_object('code', 'idempotency_key_required',
                           'message', 'Toda escritura lleva la cabecera Idempotency-Key (de 1 a 255 caracteres).')));
    end if;
    perform pg_advisory_xact_lock(hashtextextended(p.id::text || '/' || p_idempotency_key, 4202));
    huella := sha256(convert_to(p_op || ' ' || p_args::text, 'UTF8'));
    select * into guardado from public.api_idempotency i
     where i.principal_id = p.id and i.key = p_idempotency_key and i.created_at > now() - interval '30 days';
    if found then
      if guardado.request_hash <> huella then
        insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
        values (p.org_id, p.id, m.version, quien, p_op, 422, 'idempotency_key_reused');
        return jsonb_build_object('status', 422, 'body', jsonb_build_object('error',
          jsonb_build_object('code', 'idempotency_key_reused',
                             'message', 'Esa Idempotency-Key ya se usó con otra petición.')));
      end if;
      insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
      values (p.org_id, p.id, m.version, quien, p_op, (guardado.response->>'status')::integer, 'replayed');
      return guardado.response || jsonb_build_object('replayed', true);
    end if;
  end if;

  -- 3 · El mandato: la acción y los cupos.
  if m.principal_id is null or (accion <> '' and not accion = any (m.actions)) then
    insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
    values (p.org_id, p.id, m.version, quien, p_op, 403, 'action_not_allowed');
    return jsonb_build_object('status', 403, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'action_not_allowed', 'message', 'El mandato de esta credencial no incluye esta acción.')));
  end if;

  if not app.usage_take(p.id, 'hour', date_trunc('hour', now()), m.ops_per_hour)
     or not app.usage_take(p.id, 'day', date_trunc('day', now()), m.ops_per_day)
     or (accion = 'search' and not app.usage_take(p.id, 'search', date_trunc('day', now()), m.searches_per_day)) then
    insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
    values (p.org_id, p.id, m.version, quien, p_op, 429, 'rate_limited');
    return jsonb_build_object('status', 429, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'rate_limited', 'message', 'Esta credencial ha llegado a su límite de operaciones.')));
  end if;

  -- 4 · La operación. Lo que falle dentro se deshace entero; la auditoría queda fuera del subbloque.
  begin
    res := app.api_dispatch(p, m, p_op, p_args);
  exception when others then
    get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
    if v_state in ('40001', '40P01', '55P03', '57014') then
      raise;
    end if;
    res := case
      when v_state = 'RW403' or v_state = '42501' then
        jsonb_build_object('status', 403, 'body', jsonb_build_object('error', jsonb_build_object('code', 'forbidden', 'message', v_msg)))
      when v_state = 'RW404' then
        jsonb_build_object('status', 404, 'body', jsonb_build_object('error', jsonb_build_object('code', 'not_found', 'message', v_msg)))
      when v_state in ('RW409', 'P0001', '23505') then
        jsonb_build_object('status', 409, 'body', jsonb_build_object('error', jsonb_build_object('code', 'conflict',
          'message', case when v_state = '23505' then 'Ya existe.' else v_msg end)))
      when v_state = 'RW422' or v_state like '22%' then
        jsonb_build_object('status', 422, 'body', jsonb_build_object('error', jsonb_build_object('code', 'invalid_request',
          'message', case when v_state = 'RW422' then v_msg else 'Algún campo no tiene el formato esperado.' end)))
      else
        jsonb_build_object('status', 500, 'body', jsonb_build_object('error', jsonb_build_object('code', 'internal_error',
          'message', 'Error interno.')))
    end;
    if (res->>'status')::integer = 500 then
      raise warning 'api.call % -> % %', p_op, v_state, v_msg;
    end if;
  end;

  -- 5 · Auditoría y, si era una escritura con resultado firme, lo que verá quien la repita.
  codigo := coalesce(res->'body'->'error'->>'code', 'ok');
  if codigo = 'ok' and p_op in ('inquiries.create', 'inquiries.no_stock', 'orders.number', 'orders.deliver') then
    objeto := (res->'body'->>'id')::uuid;
  end if;
  insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, object_id, status, code)
  values (p.org_id, p.id, m.version, quien, p_op, objeto, (res->>'status')::integer, codigo);

  if escribe and (res->>'status')::integer < 500 then
    insert into public.api_idempotency as i (principal_id, key, request_hash, response)
    values (p.id, p_idempotency_key, huella, res)
    on conflict (principal_id, key) do update
      set request_hash = excluded.request_hash, response = excluded.response, created_at = now();
  end if;

  return res;
end;
$$;

-- ── 7 · El servidor de autorización ──────────────────────────────────────────
-- Todas devuelven `{"status": <http>, "body": {…}}`, con los errores en la forma de RFC 6749 (`error`,
-- `error_description`). El servidor solo traduce a HTTP.

-- Emite un par. Los testigos salen de `p_seed` (el código, o el refresco que se rota) y de `p_salt`: con la misma
-- semilla y la misma sal salen los mismos, que es como la gracia devuelve el mismo par sin haberlo guardado. El de acceso
-- nunca pasa de la caducidad de la concesión.
create function app.oauth_issue(p_principal uuid, p_seed text, p_salt bytea, p_refresh boolean, p_parent bytea)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  acceso   text := 'rwat_' || encode(sha256(convert_to('access:' || p_seed || ':' || encode(p_salt, 'hex'), 'UTF8')), 'hex');
  refresco text := case when p_refresh
                        then 'rwrt_' || encode(sha256(convert_to('refresh:' || p_seed || ':' || encode(p_salt, 'hex'), 'UTF8')), 'hex')
                   end;
  caduca   timestamptz;
  alcance  text[];
begin
  insert into public.oauth_tokens (token_hash, principal_id, kind, expires_at)
  select sha256(convert_to(acceso, 'UTF8')), tp.id, 'access', least(now() + interval '1 hour', tp.expires_at)
    from public.technical_principals tp
   where tp.id = p_principal
  on conflict (token_hash) do nothing;
  select o.expires_at into caduca from public.oauth_tokens o where o.token_hash = sha256(convert_to(acceso, 'UTF8'));

  if refresco is not null then
    insert into public.oauth_tokens (token_hash, principal_id, kind, parent_hash)
    values (sha256(convert_to(refresco, 'UTF8')), p_principal, 'refresh', p_parent)
    on conflict (token_hash) do nothing;
  end if;

  -- Lo caducado de este agente no hace falta para nada; los refrescos usados sí (detectan el reuso).
  delete from public.oauth_tokens o
   where o.principal_id = p_principal and o.kind = 'access' and o.expires_at < now() - interval '1 day';

  select g.scope into alcance from public.oauth_grants g where g.principal_id = p_principal;
  return jsonb_strip_nulls(jsonb_build_object(
    'access_token', acceso,
    'token_type', 'Bearer',
    'expires_in', greatest(floor(extract(epoch from caduca - now())), 0)::integer,
    'refresh_token', refresco,
    'scope', array_to_string(alcance, ' ')));
end;
$$;

create function app.oauth_error(p_status integer, p_error text, p_description text)
returns jsonb
language sql
immutable
as $$
  select jsonb_build_object('status', p_status,
                            'body', jsonb_build_object('error', p_error, 'error_description', p_description));
$$;

-- Registro dinámico (RFC 7591). Solo clientes públicos y solo direcciones de la lista (design §2.2).
create function api.oauth_register(p_metadata jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_name text;
  v_uris text[];
  nuevo  public.oauth_clients%rowtype;
begin
  p_metadata := coalesce(p_metadata, '{}'::jsonb);
  if jsonb_typeof(p_metadata) <> 'object' then
    return app.oauth_error(400, 'invalid_client_metadata', 'El registro es un objeto JSON.');
  end if;
  if jsonb_typeof(p_metadata->'redirect_uris') is distinct from 'array'
     or jsonb_array_length(p_metadata->'redirect_uris') not between 1 and 5 then
    return app.oauth_error(400, 'invalid_redirect_uri', 'redirect_uris es una lista de 1 a 5 direcciones.');
  end if;
  if exists (select 1 from jsonb_array_elements(p_metadata->'redirect_uris') e
              where jsonb_typeof(e) <> 'string' or not app.oauth_redirect_allowed(e #>> '{}')) then
    return app.oauth_error(400, 'invalid_redirect_uri',
      'Solo se admiten las direcciones de vuelta de Claude y el bucle local http://localhost o http://127.0.0.1 con camino /callback.');
  end if;
  if coalesce(p_metadata->>'token_endpoint_auth_method', 'none') <> 'none' then
    return app.oauth_error(400, 'invalid_client_metadata', 'Solo clientes públicos: token_endpoint_auth_method = none, con PKCE.');
  end if;
  if (p_metadata ? 'grant_types'
      and (jsonb_typeof(p_metadata->'grant_types') <> 'array'
           or exists (select 1 from jsonb_array_elements_text(p_metadata->'grant_types') g
                       where g not in ('authorization_code', 'refresh_token'))))
     or (p_metadata ? 'response_types'
         and (jsonb_typeof(p_metadata->'response_types') <> 'array'
              or exists (select 1 from jsonb_array_elements_text(p_metadata->'response_types') r where r <> 'code'))) then
    return app.oauth_error(400, 'invalid_client_metadata', 'Solo authorization_code y refresh_token, con response_type code.');
  end if;

  v_uris := array(select distinct e #>> '{}' from jsonb_array_elements(p_metadata->'redirect_uris') e order by 1);
  v_name := btrim(regexp_replace(coalesce(p_metadata->>'client_name', ''), '[[:cntrl:]]', '', 'g'));
  if v_name = '' then
    v_name := 'IA sin nombre';
  end if;
  v_name := btrim(left(v_name, 100));

  -- Limpieza al paso: clientes de más de un día que nunca llegaron a una concesión y peticiones caducadas.
  delete from public.oauth_clients c
   where c.id in (select x.id from public.oauth_clients x
                   where x.created_at < now() - interval '1 day'
                     and not exists (select 1 from public.oauth_grants g where g.client_id = x.id)
                   limit 100);
  delete from public.oauth_requests r
   where r.id in (select x.id from public.oauth_requests x where x.expires_at < now() - interval '1 day' limit 100);

  insert into public.oauth_clients (name, redirect_uris) values (v_name, v_uris) returning * into nuevo;
  return jsonb_build_object('status', 201, 'body', jsonb_build_object(
    'client_id', nuevo.id,
    'client_id_issued_at', floor(extract(epoch from nuevo.created_at))::bigint,
    'client_name', nuevo.name,
    'redirect_uris', to_jsonb(nuevo.redirect_uris),
    'grant_types', jsonb_build_array('authorization_code', 'refresh_token'),
    'response_types', jsonb_build_array('code'),
    'token_endpoint_auth_method', 'none'));
end;
$$;

-- /authorize: valida y deja la petición para la pantalla de consentimiento. `redirect` dice si el error puede volver
-- al cliente (RFC 6749 §4.1.2.1): con un cliente o una dirección que no casan, no.
create function api.oauth_authorize(p_params jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  c       public.oauth_clients%rowtype;
  v_uri   text := p_params->>'redirect_uri';
  v_scope text[];
  nuevo   public.oauth_requests%rowtype;
begin
  p_params := coalesce(p_params, '{}'::jsonb);
  select * into c from public.oauth_clients where id = app.try_uuid(p_params->>'client_id');
  if not found then
    return app.oauth_error(400, 'invalid_client', 'Cliente desconocido.') || '{"redirect": false}';
  end if;
  if v_uri is null or not app.oauth_redirect_matches(c.redirect_uris, v_uri) then
    return app.oauth_error(400, 'invalid_request', 'redirect_uri no es una de las que registró este cliente.') || '{"redirect": false}';
  end if;

  if p_params->>'response_type' is distinct from 'code' then
    return app.oauth_error(400, 'unsupported_response_type', 'Solo response_type=code.') || '{"redirect": true}';
  end if;
  if p_params->>'code_challenge_method' is distinct from 'S256'
     or coalesce(p_params->>'code_challenge', '') !~ '^[A-Za-z0-9_-]{43}$' then
    return app.oauth_error(400, 'invalid_request', 'PKCE es obligatorio, con code_challenge_method=S256.') || '{"redirect": true}';
  end if;
  v_scope := array(select distinct s from regexp_split_to_table(btrim(coalesce(p_params->>'scope', '')), '\s+') s
                    where s <> '' order by 1);
  if exists (select 1 from unnest(v_scope) s where s not in ('mcp:read', 'offline_access')) then
    return app.oauth_error(400, 'invalid_scope', 'Los alcances son mcp:read y offline_access.') || '{"redirect": true}';
  end if;
  v_scope := array(select distinct s from unnest(v_scope || array['mcp:read']) s order by 1);
  if char_length(p_params->>'state') > 500 or char_length(p_params->>'resource') > 500 then
    return app.oauth_error(400, 'invalid_request', 'state y resource van hasta 500 caracteres.') || '{"redirect": true}';
  end if;

  insert into public.oauth_requests (client_id, redirect_uri, code_challenge, scope, resource, client_state)
  values (c.id, v_uri, p_params->>'code_challenge', v_scope, nullif(p_params->>'resource', ''), nullif(p_params->>'state', ''))
  returning * into nuevo;
  return jsonb_build_object('status', 200, 'body', jsonb_build_object('request_id', nuevo.id, 'expires_at', nuevo.expires_at));
end;
$$;

-- /token: canje del código (PKCE, mismo cliente, misma dirección exacta) y refresco rotatorio con gracia de 60 s.
create function api.oauth_token(p_params jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  g      public.oauth_grants%rowtype;
  p      public.technical_principals%rowtype;
  t      public.oauth_tokens%rowtype;
  cli    uuid;
  v_code text;
  v_ref  text;
  v_ver  text;
  sal    bytea;
begin
  p_params := coalesce(p_params, '{}'::jsonb);
  cli := app.try_uuid(p_params->>'client_id');

  case p_params->>'grant_type'

  when 'authorization_code' then
    v_code := p_params->>'code';
    v_ver := p_params->>'code_verifier';
    if v_code is null or cli is null or v_ver is null or p_params->>'redirect_uri' is null then
      return app.oauth_error(400, 'invalid_request', 'Faltan code, code_verifier, redirect_uri o client_id.');
    end if;
    select * into g from public.oauth_grants where code_hash = sha256(convert_to(v_code, 'UTF8')) for update;
    if not found then
      return app.oauth_error(400, 'invalid_grant', 'Código no válido.');
    end if;
    -- Un código canjeado dos veces: alguien más lo tiene. Cae todo lo emitido con él.
    if g.code_used_at is not null then
      perform app.agent_revoke(g.principal_id, null, 'code_reused');
      return app.oauth_error(400, 'invalid_grant', 'Este código ya se usó: la conexión queda revocada.');
    end if;
    if g.code_expires_at <= now() then
      return app.oauth_error(400, 'invalid_grant', 'El código ha caducado.');
    end if;
    if g.client_id <> cli or g.redirect_uri <> p_params->>'redirect_uri'
       or v_ver !~ '^[A-Za-z0-9._~-]{43,128}$' or app.oauth_s256(v_ver) <> g.code_challenge then
      return app.oauth_error(400, 'invalid_grant', 'El código no corresponde a este cliente, a esta dirección o a este verificador.');
    end if;
    if p_params->>'resource' is not null and g.resource is not null and p_params->>'resource' <> g.resource then
      return app.oauth_error(400, 'invalid_target', 'resource no es el de la autorización.');
    end if;
    select * into p from public.technical_principals where id = g.principal_id for update;
    -- Lo mismo que `app.agent_usable`, pero aún PENDIENTE: el canje es lo que lo activa.
    if p.kind <> 'AGENTE' or p.state <> 'PENDIENTE' or p.expires_at <= now()
       or not exists (select 1 from public.organizations o where o.id = p.org_id and o.status = 'APPROVED')
       or not exists (select 1 from public.members mm
                       where mm.id = p.acts_for_member_id and mm.org_id = p.org_id and mm.state = 'ACTIVE') then
      return app.oauth_error(400, 'invalid_grant', 'Esta autorización ya no vale.');
    end if;

    update public.oauth_grants set code_used_at = now() where principal_id = g.principal_id;
    update public.technical_principals set state = 'ACTIVO' where id = p.id;
    insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
    values (p.org_id, p.id, 1, p.acts_for_member_id, 'agent.connected', 200, 'ok');
    sal := app.oauth_random();
    return jsonb_build_object('status', 200,
      'body', app.oauth_issue(p.id, v_code, sal, 'offline_access' = any (g.scope), null));

  when 'refresh_token' then
    v_ref := p_params->>'refresh_token';
    if v_ref is null or cli is null then
      return app.oauth_error(400, 'invalid_request', 'Faltan refresh_token o client_id.');
    end if;
    select * into t from public.oauth_tokens
     where token_hash = sha256(convert_to(v_ref, 'UTF8')) and kind = 'refresh'
       for update;
    if not found then
      return app.oauth_error(400, 'invalid_grant', 'Testigo de refresco no válido.');
    end if;
    select * into g from public.oauth_grants where principal_id = t.principal_id;
    if g.client_id is distinct from cli then
      return app.oauth_error(400, 'invalid_grant', 'Testigo de refresco no válido.');
    end if;
    select * into p from public.technical_principals where id = t.principal_id for update;
    if not app.agent_usable(p) then
      return app.oauth_error(400, 'invalid_grant', 'Esta conexión ya no vale: vuelve a conectar la IA desde la web.');
    end if;

    if t.used_at is null then
      sal := app.oauth_random();
      update public.oauth_tokens set used_at = now(), child_salt = sal where token_hash = t.token_hash;
      return jsonb_build_object('status', 200, 'body', app.oauth_issue(p.id, v_ref, sal, true, t.token_hash));
    elsif t.used_at > now() - interval '60 seconds' then
      -- Dentro de la gracia: la respuesta anterior se pudo perder. El mismo par, sin revocar (design §2.2).
      return jsonb_build_object('status', 200, 'body', app.oauth_issue(p.id, v_ref, t.child_salt, true, t.token_hash));
    end if;
    perform app.agent_revoke(p.id, null, 'refresh_reused');
    return app.oauth_error(400, 'invalid_grant', 'Este testigo de refresco ya se usó: la conexión queda revocada.');

  else
    return app.oauth_error(400, 'unsupported_grant_type', 'Solo authorization_code y refresh_token.');
  end case;
end;
$$;

-- /revoke (RFC 7009): cualquier testigo de la concesión, presentado por su cliente, la revoca entera. Contesta 200
-- también si no existe.
create function api.oauth_revoke(p_params jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  t public.oauth_tokens%rowtype;
begin
  p_params := coalesce(p_params, '{}'::jsonb);
  select * into t from public.oauth_tokens where token_hash = sha256(convert_to(coalesce(p_params->>'token', ''), 'UTF8'));
  if found and exists (select 1 from public.oauth_grants g
                        where g.principal_id = t.principal_id and g.client_id = app.try_uuid(p_params->>'client_id')) then
    perform app.agent_revoke(t.principal_id, null, 'client_revoked');
  end if;
  return jsonb_build_object('status', 200, 'body', '{}'::jsonb);
end;
$$;

-- ── 8 · El consentimiento, en la web ─────────────────────────────────────────
-- Lo hace una persona con su sesión. Abrir la pantalla reclama la petición para esa persona y esa sesión y da un `state`
-- de pantalla; aprobar exige ese `state`, la misma sesión y la contraseña escrita en los últimos 10 minutos.

create function public.oauth_consent_open(p_request uuid)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  yo  uuid := auth.uid();
  org uuid := app.current_org_id();
  ses text := app.jwt_session_id();
  r   public.oauth_requests%rowtype;
  c   public.oauth_clients%rowtype;
  st  text;
begin
  if not app.person_of(org) then
    raise exception 'Conectar una IA lo hace una persona de la empresa, con su sesión.' using errcode = '42501';
  end if;
  if ses is null then
    raise exception 'No se reconoce tu sesión: vuelve a entrar.' using errcode = '42501';
  end if;
  select * into r from public.oauth_requests where id = p_request for update;
  if not found or r.expires_at <= now() or r.decided_at is not null then
    raise exception 'Este enlace de conexión ya no vale: vuelve a iniciar la conexión desde tu IA.';
  end if;
  if r.member_id is not null and (r.member_id <> yo or r.session_id is distinct from ses) then
    raise exception 'Este enlace de conexión lo abrió otra persona u otra sesión: vuelve a iniciar la conexión desde tu IA.'
      using errcode = '42501';
  end if;

  st := encode(app.oauth_random(), 'hex');
  update public.oauth_requests
     set member_id = yo, session_id = ses, screen_state_hash = sha256(convert_to(st, 'UTF8'))
   where id = r.id;
  select * into c from public.oauth_clients where id = r.client_id;
  return jsonb_build_object(
    'request_id', r.id,
    'state', st,
    'client', jsonb_build_object('id', c.id, 'name', c.name),
    'redirect_uri', r.redirect_uri,
    'scope', to_jsonb(r.scope),
    'organization', (select jsonb_build_object('id', o.id, 'name', o.name) from public.organizations o where o.id = org),
    'actions', to_jsonb(app.agent_actions()),
    'expires_at', now() + interval '90 days');
end;
$$;

create function public.oauth_consent_approve(p_request uuid, p_state text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  yo     uuid := auth.uid();
  org    uuid := app.current_org_id();
  ses    text := app.jwt_session_id();
  r      public.oauth_requests%rowtype;
  c      public.oauth_clients%rowtype;
  nuevo  uuid;
  codigo text;
begin
  if not app.person_of(org) then
    raise exception 'Conectar una IA lo hace una persona de la empresa, con su sesión.' using errcode = '42501';
  end if;
  if not app.password_recent() then
    raise exception 'Escribe tu contraseña para conectar una IA: vale durante 10 minutos.'
      using errcode = '42501', hint = 'password_required';
  end if;
  select * into r from public.oauth_requests where id = p_request for update;
  if not found or r.expires_at <= now() or r.decided_at is not null then
    raise exception 'Este enlace de conexión ya no vale: vuelve a iniciar la conexión desde tu IA.';
  end if;
  if ses is null or r.member_id is distinct from yo or r.session_id is distinct from ses
     or r.screen_state_hash is distinct from sha256(convert_to(coalesce(p_state, ''), 'UTF8')) then
    raise exception 'Esta aprobación no viene de la pantalla de tu sesión: vuelve a iniciar la conexión desde tu IA.'
      using errcode = '42501';
  end if;

  -- Las aprobaciones cuyo código nunca se canjeó no cuentan ni se quedan pendientes.
  update public.technical_principals
     set state = 'REVOCADO', revoked_at = now()
   where acts_for_member_id = yo and kind = 'AGENTE' and state = 'PENDIENTE' and approved_at < now() - interval '10 minutes';
  if (select count(*) from public.technical_principals
       where acts_for_member_id = yo and kind = 'AGENTE' and state in ('PENDIENTE', 'ACTIVO') and expires_at > now()) >= 10 then
    raise exception 'Como mucho diez IA conectadas por persona: desconecta alguna antes.';
  end if;

  select * into c from public.oauth_clients where id = r.client_id;
  insert into public.technical_principals
    (org_id, kind, name, state, secret_hash, expires_at, acts_for_member_id, approved_by_member_id, approved_at)
  values
    (org, 'AGENTE', btrim(left(btrim(c.name), 60)), 'PENDIENTE', app.oauth_random(), now() + interval '90 days', yo, yo, now())
  returning id into nuevo;
  insert into public.principal_mandates (principal_id, version, actions, market, created_by_member_id)
  values (nuevo, 1, app.agent_actions(), true, yo);

  codigo := 'rwc_' || encode(app.oauth_random(), 'hex');
  insert into public.oauth_grants (principal_id, client_id, redirect_uri, code_challenge, scope, resource, code_hash, code_expires_at)
  values (nuevo, r.client_id, r.redirect_uri, r.code_challenge, r.scope, r.resource,
          sha256(convert_to(codigo, 'UTF8')), now() + interval '60 seconds');
  update public.oauth_requests set decided_at = now(), principal_id = nuevo where id = r.id;

  -- «Avisa a toda la empresa» (D-5): sale en `integration_notices`.
  insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
  values (org, nuevo, 1, yo, 'agent.approved', 200, 'ok');

  return jsonb_build_object('redirect_uri', r.redirect_uri, 'code', codigo, 'state', r.client_state);
end;
$$;

create function public.oauth_consent_deny(p_request uuid, p_state text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  yo  uuid := auth.uid();
  org uuid := app.current_org_id();
  ses text := app.jwt_session_id();
  r   public.oauth_requests%rowtype;
begin
  if not app.person_of(org) then
    raise exception 'Conectar una IA lo hace una persona de la empresa, con su sesión.' using errcode = '42501';
  end if;
  select * into r from public.oauth_requests where id = p_request for update;
  if not found or r.expires_at <= now() or r.decided_at is not null then
    raise exception 'Este enlace de conexión ya no vale: vuelve a iniciar la conexión desde tu IA.';
  end if;
  if ses is null or r.member_id is distinct from yo or r.session_id is distinct from ses
     or r.screen_state_hash is distinct from sha256(convert_to(coalesce(p_state, ''), 'UTF8')) then
    raise exception 'Esta respuesta no viene de la pantalla de tu sesión.' using errcode = '42501';
  end if;
  update public.oauth_requests set decided_at = now() where id = r.id;
  return jsonb_build_object('redirect_uri', r.redirect_uri, 'error', 'access_denied', 'state', r.client_state);
end;
$$;

-- ── 9 · Los agentes en «Integraciones» ───────────────────────────────────────
-- Un ADMIN ve y corta todos los de su empresa; cada persona, los suyos. Desconectar no pide contraseña (cortar tiene
-- que ser fácil, D-8); renovar sí, porque alarga un permiso (D-5).

create function public.integration_agents()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'id', tp.id, 'name', tp.name, 'state', tp.state,
           'person', jsonb_build_object('id', me.id, 'name', coalesce(nullif(btrim(me.full_name), ''), me.email)),
           'mine', tp.acts_for_member_id = auth.uid(),
           'approved_at', tp.approved_at, 'expires_at', tp.expires_at, 'revoked_at', tp.revoked_at,
           'scope', to_jsonb(g.scope), 'actions', to_jsonb(app.agent_actions()))
         order by tp.approved_at desc, tp.id), '[]'::jsonb)
    from public.technical_principals tp
    left join public.oauth_grants g on g.principal_id = tp.id
    left join public.members me on me.id = tp.acts_for_member_id
   where app.is_active_member()
     and tp.org_id = app.current_org_id()
     and tp.kind = 'AGENTE'
     and tp.state <> 'PENDIENTE'
     and (app.is_org_admin() or tp.acts_for_member_id = auth.uid());
$$;

create function public.integration_revoke_agent(p_principal uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  yo  uuid := auth.uid();
  org uuid := app.current_org_id();
  tp  public.technical_principals%rowtype;
begin
  if not app.person_of(org) then
    raise exception 'Desconectar una IA lo hace una persona de la empresa, con su sesión.' using errcode = '42501';
  end if;
  select * into tp from public.technical_principals
   where id = p_principal and org_id = org and kind = 'AGENTE'
     for update;
  if not found or not (app.is_org_admin() or tp.acts_for_member_id = yo) then
    raise exception 'Ese agente no existe o no es tuyo.';
  end if;
  if not app.agent_revoke(tp.id, yo, 'ok') then
    raise exception 'Ese agente ya está desconectado.';
  end if;
end;
$$;

create function public.integration_reapprove_agent(p_principal uuid)
returns timestamptz
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  yo  uuid := auth.uid();
  org uuid := app.current_org_id();
  tp  public.technical_principals%rowtype;
  v   timestamptz;
begin
  if not app.person_of(org) then
    raise exception 'Renovar una IA lo hace una persona de la empresa, con su sesión.' using errcode = '42501';
  end if;
  if not app.password_recent() then
    raise exception 'Escribe tu contraseña para renovar este acceso: vale durante 10 minutos.'
      using errcode = '42501', hint = 'password_required';
  end if;
  select * into tp from public.technical_principals
   where id = p_principal and org_id = org and kind = 'AGENTE'
     for update;
  if not found or not (app.is_org_admin() or tp.acts_for_member_id = yo) then
    raise exception 'Ese agente no existe o no es tuyo.';
  end if;
  if not app.agent_usable(tp) then
    raise exception 'Este acceso ya no vale (caducado o desconectado): vuelve a conectar la IA desde ella.';
  end if;
  update public.technical_principals set expires_at = now() + interval '90 days' where id = tp.id
  returning expires_at into v;
  insert into public.integration_audit (org_id, principal_id, mandate_version, member_id, action, status, code)
  values (org, tp.id, (app.mandate_of(tp.id)).version, yo, 'agent.renewed', 200, 'ok');
  return v;
end;
$$;

-- ── 10 · Avisos ──────────────────────────────────────────────────────────────

-- Lo que está a 7 días o menos de caducar, calculado al leer: ni `pg_cron` ni tabla de avisos enviados (design §2.1,
-- F-136). Agentes y credenciales de ERP; a un ADMIN, todo lo de su empresa; a una persona, sus agentes. `days_left`
-- redondea hacia arriba (de 1 a 7) y `urgent` es «un día o menos».
create function public.integration_expiring_principals()
returns table (id uuid, kind text, name text, person text, expires_at timestamptz, days_left integer, urgent boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select tp.id, tp.kind, tp.name,
         case when tp.kind = 'AGENTE' then coalesce(nullif(btrim(me.full_name), ''), me.email) end,
         tp.expires_at,
         ceil(extract(epoch from tp.expires_at - now()) / 86400)::integer,
         tp.expires_at <= now() + interval '1 day'
    from public.technical_principals tp
    left join public.members me on me.id = tp.acts_for_member_id
   where app.is_active_member()
     and tp.org_id = app.current_org_id()
     and tp.kind in ('AGENTE', 'CREDENCIAL')
     and tp.state = 'ACTIVO'
     and tp.expires_at > now()
     and tp.expires_at <= now() + interval '7 days'
     and (app.is_org_admin() or (tp.kind = 'AGENTE' and tp.acts_for_member_id = auth.uid()))
   order by tp.expires_at, tp.id;
$$;

-- El aviso a toda la empresa (D-5) cuenta también que una persona ha conectado o renovado una IA.
create or replace function public.integration_notices()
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
     and a.action in ('credential.created','credential.renewed','mandate.widened','webhook.created',
                      'agent.approved','agent.renewed')
     and a.occurred_at > now() - interval '30 days'
   order by a.id desc
   limit 20;
$$;

-- ── 11 · Privilegios ─────────────────────────────────────────────────────────
-- `ringworld_api` sigue sin tablas (I-P2): solo ejecuta `api.call` y las cuatro del servidor de autorización.

revoke execute on all functions in schema api from public, anon, authenticated, service_role;
grant execute on function
  api.call(text, text, text, jsonb),
  api.oauth_register(jsonb),
  api.oauth_authorize(jsonb),
  api.oauth_token(jsonb),
  api.oauth_revoke(jsonb)
  to ringworld_api;

revoke execute on function
  app.agent_actions(),
  app.oauth_redirect_allowed(text),
  app.oauth_redirect_uris_ok(text[]),
  app.oauth_loopback_key(text),
  app.oauth_redirect_matches(text[], text),
  app.oauth_s256(text),
  app.oauth_random(),
  app.try_uuid(text),
  app.jwt_session_id(),
  app.agent_usable(public.technical_principals),
  app.agent_revoke(uuid, uuid, text),
  app.guard_agent_mandate(),
  app.agents_fall_with_person(),
  app.member_sees_item_for(uuid, public.thread_items),
  app.member_sees_order_for(uuid, public.orders),
  app.oauth_issue(uuid, text, bytea, boolean, bytea),
  app.oauth_error(integer, text, text)
  from public, anon, authenticated, service_role;

revoke execute on function
  public.oauth_consent_open(uuid),
  public.oauth_consent_approve(uuid, text),
  public.oauth_consent_deny(uuid, text),
  public.integration_agents(),
  public.integration_revoke_agent(uuid),
  public.integration_reapprove_agent(uuid),
  public.integration_expiring_principals()
  from public, anon, service_role;

grant execute on function
  public.oauth_consent_open(uuid),
  public.oauth_consent_approve(uuid, text),
  public.oauth_consent_deny(uuid, text),
  public.integration_agents(),
  public.integration_revoke_agent(uuid),
  public.integration_reapprove_agent(uuid),
  public.integration_expiring_principals()
  to authenticated;
