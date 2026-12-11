-- =============================================================================
-- 0099 · Pedidos: objeto, claves, eventos, origen oferta, estados y números
-- =============================================================================
--
-- `add-purchase-orders` 1.1 (`design.md` §1, §2, §3, §5 y §7; spec `purchase-orders`). Escrita por Claude Code
-- (Opus 5.5) a mano; banco `26_pedidos.sql`.
--
-- Lo que crea:
--   · `orders`: un pedido, dos vistas (order-object). En claro solo metadatos; precio, divisa, transporte, plazo y
--     notas van en `content_ciphertext` (ADR-003 D-9, P-1). Las columnas `price_row_*` son la copia de la fila de
--     tarifa del pedido directo (0100).
--   · `order_keys`: la CEK del contenido del pedido, envuelta por destinatario (como `thread_item_keys`).
--   · `order_events`: outbox inmutable sin campo comercial (A-4, T-26, ADR-003 I-1).
--   · `members.orders_seen_at`: última visita a Pedidos, para el aviso del menú (§10 Q-4).
--   · El trigger de origen oferta: aceptar una oferta crea su pedido en la misma transacción (order-from-offer).
--   · Una sola puerta para el estado (`set_order_status`) y otra para los números (`set_order_number`), definer,
--     con la fila bloqueada (`for update`, T-20); `authenticated` no escribe en ninguna tabla de pedidos.
--   · La guardia del hilo: un acuerdo con pedido no Cancelado no se revierte (P-3, §10 Q-6).
--   · `order_counts` (Panel) y el aviso: `orders_unseen_count` / `mark_orders_seen`.
--
-- Visibilidad (§5, P-3): el miembro activo de una de las dos empresas ve el pedido si su empresa no tiene ámbito
-- por usuario, si es su ADMIN, o si tiene clave del pedido. La salida de un círculo NO quita el pedido (Q-1): la
-- regla no mira `circle_access()`.
--
-- La regla de devolución exige un adjunto `DEVOLUCION`; los adjuntos llegan en 0101, que reescribe
-- `app.order_has_return_attachment`. Hasta entonces devuelve falso y `DEVUELTO` no se alcanza.
-- =============================================================================

-- ── 1 · Tablas ───────────────────────────────────────────────────────────────

create table public.orders (
  id                     uuid primary key default gen_random_uuid(),
  origin                 text not null check (origin in ('OFERTA','DIRECTO')),
  customer_org_id        uuid not null references public.organizations (id) on delete restrict,
  supplier_org_id        uuid not null references public.organizations (id) on delete restrict,
  circle_id              uuid references public.circles (id) on delete restrict,
  offer_item_id          uuid unique references public.thread_items (id) on delete cascade,
  inventory_line_id      uuid references public.inventory_lines (id) on delete set null,
  part_number            text not null,
  brand                  text not null,
  quantity               integer,
  status                 text not null default 'EN_CURSO'
                           check (status in ('EN_CURSO','ENTREGADO','CANCELADO','DEVUELTO')),
  customer_order_number  text check (customer_order_number is null or char_length(customer_order_number) between 1 and 64),
  shipment_number        text check (shipment_number is null or char_length(shipment_number) between 1 and 64),
  return_number          text check (return_number is null or char_length(return_number) between 1 and 64),
  content_ciphertext     bytea not null,
  content_iv             bytea not null check (octet_length(content_iv) = 12),
  client_request_id      uuid,
  price_row_ciphertext   bytea,
  price_row_iv           bytea,
  price_row_key_version  integer,
  price_row_updated_at   timestamptz,
  created_by_member_id   uuid references public.members (id) on delete set null,
  created_at             timestamptz not null default now(),
  status_changed_at      timestamptz not null default now(),
  constraint orders_two_orgs_chk check (customer_org_id <> supplier_org_id),
  constraint orders_origin_shape_chk check (
    case origin
      when 'OFERTA' then offer_item_id is not null and client_request_id is null
                         and price_row_ciphertext is null and price_row_iv is null
                         and price_row_key_version is null and price_row_updated_at is null
                         and (quantity is null or quantity >= 0)
      when 'DIRECTO' then offer_item_id is null and client_request_id is not null and circle_id is not null
                          and price_row_ciphertext is not null and price_row_iv is not null
                          and price_row_key_version is not null and price_row_updated_at is not null
                          and quantity is not null and quantity > 0
      else false
    end),
  constraint orders_status_numbers_chk check (
    (status not in ('ENTREGADO','DEVUELTO') or shipment_number is not null)
    and (status <> 'DEVUELTO' or return_number is not null)
    and (status = 'DEVUELTO' or return_number is null))
);

