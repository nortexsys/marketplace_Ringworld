-- =============================================================================
-- 0112 · 4B.2 · Los núcleos que comparten la web y la API (ADR-006 D-3)
-- =============================================================================
-- Cada regla que necesitan los dos se escribe una vez, con la empresa como argumento (`*_for`), y la función de
-- siempre pasa a llamarla con la empresa de la sesión. Ninguna `*_for` ni ninguna `*_core` llama a `auth.uid()` ni a
-- `app.current_org_id()`, y ninguna es ejecutable por `anon`, `authenticated`, `service_role` ni `ringworld_api`
-- (N-10). Lo comprueba `36_api.sql` contra el catálogo.
--
-- Para la web no cambia nada: mismas firmas, mismos mensajes, mismos privilegios.
--
-- Escrita por Claude Code (Sonnet 5.5); no pasa por el arnés.
-- =============================================================================

-- ── 1 · Círculos de una empresa ──────────────────────────────────────────────

create function app.circle_access_for(p_org uuid)
returns table (lectura uuid[], escritura uuid[], precio uuid[])
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(m.circle_id), '{}'),
         coalesce(array_agg(m.circle_id) filter (where m.suspended_since is null and c.status = 'ACTIVO'), '{}'),
         coalesce(array_agg(m.circle_id) filter (where m.suspended_since is null and c.status = 'ACTIVO'), '{}')
    from public.circle_members m
    join public.circles c on c.id = m.circle_id
   where m.org_id = p_org
     and m.status = 'ACTIVA';
$$;

create or replace function app.circle_access()
returns table (lectura uuid[], escritura uuid[], precio uuid[])
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when s.ok then a.lectura   else '{}'::uuid[] end,
         case when s.ok then a.escritura else '{}'::uuid[] end,
         case when s.ok then a.precio    else '{}'::uuid[] end
    from app.circle_access_for(app.current_org_id()) a,
         (select app.is_active_member() as ok) s;
$$;

