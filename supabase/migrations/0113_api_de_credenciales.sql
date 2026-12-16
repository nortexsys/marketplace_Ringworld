-- =============================================================================
-- 0113 · 4B.2 · La API: rol sin tablas, mandatos, idempotencia y auditoría (ADR-006 D-2, D-3, D-9, D-10)
-- =============================================================================
-- El programa que sirve la API entra como `ringworld_api` y solo puede llamar a `api.call`. Esa función:
--
--   1. comprueba el secreto contra su SHA-256 y vuelve a leer el estado del principal y el de su empresa;
--   2. si es una escritura, mira la clave de idempotencia antes que nada más;
--   3. aplica el mandato: acción y cupos, con la fila del contador bloqueada;
--   4. ejecuta la operación en un subbloque, que aplica contrapartes, ámbito y cantidad;
--   5. deja la fila de auditoría en la misma transacción, también si se rechazó.
--
-- Devuelve siempre `{"status": <http>, "body": {…}}`: un rechazo no puede ser una excepción, porque se llevaría por
-- delante su propia fila de auditoría. No hay operación para aceptar, rechazar, cancelar, pedir, votar ni dar permisos.
--
-- El rol nace NOLOGIN. La contraseña se pone a mano el día que se despliegue la API, con un verificador SCRAM: nunca
-- va en una migración. Escrita por Claude Code (Sonnet 5.5); no pasa por el arnés. Banco: `36_api.sql`.
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ringworld_api') then
    create role ringworld_api nologin noinherit nobypassrls nocreatedb nocreaterole;
  end if;
end
$$;

create schema api;
revoke all on schema api from public;
grant usage on schema api to ringworld_api;

-- ── 1 · Mandatos, cupos, idempotencia y auditoría ────────────────────────────

create table public.principal_mandates (
  principal_id         uuid not null references public.technical_principals (id) on delete cascade,
  version              integer not null check (version > 0),
  actions              text[] not null check (
    actions <@ array['search','read','inquiry.create','inquiry.no_stock','inventory.write','order.number','order.deliver']),
  market               boolean not null default true,
  -- null: todos los círculos de la empresa; lista: solo esos.
  circle_ids           uuid[],
  -- null: cualquier empresa; lista: solo esas.
  counterparty_ids     uuid[],
  max_quantity         integer check (max_quantity is null or max_quantity > 0),
  ops_per_hour         integer not null default 600 check (ops_per_hour between 1 and 100000),
  ops_per_day          integer not null default 5000 check (ops_per_day between 1 and 1000000),
  searches_per_day     integer not null default 500 check (searches_per_day between 0 and 100000),
  created_by_member_id uuid references public.members (id) on delete set null,
  created_at           timestamptz not null default now(),
  primary key (principal_id, version)
);

create table public.principal_usage (
  principal_id uuid not null references public.technical_principals (id) on delete cascade,
  bucket       text not null check (bucket in ('hour','day','search')),
  period       timestamptz not null,
  n            integer not null,
  primary key (principal_id, bucket, period)
);

create table public.api_idempotency (
  principal_id uuid not null references public.technical_principals (id) on delete cascade,
  key          text not null check (char_length(key) between 1 and 255),
  request_hash bytea not null,
  response     jsonb not null,
  created_at   timestamptz not null default now(),
  primary key (principal_id, key)
);
create index api_idempotency_created_idx on public.api_idempotency (created_at);

create table public.integration_audit (
  id              bigint generated always as identity primary key,
  org_id          uuid not null references public.organizations (id) on delete cascade,
  principal_id    uuid references public.technical_principals (id) on delete cascade,
  mandate_version integer,
  member_id       uuid references public.members (id) on delete set null,
  action          text not null check (char_length(action) between 1 and 64),
  object_id       uuid,
  status          integer not null,
  code            text not null check (char_length(code) between 1 and 64),
  occurred_at     timestamptz not null default now()
);
create index integration_audit_org_idx on public.integration_audit (org_id, id desc);

