# Change: supplier-over-stock-notice

**Estado:** propuesto el 15-dic-2026, sin archivar. Decisión del PO del 15-dic, tras su recorrido de la fase 4
(`DECISIONES-V1.md`). `openspec/specs/` no se edita (`CLAUDE.md` §1.3): este change lleva el delta.

## Por qué

En su recorrido, el PO hizo pedidos de dos socias que sumaban más que el stock publicado del proveedor, y nadie se
enteró. El stock no es en línea: lo carga cada empresa, normalmente una vez al día (`inventory-upload-channels`), y
ningún pedido lo descuenta. Quien tiene que saberlo es quien va a expedir.

## Qué cambia

- **Base (`0107`)**: `public.orders_over_stock()` devuelve, para el proveedor, los pedidos en curso que superan su
  stock publicado. Por línea, desde su última carga (`last_upload_at`), suma en orden de llegada los pedidos
  `EN_CURSO` y `ENTREGADO` con cantidad; un pedido `EN_CURSO` supera el stock si lo acumulado hasta él pasa del stock
  publicado. Una línea que ya no se publica cuenta con 0. `CANCELADO` y `DEVUELTO` no consumen. Con la carga
  siguiente la cuenta vuelve a empezar.
  - Cantidad y stock van en claro (`order-object#2`): no hay nada que descifrar.
  - La suma es de toda la empresa; solo se devuelven los pedidos que quien llama puede ver (`app.order_access`).
  - `security definer`, sin `anon`.
- **Cliente**:
  - Pedidos: aviso arriba «Tienes N pedidos en curso que superan el stock que publicas en la plataforma», visible
    desde las dos pestañas, con «Ver en Soy proveedor»; marca «Supera stock» en cada pedido afectado, con lo pedido y
    lo publicado en su `title`.
  - Ficha del pedido: aviso con lo pedido desde la última carga y lo publicado.

## Qué no cambia

- **La empresa que pide no recibe aviso nuevo** (PO: podría confundir). El aviso que ya ve al pedir más de lo
  publicado (`direct-order-entry#3`) se queda como está (PO, 15-dic).
- **No se bloquea ni se descuenta nada.** El stock sigue siendo el de la última carga; el proveedor decide.
- No hay estado nuevo de pedido: «por confirmar» es `EN_CURSO` (`order-states`).

## Límite conocido

- **Los pedidos que nacen de una oferta aceptada no entran en la cuenta** (`F-308`): `app.order_from_offer` no guarda
  `inventory_line_id`. Hoy el aviso solo cubre los pedidos directos.

## Decisiones del PO (15-dic-2026)

- Se suma desde la última carga de stock de la referencia, no todos los pedidos en curso.
- El aviso va en Pedidos y en cada pedido afectado, con su ficha.
- Se mantiene el aviso al comprador de `direct-order-entry#3`.

## Impacto

- Specs: `purchase-orders` (requisito añadido `supplier-over-stock`).
- Base: `supabase/migrations/0107_pedidos_sobre_stock.sql`; banco `supabase/tests/31_pedidos_sobre_stock.sql`.
- Cliente: `lib/orders.ts`, `lib/orders-texts.ts`, `OrdersList`, `OrdersPage`, `OrderDetail`, `OrderDetailPage`;
  test `OrdersOverStock.test.tsx`; e2e `recorrido-fase4.spec.ts` (pasos 7 y 8).
