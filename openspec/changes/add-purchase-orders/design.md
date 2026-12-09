# Diseño: add-purchase-orders

Redactado el 1-dic-2026 (Opus 5.5, `CLAUDE.md` §3: changes y escenarios). **Cita, no parafrasea**: lo que viene de
un ADR lleva su puntero y no se redecide aquí. Lo que este documento **decide por primera vez** va marcado
**[nuevo]**; lo que necesita al PO está en §10 con su recomendación. Nada de esto se ha comprobado contra el
catálogo de la base (herramientas de Supabase desactivadas, `F-146`): los punteros son a `supabase/migrations/`.

---

## 1 · Objetos nuevos

| Objeto | Qué guarda | Fuente |
|---|---|---|
| `orders` | `id`, `origin` (`OFERTA`, `DIRECTO`), `customer_org_id`, `supplier_org_id`, `circle_id` (null = mercado), `offer_item_id` (único, null en el directo), `inventory_line_id` (directo), `part_number`, `brand`, `quantity`, `status` (`EN_CURSO`, `ENTREGADO`, `CANCELADO`, `DEVUELTO`), `customer_order_number`, `shipment_number`, `return_number`, `content_ciphertext`, `content_iv`, `client_request_id` (directo, único por cliente), `created_by_member_id`, `created_at`, `status_changed_at` | ADR-003 D-9, P-1; ADR-005 D-9 |
| `orders` (copia de la fila, solo directo) | `price_row_ciphertext`, `price_row_iv`, `price_row_key_version`, `price_row_updated_at` | ADR-005 D-9 |
| `order_keys` | `(order_id, recipient_member_id)`, clave de contenido envuelta. En el origen oferta es copia de `thread_item_keys` de la oferta | ADR-002; `0003:269`, `0023` |
| `order_events` | `id`, `order_id`, `event` (`order.created`, `order.number_set`, `order.delivered`, `order.cancelled`, `order.returned`, `order.attachment_added`), `actor_member_id` (lo pone la base), `occurred_at`, `data` (solo claro: estados, campo de número), `dispatched_at` (null: nadie entrega todavía) | A-4 (T-26); VERIFICACION 1.4 P-2 |
| `order_attachments` | `id`, `order_id`, `kind` (`ORDEN_COMPRA`, `ALBARAN_FACTURA`, `DEVOLUCION`), `storage_path`, `byte_size`, `uploaded_by_member_id`, `created_at`, `meta_ciphertext` (nombre y tipo del fichero) | ADR-003 D-12 |
| `order_attachment_keys` | `(attachment_id, recipient_member_id)`, clave del fichero envuelta | ADR-003 D-12 |
| `members.orders_seen_at` | Última visita a Pedidos, para el aviso | **[nuevo]**, §10 Q-4 |
| Bucket `order-attachments` | Privado, límite de tamaño, ruta `{order_id}/{uuid}` | T-41 |

`threads.agreement_reverted_at` (`0007:103`) no cambia de forma: cambia quién puede escribirlo (§3).

## 2 · Máquina de estados

Cuatro estados y ninguno más (ADR-003 D-9). La base los guarda en mayúsculas; la pantalla dice En curso,
Entregado, Cancelado y Devuelto.

| Desde | A | Quién | Requisito |
|---|---|---|---|
| — | `EN_CURSO` | El sistema | Al crearse |
| `EN_CURSO` | `ENTREGADO` | Proveedor | Envío número puesto (**[nuevo]**, §10 Q-2) |
| `EN_CURSO` | `CANCELADO` | Cliente o proveedor, una parte basta | P-2c |
| `ENTREGADO` | `DEVUELTO` | Proveedor | Número de devolución y un adjunto `DEVOLUCION` (P-2b) |

**Una sola puerta.** El estado cambia solo por `app.set_order_status(order_id, to, …)`, `SECURITY DEFINER`, que
toma la fila con `select … for update`, comprueba papel y transición, escribe y deja el evento en la misma
transacción. `authenticated` no tiene UPDATE sobre `status` (PLAN 3.4: «máquina de estados en la base, no solo en
el cliente»). Un trigger `guard_order_status` repite la tabla de arriba por si otra función la toca.

**Carrera (T-20).** Cancelar y entregar a la vez: la segunda transacción espera al bloqueo, relee `EN_CURSO` ya
cambiado y falla con el estado real. Un solo evento de transición. Lo mide además E4 del PLAN.

**Papel.** El papel lo da la empresa del miembro: cliente si es de `customer_org_id`, proveedor si es de
`supplier_org_id`. Cualquier miembro que **ve** el pedido (§5) puede actuar según el papel de su empresa: «cualquier
usuario puede comprar y vender» (ADR-003 D-9, «Usuarios»).

