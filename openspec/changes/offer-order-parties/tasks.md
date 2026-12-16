# Tareas: offer-order-parties

Construcción a mano por Claude Code (Sonnet 5.5): un trigger `security definer` sobre pedidos no pasa por el arnés
(`CLAUDE.md` §3).

## 1. Especificación
- [x] 1.1 `proposal.md`, delta de `purchase-orders` y `trazabilidad.csv` del change (16-dic-2026).

## 2. Base
- [x] 2.1 `0110`: `app.order_from_offer`.
- [x] 2.2 Banco `34_pedido_tras_contraoferta.sql` en `run.sh`.
- [x] 2.3 Aplicar en e2e y producción (16-dic-2026).

## 3. Pendiente
- [ ] 3.1 Fable 5.2 sobre `0109` y `0110`, con el resto de círculos y pedidos (aplazado por el PO el 9-dic).
