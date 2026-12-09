# Ringworld · día 14 · 6-dic noche a 8-dic-2026

Una sesión de Opus 5.5 con un encargo del PO: «construye 4.3 y 4.4» (`add-trade-circles`). Las dos hechas, con la C5
pendiente del PO y una pieza de la 4.3 pendiente de su decisión.

## Lo hecho

- **4.3 · INV-08 Precios para socios.** Precondición a mano (`1754e7a`: `0095 own_tariff_rows` y
  `ingest_events.price_columns_discarded`, banco 22, `lib/partner-prices.ts`, montaje, botón en INV-01 y descarte del
  precio en INV-03 e INV-04). Contrato de Sonnet 5.5 (`d843913`: 93 de unidad, 4 e2e). Coder (`21d817b`, ESCALADO en 3
  intentos, 0,158 $). Revisión a mano (`1df5c3a`): **ninguna línea del Coder tocada**; se arregló el contrato.
- **4.4 · registro y panel del operador.** Precondición a mano (`a7acde3`: `lib/operator-circles.ts`, `access-request`
  con `org_kind` y `attach_circle_invitation`, REG-00, ADMIN-01 y ADMIN-02). Contrato de Sonnet 5.5 (`b02f445`: 57 de
  unidad, 7 e2e). Coder (`5dfaac0`, intento 2). Revisión a mano (`d2f0432`): una línea, `背景:` por `background:`.
- **El arnés**, tres arreglos: C4 ya no confunde un `data-testid` con un `import` (`716488c`, F-298); al vencer el plazo
  se mata el árbol de procesos (`360de5e`, F-300); Playwright se niega a correr contra producción (`716488c`, F-299).
- CI verde en `360de5e`, Playwright y los dos despliegues incluidos.

## Lo que se aprende

- **Los tres rojos de INV-08 no eran del Coder** (F-298). C1 cayó por el contrato en rojo de OPER-CIRCULOS, que se
  commiteó antes de correr INV-08: con `test:arnes` corriendo todos los unitarios, dos contratos en rojo a la vez
  hacen imposible un verde. C2, por un fixture sin `circle_formation_acceptances`. C4, por un falso positivo del
  detector. Su artefacto era 4/4.
- **Un `npx playwright test` a secas sembró la demo en producción** (F-299). `app/.env` apunta a
  `troxminloxkjwihwfevs`; la siembra y el reposo corrieron allí y pararon en la comprobación final. Producción es aún la
  demo heredada (14 organizaciones, ninguna nueva desde el 10-oct), y lo escrito es la siembra. Ya no puede pasar.
- **El plazo de F-297 no cortaba nada en Windows** (F-300): OPER-CIRCULOS se quedó 9 h colgada con la suite e2e
  fallando a un test por minuto. Por qué fallaba entera aquella noche no se sabe: tras reponer la demo de e2e, su spec
  pasa sola.
- DeepSeek escribió una propiedad CSS en chino (`背景:`): ningún check la caza, porque un CSS inválido no rompe ni tsc
  ni Vitest ni el e2e. Solo la vio la revisión a mano.

## Pendiente del PO

- Nada de la 4.3 ni de la 4.4: las dos cerradas (ver abajo).

## Cierre de la 4.3 (8-dic)

El PO: «el Editar de INV-08 lo cubre, 4.3 cerrada». El precio por círculo de la ficha de la línea queda cubierto por
INV-08 e INV-01 sigue sin cambios. Es también la C5 de INV-08.

## C5 de la 4.4 (9-dic)

El PO: «Approve C5», a la pregunta de si aprobaba la C5 de la 4.4 con los HTML del MVP como referencia. 4.4 cerrada.

## C1 del arnés (9-dic)

El PO elige que C1 corra solo los unitarios de la tarea («Solo unitarios tarea»). Cierra F-298: un contrato en rojo de
otra tarea ya no tumba C1. Lo de al lado lo siguen mirando el typecheck, la suite e2e entera de C2 y la CI.
