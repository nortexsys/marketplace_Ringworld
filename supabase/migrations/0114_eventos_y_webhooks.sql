-- =============================================================================
-- 0114 · 4B.2 · Eventos de consulta, oferta y pedido, y sus webhooks
-- =============================================================================
-- Un evento por empresa que se tiene que enterar, escrito por disparador en la misma transacción que lo causa. Solo
-- se escribe para empresas que tienen algún sistema o algún webhook activo: para las demás la tabla no crece.
--
-- Se leen de dos maneras: preguntando (`events.list`, con cursor) o recibiéndolos (webhook). El cursor es
-- (transacción, id) y solo se sirven eventos de transacciones ya cerradas: con el id solo, uno que confirmara tarde
-- quedaría por detrás del cursor y no se entregaría nunca.
--
-- Los webhooks los envía un programa aparte, que entra como `ringworld_webhooks` y solo llama a `api_hooks.*`. La firma
-- (Ed25519) la pone ese programa: en la base no hay ningún secreto de firma.
--
-- Escrita por Claude Code (Sonnet 5.5); no pasa por el arnés. Banco: `37_webhooks_e_integraciones.sql`.
-- =============================================================================

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'ringworld_webhooks') then
    create role ringworld_webhooks nologin noinherit nobypassrls nocreatedb nocreaterole;
  end if;
end
$$;

create schema api_hooks;
revoke all on schema api_hooks from public;
grant usage on schema api_hooks to ringworld_webhooks;

-- ── 1 · Tablas ───────────────────────────────────────────────────────────────

create table public.integration_events (
  id          bigint generated always as identity primary key,
  txid        xid8 not null default pg_current_xact_id(),
  org_id      uuid not null references public.organizations (id) on delete cascade,
  event       text not null check (event in (
    'inquiry.created','inquiry.answered','inquiry.no_stock',
    'offer.created','offer.accepted','offer.rejected','offer.countered',
    'order.created','order.number_set','order.delivered','order.cancelled','order.returned','order.attachment_added','order.attachment_voided')),
  object_type text not null check (object_type in ('inquiry','offer','order')),
  object_id   uuid not null,
  circle_id   uuid,
  counterparty_id uuid not null,
  occurred_at timestamptz not null default now()
);
create index integration_events_org_idx on public.integration_events (org_id, txid, id);

comment on table public.integration_events is
  'Outbox hacia los sistemas de cada empresa (ADR-003 D-2). Solo identificadores: el detalle se pide por la API. Ningún campo comercial.';

create table public.webhook_endpoints (
  id                   uuid primary key default gen_random_uuid(),
  org_id               uuid not null references public.organizations (id) on delete cascade,
  url                  text not null check (char_length(url) <= 500 and url ~ '^https://[^/@\s?#]+([/?#]\S*)?$'),
  state                text not null default 'ACTIVO' check (state in ('ACTIVO','RETIRADO')),
  created_by_member_id uuid references public.members (id) on delete set null,
  created_at           timestamptz not null default now(),
  revoked_at           timestamptz
);
create index webhook_endpoints_org_idx on public.webhook_endpoints (org_id) where state = 'ACTIVO';

create table public.webhook_deliveries (
  id              bigint generated always as identity primary key,
  endpoint_id     uuid not null references public.webhook_endpoints (id) on delete cascade,
  event_id        bigint not null references public.integration_events (id) on delete cascade,
  attempts        integer not null default 0,
  next_attempt_at timestamptz not null default now(),
  delivered_at    timestamptz,
  failed_at       timestamptz,
  last_status     integer,
  last_error      text check (last_error is null or char_length(last_error) <= 200),
  unique (endpoint_id, event_id)
);
create index webhook_deliveries_due_idx on public.webhook_deliveries (next_attempt_at)
  where delivered_at is null and failed_at is null;

