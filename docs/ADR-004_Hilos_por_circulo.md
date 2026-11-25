# ADR-004 · Hilos por círculo

| | |
|---|---|
| **Estado** | **ACEPTADA** — 25-nov-2026, PO («Accept all five»): el ADR y las cinco recomendaciones de §10 |
| **Decide** | Álvaro (PO) |
| **Prepara** | Dirección Técnica (Opus 5.5, esfuerzo `high`; `CLAUDE.md` §3). La auditoría de seguridad de lo que salga de aquí es de Fable 5.2 (fase 6 del plan) |
| **Ámbito** | Ringworld v1. Fase 1, tarea 1.1 de `openspec/v1/PLAN-LANZAMIENTO-RINGWORLD.md` |
| **Manda sobre él** | `openspec/Portal de socios habituales sobre BearingWorld.md` (PO, 24-nov) |
| **Modifica** | ADR-003 §6, «el hilo por pareja de organizaciones», ya enmendado por su §13.1. Este ADR dice **cómo** |
| **No modifica** | ADR-001 (claves), ADR-002 (ámbito por usuario), la máquina de estados del hilo (`0007`) |
| **Depende de** | Las tablas `circles` y `circle_members` de `add-trade-circles` (Portal, «Modelo de Círculos») |

> **Regla de este fichero.** Cita, no parafrasees. Todo estado del esquema que se afirma aquí se comprobó
> contra `supabase/migrations/` el 25-nov-2026, con el puntero al lado. **No hay base de Ringworld**: nada
> de esto se ha comprobado contra un catálogo (`CLAUDE.md` §11.2.2, `F-146`). Se repite contra la base en
> cuanto exista (fase 0 del plan).

---

## 1 · Por qué existe este documento

El PO decidió el 23-nov que **quien sale de un círculo pierde las conversaciones de ese círculo** (Portal,
«Decisiones tomadas»). El Portal advierte que eso «choca con el hilo único por par (0003)» y que es de
esfuerzo alto. ADR-003 §13.1 lo recoge: «cada hilo o elemento se marca con su círculo (o sin círculo,
mercado) y RLS lo oculta al salir. Afecta a `threads`, `thread_items`, el estado del hilo, sin leer y la
etiqueta». Deja abierto **si se marca el hilo o el elemento**. Este ADR lo cierra.

**RLS** (*Row Level Security*): reglas de PostgreSQL que la base aplica en cada consulta para decidir qué
filas ve o toca cada usuario. Aquí es la única barrera que importa: la pantalla puede equivocarse, la
base no.

## 2 · Lo que hay construido

| Pieza | Estado comprobado | Puntero |
|---|---|---|
| Un hilo por pareja de empresas | `threads_pair_uniq on (org_low_id, org_high_id)` | `0003` |
| Estado del hilo | Se **deriva** de los elementos del hilo (`app.derive_thread_state(t_id)`: oferta pendiente, consulta pendiente, acuerdo, abierto) | `0007` |
| Acceso al hilo | `app.can_access_thread(t_id)`: la empresa de la sesión es una de las dos del par. `SECURITY DEFINER` | `0003` |
| Lectura de hilos y elementos | Políticas `threads_select_participant` y `thread_items_select_participant`: miembro activo + par + (bypass del ámbito o clave envuelta) | `0051` |
| Cifrado | **Una CEK por elemento**, envuelta por destinatario en `thread_item_keys`. Solo hay políticas de SELECT e INSERT: una clave envuelta no se retira | `0003`, `0012`, `0023` |
| Lectura de claves | `item_keys_select_own`: `recipient_member_id = auth.uid()` y miembro activo. **No mira el hilo** | `0051` |
| Sin leer | `thread_reads` por miembro y hilo; `unread_threads()` | `0082` |
| Etiqueta de referencia | `app.validate_message_tag()`: la referencia ya está en el hilo, o es una línea `PUBLISHED` de la otra empresa | `0080`, `0083` |
| Límite de hilos | 25 hilos nuevos por empresa y día natural (`app.check_thread_rate_limit`) | `0003` |
| Entradas que crean o escriben | `app.resolve_thread(p_low, p_high)`, `create_thread_item`, `create_inquiry`, `counter_offer`, `create_offer`, `open_thread` | `0023`, `0081`, `0060`, `0025`, `0055`, `0083` |
| Pantalla del hilo de una empresa | Tres pestañas: Mensajes · Soy cliente · Soy proveedor | `docs/Cambios_Frontend_Hilos.md` |

## 3 · Opciones

