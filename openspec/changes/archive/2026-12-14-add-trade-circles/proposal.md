# Change: add-trade-circles

**Estado:** propuesto el 1-dic-2026, sin archivar. Tarea 2.1 (con su parte de 2.3 y 2.4) de
`openspec/v1/PLAN-LANZAMIENTO-RINGWORLD.md`. `openspec/specs/` no se edita (`CLAUDE.md` §1.3); este change es el
contrato nuevo. Las preguntas abiertas para el PO están en `design.md` §10: hasta que las conteste, los escenarios
que dependen de ellas siguen la recomendación y lo dicen.

**Manda sobre él:** `openspec/Portal de socios habituales sobre BearingWorld.md` (PO, 24-nov-2026). **Desarrolla:**
ADR-003 §13 (enmienda del Portal), **ADR-004 entero** (hilos por círculo) y **ADR-005 entero** (clave y precio por
círculo), con las respuestas del PO al modelo de amenazas 1.5 (A-1..A-5, 1-dic) y a la verificación 1.4 (P-1..P-3).

## Por qué

El PO decidió el 23-nov que Ringworld convive con el mercado abierto y añade **Círculos**: grupos privados de dos o
más empresas, sin titular, que crecen por unanimidad, donde cada empresa paga su parte, se ve el precio que cada una
cargó en su inventario y quien sale pierde las conversaciones del círculo (`DECISIONES-V1.md`, fila del 24-nov). Hoy
nada de eso existe: toda empresa aprobada ve a todas y puede abrir hilo con cualquiera, y el único control entre
empresas es la lista negra de INV-07 (Portal, «Qué falta»). La verificación 1.4 confirmó además que la suspensión
por impago de un círculo **no se puede construir** sobre `billing_accounts` (`0034`, `0069`: la suspensión de hoy es
global y lo apaga todo) y que la invitación de terceros no tiene hueco en `registration_requests` (`0028`, `0040`).

## Qué cambia

- **Capability nueva `trade-circles`**: círculos y su ciclo de vida; formación por acuerdo de las fundadoras;
  admisión por unanimidad de los ADMIN de las empresas activas; salida, expulsión y disolución; invitación de
  terceros sobre el alta heredada; suscripción **por empresa y círculo** en tabla nueva, con suspensión de la
  empresa **en ese círculo**; tipo de empresa y **permiso de mercado**; `app.partner_org_ids()` como embudo de
  visibilidad; líneas **solo para socios**; la guardia en los seis puntos del Portal; hilos por círculo (ADR-004);
  pantalla **Socios**; VERA con metadatos de círculo.
- **Avisos de círculo** (enmienda del 5-dic-2026, PO): rechazo de entrada, cada voto sin su sentido, cierre de
  votación, admisión aprobada, constitución parcial o total y disolución, guardados en la base y vistos en Socios por
  los ADMIN; por correo cuando exista el proveedor (F-223). Requirement `circle-notifications`, `design.md` §11.
- **Capability nueva `circle-pricing`**: ADR-005 entero. Clave de círculo (CK) versionada con compromiso,
  envolturas con AAD por RPC, reparto pendiente (empresa nueva **solo con voto**, T-03), reparación, precio por línea
  y círculo cifrado con relleno a 64 bytes y autor, derecho de precio, rotación (salida, versión 1 y cada 90 días),
  recifrado por empresa, entrada de precios en Inventario y en la importación, y los límites de VERA y Realtime.
- **`messaging-and-negotiation` (modificada)**: el hilo es único **por pareja y ámbito** (`single-thread-model`);
  el límite de 25 hilos al día cuenta solo los de mercado (`thread-rate-limiting`); la etiqueta valida contra lo que
  se ve en el ámbito del hilo (`message-reference-tag`).
- **`organization-directory` (modificada)**: el directorio deja de listar todas las empresas activas
  (`directory-table`).

## Qué no cambia

- **ADR-001, ADR-002 y su Q-1**, la máquina de estados del hilo (`0007`), el sin leer (`0082`) y el reparto de la
  CEK de los elementos del hilo (`0023`, `0024`). ADR-004 §5 y ADR-005 §6 lo comprobaron.
- **El mercado tal como es hoy para una empresa con permiso de mercado**: invariante I-C6 de ADR-004. Las empresas
  heredadas nacen distribuidoras con permiso (`design.md` §4).
- **`billing_accounts` y su suspensión global** (`0034`, `0069`): siguen siendo del mercado.
- **Los HTML aprobados** (`CLAUDE.md` §1.3). Socios y el selector de ámbito son diseño nuevo (tarea 2.4).

## Fuera de este change

- **Pedidos y pedido directo** (ADR-003 D-9, ADR-005 D-9, P-3): `add-purchase-orders` (tarea 2.2). Aquí solo se
  fija lo que el pedido directo exige del precio (pendiente, sin fila, rotación): I-K6 e I-K11 se prueban allí.
- **Principal técnico, bus, webhooks** (P-1, P-2): bloque posterior. La outbox del pedido, en `add-purchase-orders`.
- **Huellas de públicas** (T-02): fuera de v1 (A-1, opción 2). Riesgo declarado en ADR-005 §8.
- **Higiene de OpenSpec heredada** (tarea 2.5) y **pantalla del ámbito por usuario** (tarea 2.6): aparte.

## Autoridad y punteros

- `DECISIONES-V1.md`: filas del 23/24-nov (Círculos, Portal, una línea dos audiencias), 25-nov (ADR-004),
  30-nov (ADR-005), 1-dic (A-1..A-5, P-1..P-3).
- `docs/ADR-004_Hilos_por_circulo.md` §4–§6 y §10; `docs/ADR-005_Clave_por_circulo.md` §5–§7 y §11.
- `openspec/v1/MODELO-AMENAZAS-1.5.md` §4 y §6; `openspec/v1/VERIFICACION-ADR003-1.4.md`.
- Cobertura de amenazas por escenario: `design.md` §9 y `trazabilidad.csv` de este change.