create unique index orders_client_request_uniq on public.orders (customer_org_id, client_request_id)
  where client_request_id is not null;
create index orders_customer_idx on public.orders (customer_org_id, created_at desc);
create index orders_supplier_idx on public.orders (supplier_org_id, created_at desc);

comment on table public.orders is
  'Pedido (ADR-003 D-9): un objeto, dos vistas. En claro solo metadatos; el contenido comercial va cifrado. Solo se escribe por funciones (0099, 0100).';

create table public.order_keys (
  order_id            uuid not null references public.orders (id) on delete cascade,
  recipient_member_id uuid not null references public.members (id) on delete cascade,
  wrapped_cek         bytea not null,
  wrap_iv             bytea not null check (octet_length(wrap_iv) = 12),
  ephemeral_pubkey    bytea not null check (octet_length(ephemeral_pubkey) = 32),
  created_at          timestamptz not null default now(),
  primary key (order_id, recipient_member_id)
);
create index order_keys_recipient_idx on public.order_keys (recipient_member_id, order_id);

-- `data` solo admite claves de una lista cerrada y valores de texto: ningún campo comercial (I-1).
create function app.order_event_data_ok(p jsonb)
returns boolean
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select jsonb_typeof(p) = 'object'
     and not exists (select 1 from jsonb_each(p) e
                      where e.key not in ('from','to','field','value','kind')
                         or jsonb_typeof(e.value) <> 'string');
$$;

create table public.order_events (
  id              uuid primary key default gen_random_uuid(),
  order_id        uuid not null references public.orders (id) on delete cascade,
  event           text not null check (event in ('order.created','order.number_set','order.delivered',
                                                 'order.cancelled','order.returned','order.attachment_added')),
  actor_member_id uuid references public.members (id) on delete set null,
  occurred_at     timestamptz not null default now(),
  data            jsonb not null default '{}'::jsonb check (app.order_event_data_ok(data)),
  dispatched_at   timestamptz
);
create index order_events_order_idx on public.order_events (order_id, occurred_at desc);

alter table public.members add column orders_seen_at timestamptz;

-- ── 2 · Visibilidad ──────────────────────────────────────────────────────────

create function app.order_access(p_order uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.orders o
      join public.members m on m.id = auth.uid()
      join public.organizations og on og.id = m.org_id
     where o.id = p_order
       and m.state = 'ACTIVE' and og.status = 'APPROVED'
       and m.org_id in (o.customer_org_id, o.supplier_org_id)
       and (not app.org_scope_on(m.org_id)
            or m.role = 'ADMIN'
            or m.visibility_scope = 'ORG_METADATA'
            or exists (select 1 from public.order_keys k
                        where k.order_id = o.id and k.recipient_member_id = m.id))
  );
$$;

alter table public.orders       enable row level security;
alter table public.order_keys   enable row level security;
alter table public.order_events enable row level security;

create policy orders_select on public.orders
  for select to authenticated using (app.order_access(id));
create policy order_keys_select on public.order_keys
  for select to authenticated
  using (recipient_member_id = (select auth.uid()) and app.order_access(order_id));
create policy order_events_select on public.order_events
  for select to authenticated using (app.order_access(order_id));