| | A · Marcar el elemento | **B · Un hilo por pareja y ámbito** | C · Un hilo de socios por pareja |
|---|---|---|---|
| Qué es | `thread_items.circle_id`; el hilo sigue siendo uno por pareja | `threads.circle_id` (`null` = mercado); un hilo por pareja **y** círculo, más el de mercado | Un hilo de mercado y un único hilo «de socios» para todos los círculos que la pareja comparta |
| Estado del hilo (`0007`) | Mezcla círculos: el ex-socio vería «CON OFERTA PENDIENTE» de un círculo del que salió. Hay que reescribir la derivación por ámbito | **Sin cambios**: cada hilo deriva el suyo | Sin cambios |
| `last_item_at`, sin leer (`0082`) | Revelan actividad del círculo al ex-socio y al mercado. Hay que partirlos por ámbito | **Sin cambios** | Sin cambios |
| Etiqueta (`0080`–`0083`) | Hay que filtrar «ya está en el hilo» por ámbito | Un cambio acotado (§4 D-7) | Un cambio acotado |
| RLS | Predicado por elemento en cada tabla y función | **Un predicado en el hilo**; los elementos lo heredan por `can_access_thread` | Un predicado en el hilo |
| Salir de **un** círculo compartiendo otro | Funciona | Funciona | **No funciona**: el hilo de socios es de todos los círculos; o se pierde de más o no se pierde nada |
| Precio por círculo (ADR-003 §13.3) | La oferta tiene que decir de qué círculo es | Lo dice el hilo | Ambiguo |
| Coste para el usuario | Ninguno visible | Una pareja que comparte *k* círculos tiene hasta *k* + 1 hilos | Dos hilos como mucho |

**Se elige B.** Es la única que cumple la regla de salida del PO sin tocar la máquina de estados, el sin
leer ni la mayor parte de `0080`–`0083`, y deja una sola frontera de seguridad: el hilo.

## 4 · Decisión

### D-1 · El ámbito es del hilo y no cambia nunca

`threads.circle_id uuid null references circles(id) on delete restrict`. `null` = mercado. Un trigger
rechaza cualquier `UPDATE` de `circle_id`, `org_low_id` u `org_high_id`. Un elemento pertenece al ámbito de
su hilo; `thread_items` no lleva columna nueva.

### D-2 · Unicidad por pareja y ámbito

`threads_pair_uniq` se sustituye por `unique (org_low_id, org_high_id, circle_id) nulls not distinct`. El
`nulls not distinct` hace que el hilo de mercado siga siendo único por pareja; exige PostgreSQL 15 o
superior (`supabase/config.toml`: `major_version = 17`; **comprobar en `ringworld-prod` al crearlo**).

### D-3 · Quién lee un hilo de círculo

Además de lo que ya exige hoy (`0051`), la empresa de la sesión necesita **derecho de lectura** sobre el
círculo:

| Situación de mi empresa en el círculo | Estado del círculo | Leo | Escribo |
|---|---|---|---|
| `ACTIVA` | `ACTIVO` | Sí | Sí, si la otra empresa también está `ACTIVA` |
| `ACTIVA`, la otra empresa salió | `ACTIVO` | Sí (§10 Q-2) | No |
| Suspendida por impago (Portal: «el miembro que no paga queda suspendido en ese círculo») | cualquiera | Sí | No |
| `ACTIVA` | `SUSPENDIDO` (sin contrato vigente) | Sí | No |
| Miembro al disolverse | `DISUELTO` | Sí (§10 Q-3) | No |
| `SALIDA` | cualquiera | **No** | No |
| `PROPUESTA` o nunca fue miembro | cualquiera | No | No |

La regla vale para **todos** los miembros de mi empresa, ADMIN incluido: `app.caller_bypasses_visibility_scope()`
(ADR-002 D-2) abre los hilos de mi empresa, no los de un círculo del que mi empresa ya no forma parte.

`add-trade-circles` tiene que dar a `circle_members` un estado de suspensión por impago; el Portal lo
describe y su tabla todavía no lo lista.

### D-4 · Un embudo, calculado una vez por consulta

`app.circle_access()` devuelve dos listas: los círculos que mi empresa **lee** y los que **escribe**,
según D-3. Es `stable`, `security definer` con `search_path` fijado, y se llama como `(select …)`, el
patrón de `0051`, `0062` y `0064` para que se evalúe una vez por consulta y no una por fila (`F-253`).

Cambian cuatro sitios, y nada más:

1. `app.can_access_thread(t_id)`: además del par, `circle_id is null or circle_id = any(lectura)`. Como la
   usan `thread_items_select_participant` y `thread_items_update_participant`, los elementos heredan la
   regla sin tocar sus políticas.
2. `threads_select_participant`: el mismo predicado.
3. **Escritura**: `thread_items_insert_own`, `threads_insert_participant` y `threads_update_participant`
   exigen `circle_id is null or circle_id = any(escritura)` **y** que la contraparte también pueda escribir
   en ese círculo.
