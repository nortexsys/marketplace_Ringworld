# Tarea 1.4 · ADR-003 §6 y §13.1 contra la base, y reestimación de la fundación

Tarea 1.4 de `openspec/v1/PLAN-LANZAMIENTO-RINGWORLD.md`. ADR-003 §6 se escribió «conceptual, sin verificar
contra la base» y se declaró bloqueante antes de la primera migración. **Hecho el 1-dic-2026.**

## Cómo se comprobó, y qué no

- **Contra las migraciones `0001`–`0083`**: 82 ficheros, porque `0065` no existe. Las revisó un agente de solo
  lectura y se recomprobaron a mano los cinco puntos que mueven la estimación (`0001:57`, `0003:128`, `0034:67`,
  `0050:111` y la lista de `create extension`).
- **La CI dice que esas migraciones son las aplicadas** en producción y en e2e: paridad en verde el 29-nov
  (`app/scripts/paridad-migraciones.mjs`).
- **Contra el catálogo (`pg_policies`, `pg_proc`, `pg_extension`) NO.** Las herramientas de Supabase que lo
  leen (`execute_sql`, `list_tables`, `list_extensions`) están desactivadas en la configuración de conectores del
  PO. Falta esa parte de `CLAUDE.md` §11.2.2 (`F-146`). Hay dos salidas:
  - que el PO las reactive;
  - un paso de CI de solo lectura con el `SUPABASE_TOKEN` que ya usa la paridad.

## Resultado, punto por punto

### Lo que ADR-003 §2 da por construido

| Afirmación | Resultado | Puntero |
|---|---|---|
| Bus de eventos sobre pgmq (`stock.updated`, `message.sent`, `ingestion.completed`) | **NO EXISTE.** Solo hay dos extensiones, `pg_trgm` y `pg_cron`. Ninguna cola ni outbox, ningún evento con nombre. `stock.updated` aparece solo en un comentario, como un *stream* que no existe | `0001:23`, `0063:25`, `0035:48` |
| Claves de firma de webhook con KMS | **NO EXISTE.** Nada de webhooks salientes. Lo único que hay es la verificación de la firma SNS del correo entrante | `supabase/functions/ingest-email/sns.ts` |
| ADR-001 completo | **El esquema existe**: respaldo, recuperación, verificador e intentos. Ningún CHECK obliga a que un miembro activo tenga respaldo | `0048`–`0054`, `0066`, `0001:103` |
| Etiqueta de referencia y sin leer | **EXISTE** como dice | `0080`–`0083` |

### Los objetos de §6

| Objeto | Resultado | Por qué |
|---|---|---|
| Miembro técnico (puente o agente) | **CHOCA** | `members.id` es la clave de `auth.users` y `email` es obligatorio y único (`0001:57`, `0001:59`). El rol solo puede ser ADMIN o EDITOR, y lo pone un trigger (`0001:85`, `0018:39`). Ocuparía uno de los 5 puestos (`0050:111`). Si tuviera ámbito `ORG_METADATA`, la guardia V-2 lo haría destinatario obligatorio de toda CEK (`0055:169`) |
| Mandatos, credenciales de API, idempotencia, auditoría | **NO EXISTE.** `access_tokens` son tokens de un solo uso para alta e invitación, no credenciales (`0040:37`). La auditoría existe por dominio, no de forma general | `0028:157`, `0034:129`, `0057:70` |
| Webhooks y cola de salida | **NO EXISTE** | — |
| Pedidos | **NO EXISTE.** Como D-9 los define como objeto propio, no como elemento del hilo, no chocan con `thread_items_shape_chk` (`0080:33`), que termina en `else false` | `0003:128`, `0081:42` |
| Adjuntos | **NO EXISTE.** Ningún bucket ni política sobre `storage.objects` | — |
| Sin leer (`0082`) | **EXISTE.** Es por miembro. Un pedido en tabla propia no se contaría. Hay que decidir si cuenta | `0082:94`–`117` |

### Los objetos de §13.1 (círculos)

| Objeto | Resultado | Por qué |
|---|---|---|
| Invitación de terceros sobre `registration_requests` | **Sin hueco.** No hay quién invita ni círculo de origen. `access_tokens_target_chk` admite solo dos propósitos | `0028:87`, `0040:54`, `0041:95` |
| Complemento por círculo sobre `billing_accounts` | **CHOCA.** Es una fila por empresa, solo con `suspended_since`. La suspensión es `organizations.status = 'SUSPENDED'` y, desde `0069`, corta **toda** la RLS de la empresa | `0034:67`, `0034:224`, `0069:106` |
| Tipo de empresa o permiso de mercado | **NO EXISTE.** Hoy toda empresa es, de hecho, del mercado | `0001:28` |
| `partner_org_ids()` y «solo socios» | **Hay sitio.** Una unión dentro de `visible_inventory_owner_ids()` y un predicado en `inventory_select_cross_org`. Hay que cambiar también `can_view_inventory_of`, porque el banco de pruebas compara las dos | `0069:41`, `0064:56`, `0069:71` |
| `org_public_keys` solo para socios | **CHOCA** con el mercado: hoy devuelve las públicas de cualquier empresa a cualquiera, y el primer contacto (`open_thread`, `create_inquiry`) depende de ello. Restringirla tiene que depender del permiso de mercado | `0055:118`, `0023:227` |
| Círculos, socios, relaciones | **NO EXISTE** (se esperaba) | — |