do $$
declare t text;
begin
  foreach t in array array['integration_events', 'webhook_endpoints', 'webhook_deliveries'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant all on public.%I to service_role', t);
  end loop;
end
$$;

-- ── 2 · Emitir ───────────────────────────────────────────────────────────────

create function app.emit_integration_event(p_event text, p_type text, p_object uuid, p_circle uuid, p_a uuid, p_b uuid)
returns void
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  with nuevos as (
    insert into public.integration_events (org_id, event, object_type, object_id, circle_id, counterparty_id)
    select x.org, p_event, p_type, p_object, p_circle, x.otra
      from (values (p_a, p_b), (p_b, p_a)) x(org, otra)
     where exists (select 1 from public.technical_principals tp where tp.org_id = x.org and tp.state = 'ACTIVO')
        or exists (select 1 from public.webhook_endpoints w where w.org_id = x.org and w.state = 'ACTIVO')
    returning id, org_id
  )
  insert into public.webhook_deliveries (endpoint_id, event_id)
  select w.id, n.id
    from nuevos n
    join public.webhook_endpoints w on w.org_id = n.org_id and w.state = 'ACTIVO';
$$;

create function app.thread_item_integration_events()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  h public.threads%rowtype;
  e text;
begin
  if new.item_type not in ('CONSULTA', 'OFERTA') then
    return null;
  end if;

  if tg_op = 'INSERT' then
    e := case new.item_type when 'CONSULTA' then 'inquiry.created' else 'offer.created' end;
  elsif new.item_type = 'CONSULTA' and new.estado_consulta is distinct from old.estado_consulta then
    e := case new.estado_consulta when 'Respondida con oferta' then 'inquiry.answered'
                                  when 'Sin stock' then 'inquiry.no_stock' end;
  elsif new.item_type = 'OFERTA' and new.estado_oferta is distinct from old.estado_oferta then
    e := case new.estado_oferta when 'Aceptada' then 'offer.accepted'
                                when 'Rechazada' then 'offer.rejected'
                                when 'Superada por contraoferta' then 'offer.countered' end;
  end if;
  if e is null then
    return null;
  end if;

  select * into h from public.threads where id = new.thread_id;
  perform app.emit_integration_event(e, case new.item_type when 'CONSULTA' then 'inquiry' else 'offer' end,
                                     new.id, h.circle_id, h.org_low_id, h.org_high_id);
  return null;
end;
$$;

create trigger thread_items_integration_events
  after insert or update of estado_consulta, estado_oferta on public.thread_items
  for each row execute function app.thread_item_integration_events();

create function app.order_event_integration_events()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  o public.orders%rowtype;
begin
  select * into o from public.orders where id = new.order_id;
  perform app.emit_integration_event(new.event, 'order', o.id, o.circle_id, o.customer_org_id, o.supplier_org_id);
  return null;
end;
$$;

create trigger order_events_integration_events
  after insert on public.order_events
  for each row execute function app.order_event_integration_events();

-- ── 3 · Leerlos por la API ───────────────────────────────────────────────────

create or replace function app.api_events(p_p public.technical_principals, p_m public.principal_mandates, p_args jsonb, p_limit integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  c_txid xid8 := '0';
  c_id   bigint := 0;
  v_out  jsonb;
  v_cur  text := nullif(p_args->>'cursor', '');
begin
  if v_cur is not null then
    if v_cur !~ '^[0-9]{1,20}:[0-9]{1,18}$' then
      raise exception 'El cursor no es válido.' using errcode = 'RW422';
    end if;
    c_txid := split_part(v_cur, ':', 1)::xid8;
    c_id := split_part(v_cur, ':', 2)::bigint;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
           'id', x.id, 'event', x.event, 'occurred_at', x.occurred_at,
           'object', jsonb_build_object('type', x.object_type, 'id', x.object_id),
           'counterparty_id', x.counterparty_id, 'circle_id', x.circle_id) order by x.txid, x.id), '[]'::jsonb),
         coalesce((array_agg(x.txid::text || ':' || x.id order by x.txid desc, x.id desc))[1], v_cur)
    into v_out, v_cur
    from (
      select e.*
        from public.integration_events e
       where e.org_id = (p_p).org_id
         and (e.txid, e.id) > (c_txid, c_id)
         and e.txid < pg_snapshot_xmin(pg_current_snapshot())
         and app.mandate_allows(p_m, e.counterparty_id, e.circle_id)
       order by e.txid, e.id
       limit p_limit
    ) x;

  return jsonb_build_object('status', 200, 'body', jsonb_build_object('items', v_out, 'cursor', v_cur));