4. `item_keys_select_own`: además, que el elemento sea de un hilo que puedo leer. Hoy esta política no
   mira el hilo (`0051`); sin el cambio, un ex-socio seguiría pudiendo pedir sus claves envueltas. No le
   sirven sin el texto cifrado, que RLS ya le oculta, pero es una defensa que no cuesta casi nada.

Realtime entrega cambios de `threads` y `thread_items` aplicando estas mismas políticas: no necesita nada
aparte, pero entra en las pruebas (§6, I-C1).

### D-5 · Salir no borra, no modifica y no recifra

Al pasar una empresa a `SALIDA` no se toca ninguna fila: los hilos desaparecen para ella porque deja de
cumplir D-3. No hace falta recifrar nada porque la clave es **por elemento** (`0023`): no hay una clave de
hilo que cambiar.

**Lo que no se puede revocar**, y se acepta: lo que el ex-socio ya descargó y descifró antes de salir. Es
el mismo límite que cualquier sistema E2EE. Se dice en la pantalla de salida.

Las consultas y ofertas que queden pendientes en un hilo que nadie puede escribir no cambian de estado: el
hilo se muestra en **solo lectura** («Cerrado por salida del círculo»). Es un dato calculado, no una
escritura masiva al salir.

### D-6 · Cómo nace un hilo de círculo

`app.resolve_thread(p_low, p_high)` pasa a `(p_low, p_high, p_circle_id)`. Las seis entradas
(`create_thread_item`, `create_inquiry`, `counter_offer`, `create_offer`, `open_thread` y la resolución)
reciben el ámbito; `null` es mercado y es el valor por defecto, para que nada de lo heredado cambie de
comportamiento.

- **Consulta sobre una línea «solo socios»** (ADR-003 §13.3): solo puede ir a un hilo de un círculo que la
  pareja comparta. Si comparte varios, elige el usuario, porque el precio puede ser distinto en cada uno.
- **Hilo de mercado**: lo abre quien tiene permiso de mercado. La empresa que no es distribuidora solo
  abre hilos de círculo salvo autorización del administrador (Portal, 23-nov). La guardia es de
  `add-trade-circles`; este ADR solo fija dónde va: en `resolve_thread` y en `threads_insert_participant`.
- **Límite de 25 hilos al día**: cuenta solo los hilos de mercado (§10 Q-4). Los de círculo son con
  empresas que todos los miembros aprobaron por unanimidad.

### D-7 · La etiqueta mira el ámbito del hilo

`app.validate_message_tag()` (`0083`) acepta hoy una línea `PUBLISHED` de la otra empresa. Pasa a ser:

- **Hilo de mercado**: una línea de la otra empresa **visible en el mercado**. Hoy no importa, pero con
  «solo socios» la validación sería un oráculo: cualquier empresa podría preguntar si existe una línea
  oculta y leer la respuesta en el mensaje de error.
- **Hilo de círculo**: una línea de la otra empresa visible en **ese** círculo.

La rama «la referencia ya está en este hilo» no cambia: el hilo ya es de un solo ámbito.

### D-8 · VERA

VERA lee con la sesión del usuario, así que D-4 la cubre sin cambios. Sus herramientas de hilos añaden el
nombre del círculo a los metadatos que devuelven. Sigue sin ver precio, transporte, plazo ni adjuntos
(ADR-003 D-6).

### D-9 · Pantalla

La lista de hilos lleva el ámbito de cada uno (Mercado o el nombre del círculo). La pantalla del hilo de una
empresa añade, encima de las tres pestañas, un selector de ámbito con los hilos que existen con esa empresa.
Es diseño nuevo de Ringworld; los HTML aprobados de la base no se tocan (`CLAUDE.md` §1.3).

## 5 · Impacto en el esquema

Una migración aditiva, después de la que cree `circles` y `circle_members`:

| Objeto | Cambio |
|---|---|
| `threads` | `+ circle_id` (`null`), índice parcial `where circle_id is not null`, unicidad de D-2, trigger de inmutabilidad |
| `app.circle_access()` | Nueva |
| `app.can_access_thread` | + predicado de ámbito |
| Políticas `threads_*`, `thread_items_insert_own`, `item_keys_select_own` | + predicado de ámbito |
| `app.resolve_thread` y las cinco RPC de escritura | + `p_circle_id default null` |
| `app.validate_message_tag` | Visibilidad por ámbito (D-7) |
| `app.check_thread_rate_limit` | Solo hilos de mercado |
| `0007`, `0080`, `0082` | **Sin cambios** |

Datos: no hay ninguno en Ringworld. Los hilos heredados de la siembra quedan con `circle_id = null`, que es
exactamente lo que eran: mercado.

## 6 · Invariantes, cada una con su prueba