## Consecuencias para lo ya decidido

1. **ADR-004 y ADR-005 no cambian**, pero los dos dan por hecha una «suspensión por impago en el círculo» que
   **no se puede construir sobre `billing_accounts`**. La de hoy es global y lo apaga todo (`0069`). Por eso
   `add-trade-circles` necesita **un estado de suspensión en `circle_members`** (ADR-004 D-3 ya lo pedía) y **una
   suscripción por empresa y círculo en tabla nueva**. `billing_accounts` se queda como está, para el mercado.
2. **ADR-003 §2 se corrige**: el bus, los eventos y los webhooks no son «lo que la base ya trae». Se construyen
   desde cero.
3. **El pedido como objeto propio** (D-9) evita los cuatro choques con `thread_items`. Queda una decisión: qué
   pasa con un pedido si se revierte el acuerdo de la oferta (`agreement_reverted_at`, `0007:102`).

## Reestimación de la fundación

ADR-003 §9 retiró la cifra de «una semana» y dejó la reestimación para después de esta verificación. Es una
**estimación, no una medida**: calendario de desarrollo con el reparto de modelos de `CLAUDE.md` §3, el arnés
para las pantallas y revisión a mano. La velocidad real del arnés en pantallas nuevas no está medida
(`UMBRAL-FABRICA-V1.md`).

| Bloque | Qué incluye | Estimación |
|---|---|---|
| `add-trade-circles` | `circles`, `circle_members` con suspensión, admisión y votos, invitación de terceros (propósito nuevo en `access_tokens`), tipo de empresa y permiso de mercado con sus guardias, `partner_org_ids()`, «solo socios», suscripción por círculo, ADR-004 entero y las pantallas de Socios y del selector de ámbito | 3 – 4 semanas |
| ADR-005 | Cuatro tablas, cinco RPC, criptografía en el cliente con rotación y reparación, y precio en la importación y en la pantalla de Inventario | 2 – 3 semanas |
| `add-purchase-orders` | Pedido como objeto propio, cuatro estados y devolución, pedido directo, adjuntos cifrados (bucket, políticas y claves envueltas: todo nuevo), pantalla de Pedidos, Panel y VERA con metadatos | 3 – 4 semanas |
| Contrato de API e idempotencia (D-1) y contrato de eventos (D-2) | Hay que construir el bus: outbox o pgmq | 1 – 2 semanas |
| Principal técnico (D-4) | No encaja en `members`; necesita su propio modelo | 1 – 2 semanas (ver P-1) |
| Paquete criptográfico compartido (§12.3) | Extraer el núcleo de `crypto.ts` y `key-backup.ts` con sus vectores | 1 semana |
| **Total de la fundación** | | **≈ 11 – 16 semanas** (10 – 14 sin D-4) |

Fuera de esta cifra quedan:
- las pruebas de estrés (fase 5) y la revisión de ciberseguridad (fase 6) del plan;
- el bloque posterior de ADR-003 §9 (≈ 9 – 14 semanas), que no cambia.

## Preguntas para el PO

**Respondidas el 1-dic-2026: el PO acepta las tres recomendaciones** («Acepto las tres»). La fundación queda en
**≈ 10 – 14 semanas**.

| # | Pregunta | Recomendación (aceptada) |
|---|---|---|
| P-1 | El **principal técnico** (D-4) no encaja en `members`, y nada de la fundación lo usa: lo usan el puente y el MCP del bloque posterior. ¿Lo pasamos a ese bloque? | **Sí.** Ahorra entre 1 y 2 semanas de fundación y evita diseñar el modelo antes de saber qué necesita el puente |
| P-2 | El **bus de eventos** no existe. ¿Basta en la fundación con una tabla de salida (outbox) que el pedido rellene, y los webhooks y pgmq esperan al bloque posterior? | **Sí.** La outbox deja el contrato de eventos fijado sin montar la entrega |
| P-3 | Si se **revierte el acuerdo** de una oferta que ya creó un pedido, ¿qué pasa con el pedido? | **Que no se pueda revertir un acuerdo con pedido**: se cancela el pedido (estado Cancelado, D-9). Así el pedido no queda colgando de una oferta que ya no está aceptada |
