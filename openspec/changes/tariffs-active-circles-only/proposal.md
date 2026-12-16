# Change: tariffs-active-circles-only

**Estado:** propuesto el 15-dic-2026, sin archivar. Fallo encontrado en el recorrido de la fase 4 del PO; el PO
aprobó limpiar sus datos de e2e el mismo día. `openspec/specs/` no se edita (`CLAUDE.md` §1.3): este change lleva el
delta.

## Por qué

En el recorrido del PO, ALPHA fue la última en «PO DEMO». Al salir las otras dos, el círculo quedó `DISUELTO` y
ALPHA siguió `ACTIVA` en él, que es como lo deja `leave_circle`. En «Precios para socios» (INV-08) ALPHA seguía viendo
«PO DEMO» con «está renovando su clave», un aviso que no se iba a resolver nunca. Es un círculo sin derecho de precio
(`circle-price-rights`).

Lo destapó la CI de `f2c7533`: `partner-prices.spec.ts` esperaba cero avisos y encontró ese.

## Qué cambia

- **Base (`0108`)**: `circle_price_summary` solo devuelve círculos `ACTIVO`. Es la lista de INV-08: los círculos, su
  resumen, sus avisos y su ámbito de inventario.

## Qué no cambia

- `app.my_active_circle_ids()`. La usan también `own_tariff_rows` (la tarifa propia) y cuatro políticas de lectura de
  admisiones y expulsiones, que no miran el estado del círculo (catálogo de producción, 16-dic-2026).
- La entrada a INV-08 desde Inventario, que ya exigía un círculo `ACTIVO`.
- Socios, que sigue enseñando el círculo disuelto con «Disuelto el… · hilos en solo lectura».

## Impacto

- Specs: `circle-pricing` (requisito añadido `tariff-circles-active`).
- Base: `supabase/migrations/0108_tarifas_solo_de_circulos_activos.sql`; banco
  `supabase/tests/32_tarifas_solo_activos.sql`.