| # | Invariante | Prueba (banco SQL, `supabase/tests`) |
|---|---|---|
| I-C1 | Una empresa sin derecho de lectura sobre un círculo (D-3) no obtiene **ninguna** fila de sus hilos, elementos ni claves, por ninguna vía: SELECT directo, RPC, vista ni Realtime. ADMIN incluido | Tres empresas, dos círculos; salida de una; consultas como cada miembro de cada empresa |
| I-C2 | Nadie inserta en un hilo de círculo salvo que las dos empresas puedan escribir en él | Insert directo y por cada RPC con cada estado de D-3 |
| I-C3 | `circle_id`, `org_low_id` y `org_high_id` no cambian nunca | `UPDATE` directo como miembro, como ADMIN y por RPC |
| I-C4 | En un hilo de mercado, la etiqueta no valida contra líneas que no se ven en el mercado | Etiqueta con una línea «solo socios»: rechazada sin decir si existe |
| I-C5 | Salir de un círculo no borra ni modifica ninguna fila de mensajería | Recuento y hash de filas antes y después |
| I-C6 | Un hilo de mercado se comporta exactamente como antes de este ADR | La suite e2e y el banco SQL heredados, sin cambios, en verde |

## 7 · Consecuencias aceptadas

- Una pareja que comparte varios círculos tiene varios hilos. Es el precio de que salir de uno no arrastre
  los demás.
- Lo ya descifrado por el ex-socio no se recupera (D-5).
- Una conversación que empezó en el mercado no se mueve a un círculo al formarse este: sigue en el mercado.
  Lo nuevo dentro del círculo va a su hilo.

## 8 · Lo que no se hace

- **No se recifra nada al salir.** No hace falta (D-5). El recifrado del **precio del inventario** al salir
  un socio es otro problema, con su propio ADR (ADR-005).
- **No se borran filas.** Ni al salir ni al disolverse un círculo: los pedidos y la historia comercial
  pueden tener valor legal.
- **No se toca la máquina de estados** (`0007`).

## 9 · Coste: lo que se sabe y lo que no

ESTADO-V1 §6 pedía medir «cuánto cuesta marcar hilos por círculo sobre `0080`–`0083`».

- **En cambios**: con B, `0080` y `0082` no se tocan; `0081` (`create_thread_item`) y `0083` (etiqueta)
  reciben el ámbito. Es el menor de los tres diseños.
- **En rendimiento: sin medir.** No hay base. El predicado añadido es una comparación con una lista
  calculada una vez por consulta, el mismo patrón que bajó la búsqueda de 3,1 s a 45 ms en `0064`. El punto
  a vigilar es D-4.4 (`item_keys_select_own`), que pasa a mirar el hilo de cada clave.
- **Umbral, escrito antes de medir**: la lista de hilos y la lectura de un hilo con 1.000 elementos no
  empeoran más de un 10 % en p95 frente a la misma consulta sin el predicado, con una empresa en 10
  círculos. Se mide en la fase 3 sobre `ringworld-e2e` y entra en el escenario E1/E3 de la fase 5.

## 10 · Preguntas para el PO

**Respondidas el 25-nov-2026: el PO acepta las cinco recomendaciones** («Accept all five»). Cada respuesta
es un escenario de `add-trade-circles` (Q-5, de `add-purchase-orders`).

| # | Pregunta | Recomendación (aceptada) |
|---|---|---|
| Q-1 | Si una empresa que salió **vuelve a entrar** (por unanimidad), ¿recupera las conversaciones antiguas? | **Sí.** Es lo que hace D-3 sin más código, y los miembros la readmitieron sabiendo quién es. Lo contrario exige cortar la historia por fecha de entrada |
| Q-2 | Cuando **la otra** empresa sale, ¿la que se queda conserva el hilo en solo lectura? | **Sí.** Es su propia conversación y puede contener la historia de un pedido. «Quien sale pierde» se aplica a quien sale |
| Q-3 | Al **disolverse** un círculo, ¿los que eran miembros conservan sus hilos en solo lectura? | **Sí**, por la misma razón. Disolver no es salir |
| Q-4 | ¿Los hilos de círculo quedan **fuera del límite de 25 hilos al día**? | **Sí.** El límite existe contra el spam en el mercado; dentro del círculo todas las empresas están aprobadas |
| Q-5 | La empresa que sale, ¿conserva sus **pedidos** de ese círculo, aunque pierda las conversaciones? | **Sí.** Un pedido es un objeto propio (ADR-003 D-9), no una conversación, y puede tener efectos fiscales. Se decide en `add-purchase-orders`; se pregunta aquí porque la regla de salida es de este ADR |

## 11 · Siguiente paso

Con el ADR aceptado: ADR-005 (clave por círculo) y, después, `add-trade-circles` con los escenarios de §6 y
los de abuso del modelo de amenazas (tarea 1.5), revisados por Fable 5.2.
