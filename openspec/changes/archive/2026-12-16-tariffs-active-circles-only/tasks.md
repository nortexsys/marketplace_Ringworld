# Tareas: tariffs-active-circles-only

Construcción a mano por Claude Code (Opus 5.5): una función `security definer` de tarifas no pasa por el arnés
(`CLAUDE.md` §3).

## 1. Especificación
- [x] 1.1 `proposal.md`, delta de `circle-pricing` y `trazabilidad.csv` del change (15-dic-2026).

## 2. Base
- [x] 2.1 `0108`: `circle_price_summary` filtra `c.status = 'ACTIVO'`.
- [x] 2.2 Banco `32_tarifas_solo_activos.sql` en `run.sh`: ACTIVO sale; SUSPENDIDO y DISUELTO con la empresa aún
      `ACTIVA` no salen.
- [x] 2.3 Aplicar en e2e y producción (15-dic-2026: 109 registradas en las dos; filtro comprobado en el catálogo).

## 3. Datos de e2e
- [x] 3.1 Borrar de e2e los datos de «PO DEMO» (pedidos con eventos, claves, adjuntos y ficheros; precios, claves,
      hilos y miembros), con el OK del PO (15-dic). El círculo queda `DISUELTO`.

## 4. Pendiente
- [ ] 4.1 Fable 5.2 sobre `0108`, con el resto de círculos y pedidos (aplazado por el PO el 9-dic).
