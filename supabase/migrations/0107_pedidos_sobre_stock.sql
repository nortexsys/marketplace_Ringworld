-- =============================================================================
-- 0107 · Pedidos que superan el stock publicado, para el proveedor
-- =============================================================================
-- Change `supplier-over-stock-notice` (PO, 15-dic-2026, tras su recorrido de la fase 4). El stock
-- (`inventory_lines.quantity`) no es en línea: lo carga la empresa, normalmente una vez al día, y ningún pedido lo
-- descuenta. Cuando a un proveedor le piden más de lo que publica, solo él SHALL verlo; las empresas que piden no
-- reciben aviso nuevo (el de `direct-order-entry#3` se queda como está).
--
-- La cuenta, por línea del proveedor, cuenta desde la última carga de esa línea (`last_upload_at`, que toca toda
-- importación: 0046, 0061):
--   - consumen stock los pedidos EN_CURSO y ENTREGADO creados desde entonces, con cantidad;
--   - en orden de llegada, un pedido EN_CURSO supera el stock si lo acumulado hasta él, él incluido, pasa del stock
--     publicado. Así el de la tarde sale marcado aunque el de la mañana cupiera;
--   - una línea que ya no está PUBLISHED (la quitó una carga con REEMPLAZO TOTAL) publica 0;
--   - CANCELADO y DEVUELTO no consumen; los pedidos sin línea (`inventory_line_id` nulo) o sin cantidad no cuentan.
-- Con la carga siguiente la cuenta vuelve a empezar: se entiende que el fichero ya refleja lo vendido.
--
-- Las cantidades y el stock van en claro (`order-object#2`, 0044): no hay nada que descifrar. La suma se hace con
-- todos los pedidos de la empresa, para que un miembro con ámbito por usuario no vea una cuenta a medias, pero solo
-- devuelve los pedidos que quien llama puede ver (`app.order_access`, `order-visibility`).
--
-- Escrito por Claude Code (Opus 5.5); no pasa por el arnés.
-- =============================================================================

create function public.orders_over_stock()
returns table (
  order_id          uuid,
  inventory_line_id uuid,
  part_number       text,
  brand             text,
  stock             integer,
  ordered           integer
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with yo as (
    select m.org_id
      from public.members m
      join public.organizations og on og.id = m.org_id
     where m.id = auth.uid() and m.state = 'ACTIVE' and og.status = 'APPROVED'
  ),
  consumo as (
    select o.id, o.status, l.id as line_id, l.part_number, l.brand,
           case when l.status = 'PUBLISHED' then l.quantity else 0 end as stock,
           sum(o.quantity) over (partition by l.id order by o.created_at, o.id) as acumulado
      from yo
      join public.inventory_lines l on l.org_id = yo.org_id
      join public.orders o on o.inventory_line_id = l.id and o.supplier_org_id = yo.org_id
     where o.status in ('EN_CURSO', 'ENTREGADO')
       and o.quantity is not null
       and o.created_at >= l.last_upload_at
  )
  select c.id, c.line_id, c.part_number, c.brand, c.stock, c.acumulado::integer
    from consumo c
   where c.status = 'EN_CURSO'
     and c.acumulado > c.stock
     and app.order_access(c.id)
   order by c.part_number, c.brand, c.id;
$$;

comment on function public.orders_over_stock() is
  'Pedidos EN_CURSO del proveedor que, sumados en orden de llegada desde la última carga de stock de su línea, '
  'superan el stock publicado. Solo los que quien llama puede ver (0107, supplier-over-stock-notice).';

revoke all on function public.orders_over_stock() from public, anon;
grant execute on function public.orders_over_stock() to authenticated;
