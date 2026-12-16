# Tareas: supplier-over-stock-notice

Construcción a mano por Claude Code (Opus 5.5): una función `security definer` sobre pedidos y su visibilidad no
pasa por el arnés (`CLAUDE.md` §3); las pantallas cambian poco y van con ella.

## 1. Especificación
- [x] 1.1 `proposal.md`, delta de `purchase-orders` y `trazabilidad.csv` del change (15-dic-2026).

## 2. Base
- [x] 2.1 `0107`: `public.orders_over_stock()`.
- [x] 2.2 Banco `31_pedidos_sobre_stock.sql` en `run.sh`: mañana y tarde, entregados, cancelados y devueltos, línea
      quitada, carga nueva, quien pide, `anon` y ámbito por usuario.
- [x] 2.3 Aplicar en e2e y producción (15-dic-2026: 108 registradas en las dos; `authenticated` ejecuta, `anon` no).

## 3. Cliente
- [x] 3.1 `fetchOrdersOverStock` y textos.
- [x] 3.2 Pedidos: aviso, «Ver en Soy proveedor» y marca por pedido. Ficha: aviso.
- [x] 3.3 `OrdersOverStock.test.tsx`; e2e en `recorrido-fase4.spec.ts`.

## 4. Pendiente
- [x] 4.0 `F-308`: contar también los pedidos que nacen de una oferta (`0109`, banco 33; 16-dic-2026).
- [ ] 4.1 Fable 5.2 sobre `0107`, con el resto de círculos y pedidos (aplazado por el PO el 9-dic).