comment on table public.integration_audit is
  'Qué hizo cada sistema y quién le dio permiso (ADR-006 D-9, F-257). Solo de añadir. Ningún campo comercial ni texto libre.';

do $$
declare t text;
begin
  foreach t in array array['principal_mandates', 'principal_usage', 'api_idempotency', 'integration_audit'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end
$$;

-- Solo de añadir. Se deja borrar en cascada a quien limpia datos de prueba, que es quien puede borrar la empresa.
create function app.guard_integration_audit()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if session_user in ('postgres','supabase_admin','supabase_auth_admin','authenticator') and current_user in ('service_role','postgres')
     and auth.uid() is null and (tg_op = 'DELETE' or pg_trigger_depth() > 1) then
    return coalesce(new, old);
  end if;
  raise exception 'La auditoría es solo de añadir (ADR-006 D-9).';
end;
$$;
revoke execute on function app.guard_integration_audit() from public, anon, authenticated;

create trigger integration_audit_append_only before update or delete on public.integration_audit
  for each row execute function app.guard_integration_audit();

create function app.mandate_of(p_principal uuid)
returns public.principal_mandates
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m from public.principal_mandates m
   where m.principal_id = p_principal
   order by m.version desc limit 1;
$$;

-- Cuenta uno en un cubo y dice si cabe. El upsert bloquea la fila: dos peticiones a la vez no se reparten un límite
-- (I-P12).
create function app.usage_take(p_principal uuid, p_bucket text, p_period timestamptz, p_limit integer)
returns boolean
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare v integer;
begin
  insert into public.principal_usage as u (principal_id, bucket, period, n)
  values (p_principal, p_bucket, p_period, 1)
  on conflict (principal_id, bucket, period) do update set n = u.n + 1
  returning u.n into v;
  return v <= p_limit;
end;
$$;

-- ¿Cabe esta contraparte y este ámbito en el mandato?
create function app.mandate_allows(p_m public.principal_mandates, p_counterparty uuid, p_circle uuid)
returns boolean
language sql
immutable
as $$
  select ((p_m).counterparty_ids is null or p_counterparty = any ((p_m).counterparty_ids))
     and case when p_circle is null then (p_m).market
              else (p_m).circle_ids is null or p_circle = any ((p_m).circle_ids) end;
$$;

-- ── 2 · Lo que se devuelve ───────────────────────────────────────────────────
-- Metadatos y nada más: ninguna de estas funciones toca una columna cifrada salvo para decir si hay comentario (I-P3).

create function app.api_order_json(p_order public.orders, p_org uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'id', (p_order).id,
    'origin', case (p_order).origin when 'OFERTA' then 'offer' else 'direct' end,
    'role', case when p_org = (p_order).customer_org_id then 'customer' else 'supplier' end,
    'counterparty', jsonb_build_object('id', o.id, 'name', o.name),
    'circle_id', (p_order).circle_id,
    'part_number', (p_order).part_number,
    'brand', (p_order).brand,
    'quantity', (p_order).quantity,
    'status', case (p_order).status when 'EN_CURSO' then 'in_progress' when 'ENTREGADO' then 'delivered'
                                    when 'CANCELADO' then 'cancelled' else 'returned' end,
    'customer_order_number', (p_order).customer_order_number,
    'shipment_number', (p_order).shipment_number,
    'return_number', (p_order).return_number,
    'created_at', (p_order).created_at,
    'status_changed_at', (p_order).status_changed_at)
    from public.organizations o
   where o.id = case when p_org = (p_order).customer_org_id then (p_order).supplier_org_id else (p_order).customer_org_id end;
$$;

create function app.api_item_json(p_item public.thread_items, p_thread public.threads, p_org uuid)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'id', (p_item).id,
    'thread_id', (p_item).thread_id,
    'direction', case when (p_item).sender_org_id = p_org then 'sent' else 'received' end,
    'counterparty', jsonb_build_object('id', o.id, 'name', o.name),
    'circle_id', (p_thread).circle_id,
    'part_number', (p_item).part_number,
    'brand', (p_item).brand,
    'quantity', (p_item).quantity,
    'status', case coalesce((p_item).estado_oferta, (p_item).estado_consulta)
                when 'Pendiente' then 'pending'
                when 'Respondida con oferta' then 'answered'
                when 'Sin stock' then 'no_stock'
                when 'Aceptada' then 'accepted'
                when 'Rechazada' then 'rejected'
                else 'countered' end,
    'in_reply_to', (p_item).responds_to_item_id,
    'created_at', (p_item).created_at,
    'status_changed_at', (p_item).estado_changed_at)
    || case when (p_item).item_type = 'CONSULTA'
            then jsonb_build_object('has_comment', (p_item).content_ciphertext is not null)
            else '{}'::jsonb end
    from public.organizations o
   where o.id = case when (p_thread).org_low_id = p_org then (p_thread).org_high_id else (p_thread).org_low_id end;