revoke all on public.orders, public.order_keys, public.order_events from public, anon, authenticated;
grant select on public.orders, public.order_keys, public.order_events to authenticated;
grant all on public.orders, public.order_keys, public.order_events to service_role;

-- ── 3 · Guardias de la fila ──────────────────────────────────────────────────

-- La tabla de transiciones se repite en la fila por si otra función la toca (design §2). Corre siempre, también
-- para las funciones definer: es la última defensa, no un permiso.
create function app.guard_order_row()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if (new.id, new.origin, new.customer_org_id, new.supplier_org_id, new.circle_id, new.offer_item_id,
      new.part_number, new.brand, new.quantity, new.content_ciphertext, new.content_iv, new.client_request_id,
      new.price_row_ciphertext, new.price_row_iv, new.price_row_key_version, new.price_row_updated_at,
      new.created_by_member_id, new.created_at)
     is distinct from
     (old.id, old.origin, old.customer_org_id, old.supplier_org_id, old.circle_id, old.offer_item_id,
      old.part_number, old.brand, old.quantity, old.content_ciphertext, old.content_iv, old.client_request_id,
      old.price_row_ciphertext, old.price_row_iv, old.price_row_key_version, old.price_row_updated_at,
      old.created_by_member_id, old.created_at) then
    raise exception 'Un pedido no se reescribe: solo cambian su estado y sus números (order-object).';
  end if;

  if new.status is distinct from old.status
     and not ((old.status = 'EN_CURSO' and new.status in ('ENTREGADO','CANCELADO'))
              or (old.status = 'ENTREGADO' and new.status = 'DEVUELTO')) then
    raise exception 'El pedido está % y no puede pasar a % (order-states).', old.status, new.status;
  end if;

  if new.status is distinct from old.status then
    new.status_changed_at := now();
  end if;
  return new;
end;
$$;

create trigger orders_guard_row before update on public.orders
  for each row execute function app.guard_order_row();

-- Los eventos no se tocan (T-26). `service_role` borra en cascada al limpiar datos de prueba y marcará
-- `dispatched_at` cuando exista la entrega; nadie con JWT puede.
create function app.guard_order_event()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user = 'service_role' or (current_user = 'postgres' and auth.uid() is null) then
    return coalesce(new, old);
  end if;
  raise exception 'Los eventos de un pedido son inmutables (order-events).';
end;
$$;

create trigger order_events_immutable before update or delete on public.order_events
  for each row execute function app.guard_order_event();

-- ── 4 · Origen oferta ────────────────────────────────────────────────────────

create function app.order_from_offer()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  hilo    public.threads%rowtype;
  cliente uuid;
  nuevo   uuid;
