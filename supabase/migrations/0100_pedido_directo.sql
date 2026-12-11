-- =============================================================================
-- 0100 · Pedido directo: pedir una línea de una socia al precio de su tarifa en el círculo
-- =============================================================================
--
-- `add-purchase-orders` 1.2 (`design.md` §4; spec `purchase-orders/direct-order` y `order-visibility#3-4`).
-- Escrita por Claude Code (Opus 5.5) a mano; banco `27_pedido_directo.sql`.
--
-- La base no descifra nada (ADR-005 D-9). Comprueba que quien pide tiene escritura y derecho de precio en el
-- círculo, que la proveedora también, que la línea es de ella y está publicada, que la copia de la fila de tarifa
-- es IDÉNTICA a la vigente (T-11), que la versión es la vigente y no hay rotación pendiente (I-K11), y que las
-- claves van exactamente a quien deben (ADR-002 Q-1, `0055`). Todos los rechazos de precio y derecho dan el mismo
-- error que «la línea no tiene precio» (T-35): no se revela por qué.
--
-- El navegador del proveedor compara después la copia con el precio del pedido (I-K8) y su frescura (T-13): eso
-- es cliente, no base.
-- =============================================================================

create function public.create_direct_order(
  p_line_id               uuid,
  p_circle_id             uuid,
  p_quantity              integer,
  p_client_request_id     uuid,
  p_price_row_ciphertext  text,
  p_price_row_iv          text,
  p_price_row_key_version integer,
  p_price_row_updated_at  timestamptz,
  p_ciphertext            text,
  p_iv                    text,
  p_keys                  jsonb,
  p_customer_order_number text default null
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  sin_precio constant text := 'Esa línea no tiene precio de socio en este círculo.';
  yo        uuid := app.current_org_id();
  linea     public.inventory_lines%rowtype;
  circulo   public.circles%rowtype;
  fila      public.circle_prices%rowtype;
  numero    text := nullif(btrim(coalesce(p_customer_order_number, '')), '');
  existente uuid;
  nuevo     uuid;
  falta     text;
begin
  if not app.is_active_member() then
    raise exception 'Sin sesión de miembro activo' using errcode = '42501';
  end if;

  if p_client_request_id is null then
    raise exception 'Falta el identificador de la petición (I-4).';
  end if;

  -- I-4: el mismo envío otra vez devuelve el mismo pedido.
  select o.id into existente from public.orders o
   where o.customer_org_id = yo and o.client_request_id = p_client_request_id;
  if existente is not null then
    return existente;
  end if;

  if p_quantity is null or p_quantity <= 0 then
    raise exception 'La cantidad es un entero mayor que cero.';
  end if;
  if numero is not null and char_length(numero) > 64 then
    raise exception 'El Nº de pedido va de 1 a 64 caracteres (order-numbers).';
  end if;

  -- Escritura y derecho de precio de quien pide; círculo ACTIVO (las dos listas de circle_access lo exigen).
  if p_circle_id is null
     or not (p_circle_id = any (app.circle_write_ids()))
     or not (p_circle_id = any (app.circle_price_ids())) then
    raise exception '%', sin_precio using errcode = 'P0001';
  end if;

  select * into circulo from public.circles where id = p_circle_id;
  select * into linea from public.inventory_lines where id = p_line_id;

  if linea.id is null or linea.status <> 'PUBLISHED' or linea.org_id = yo
     or circulo.status <> 'ACTIVO' or circulo.key_rotation_pending
     or circulo.key_version is null or circulo.key_version < 1
     or p_price_row_key_version is distinct from circulo.key_version
     -- Derecho de precio de la proveedora en el círculo (D-5): ACTIVA, sin suspensión, empresa aprobada.
     or not exists (select 1 from public.circle_members m join public.organizations o on o.id = m.org_id
                     where m.circle_id = p_circle_id and m.org_id = linea.org_id
                       and m.status = 'ACTIVA' and m.suspended_since is null and o.status = 'APPROVED') then
    raise exception '%', sin_precio using errcode = 'P0001';
  end if;

  select * into fila from public.circle_prices cp
   where cp.owner_org_id = linea.org_id and cp.circle_id = p_circle_id
     and cp.part_key = linea.part_key and cp.brand_key = upper(btrim(linea.brand));

  -- T-11: la copia que presenta el cliente es byte a byte la fila vigente.
  if fila.owner_org_id is null
     or fila.price_ciphertext is distinct from decode(p_price_row_ciphertext, 'hex')
     or fila.price_iv is distinct from decode(p_price_row_iv, 'hex')
     or fila.key_version is distinct from p_price_row_key_version
     or fila.updated_at is distinct from p_price_row_updated_at then
    raise exception '%', sin_precio using errcode = 'P0001';
  end if;

  -- Destinatarios (ADR-005 D-9, ADR-002 Q-1): V-1, V-2 y F-154 por la guardia de los hilos…
  perform app.guard_cek_recipients(yo, linea.org_id, p_keys, null);

  -- …y además: solo miembros ACTIVOS con clave pública, quien pide incluido, toda la proveedora (primer elemento
  -- entrante) y, sin ámbito por usuario, toda la empresa que pide.
  select string_agg(k->>'member_id', ', ') into falta
    from jsonb_array_elements(p_keys) k
   where not exists (select 1 from public.members m
                      where m.id = (k->>'member_id')::uuid and m.state = 'ACTIVE' and m.public_key is not null);
  if falta is not null then
    raise exception 'La clave del pedido solo se envuelve para miembros activos (%).', falta;
  end if;

  select string_agg(m.id::text, ', ') into falta
    from public.members m
   where m.state = 'ACTIVE' and m.public_key is not null
     and (m.org_id = linea.org_id
          or m.id = auth.uid()
          or (m.org_id = yo and not app.org_scope_on(yo)))
     and m.id::text not in (select k->>'member_id' from jsonb_array_elements(p_keys) k);
  if falta is not null then
    raise exception
      'ADR-002 Q-1: el pedido directo se envuelve para quien pide, el ADMIN de las dos empresas y toda la proveedora; falta (%). Vuelve a pedir los destinatarios.',
      falta;
  end if;

  insert into public.orders (origin, customer_org_id, supplier_org_id, circle_id, inventory_line_id,
                             part_number, brand, quantity, content_ciphertext, content_iv, client_request_id,
                             customer_order_number,
                             price_row_ciphertext, price_row_iv, price_row_key_version, price_row_updated_at,
                             created_by_member_id)
  values ('DIRECTO', yo, linea.org_id, p_circle_id, linea.id,
          linea.part_number, linea.brand, p_quantity, decode(p_ciphertext, 'hex'), decode(p_iv, 'hex'),
          p_client_request_id, numero,
          fila.price_ciphertext, fila.price_iv, fila.key_version, fila.updated_at,
          auth.uid())
  on conflict (customer_org_id, client_request_id) where client_request_id is not null do nothing
  returning id into nuevo;

  if nuevo is null then                            -- otra petición igual ganó la carrera
    select o.id into nuevo from public.orders o
     where o.customer_org_id = yo and o.client_request_id = p_client_request_id;
    return nuevo;
  end if;

  insert into public.order_keys (order_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select nuevo, (k->>'member_id')::uuid, decode(k->>'wrapped_cek', 'hex'), decode(k->>'wrap_iv', 'hex'),
         decode(k->>'ephemeral_pubkey', 'hex')
    from jsonb_array_elements(p_keys) k;

  insert into public.order_events (order_id, event, actor_member_id, data)
  values (nuevo, 'order.created', auth.uid(), jsonb_build_object('to', 'EN_CURSO'));
  if numero is not null then
    insert into public.order_events (order_id, event, actor_member_id, data)
    values (nuevo, 'order.number_set', auth.uid(),
            jsonb_build_object('field', 'customer_order_number', 'value', numero));
  end if;
  return nuevo;
end;
$$;

revoke execute on function public.create_direct_order(uuid, uuid, integer, uuid, text, text, integer, timestamptz,
  text, text, jsonb, text) from public, anon;
grant execute on function public.create_direct_order(uuid, uuid, integer, uuid, text, text, integer, timestamptz,
  text, text, jsonb, text) to authenticated;