## 3 · Origen oferta

- **Dónde nace.** Un trigger `after update of estado_oferta` sobre `thread_items` (`0003`), cuando pasa a
  `Aceptada`, inserta el pedido. La aceptación hoy es un UPDATE del cliente (`app/src/lib/offers.ts:254`) y sigue
  siéndolo: el pedido nace en la misma transacción o no nace la aceptación.
- **Quién es quién.** Cliente: la empresa que acepta (la receptora). Proveedora: la que emitió la oferta. Es la
  regla de `thread-role-tabs` (la oferta recibida está en Soy cliente).
- **Qué copia la base, sin descifrar** **[nuevo]**: `part_number`, `brand`, `quantity` de la fila de la oferta;
  `content_ciphertext` e `iv` byte a byte; y una fila de `order_keys` por cada fila de `thread_item_keys` de la
  oferta. Misma clave de contenido, mismos destinatarios: el pedido no amplía quién puede leer. Así **I-6 se cumple
  por construcción** (los bytes son los de la oferta) y el pedido no depende del acceso al hilo, que se pierde al
  salir de un círculo (§5).
- **Ámbito.** `circle_id = threads.circle_id` del hilo de la oferta (ADR-004 D-1).
- **Idempotencia (I-4).** Índice único en `offer_item_id`; además `estado_oferta` ya es terminal (`0003:226`).
- **Reversión (P-3).** `app.guard_thread_state` (`0007`) rechaza escribir `agreement_reverted_at` si alguna oferta
  aceptada del acuerdo tiene pedido no `CANCELADO`. Cancelado el pedido, se puede revertir (§10 Q-6).
- **Acuerdos anteriores.** No se rellenan pedidos hacia atrás (§10 Q-7).

## 4 · Pedido directo

RPC `app.create_direct_order(line_id, circle_id, quantity, client_request_id, price_row_*, content_*, keys[],
customer_order_number?)`, `SECURITY DEFINER`. Comprueba, sin descifrar (ADR-005 D-9):

1. El miembro tiene escritura en el círculo (`app.circle_access(circle_id, 'write')`, `add-trade-circles`).
2. El círculo está `ACTIVO`, las dos empresas `ACTIVA` y al día, y la línea es de la otra empresa y está publicada.
3. Existe fila vigente en `circle_prices` para `(proveedora, circle_id, part_key, brand_key)` de la línea pedida
   (ADR-005 §14, E-1 y E-7) y los cuatro campos de la copia
   son **idénticos** a ella (T-11).
4. `price_row_key_version` es la vigente y `key_rotation_pending = false` (I-K11).
5. Las dos empresas tienen derecho de precio (ADR-005 D-5).
6. Los destinatarios de `keys[]` son exactamente los de la regla de `0023` para un primer elemento: quien pide y el
   ADMIN de las dos empresas, y en el proveedor toda la empresa (ADR-005 D-9; ADR-002 Q-1). Guardia como la de
   `0055:139`.

Todos los rechazos de 2–5 dan **el mismo error** que «línea sin precio» (T-35: no revela por qué).

**Contenido cifrado del directo** **[nuevo]**: precio y divisa tal como salen de la fila descifrada, y una nota
opcional de quien pide. Transporte y plazo van vacíos: son condiciones del proveedor que el inventario no lleva.

**Comprobación del proveedor** (ADR-005 D-9, I-K8). El navegador del proveedor descifra la copia de la fila con su
CK de esa versión y el precio del pedido con su clave, y compara. **Frescura** (T-13, A-2): al escribir un precio,
el navegador del proveedor guarda en IndexedDB, por miembro, `(part_key, brand_key, circle_id) → updated_at` (ADR-005 §14, E-7); si la copia es
anterior a ese valor y al pedido, marca. Sin registro (dispositivo nuevo), lo dice en la ficha. Límite aceptado en
ADR-005 D-9 y Q-4: un socio de acuerdo con un servidor comprometido pasa las dos comprobaciones.

**Varios círculos con la misma proveedora** (ADR-005 §14, E-6; PO, 2-dic, opción a): quien comparte varios círculos
con ella ve un precio por círculo y elige en cuál pide; el pedido lleva ese `circle_id` y copia la fila de ese
círculo.

**Stock.** La base no compara cantidad con stock (§10 Q-5): `quantity > 0` y entero.

## 5 · Visibilidad, claves y números

