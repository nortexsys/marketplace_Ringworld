-- =============================================================================
-- 0109 · El pedido que nace de una oferta guarda la línea de inventario de su consulta (F-308)
-- =============================================================================
-- `orders_over_stock()` (0107) une cada pedido con su línea por `orders.inventory_line_id`, y `app.order_from_offer`
-- (0099) no la guardaba: las ventas por oferta no contaban en el aviso de stock del proveedor.
--
-- Una oferta no lleva línea (`thread_items_shape_chk`, 0003). La lleva la consulta a la que responde
-- (`responds_to_item_id`), y `counter_offer` hereda esa consulta, así que vale también tras contraofertas. Solo se
-- toma si la línea es de la empresa que queda como proveedora. Una oferta directa, o una consulta sin línea, dejan el
-- pedido sin línea: casar por referencia y marca sería adivinar.
--
-- Sin relleno hacia atrás: en producción no hay ningún pedido de origen OFERTA (comprobado el 16-dic-2026).
-- El resto de la función es el texto de la 0099, igual al de producción.
--
-- Escrito por Claude Code (Sonnet 5.5); no pasa por el arnés.
-- =============================================================================

create or replace function app.order_from_offer()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  hilo    public.threads%rowtype;
  cliente uuid;
  nuevo   uuid;
  linea   uuid;
begin
  if new.item_type <> 'OFERTA' or old.estado_oferta is distinct from 'Pendiente'
     or new.estado_oferta is distinct from 'Aceptada' then
    return null;
  end if;

  select * into hilo from public.threads where id = new.thread_id;
  cliente := case when hilo.org_low_id = new.sender_org_id then hilo.org_high_id else hilo.org_low_id end;

  select l.id into linea
    from public.thread_items c
    join public.inventory_lines l on l.id = c.inventory_line_id
   where c.id = new.responds_to_item_id
     and c.item_type = 'CONSULTA'
     and c.thread_id = new.thread_id
     and l.org_id = new.sender_org_id;

  insert into public.orders (origin, customer_org_id, supplier_org_id, circle_id, offer_item_id, inventory_line_id,
                             part_number, brand, quantity, content_ciphertext, content_iv, created_by_member_id)
  values ('OFERTA', cliente, new.sender_org_id, hilo.circle_id, new.id, linea,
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