begin
  if new.item_type <> 'OFERTA' or old.estado_oferta is distinct from 'Pendiente'
     or new.estado_oferta is distinct from 'Aceptada' then
    return null;
  end if;

  select * into hilo from public.threads where id = new.thread_id;
  cliente := case when hilo.org_low_id = new.sender_org_id then hilo.org_high_id else hilo.org_low_id end;

  insert into public.orders (origin, customer_org_id, supplier_org_id, circle_id, offer_item_id,
                             part_number, brand, quantity, content_ciphertext, content_iv, created_by_member_id)
  values ('OFERTA', cliente, new.sender_org_id, hilo.circle_id, new.id,
          new.part_number, new.brand, new.quantity, new.content_ciphertext, new.content_iv, auth.uid())
  on conflict (offer_item_id) do nothing
  returning id into nuevo;

  if nuevo is null then
    return null;                                   -- I-4: ya tenía pedido
  end if;

  insert into public.order_keys (order_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select nuevo, k.recipient_member_id, k.wrapped_cek, k.wrap_iv, k.ephemeral_pubkey
    from public.thread_item_keys k
   where k.item_id = new.id;

  insert into public.order_events (order_id, event, actor_member_id, data)
  values (nuevo, 'order.created', auth.uid(), jsonb_build_object('to', 'EN_CURSO'));
  return null;
end;
$$;

create trigger thread_items_order_from_offer after update of estado_oferta on public.thread_items
  for each row execute function app.order_from_offer();

-- ── 5 · Reversión del acuerdo (P-3, §10 Q-6) ─────────────────────────────────

create function app.thread_has_live_order(p_thread uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.orders o
      join public.thread_items i on i.id = o.offer_item_id
     where i.thread_id = p_thread and o.status <> 'CANCELADO'
  );
$$;

-- Última versión era la de 0007; solo se añade la comprobación del pedido vivo, por función definer (F-155).
create or replace function app.guard_thread_state()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user in ('service_role','postgres') or auth.uid() is null then
    return new;
  end if;

  if new.state is distinct from old.state then
    if new.state not in ('CERRADO SIN ACUERDO','ABIERTO') then
      raise exception
        'Desde el cliente solo se cierra el hilo o se revierte a ABIERTO; el resto del ciclo lo deriva la base (thread-lifecycle).';
    end if;

    if old.state = 'ACUERDO ALCANZADO' and new.state = 'ABIERTO' then
      if app.thread_has_live_order(old.id) then
        raise exception
          'Este acuerdo tiene un pedido que no está Cancelado: no se revierte. Cancela antes el pedido (P-3).';
      end if;
      new.agreement_reverted_at := now();
    end if;
  end if;

  return new;
end;
$$;

-- ── 6 · Estado y números: una sola puerta ────────────────────────────────────

-- Hasta 0101 no hay adjuntos: la devolución no se puede registrar.
create function app.order_has_return_attachment(p_order uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select false;
$$;

create function public.set_order_status(p_order uuid, p_to text, p_return_number text default null)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r      public.orders%rowtype;
  yo     uuid := app.current_org_id();
  papel  text;
  numero text := nullif(btrim(coalesce(p_return_number, '')), '');
  evento text;
begin
  if not app.is_active_member() then
    raise exception 'Sin sesión de miembro activo' using errcode = '42501';
  end if;

  select * into r from public.orders where id = p_order for update;
  if not found or not app.order_access(p_order) then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;

  papel := case when yo = r.customer_org_id then 'CLIENTE' when yo = r.supplier_org_id then 'PROVEEDOR' end;

  if p_to not in ('ENTREGADO','CANCELADO','DEVUELTO') then
    raise exception 'Estado de pedido no válido: % (order-states).', p_to;
  end if;

  if (p_to in ('ENTREGADO','CANCELADO') and r.status <> 'EN_CURSO')
     or (p_to = 'DEVUELTO' and r.status <> 'ENTREGADO') then
    raise exception 'El pedido está % y no puede pasar a % (order-states).', r.status, p_to
      using errcode = 'P0001', hint = r.status;
  end if;

  if p_to in ('ENTREGADO','DEVUELTO') and papel <> 'PROVEEDOR' then
    raise exception 'Solo la empresa proveedora marca % (order-states).', p_to using errcode = '42501';
  end if;

  if p_to = 'ENTREGADO' and r.shipment_number is null then
    raise exception 'Para marcar Entregado hace falta el Envío número (order-states, §10 Q-2).';
  end if;

  if p_to = 'DEVUELTO' then
    if numero is null or char_length(numero) > 64 then
      raise exception 'Para registrar la devolución hace falta su número, de 1 a 64 caracteres (P-2b).';
    end if;
    if not app.order_has_return_attachment(p_order) then
      raise exception 'Para registrar la devolución hace falta el documento de devolución adjunto (P-2b).';
    end if;
  end if;

  update public.orders
     set status = p_to,
         return_number = case when p_to = 'DEVUELTO' then numero else return_number end
   where id = p_order;

  evento := case p_to when 'ENTREGADO' then 'order.delivered'
                      when 'CANCELADO' then 'order.cancelled'
                      else 'order.returned' end;
  insert into public.order_events (order_id, event, actor_member_id, data)
  values (p_order, evento, auth.uid(), jsonb_build_object('from', r.status, 'to', p_to));
  if p_to = 'DEVUELTO' then
    insert into public.order_events (order_id, event, actor_member_id, data)
    values (p_order, 'order.number_set', auth.uid(),
            jsonb_build_object('field', 'return_number', 'value', numero));
  end if;
  return p_to;
end;
$$;

create function public.set_order_number(p_order uuid, p_field text, p_value text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r     public.orders%rowtype;
  yo    uuid := app.current_org_id();
  valor text := nullif(btrim(coalesce(p_value, '')), '');
begin
  if not app.is_active_member() then
    raise exception 'Sin sesión de miembro activo' using errcode = '42501';
  end if;

  select * into r from public.orders where id = p_order for update;
  if not found or not app.order_access(p_order) then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;

  if valor is null or char_length(valor) > 64 then
    raise exception 'El número va de 1 a 64 caracteres (order-numbers).';
  end if;

  if p_field = 'customer_order_number' and yo = r.customer_org_id then
    update public.orders set customer_order_number = valor where id = p_order;
  elsif p_field = 'shipment_number' and yo = r.supplier_org_id then
    update public.orders set shipment_number = valor where id = p_order;
  else
    raise exception 'Cada parte escribe solo su número: el cliente su Nº de pedido y el proveedor el Envío número (order-numbers).'
      using errcode = '42501';
  end if;

  insert into public.order_events (order_id, event, actor_member_id, data)
  values (p_order, 'order.number_set', auth.uid(), jsonb_build_object('field', p_field, 'value', valor));
end;
$$;

-- ── 7 · Panel y aviso ────────────────────────────────────────────────────────

create function public.order_counts()
returns table (papel text, estado text, n integer)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when o.customer_org_id = app.current_org_id() then 'CLIENTE' else 'PROVEEDOR' end,
         o.status, count(*)::integer
    from public.orders o
   where app.order_access(o.id)
   group by 1, 2
   order by 1, 2;
$$;

-- Pedidos que ve el miembro con algún evento de la OTRA empresa posterior a su última visita a Pedidos (Q-4).
create function public.orders_unseen_count()
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select count(distinct o.id)::integer
    from public.orders o
    join public.order_events e on e.order_id = o.id
    join public.members actor on actor.id = e.actor_member_id
   where app.order_access(o.id)
     and actor.org_id <> app.current_org_id()
     and e.occurred_at > coalesce((select m.orders_seen_at from public.members m where m.id = auth.uid()),
                                  '-infinity'::timestamptz);
$$;

create function public.mark_orders_seen()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not app.is_active_member() then
    raise exception 'Sin sesión de miembro activo' using errcode = '42501';
  end if;
  update public.members set orders_seen_at = now() where id = auth.uid();
end;
$$;

-- ── 8 · Privilegios de las funciones ─────────────────────────────────────────

revoke execute on function public.set_order_status(uuid, text, text), public.set_order_number(uuid, text, text),
  public.order_counts(), public.orders_unseen_count(), public.mark_orders_seen() from public, anon;
grant execute on function public.set_order_status(uuid, text, text), public.set_order_number(uuid, text, text),
  public.order_counts(), public.orders_unseen_count(), public.mark_orders_seen() to authenticated;

revoke execute on function app.order_access(uuid), app.thread_has_live_order(uuid),
  app.order_has_return_attachment(uuid), app.order_from_offer() from public, anon;
grant execute on function app.order_access(uuid), app.thread_has_live_order(uuid),
  app.order_has_return_attachment(uuid) to authenticated;

-- ── 9 · Realtime (order-screen: los cambios llegan sin recargar) ─────────────

do $$
begin
  if not exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    create publication supabase_realtime;
  end if;
  if not exists (
    select 1 from pg_publication_rel pr
      join pg_publication p on p.oid = pr.prpubid
      join pg_class c on c.oid = pr.prrelid
     where p.pubname = 'supabase_realtime' and c.relname = 'orders'
  ) then
    alter publication supabase_realtime add table public.orders;
  end if;
end
$$;
