# Change: add-purchase-orders

**Estado:** propuesto el 1-dic-2026, sin archivar. Tarea 2.2 (con su parte de 2.3 y 2.4) de
`openspec/v1/PLAN-LANZAMIENTO-RINGWORLD.md`. `openspec/specs/` no se edita (`CLAUDE.md` §1.3); este change es el
contrato nuevo. Las preguntas para el PO están en `design.md` §10: hasta que las conteste, los escenarios que
dependen de ellas siguen la recomendación y lo dicen.

**Manda sobre él:** `openspec/Portal de socios habituales sobre BearingWorld.md` (PO, 24-nov-2026). **Desarrolla:**
ADR-003 D-9 (pedidos, especificación del PO del 20, 21 y 25-nov), D-12 (adjuntos cifrados), §13.1 (pedido directo
e I-6 enmendado) y P-1..P-3c; **ADR-005 D-9** (pedido directo: copia de la fila, comprobación del proveedor y
frescura); la verificación 1.4 (P-2 outbox, P-3 reversión) y el modelo de amenazas 1.5 (T-11, T-13, T-20, T-26,
T-41; A-2, A-4).

**Depende de `add-trade-circles`**: el pedido directo necesita círculos, derecho de precio y la fila de precio por
círculo. Se archiva después de él.

## Por qué

El PO decidió el 20 y 21-nov que Ringworld gestiona pedidos (ADR-003 §10, fila 2): hoy una oferta aceptada pone el
hilo en ACUERDO ALCANZADO y ahí se acaba, sin registro de lo comprado, sin números para cruzarlo con el ERP y sin
dónde guardar el albarán o la factura. El 23-nov añadió el **pedido directo** dentro de un círculo, al precio que el
proveedor cargó en su inventario (Portal; ADR-003 §13.1). La verificación 1.4 confirmó que nada de esto existe: ni
tabla de pedidos, ni bucket de almacenamiento, ni bus de eventos, ni autoría de los cambios de estado.

## Qué cambia

- **Capability nueva `purchase-orders`**: el pedido como un objeto con dos vistas (Compra y Venta); su origen al
  aceptar una oferta, por copia exacta de los bytes de la oferta y sus claves; el pedido directo en un círculo, con
  las comprobaciones de la base (bytes idénticos, versión vigente, sin rotación pendiente, derecho de precio) y las
  del navegador del proveedor (precio que no coincide, precio anterior al vigente); los tres números en claro; los
  cuatro estados y sus transiciones **en la base**; el historial de eventos con autor, que es además la outbox; la
  visibilidad heredada del ámbito; los adjuntos cifrados en un bucket privado; la pantalla **Pedidos**; el bloque del
  **Panel**; VERA con metadatos.
- **`messaging-and-negotiation` (modificada)**: `thread-lifecycle`, porque un acuerdo con pedido no se revierte
  (P-3); `offer-card`, porque aceptar una oferta crea el pedido.

## Qué no cambia

- **ADR-001, ADR-002 y su Q-1**: el pedido reparte su clave con la regla de `0023`; no hay regla nueva de
  destinatarios.
- **La oferta y su cifrado** (`0003`): el pedido copia sus bytes; no se descifra ni se vuelve a cifrar en el
  servidor, que sigue sin ver precio, transporte, plazo ni divisa.
- **ADR-005**: el pedido directo usa la fila de precio tal como la define; no añade versiones, claves ni RPC de
  precio.
- **Los HTML aprobados** (`CLAUDE.md` §1.3). Pedidos, su ficha y el bloque del Panel son diseño nuevo (tarea 2.4).

## Fuera de este change

- **Principal técnico, puente, MCP, API pública, webhooks y pgmq** (P-1, P-2 de 1.4): bloque posterior. Aquí se
  escribe la outbox (eventos con nombre y contenido en claro) y nadie la entrega todavía.
- **Herramientas de VERA que escriben** (marcar entregado, cancelar): `PLAN` 3.6 exige el registro de auditoría
  (`F-257`) antes de la primera; aquí VERA solo lee metadatos.
- **Avisos por correo** (escalón 1 de ADR-003 D-11) y **devolución parcial** (P-2b: no entra en la primera versión).
- **Emisión de facturas o albaranes**: Ringworld guarda el documento del proveedor, no lo emite (ADR-003 D-9).

## Autoridad y punteros

- `DECISIONES-V1.md`: filas del 20/21-nov (pedidos, P-1, P-2), 24-nov (Portal, condiciones pactadas = precio del
  inventario), 25-nov (P-2b, P-2c, P-3, Cancelado, menú), 1-dic (A-2, A-4; P-1..P-3 de 1.4).
- ADR-003 D-9, D-12, I-1, I-4, I-6 (enmendado en §13.1), I-8. ADR-005 D-9, I-K6, I-K8, I-K11.
- `MODELO-AMENAZAS-1.5.md` §5 y §6. `PLAN-LANZAMIENTO-RINGWORLD.md` 2.2, 2.3, 3.4, 3.6 y E4.