end;
$$;

-- ── 4 · Entregarlos ──────────────────────────────────────────────────────────

-- Reparte hasta `p_limit` entregas vencidas. Se llevan con un plazo de dos minutos: si el programa muere antes de
-- contestar, vuelven solas. Un webhook retirado o de una empresa que ya no está aprobada no recibe nada.
create function api_hooks.claim(p_limit integer)
returns table (delivery_id bigint, endpoint_id uuid, url text, attempt integer, payload jsonb)
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  with vencidas as (
    select d.id
      from public.webhook_deliveries d
      join public.webhook_endpoints w on w.id = d.endpoint_id and w.state = 'ACTIVO'
      join public.organizations o on o.id = w.org_id and o.status = 'APPROVED'
     where d.delivered_at is null and d.failed_at is null and d.next_attempt_at <= now()
     order by d.next_attempt_at, d.id
     limit least(greatest(coalesce(p_limit, 20), 1), 100)
     for update of d skip locked
  ), llevadas as (
    update public.webhook_deliveries d
       set attempts = d.attempts + 1, next_attempt_at = now() + interval '2 minutes'
      from vencidas v
     where d.id = v.id
    returning d.id, d.endpoint_id, d.event_id, d.attempts
  )
  select l.id, l.endpoint_id, w.url, l.attempts,
         jsonb_build_object(
           'id', e.id, 'event', e.event, 'occurred_at', e.occurred_at, 'endpoint_id', w.id, 'organization_id', e.org_id,
           'object', jsonb_build_object('type', e.object_type, 'id', e.object_id),
           'counterparty_id', e.counterparty_id, 'circle_id', e.circle_id)
    from llevadas l
    join public.webhook_endpoints w on w.id = l.endpoint_id
    join public.integration_events e on e.id = l.event_id;
$$;

-- El resultado de un intento. 2xx la cierra; lo demás la reprograma (1 min, 5, 30, 2 h, 6 h, 12 h, 24 h) y al octavo
-- intento se da por perdida.
create function api_hooks.report(p_delivery bigint, p_status integer, p_error text)
returns void
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  update public.webhook_deliveries d
     set delivered_at = case when p_status between 200 and 299 then now() end,
         failed_at = case when coalesce(p_status, 0) not between 200 and 299 and d.attempts >= 8 then now() end,
         next_attempt_at = now() + (array['1 minute','5 minutes','30 minutes','2 hours','6 hours','12 hours','24 hours','24 hours']
                                    ::interval[])[least(greatest(d.attempts, 1), 8)],
         last_status = p_status,
         last_error = left(p_error, 200)
   where d.id = p_delivery and d.delivered_at is null and d.failed_at is null;
$$;

-- ── 5 · Privilegios ──────────────────────────────────────────────────────────

revoke execute on all functions in schema api_hooks from public, anon, authenticated, service_role;
grant execute on function api_hooks.claim(integer), api_hooks.report(bigint, integer, text) to ringworld_webhooks;

revoke execute on function
  app.emit_integration_event(text, text, uuid, uuid, uuid, uuid),
  app.thread_item_integration_events(),
  app.order_event_integration_events(),
  app.api_events(public.technical_principals, public.principal_mandates, jsonb, integer)
  from public, anon, authenticated, service_role;