- **Quién ve (P-3).** RLS de `orders`: el miembro es de una de las dos empresas y (tiene fila en `order_keys` o es
  ADMIN de su empresa). Con el ámbito apagado, `0023` ya envuelve para todos, así que «toda la empresa» sale de la
  misma regla. Eventos, adjuntos y claves heredan la regla del pedido.
- **Miembros nuevos.** Los mismos mecanismos que los elementos del hilo (`0023`, `0024`): no hay regla nueva.
- **Salida del círculo** (§10 Q-1). La RLS del pedido **no** usa `app.circle_access()`: el pedido es registro
  comercial con efectos fiscales, no conversación. Quien sale conserva sus pedidos del círculo.
- **Números (P-1).** `app.set_order_number(order_id, field, value)`: el cliente escribe `customer_order_number`; el
  proveedor `shipment_number`; `return_number` solo entra con la transición a `DEVUELTO`. Texto de 1 a 64
  caracteres, sin control de unicidad entre empresas. Cada cambio deja `order.number_set`.

## 6 · Adjuntos

ADR-003 D-12 y T-41. **[nuevo]** en lo que D-12 dejaba al PRD:

- Cifrado en el navegador con clave propia por fichero (AES-256-GCM), envuelta para los destinatarios del pedido
  (los de `order_keys`). Nombre y tipo del fichero dentro de `meta_ciphertext`; la ruta es `{order_id}/{uuid}`.
- Bucket **privado** `order-attachments`, `file_size_limit` igual a 10 MB más la cabecera del cifrado. Políticas
  sobre `storage.objects`: `select` e `insert` solo si el primer segmento de la ruta es un pedido que el miembro ve
  (`app.order_access`); **sin `update` ni `delete`** para nadie con JWT. La fila de `order_attachments` se crea por
  RPC, que comprueba que `kind` corresponde al papel y que el objeto existe.
- Descarga con la sesión (RLS del almacenamiento), sin URL pública. Si una pantalla usa URL firmada, `expiresIn ≤ 60`.
- Formatos PDF, PNG y JPG, máximo 10 MB, comprobados en el navegador antes de cifrar (§10 Q-3).
- Mecanismo compartido nuevo: cifrar y descifrar un fichero en `crypto.ts`. Entra en la auditoría de la fase 6.

## 7 · Eventos, pantalla, Panel y VERA

- **Eventos** (A-4, P-2). Los escriben solo las funciones del pedido y el trigger de origen; `actor_member_id` sale
  de `auth.uid()`. Sin UPDATE ni DELETE para nadie con JWT. `data` admite solo claves de una lista cerrada
  (`from`, `to`, `field`, `value` para números, `kind` para adjuntos): ningún campo comercial (I-1). `dispatched_at`
  queda para el bloque de webhooks.
- **Pedidos.** Menú Panel, Vendiendo, Comprando, Hilos, **Pedidos**, Inventario. Pestañas Soy cliente y Soy
  proveedor. Columnas **[nuevo, a fijar en el HTML de 2.4]**: Nº de pedido, Empresa, Referencia + Marca, Cantidad,
  Precio, Importe, Estado, Fecha, Envío número, Adjuntos, Acciones. Filtro y orden por precio en el navegador.
  Realtime sobre `orders` con RLS.
- **Aviso** (§10 Q-4). Contador en la entrada del menú: pedidos visibles con algún evento de la otra empresa
  posterior a `members.orders_seen_at`.
- **Panel.** RPC `app.order_counts()` con recuentos por papel y estado sobre lo que el miembro ve. Importes del mes
  en el navegador, por divisa.
- **VERA.** Herramienta `listar_mis_pedidos(estado?, contraparte?, referencia?, numero?)` con las columnas en claro
  y nada más; `navegar` admite Pedidos con búsqueda. Ninguna herramienta escribe (PLAN 3.6). `vera-tools.test.ts`
  afirma que ningún retorno lleva campo comercial, cifrado, clave ni adjunto (T-45).

## 8 · Lo que exige el método

- **Migraciones** después de las de `add-trade-circles` (0084–0095, bancos 15–22) y de la revisión de seguridad de los círculos (`0096`, banco 23), del foro solo para el mercado (`0097`, banco 24) y de los ámbitos de consulta (`0098`, banco 25); renumerado por cuarta vez el 9-dic-2026: `0099` pedidos, claves, eventos, origen oferta,
  números y estados; `0100` pedido directo; `0101` adjuntos y bucket. Cada una: banco en rojo, migración, verde,
  paridad en e2e y producción, catálogo (`CLAUDE.md`, cabecera).