$$;

-- ── 3 · Las operaciones ──────────────────────────────────────────────────────
-- Cada rama valida sus argumentos, comprueba contraparte y ámbito contra el mandato y llama a su núcleo. Los errores
-- salen con SQLSTATE `RW4xx` y el mensaje que verá quien llama.

create function app.api_dispatch(p_p public.technical_principals, p_m public.principal_mandates, p_op text, p_args jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  yo      uuid := (p_p).org_id;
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
                                           else v_ped.customer_org_id end, v_ped.circle_id) then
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
                                 v_hilo.circle_id) then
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

-- Se define de verdad en 0114, con la tabla de eventos.
create function app.api_events(p_p public.technical_principals, p_m public.principal_mandates, p_args jsonb, p_limit integer)
returns jsonb
language sql
stable
as $$
  select jsonb_build_object('status', 200, 'body', jsonb_build_object('items', '[]'::jsonb, 'cursor', null));
$$;

-- ── 4 · La única puerta ──────────────────────────────────────────────────────

create function api.call(p_secret text, p_op text, p_idempotency_key text, p_args jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  p         public.technical_principals%rowtype;
  m         public.principal_mandates%rowtype;
  accion    text;
  escribe   boolean;
  huella    bytea;
  guardado  public.api_idempotency%rowtype;
  res       jsonb;
  objeto    uuid;
  codigo    text;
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

  -- 1 · Quién es. El mismo 401 para un secreto que no existe, uno caducado, uno revocado y una empresa suspendida.
  select tp.* into p
    from public.technical_principals tp
   where tp.secret_hash = sha256(convert_to(coalesce(p_secret, ''), 'UTF8'))
     for share;
  if not found then
    return jsonb_build_object('status', 401, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'unauthorized', 'message', 'Credencial no válida.')));
  end if;
  if p.state <> 'ACTIVO' or p.kind <> 'CREDENCIAL' or p.expires_at <= now()
     or not exists (select 1 from public.organizations o where o.id = p.org_id and o.status = 'APPROVED') then
    insert into public.integration_audit (org_id, principal_id, action, status, code)
    values (p.org_id, p.id, left(coalesce(p_op, '?'), 64), 401, 'unauthorized');
    return jsonb_build_object('status', 401, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'unauthorized', 'message', 'Credencial no válida.')));
  end if;

  m := app.mandate_of(p.id);

  -- Aceptar no es una acción que le falte al mandato: es de una persona, y se contesta diciéndolo (D-4, I-P2).
  if p_op = 'offers.accept' then
    insert into public.integration_audit (org_id, principal_id, mandate_version, action, status, code)
    values (p.org_id, p.id, m.version, p_op, 403, 'person_required');
    return jsonb_build_object('status', 403, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'person_required',
                         'message', 'Aceptar una oferta lo decide una persona de la empresa, desde la web. Ninguna credencial puede hacerlo.')));
  end if;

  if accion is null then
    insert into public.integration_audit (org_id, principal_id, mandate_version, action, status, code)
    values (p.org_id, p.id, m.version, left(coalesce(p_op, '?'), 64), 404, 'unknown_operation');
    return jsonb_build_object('status', 404, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'unknown_operation', 'message', 'Esa operación no existe en la API.')));
  end if;

  -- 2 · Idempotencia. Dos peticiones con la misma clave se ponen en fila; la segunda recibe lo que se guardó.
  if escribe then
    if p_idempotency_key is null or char_length(p_idempotency_key) not between 1 and 255 then
      insert into public.integration_audit (org_id, principal_id, mandate_version, action, status, code)
      values (p.org_id, p.id, m.version, p_op, 400, 'idempotency_key_required');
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
        insert into public.integration_audit (org_id, principal_id, mandate_version, action, status, code)
        values (p.org_id, p.id, m.version, p_op, 422, 'idempotency_key_reused');
        return jsonb_build_object('status', 422, 'body', jsonb_build_object('error',
          jsonb_build_object('code', 'idempotency_key_reused',
                             'message', 'Esa Idempotency-Key ya se usó con otra petición.')));
      end if;
      insert into public.integration_audit (org_id, principal_id, mandate_version, action, status, code)
      values (p.org_id, p.id, m.version, p_op, (guardado.response->>'status')::integer, 'replayed');
      return guardado.response || jsonb_build_object('replayed', true);
    end if;
  end if;

  -- 3 · El mandato: la acción y los cupos.
  if m.principal_id is null or (accion <> '' and not accion = any (m.actions)) then
    insert into public.integration_audit (org_id, principal_id, mandate_version, action, status, code)
    values (p.org_id, p.id, m.version, p_op, 403, 'action_not_allowed');
    return jsonb_build_object('status', 403, 'body', jsonb_build_object('error',
      jsonb_build_object('code', 'action_not_allowed', 'message', 'El mandato de esta credencial no incluye esta acción.')));
  end if;

  if not app.usage_take(p.id, 'hour', date_trunc('hour', now()), m.ops_per_hour)
     or not app.usage_take(p.id, 'day', date_trunc('day', now()), m.ops_per_day)
     or (accion = 'search' and not app.usage_take(p.id, 'search', date_trunc('day', now()), m.searches_per_day)) then
    insert into public.integration_audit (org_id, principal_id, mandate_version, action, status, code)
    values (p.org_id, p.id, m.version, p_op, 429, 'rate_limited');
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
  insert into public.integration_audit (org_id, principal_id, mandate_version, action, object_id, status, code)
  values (p.org_id, p.id, m.version, p_op, objeto, (res->>'status')::integer, codigo);

  if escribe and (res->>'status')::integer < 500 then
    insert into public.api_idempotency as i (principal_id, key, request_hash, response)
    values (p.id, p_idempotency_key, huella, res)
    on conflict (principal_id, key) do update
      set request_hash = excluded.request_hash, response = excluded.response, created_at = now();
  end if;

  return res;
end;
$$;

-- ── 5 · Privilegios ──────────────────────────────────────────────────────────

revoke execute on all functions in schema api from public, anon, authenticated, service_role;
grant execute on function api.call(text, text, text, jsonb) to ringworld_api;

revoke execute on function
  app.mandate_of(uuid),
  app.usage_take(uuid, text, timestamptz, integer),
  app.mandate_allows(public.principal_mandates, uuid, uuid),
  app.api_order_json(public.orders, uuid),
  app.api_item_json(public.thread_items, public.threads, uuid),
  app.api_dispatch(public.technical_principals, public.principal_mandates, text, jsonb),
  app.api_events(public.technical_principals, public.principal_mandates, jsonb, integer)
  from public, anon, authenticated, service_role;
