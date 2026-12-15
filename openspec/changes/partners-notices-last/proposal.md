# Change: partners-notices-last

**Estado:** propuesto el 15-dic-2026, sin archivar. Decisión del PO del 15-dic, tras su recorrido de la fase 4
(«Avisos al final», `DECISIONES-V1.md`). `openspec/specs/` no se edita (`CLAUDE.md` §1.3): este change lleva el delta.

## Por qué

En Socios, «Avisos de tus círculos» iba entre las votaciones y «Tus círculos». Es un historial de 30 días que crece
con cada voto, admisión o rechazo, así que quien pertenece a un círculo tenía que bajar mucho para llegar a los
datos del círculo. El PO lo vio redundante y pidió llevarlo al final.

## Qué cambia

- **Cliente**: `PartnersBoard.tsx` pinta «Avisos de tus círculos» después de «Tus círculos», como última sección.

## Qué no cambia

- **«Tus círculos» se queda.** El PO pidió primero quitarla, pero es la única sección con el estado del círculo,
  sus empresas, el pago y los botones «Proponer una empresa», «Salir del círculo» y «Proponer expulsión»
  (`partners-screen#1` y `#2`). Se le planteó y eligió dejarla y bajar los avisos (15-dic).
- Qué avisos hay, quién los ve (solo ADMIN) y su texto (`circle-notifications`).

## Impacto

- Specs: `trade-circles` (requisito añadido `partners-notices-placement`).
- Cliente: `app/src/screens/partners/PartnersBoard.tsx` y su test.