- **Banco SQL**: `26_pedidos.sql` (origen, I-4, I-6, estados, carrera, números, eventos, visibilidad, reversión),
  `27_pedido_directo.sql` (I-K6, I-K11, T-11, T-35, destinatarios), `28_adjuntos_pedido.sql` (políticas de
  `storage.objects`, T-41). Privilegios en `06_privilegios_asserts.sql` (T-22) y `search_path` en el aserto de T-21
  que pone `add-trade-circles`.
- **Carrera** en el banco con dos sesiones (`dblink` o dos conexiones del runner) y en E4 con k6.
- **Vitest**: I-K8, frescura (T-13), cifrado de ficheros, Panel por divisa, VERA. **Playwright** con dos empresas:
  aceptar → pedido, directo, entregar, cancelar, devolver, adjuntos, aviso, Realtime.
- **El Coder no escribe sus tests**: contrato de Sonnet 5.5 antes de las pantallas (`CLAUDE.md` §3).

## 9 · Amenazas y escenarios

| Amenaza o invariante | Severidad | Escenario |
|---|---|---|
| T-11 | Alta | `purchase-orders/direct-order#2`; `direct-order-supplier-check#1` |
| T-13 (A-2) | Alta | `purchase-orders/direct-order-supplier-check#3`, `#4` |
| T-20 | Media | `purchase-orders/order-states#5`; `messaging-and-negotiation/thread-lifecycle#7` |
| T-26 (A-4) | Media | `purchase-orders/order-events#1`, `#2` |
| T-41 | Alta | `purchase-orders/order-attachments#3`, `#4` |
| T-45, T-47 | Alta | `purchase-orders/vera-orders#2`, `#4` |
| T-35 | Alta | `purchase-orders/direct-order#5` |
| T-21, T-22 | Alta | `purchase-orders/order-privileges#1`, `#2` |
| I-1 (ADR-003) | — | `purchase-orders/order-events#3` |
| I-4 | — | `purchase-orders/order-from-offer#2`; `direct-order#6` |
| I-6 (enmendado) | — | `purchase-orders/order-from-offer#3`; `direct-order#2`, `#3` |
| I-8 | — | `purchase-orders/order-attachments#1` |
| I-K6, I-K11 | — | `purchase-orders/direct-order#3`, `#4` |
| I-K8 | — | `purchase-orders/direct-order-supplier-check#1`, `#2` |
| Abuso PLAN 2.3: carrera, directo sin precio, VERA pidiendo un precio | — | `order-states#5`; `direct-order#3`; `vera-orders#2` |

## 10 · Preguntas para el PO

Ninguna cambia un ADR aceptado. Cada una decide un escenario. **1-dic-2026: el PO acepta las siete como se recomendaban** («Acepto las siete»;
`DECISIONES-V1.md`). Quedan cerradas.

| # | Pregunta | Recomendación |
|---|---|---|
| Q-1 | Una empresa que **sale de un círculo** pierde sus hilos de ese círculo. ¿Pierde también sus **pedidos** de ese círculo? | **No.** El pedido es un registro con efectos fiscales (albarán, factura, devolución), no una conversación. Sin él, quien sale no puede ni registrar una devolución pendiente |
| Q-2 | ¿Hace falta el **Envío número** para marcar Entregado? | **Sí.** D-9 dice que Entregado es «cuando el proveedor indica que ha emitido el albarán o la factura»: el número es esa indicación y lo que cruza con el ERP. El adjunto, opcional |
| Q-3 | **Adjuntos**: ¿tamaño, formatos y si se pueden borrar? (D-12 lo dejaba al PRD v0.1, que no existe) | **10 MB, PDF, PNG y JPG, y sin borrar ni sustituir.** Un documento fiscal subido no desaparece; el error se corrige subiendo otro, con su evento |
| Q-4 | ¿Cómo se entera el proveedor de un **pedido directo** nuevo? (ADR-003 §6 dejaba abierto si cuenta como «sin leer») | **Un contador en la entrada Pedidos del menú** con lo que la otra parte creó o cambió desde la última visita. No toca el sin leer de los hilos (`0082`) ni manda correo |
| Q-5 | Un pedido directo **por encima del stock** declarado en la línea, ¿se bloquea? | **No: avisa y deja confirmar.** El stock del inventario puede ir con retraso, y el proveedor siempre puede cancelar |
| Q-6 | P-3 dice que un acuerdo con pedido no se revierte, sino que se cancela el pedido. **Cancelado** el pedido, ¿se puede revertir el acuerdo? | **Sí.** El pedido queda Cancelado en el historial y el hilo vuelve a ABIERTO para negociar de nuevo |
| Q-7 | Las ofertas **aceptadas antes** de este cambio, ¿generan pedido? | **No.** Los pedidos empiezan con la migración; los datos de hoy son de demostración |