create function app.partner_circle_scopes_for(p_org uuid)
returns table (org_id uuid, circle_id uuid, inventory_scope text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select o.org_id, o.circle_id, o.inventory_scope
    from public.circle_members me
    join public.circles c        on c.id = me.circle_id and c.status = 'ACTIVO'
    join public.circle_members o on o.circle_id = me.circle_id
                                and o.org_id <> me.org_id
                                and o.status = 'ACTIVA'
                                and o.suspended_since is null
    join public.organizations og on og.id = o.org_id and og.status = 'APPROVED'
   where me.org_id = p_org
     and me.status = 'ACTIVA'
     and me.suspended_since is null;
$$;

create or replace function app.partner_circle_scopes()
returns table (org_id uuid, circle_id uuid, inventory_scope text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p.org_id, p.circle_id, p.inventory_scope
    from app.partner_circle_scopes_for(app.current_org_id()) p
   where app.is_active_member();
$$;

-- ── 2 · Mercado visto por una empresa ────────────────────────────────────────

create function app.market_visible_org_ids_for(p_org uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select o.id
    from public.organizations o
   where o.status = 'APPROVED'
     and o.market_access
     and exists (select 1
                   from public.organizations me
                  where me.id = p_org
                    and me.status = 'APPROVED'
                    and me.market_access);
$$;

create or replace function app.market_visible_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select x
    from app.market_visible_org_ids_for(app.current_org_id()) x
   where app.is_active_member();
$$;

create function app.market_inventory_owner_ids_for(p_org uuid)
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with viewer as (
    select o.id, o.country, o.continent
      from public.organizations o
     where o.id = p_org
  )
  select o.id
    from public.organizations o
    cross join viewer v
   where o.id <> v.id
     and o.id in (select app.market_visible_org_ids_for(p_org))
     and not o.market_inventory_hidden
     and (o.inventory_visibility_mode = 'VISIBLE_TODOS'
          or not exists (
            select 1
              from public.inventory_exclusions e
             where e.owner_org_id = o.id
               and (e.excluded_org_id = v.id
                 or e.excluded_country = v.country
                 or e.excluded_continent = v.continent)));
$$;

create or replace function app.market_inventory_owner_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select x
    from app.market_inventory_owner_ids_for(app.current_org_id()) x
   where app.is_active_member();
$$;

-- ── 3 · ¿Se puede escribir en este ámbito? (0106) ────────────────────────────

create function app.thread_scope_writable_for(p_org uuid, p_circle uuid, p_low uuid, p_high uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with otra as (
    select case when p_org = p_low then p_high else p_low end as org
  )
  select coalesce(p_org in (p_low, p_high), false)
     and exists (select 1 from public.organizations a where a.id = p_org and a.status = 'APPROVED')
     and exists (select 1 from public.organizations b
                  where b.id = (select org from otra) and b.status = 'APPROVED')
     and case
           when p_circle is null then
             exists (select 1 from public.organizations a, public.organizations b
                      where a.id = p_org and b.id = (select org from otra)
                        and a.market_access and b.market_access)
           else
             p_circle = any ((select x.escritura from app.circle_access_for(p_org) x)::uuid[])
             and exists (select 1 from public.circle_members m
                          where m.circle_id = p_circle
                            and m.org_id = (select org from otra)
                            and m.status = 'ACTIVA'
                            and m.suspended_since is null)
         end;
$$;

create or replace function app.thread_scope_writable(p_circle uuid, p_low uuid, p_high uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.is_active_member() and app.thread_scope_writable_for(app.current_org_id(), p_circle, p_low, p_high);
$$;

-- ── 4 · Nacer un hilo (0086) ─────────────────────────────────────────────────

create function app.resolve_thread_core(p_org uuid, p_low uuid, p_high uuid, p_circle_id uuid)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  t_id uuid;
begin
  if p_org is null or p_org not in (p_low, p_high) then
    raise exception 'No puedes abrir un hilo entre organizaciones ajenas.';
  end if;
  if not app.thread_scope_writable_for(p_org, p_circle_id, p_low, p_high) then
    if p_circle_id is null then
      raise exception 'Un hilo de mercado exige que las dos empresas tengan permiso de mercado (ADR-004 D-6).';
    end if;
    raise exception 'En un círculo solo se escribe si las dos empresas están activas y al día y el círculo está activo (ADR-004 D-3).';
  end if;

  select id into t_id from public.threads
   where org_low_id = p_low and org_high_id = p_high and circle_id is not distinct from p_circle_id;

  if t_id is null then
    insert into public.threads (org_low_id, org_high_id, created_by_org_id, circle_id)
    values (p_low, p_high, p_org, p_circle_id)
    on conflict do nothing
    returning id into t_id;

    if t_id is null then
      select id into t_id from public.threads
       where org_low_id = p_low and org_high_id = p_high and circle_id is not distinct from p_circle_id;
    end if;
  end if;

  return t_id;
end;
$$;

create or replace function app.resolve_thread(p_low uuid, p_high uuid, p_circle_id uuid default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
begin
  if not app.is_active_member() then
    raise exception 'Solo un miembro activo puede abrir un hilo.';
  end if;
  return app.resolve_thread_core(app.current_org_id(), p_low, p_high, p_circle_id);
end;
$$;

-- ── 5 · Qué línea de otra empresa ve esta empresa ────────────────────────────
-- Es la política `inventory_select_cross_org` (0089) dicha con la empresa como argumento: la API no pasa por RLS.
-- `36_api.sql` compara las dos sobre la misma siembra, empresa por empresa y línea por línea.

create function app.line_visible_to_org(p_line public.inventory_lines, p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select (p_line).status = 'PUBLISHED'
     and (p_line).org_id <> p_org
     and exists (select 1 from public.organizations me where me.id = p_org and me.status = 'APPROVED')
     and (exists (select 1 from app.partner_circle_scopes_for(p_org) s
                   where s.org_id = (p_line).org_id and s.inventory_scope = 'TODO')
          or (not (p_line).partners_only
              and (p_line).org_id in (select app.market_inventory_owner_ids_for(p_org)))
          or exists (select 1
                       from app.partner_circle_scopes_for(p_org) s
                       join public.circle_prices cp on cp.owner_org_id = s.org_id and cp.circle_id = s.circle_id
                      where s.org_id = (p_line).org_id
                        and s.inventory_scope = 'TARIFA'
                        and cp.part_key = (p_line).part_key
                        and cp.brand_key = upper(btrim((p_line).brand))));
$$;

-- ── 6 · Consulta sin comentario (ADR-006 D-10) ───────────────────────────────

create function app.inquiry_create_core(p_org uuid, p_principal uuid, p_line uuid, p_circle uuid, p_quantity integer)
returns table (thread_id uuid, item_id uuid)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  linea public.inventory_lines%rowtype;
  t_id  uuid;
  nuevo uuid := gen_random_uuid();
begin
  select * into linea from public.inventory_lines l where l.id = p_line;
  -- La misma respuesta para la que no existe, la que no se ve y la que no está en ese ámbito.
  if not found or not app.line_visible_to_org(linea, p_org) or not app.line_visible_in_scope(p_line, p_circle) then
    raise exception 'Esta línea de inventario ya no está publicada o no existe.' using errcode = 'RW404';
  end if;

  if exists (select 1 from public.thread_items i
              where i.item_type = 'CONSULTA' and i.inventory_line_id = p_line
                and i.sender_org_id = p_org and i.estado_consulta = 'Pendiente') then
    raise exception 'Ya tienes una consulta pendiente para esta referencia con este distribuidor.' using errcode = 'RW409';
  end if;

  t_id := app.resolve_thread_core(p_org, least(p_org, linea.org_id), greatest(p_org, linea.org_id), p_circle);

  insert into public.thread_items
    (id, thread_id, sender_org_id, sender_principal_id, item_type,
     part_number, brand, inventory_line_id, estado_consulta, quantity)
  values
    (nuevo, t_id, p_org, p_principal, 'CONSULTA',
     linea.part_number, linea.brand, linea.id, 'Pendiente', p_quantity);

  return query select t_id, nuevo;
end;
$$;

-- ── 7 · Contestar «Sin stock» ────────────────────────────────────────────────

create function app.inquiry_no_stock_core(p_org uuid, p_item uuid)
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  item public.thread_items%rowtype;
  hilo public.threads%rowtype;
begin
  select * into item from public.thread_items where id = p_item and item_type = 'CONSULTA' for update;
  if not found then
    raise exception 'Consulta no encontrada.' using errcode = 'RW404';
  end if;
  select * into hilo from public.threads where id = item.thread_id;
  if p_org not in (hilo.org_low_id, hilo.org_high_id)
     or (hilo.circle_id is not null
         and not hilo.circle_id = any ((select a.lectura from app.circle_access_for(p_org) a)::uuid[])) then
    raise exception 'Consulta no encontrada.' using errcode = 'RW404';
  end if;
  if item.sender_org_id = p_org then
    raise exception 'Una consulta la contesta la empresa que la recibe.' using errcode = 'RW403';
  end if;
  if item.estado_consulta <> 'Pendiente' then
    raise exception 'Esta consulta ya está contestada: %.', item.estado_consulta using errcode = 'RW409';
  end if;
  if not app.thread_scope_writable_for(p_org, hilo.circle_id, hilo.org_low_id, hilo.org_high_id) then
    raise exception 'En esta conversación no se puede escribir ahora.' using errcode = 'RW409';
  end if;

  update public.thread_items set estado_consulta = 'Sin stock' where id = p_item;
end;
$$;

-- ── 8 · Pedidos: estado y números (0099) ─────────────────────────────────────
-- El cuerpo de `set_order_status` y `set_order_number`, sin la parte que mira la sesión. Quien llama ha comprobado
-- ya que el actor ve el pedido y lo trae bloqueado (`for update`).

create function app.order_set_status_core(p_order uuid, p_to text, p_return_number text,
                                          p_org uuid, p_member uuid, p_principal uuid)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r      public.orders%rowtype;
  papel  text;
  numero text := nullif(btrim(coalesce(p_return_number, '')), '');
  evento text;
begin
  select * into r from public.orders where id = p_order for update;
  if not found or p_org is null or p_org not in (r.customer_org_id, r.supplier_org_id) then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;

  papel := case when p_org = r.customer_org_id then 'CLIENTE' else 'PROVEEDOR' end;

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
  insert into public.order_events (order_id, event, actor_member_id, actor_principal_id, data)
  values (p_order, evento, p_member, p_principal, jsonb_build_object('from', r.status, 'to', p_to));
  if p_to = 'DEVUELTO' then
    insert into public.order_events (order_id, event, actor_member_id, actor_principal_id, data)
    values (p_order, 'order.number_set', p_member, p_principal,
            jsonb_build_object('field', 'return_number', 'value', numero));
  end if;
  return p_to;
end;
$$;

create function app.order_set_number_core(p_order uuid, p_field text, p_value text,
                                          p_org uuid, p_member uuid, p_principal uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r     public.orders%rowtype;
  valor text := nullif(btrim(coalesce(p_value, '')), '');
begin
  select * into r from public.orders where id = p_order for update;
  if not found or p_org is null or p_org not in (r.customer_org_id, r.supplier_org_id) then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;

  if valor is null or char_length(valor) > 64 then
    raise exception 'El número va de 1 a 64 caracteres (order-numbers).';
  end if;

  if p_field = 'customer_order_number' and p_org = r.customer_org_id then
    update public.orders set customer_order_number = valor where id = p_order;
  elsif p_field = 'shipment_number' and p_org = r.supplier_org_id then
    update public.orders set shipment_number = valor where id = p_order;
  else
    raise exception 'Cada parte escribe solo su número: el cliente su Nº de pedido y el proveedor el Envío número (order-numbers).'
      using errcode = '42501';
  end if;

  insert into public.order_events (order_id, event, actor_member_id, actor_principal_id, data)
  values (p_order, 'order.number_set', p_member, p_principal, jsonb_build_object('field', p_field, 'value', valor));
end;
$$;

create or replace function public.set_order_status(p_order uuid, p_to text, p_return_number text default null)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not app.is_active_member() then
    raise exception 'Sin sesión de miembro activo' using errcode = '42501';
  end if;
  perform 1 from public.orders where id = p_order for update;
  if not found or not app.order_access(p_order) then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;
  return app.order_set_status_core(p_order, p_to, p_return_number, app.current_org_id(), auth.uid(), null);
end;
$$;

create or replace function public.set_order_number(p_order uuid, p_field text, p_value text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not app.is_active_member() then
    raise exception 'Sin sesión de miembro activo' using errcode = '42501';
  end if;
  perform 1 from public.orders where id = p_order for update;
  if not found or not app.order_access(p_order) then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;
  perform app.order_set_number_core(p_order, p_field, p_value, app.current_org_id(), auth.uid(), null);
end;
$$;

-- ── 9 · Lo que hace un sistema también se ve en la web ───────────────────────
-- El historial dice «Sistema · <nombre>» y el aviso de pedidos nuevos cuenta lo que hizo un sistema de la otra empresa.

create or replace function public.order_history(p_order uuid)
returns table (
  id             uuid,
  event          text,
  occurred_at    timestamptz,
  data           jsonb,
  actor_name     text,
  actor_org_id   uuid,
  actor_org_name text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.id, e.event, e.occurred_at, e.data,
         case when tp.id is not null then 'Sistema · ' || tp.name
              else coalesce(nullif(btrim(m.full_name), ''), m.email) end,
         og.id, og.name
    from public.order_events e
    left join public.members m on m.id = e.actor_member_id
    left join public.technical_principals tp on tp.id = e.actor_principal_id
    left join public.organizations og on og.id = coalesce(m.org_id, tp.org_id)
   where e.order_id = p_order
     and app.order_access(p_order)
   order by e.occurred_at, e.id;
$$;

create or replace function public.orders_unseen_count()
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select count(distinct o.id)::integer
    from public.orders o
    join public.order_events e on e.order_id = o.id
    left join public.members actor on actor.id = e.actor_member_id
    left join public.technical_principals tp on tp.id = e.actor_principal_id
   where app.order_access(o.id)
     and coalesce(actor.org_id, tp.org_id) <> app.current_org_id()
     and e.occurred_at > coalesce((select m.orders_seen_at from public.members m where m.id = auth.uid()),
                                  '-infinity'::timestamptz);
$$;

-- ── 10 · Quién firmó no se reescribe ─────────────────────────────────────────
-- `guard_thread_item_integrity` (0055, con la guardia de 0111) enumera lo inmutable, y esta columna es nueva.

create function app.guard_sender_principal()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.sender_principal_id is distinct from old.sender_principal_id then
    raise exception 'Lo escrito en un hilo no se reescribe: tampoco qué sistema lo escribió (ADR-006 D-1).';
  end if;
  if session_user not in ('postgres', 'supabase_admin', 'supabase_auth_admin', 'authenticator')
     and (new.id, new.thread_id, new.sender_org_id, new.sender_member_id, new.item_type, new.created_at,
          new.part_number, new.brand, new.responds_to_item_id, new.quantity, new.content_ciphertext, new.content_iv)
         is distinct from
         (old.id, old.thread_id, old.sender_org_id, old.sender_member_id, old.item_type, old.created_at,
          old.part_number, old.brand, old.responds_to_item_id, old.quantity, old.content_ciphertext, old.content_iv) then
    raise exception 'Lo escrito en un hilo no se reescribe, tampoco desde una función de la API (ADR-006 D-4, I-P17).';
  end if;
  return new;
end;
$$;

create trigger thread_items_guard_sender_principal before update on public.thread_items
  for each row execute function app.guard_sender_principal();

-- ── 11 · Privilegios ─────────────────────────────────────────────────────────

revoke execute on function
  app.circle_access_for(uuid),
  app.partner_circle_scopes_for(uuid),
  app.market_visible_org_ids_for(uuid),
  app.market_inventory_owner_ids_for(uuid),
  app.thread_scope_writable_for(uuid, uuid, uuid, uuid),
  app.resolve_thread_core(uuid, uuid, uuid, uuid),
  app.line_visible_to_org(public.inventory_lines, uuid),
  app.inquiry_create_core(uuid, uuid, uuid, uuid, integer),
  app.inquiry_no_stock_core(uuid, uuid),
  app.order_set_status_core(uuid, text, text, uuid, uuid, uuid),
  app.order_set_number_core(uuid, text, text, uuid, uuid, uuid),
  app.guard_sender_principal()
  from public, anon, authenticated, service_role;
