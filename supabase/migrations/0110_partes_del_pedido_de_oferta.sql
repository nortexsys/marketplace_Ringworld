-- =============================================================================
-- 0110 · Quién es cliente y quién proveedora en el pedido de una oferta (F-310)
-- =============================================================================
-- Change `offer-order-parties` (PO, 16-dic-2026). La 0099 tomaba de proveedora a la emisora de la oferta aceptada, y
-- una contraoferta la emite la otra parte: si la cliente contraofertaba y la proveedora aceptaba, el pedido nacía
-- invertido. Ahora, acepte quien acepte y con las rondas que haya:
--   - si la negociación nace de una consulta, la cliente es la emisora de la consulta;
--   - si nace de una oferta directa, la proveedora es la emisora de la primera oferta (se sube por
--     `superseded_by_item_id` hasta ella).
-- La línea de inventario (0109) se toma de la consulta, solo si es de la proveedora así calculada.
--
-- Sin relleno hacia atrás: en producción no hay ningún pedido de origen OFERTA (comprobado el 16-dic-2026).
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
  hilo      public.threads%rowtype;
  consulta  public.thread_items%rowtype;
  cliente   uuid;
  proveedor uuid;
  nuevo     uuid;
  linea     uuid;
begin
  if new.item_type <> 'OFERTA' or old.estado_oferta is distinct from 'Pendiente'
     or new.estado_oferta is distinct from 'Aceptada' then
    return null;
  end if;

  select * into hilo from public.threads where id = new.thread_id;

  select * into consulta
    from public.thread_items c
   where c.id = new.responds_to_item_id
     and c.item_type = 'CONSULTA'
     and c.thread_id = new.thread_id
     and c.sender_org_id in (hilo.org_low_id, hilo.org_high_id);

  if consulta.id is not null then
    cliente   := consulta.sender_org_id;
    proveedor := case when hilo.org_low_id = cliente then hilo.org_high_id else hilo.org_low_id end;
    select l.id into linea
      from public.inventory_lines l
     where l.id = consulta.inventory_line_id
       and l.org_id = proveedor;
  else
    with recursive cadena(id, emisora, paso) as (
      select new.id, new.sender_org_id, 0
      union all
      select t.id, t.sender_org_id, c.paso + 1
        from cadena c
        join public.thread_items t on t.superseded_by_item_id = c.id and t.thread_id = new.thread_id
       where c.paso < 1000
    )
    select emisora into proveedor from cadena order by paso desc limit 1;
    cliente := case when hilo.org_low_id = proveedor then hilo.org_high_id else hilo.org_low_id end;
  end if;

  insert into public.orders (origin, customer_org_id, supplier_org_id, circle_id, offer_item_id, inventory_line_id,
                             part_number, brand, quantity, content_ciphertext, content_iv, created_by_member_id)
  values ('OFERTA', cliente, proveedor, hilo.circle_id, new.id, linea,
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
