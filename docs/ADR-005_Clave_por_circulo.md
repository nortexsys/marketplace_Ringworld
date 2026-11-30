# ADR-005 · Clave por círculo

| | |
|---|---|
| **Estado** | **ACEPTADO POR EL PO, CONDICIONADO** — 30-nov-2026, PO («Acepto las cinco»): el ADR y las cinco recomendaciones de §11. Quedan dos condiciones: la revisión de seguridad de Fable 5.2 (`DECISIONES-V1.md`, 25-nov) y la medida de la tarea 1.3 (§10). Si alguna obliga a cambiar una decisión, vuelve al PO |
| **Decide** | Álvaro (PO) |
| **Prepara** | Dirección Técnica (Opus 5.5; `CLAUDE.md` §3: criptografía, esfuerzo `xhigh`). Revisa Fable 5.2 |
| **Ámbito** | Ringworld v1. Fase 1, tarea 1.2 de `openspec/v1/PLAN-LANZAMIENTO-RINGWORLD.md` |
| **Manda sobre él** | `openspec/Portal de socios habituales sobre BearingWorld.md` y ADR-003 §13.1 y §13.3 (PO, 24-nov) |
| **Desarrolla** | ADR-003 §13.1, fila «precio del inventario», y §13.3, fila «Sale un socio». Este ADR dice **cómo** |
| **No modifica** | ADR-001 (claves de miembro y su respaldo), ADR-002 y su Q-1, ADR-004 (hilos por círculo), el reparto de la CEK de los elementos del hilo (`0023`, `0024`) |
| **Depende de** | `circles` y `circle_members` de `add-trade-circles`, y `app.circle_access()` de ADR-004 D-4 |

> **Regla de este fichero.** Cita, no parafrasees. Cada dato del esquema o del código se comprobó el 30-nov-2026
> contra `supabase/migrations/` y `app/src/lib/`, con el puntero al lado. **No se comprobó contra el catálogo**
> de la base (`CLAUDE.md` §11.2.2, `F-146`); se hace en la tarea 1.4.

---

## 1 · Por qué existe este documento

El PO decidió el 23-nov que **dentro del círculo se ve el precio que cada empresa cargó en su inventario**
(Portal, «Decisiones tomadas»). El 24-nov cerró cómo (ADR-003 §13.3):

> «Un precio por círculo desde la primera versión. Cada línea guarda un cifrado por círculo, con la clave de
> ese círculo; cada socio solo descifra el de los círculos que comparte con el proveedor.»

> «Sale un socio: se cambia la clave del círculo y los precios se recifran automáticamente desde el navegador
> del siguiente socio que entre. Mientras tanto, esos precios se ven como "pendientes" y no admiten pedido
> directo.»

Y una condición que no se enmienda: «El servidor sigue sin ver el precio: el zero-knowledge no se enmienda»
(ADR-003 §13.1). Este ADR fija la clave del círculo, quién la recibe, cómo se cifra el precio, cómo se cambia
la clave cuando sale un socio y a quién se envuelve la clave de un pedido directo.

## 2 · Lo que hay construido

| Pieza | Estado comprobado | Puntero |
|---|---|---|
| Precio en el inventario | `inventory_lines.unit_price_ciphertext bytea` y `unit_price_iv bytea` (12 bytes), «Nunca en claro, nunca indexado» | `0002:90`, `0002:110` |
| Uso real de ese precio | **Ninguno.** La importación «No recibe precio […] nadie en el navegador tiene hoy una clave con la que cifrarlo para su lector». No hay filas con precio | `0044:36` |
| Quién escribe el inventario | Cualquier miembro activo de la empresa dueña: `inventory_write_own`, `org_id = current_org_id() and is_active_member()` | `0047:35` |
| Límite de inventario | 500.000 líneas `PUBLISHED` por organización | `0002:144` |
| Clave de cada miembro | Par X25519 por miembro; pública en `members.public_key` (32 bytes) | `0001:73`, `0001:93` |
| Respaldo de la privada | ADR-001, Argon2id; la privada sobrevive al cambio de dispositivo | `0048`–`0054`, `key-backup.ts` |
| Envoltura por destinatario | X25519 efímero + HKDF-SHA-256 (sal = efímera ‖ destinatario, `info` por propósito) + AES-256-GCM, IV de 12 bytes al azar | `crypto.ts:308`–`359` |
| Separación por propósito | Etiquetas `info` de HKDF: `bearingworld.io/e2ee/cek-wrap/v1`, `bearingworld.io/demo-keys/v1` | `crypto.ts:51`–`52` |
| Datos asociados (AAD) | Solo el respaldo de la clave los usa (`aadFor(memberId)`). **El contenido del hilo no lleva AAD** | `key-backup.ts:216`; `crypto.ts:406` |
| Reparto de la CEK de un elemento | Unión de participantes, ADMIN de las dos empresas y, solo en el primer elemento entrante, toda la empresa que lo recibe (ADR-002 Q-1). La base recalcula el reparto exacto | `0023`, `0024` |
| Claves públicas de otra empresa | `public.org_public_keys(p_org_id)` | `0055:118` |
| Una clave envuelta no se retira | `thread_item_keys` solo tiene políticas de SELECT e INSERT | `0003:351`, `0003:356` |

**Consecuencia:** no hay ningún precio que migrar. El diseño parte de cero sobre piezas que ya funcionan.

## 3 · Palabras

- **CK** (*circle key*): clave AES-256-GCM de un círculo, en una **versión**. La genera el navegador de un
  miembro y el servidor nunca la ve en claro.
- **Envoltura**: la CK cifrada para la clave pública X25519 de una persona, con la primitiva de `crypto.ts`.
- **Precio de círculo**: el precio de una línea de inventario para un círculo, cifrado con la CK de ese círculo.
- **Pendiente**: un precio cifrado con una versión de la CK que ya no es la vigente.

## 4 · Opciones

| | **A · Una CK por círculo, versionada** | B · Una CEK por línea, envuelta por miembro | C · Clave por pareja de empresas |
|---|---|---|---|
| Qué es | Una clave por círculo y versión; cada precio de círculo se cifra con ella | Como el hilo (`0023`): cada línea con su CEK, envuelta para cada socio | Una clave por cada pareja de empresas de un círculo |
| Envolturas | Personas del círculo × versiones | Líneas × personas: 500.000 × 30 = 15 millones por empresa | Parejas × personas |
| Entra una empresa | Se le envuelve la CK vigente: una envoltura por persona | Envolver cada línea de cada empresa para cada persona nueva | Una clave nueva por pareja |
| Sale una empresa | CK nueva y recifrado de los precios de las que quedan | Ninguna envoltura se retira; habría que recifrar todo igual | Se dejan de usar sus parejas; las demás siguen |
| Un precio por círculo (§13.3) | Natural | Natural | Una línea tendría un cifrado por pareja, no por círculo: **contradice §13.3** |
| Coherencia con ADR-003 §12.3 («círculos» como destinatarios) | Sí | Sí | No |

**Se elige A.** Es la que §13.3 describe («con la clave de ese círculo») y la única cuyo coste al entrar no
crece con el inventario.

## 5 · Decisión

### D-1 · La CK y sus versiones

- La genera el navegador con `generateKey({name: 'AES-GCM', length: 256})`. Nunca sale de él en claro.
- `circle_keys(circle_id, version, created_by_member_id, created_at)`, clave primaria `(circle_id, version)`.
  `circles.key_version` dice cuál es la vigente.
- La versión 1 nace como una rotación más (D-6): al quedar el círculo `ACTIVO` (Portal, «Modelo de Círculos»,
  paso 3), la base deja `key_version = 0` con `key_rotation_pending = true`, y el primer navegador de un miembro
  que entre crea la versión 1. Así no depende de que la activación la haga un navegador: puede llegar del
  cobro.
- Las versiones viejas no se borran: hacen falta para recifrar (D-6). Una versión queda **retirada** cuando
  ningún precio la usa ya; desde entonces no se envuelve para nadie nuevo.

### D-2 · Quién recibe la CK

Recibe la CK **cada miembro activo de cada empresa `ACTIVA` del círculo**, ADMIN y EDITOR, sin mirar el ámbito
por usuario de ADR-002 (§11 Q-1).

El precio del inventario es dato de catálogo de la empresa, no conversación: hoy todo miembro activo de una
empresa ve el inventario de las demás (`inventory_select_cross_org`, `0047`) y escribe el de la suya
(`inventory_write_own`, `0047:35`). D-8 de ADR-002 («un EDITOR no ve nada de sus compañeros») habla de
conversaciones y no cambia.

- `circle_key_wraps(circle_id, version, recipient_member_id, wrapped_key, wrap_iv, ephemeral_public_key,
  wrapped_by_member_id, created_at)`, clave primaria `(circle_id, version, recipient_member_id)`. Solo
  políticas de SELECT e INSERT, como `thread_item_keys`.
- **Lectura**: la persona destinataria, si es miembro activo y su empresa tiene derecho de **precio** en el
  círculo (D-5).
- **Inserción**: solo por la RPC `wrap_circle_key(p_circle_id, p_version, p_wraps)`. La base comprueba que cada
  destinatario tiene derecho a recibirla en ese momento. Rechaza a cualquier otro: un cliente manipulado no
  puede dejar envolturas para quien no es socio. Si esa persona **filtra** la CK, eso no se puede impedir, y
  se declara (§8).
- Las públicas de los destinatarios se piden con `circle_public_keys(p_circle_id)`, que solo devuelve las de
  personas con derecho a recibir la CK. Es la acotación que pide el Portal («`org_public_keys` y
  `thread_public_keys`: no entregar claves de empresas que no son socias»).

### D-3 · El reparto pendiente lo completa cualquier navegador que tenga la CK

El servidor no puede envolver: no tiene la CK. Así que la base **calcula lo que falta** y el primer navegador
que pueda lo completa al entrar:

- `circle_key_pending(p_circle_id)` devuelve las personas con derecho a la versión vigente que no tienen
  envoltura. Salen de ahí las altas de una empresa en el círculo, las personas nuevas de una empresa miembro
  (invitación, `0037`) y las claves públicas nuevas tras recuperar la privada (ADR-001).
- Al iniciar sesión, el navegador de cualquier miembro con la CK vigente envuelve lo pendiente y llama a
  `wrap_circle_key`. Es idempotente: si dos navegadores lo hacen a la vez, la clave primaria deja una fila y
  la segunda inserción se descarta sin error.
- A las personas de la empresa dueña de precios pendientes también se les envuelven **las versiones no
  retiradas**. Sin eso, una persona que entra en la empresa tras la rotación no podría recifrar (D-6).
- Mientras alguien no tiene envoltura, ve los precios de ese círculo como **pendientes** (el estado de §13.3).

### D-4 · El precio, una fila por línea y círculo

`inventory_line_circle_prices(line_id, circle_id, key_version, price_ciphertext, price_iv, updated_at)`, clave
primaria `(line_id, circle_id)`.

- **Sin fila, sin precio**: la línea se ve sin precio en ese círculo y no admite pedido directo (§13.3,
  «Línea sin precio en un círculo»).
- **Cifrado**: AES-256-GCM con la CK de `key_version` y un IV de 12 bytes al azar por cada cifrado. Un IV nuevo
  también cuando el precio se vuelve a cifrar sin cambiar.
- **Datos asociados (AAD)**: `ringworld/circle-price/v1 ‖ line_id ‖ circle_id ‖ key_version`. Ata el texto
  cifrado a su línea, su círculo y su versión. Sin AAD, quien pudiera escribir en la tabla podría mover un
  precio cifrado de una línea barata a una cara y se descifraría sin error.
- **Qué se cifra**: `{importe, moneda, unidad}`, en JSON, con el mismo formato que `encryptContent`
  (`crypto.ts:406`). Moneda y unidad van dentro porque son condiciones comerciales.
- **Escritura**: solo miembros activos de la empresa dueña de la línea, cuando su empresa tiene derecho de
  precio en ese círculo. Es la regla de `inventory_write_own` (`0047:35`) más el círculo. La base exige además
  `key_version = circles.key_version`: no se escribe un precio nuevo con una clave vieja.
- **Lectura**: miembros activos de empresas con derecho de precio en el círculo (D-5), y la empresa dueña.
- `inventory_lines.unit_price_ciphertext` **no se usa** para los círculos y queda como está (`0002`). No hay
  precio de mercado: en el mercado se sigue negociando por consulta y oferta.

### D-5 · Derecho de precio

`app.circle_access()` (ADR-004 D-4) añade una tercera lista, **precio**. Es la misma que **escritura** de
ADR-004 D-3: empresa `ACTIVA`, no suspendida por impago, en un círculo `ACTIVO`.

| Situación de mi empresa | Estado del círculo | Hilos (ADR-004) | Precios |
|---|---|---|---|
| `ACTIVA` | `ACTIVO` | Leo y escribo | **Veo** |
| Suspendida por impago | cualquiera | Leo | **No veo.** Sin rotar: la suspensión es temporal (§11 Q-3) |
| `ACTIVA` | `SUSPENDIDO` | Leo | **No veo.** El Portal dice: «sus miembros vuelven a verse solo como mercado» |
| Miembro al disolverse | `DISUELTO` | Leo | **No veo.** No hay pedido directo en un círculo disuelto |
| `SALIDA` | cualquiera | No | **No veo**, y la CK rota (D-6) |

Ocultar no basta cuando la empresa ya tuvo la CK: los precios que se escriban después de la salida tienen que
ir con otra clave. Por eso la salida rota la CK y la suspensión no.

### D-6 · Salida de una empresa: rotación y recifrado

Pasa en dos tiempos, y **ninguno lo hace el servidor**, porque el servidor no tiene ninguna CK.

**1 · Rotar la clave.** Al pasar una empresa a `SALIDA`, la base marca `circles.key_rotation_pending = true`.
El navegador del **primer miembro de cualquier empresa que quede** que entre:

1. genera la CK `v + 1`,
2. la envuelve para todas las personas con derecho de precio (D-2), y para la empresa que sale para nadie,
3. llama a `rotate_circle_key(p_circle_id, p_new_version, p_wraps)`.

La RPC es atómica: exige `p_new_version = key_version + 1`, que haya rotación pendiente y que las envolturas
cubran **exactamente** el conjunto con derecho, el mismo patrón que `0024` («la guardia recalcula el reparto
exacto»). Si dos navegadores rotan a la vez, gana el primero. El segundo recibe un error, descarta su clave y
toma la que quedó.

**2 · Recifrar los precios.** Cada empresa que queda recifra **solo los suyos**: los de otra empresa no los
toca, ni puede, porque la política de escritura de D-4 lo impide. El navegador del primer miembro de esa
empresa que entre:

1. lee sus filas con `key_version < circles.key_version`,
2. las descifra con la versión vieja, las cifra con la nueva (IV nuevo, AAD con la nueva versión),
3. las sube por lotes con `reencrypt_circle_prices(p_circle_id, p_rows)`, que solo acepta filas de la propia
   empresa con `key_version` vieja y solo las deja en la vigente.

Es **reanudable** sin estado aparte: `key_version` dice qué falta. Si el navegador se cierra a mitad, el
siguiente sigue donde quedó. Mientras dure, el precio está **pendiente**: se ve como tal y no admite pedido
directo (§13.3). La base lo hace cumplir comparando `key_version` con la vigente: es un metadato, no hace falta
descifrar nada.

Esta es la lectura de «desde el navegador del siguiente socio que entre» que se propone: **rota cualquiera, y
cada empresa recifra lo suyo** (§11 Q-5).

**Lo que no se puede revocar, y se acepta**: lo que la empresa que sale ya descifró antes de salir, y los
precios con la versión vieja que no se hayan recifrado todavía, si guardó la CK vieja. Es el mismo límite que
ADR-004 D-5 y que cualquier sistema E2EE. Lo nuevo y lo recifrado ya no lo lee.

### D-7 · Entrada de una empresa

**No rota la CK.** La empresa entra por unanimidad para ver precisamente esos precios (Portal, «Modelo de
Círculos», paso 4). Se le envuelve la versión vigente por D-3 y desde ese momento ve los precios que ya estén
en ella. Hasta que alguien complete su reparto, los ve pendientes.

Una empresa que **vuelve** tras salir (ADR-004 Q-1) entra igual: recibe la versión vigente, no las viejas.

### D-8 · Personas que dejan una empresa miembro

No rota la CK (§11 Q-2). La persona desactivada deja de cumplir «miembro activo» y RLS le oculta las
envolturas y los precios desde ese momento, igual que hoy con la mensajería (ADR-002 D-5 y D-10). Lo que pudo
guardar antes en su navegador es el mismo límite declarado en D-6.

### D-9 · Pedido directo: a quién se envuelve su clave

Este es el punto que el plan deja dentro de este ADR (tarea 1.2: «a quién se envuelve la clave de un pedido
directo con ámbito por usuario»).

El pedido **no usa la CK**. Si la usara, cualquier miembro del círculo, competidores incluidos, leería los
pedidos de los demás. Tiene su propia CEK, como un elemento de hilo, y se reparte con **la misma regla de
ADR-002 Q-1** (`0023`), sin crear otra:

1. **quien emite el pedido**,
2. **el ADMIN de las dos empresas**, siempre,
3. y, como el pedido es **el primer elemento entrante** para el proveedor, **todos los miembros de la empresa
   proveedora**: «cuando se recibe una consulta, todo el mundo la recibe por igual […] luego que la propia
   organización decida quién responde» (PO, 4-sep).

A partir de ahí, quien del proveedor lo atienda pasa a ser participante, como en el hilo.

**La comprobación del precio la hace el proveedor, no el servidor.** El servidor no puede comprobar que el
precio del pedido es el del inventario: no lo ve (ADR-003 §13.2, «la comprobación de I-6 que hace el servidor
solo puede cubrir los metadatos»). Por eso:

- El pedido guarda en claro `line_id`, `circle_id`, `key_version` y `price_updated_at` de la fila de precio
  que usó, y su propia copia cifrada del precio («si el inventario cambia después, el pedido no», ADR-003
  §13.1).
- La base comprueba los metadatos: la fila existe, su `key_version` es la vigente (no pendiente), las dos
  empresas tienen derecho de precio y `price_updated_at` coincide.
- El navegador del proveedor, al abrir el pedido, descifra la fila de precio del círculo y la compara con la
  copia del pedido. Si no coinciden, el pedido sale marcado **«El precio no coincide con tu inventario»** y el
  proveedor puede rechazarlo. Así un comprador con el cliente manipulado no consigue un pedido a un precio que
  el proveedor no cargó.

### D-10 · Primitivas

- **Sin primitivas nuevas.** Las de `crypto.ts` (X25519, HKDF-SHA-256, AES-256-GCM). La envoltura recibe el
  `info` como parámetro en lugar de fijarlo.
- **Etiquetas nuevas** de HKDF y AAD: `bearingworld.io/e2ee/circle-key-wrap/v1` y `ringworld/circle-price/v1`.
  Son constantes técnicas, no marca: no cambian si cambia la marca (`CLAUDE.md` §1.2), porque cambiarlas haría
  ilegible todo lo cifrado antes.
- **Límite de AES-GCM con IV al azar**: 2³² cifrados por clave. Una empresa con 500.000 líneas en un círculo
  recifra 500.000 veces por versión; con IV nuevo en cada cambio de precio, el límite queda lejos, y cada
  rotación empieza una clave nueva. Se apunta para Fable.
- Todo va en el paquete compartido de ADR-003 §12.3: el mecanismo en el paquete, la política («círculos» como
  destinatarios) en Ringworld.

### D-11 · VERA

VERA no ve precios de círculo, como no ve ningún campo cifrado (ADR-003 D-6; `CLAUDE.md` §4). Sus herramientas
pueden devolver solo el **estado** del precio de una línea en un círculo: con precio, sin precio o pendiente.
Es un metadato en claro.

## 6 · Impacto en el esquema

Una migración aditiva, después de la de `add-trade-circles` y la de ADR-004.

| Objeto | Cambio |
|---|---|
| `circles` | `+ key_version int not null default 0`, `+ key_rotation_pending boolean not null default false` |
| `circle_keys` | Nueva (D-1) |
| `circle_key_wraps` | Nueva, solo SELECT e INSERT (D-2) |
| `inventory_line_circle_prices` | Nueva, con RLS de D-4 y D-5 |
| `app.circle_access()` | + lista de precio (D-5) |
| `circle_public_keys`, `circle_key_pending` | Nuevas, `security definer`, `search_path` fijado |
| `wrap_circle_key`, `rotate_circle_key`, `reencrypt_circle_prices` | Nuevas RPC con guardias (D-3, D-6) |
| Trigger de salida en `circle_members` | Pone `key_rotation_pending` al pasar a `SALIDA` |
| `inventory_lines`, `thread_item_keys`, `0023`, `0024` | **Sin cambios** |

## 7 · Invariantes, cada una con su prueba

| # | Invariante | Prueba |
|---|---|---|
| I-K1 | El servidor no recibe nunca una CK ni un precio en claro | Vitest: ninguna llamada a Supabase lleva la CK ni el precio en claro (espía del cliente); revisión de las RPC: ningún parámetro en claro |
| I-K2 | Solo recibe envoltura quien tiene derecho de precio en ese momento | Banco SQL: `wrap_circle_key` y `rotate_circle_key` rechazan un destinatario de una empresa `SALIDA`, suspendida, no miembro o inactivo |
| I-K3 | Tras la salida de una empresa, ningún precio escrito o recifrado después es legible con las claves que ella tuvo | Vitest + banco SQL: tres empresas, salida de una, rotación, recifrado; la CK vieja no descifra ninguna fila con la versión nueva |
| I-K4 | Un precio cifrado no se descifra fuera de su línea, su círculo o su versión | Vitest: mover el texto cifrado a otra línea, otro círculo o cambiarle `key_version` hace fallar el descifrado |
| I-K5 | Nadie escribe ni recifra el precio de una línea que no es de su empresa | Banco SQL: insert, update y `reencrypt_circle_prices` como miembro de otra empresa del mismo círculo |
| I-K6 | Un precio pendiente no admite pedido directo | Banco SQL: pedido con `key_version` vieja, rechazado |
| I-K7 | Una empresa sin derecho de precio no obtiene ninguna fila de precios ni de envolturas, por ninguna vía: SELECT, RPC, vista ni Realtime | Banco SQL, con los estados de D-5 |
| I-K8 | Un pedido cuyo precio no coincide con el inventario sale marcado al proveedor | Vitest + Playwright: comprador con el precio alterado en el cliente |
| I-K9 | Dos rotaciones simultáneas dejan una sola versión nueva y nadie se queda sin clave | Banco SQL: dos `rotate_circle_key` en paralelo |

## 8 · Consecuencias aceptadas, y lo que no se cubre

- **Lo que una empresa ya descifró antes de salir no se recupera** (D-6).
- **Un socio puede filtrar la CK o los precios** a quien quiera. Ningún sistema lo impide: el miembro legítimo
  tiene la clave. Lo que sí impide el diseño es que la plataforma o un ex-socio lean lo que llega después.
- **Mientras dura el recifrado, los precios de esa empresa están pendientes** y no admiten pedido directo. Si
  nadie de una empresa entra en días, sus precios siguen pendientes esos días. Es la consecuencia directa de
  que el servidor no pueda recifrar.
- **El servidor se supone curioso pero honesto, como hoy.** No lee, pero si se volviera malicioso podría
  entregar claves públicas falsas en `circle_public_keys` (igual que hoy en `org_public_keys`) o devolver un
  precio cifrado anterior de la misma línea y versión. El AAD de D-4 impide mezclar líneas, círculos y
  versiones; no impide volver a un precio anterior de la misma versión. Cubrirlo exige firmar los precios o
  transparencia de claves (§11 Q-4).
- **Más filas**: una por línea y círculo con precio. Una empresa con 500.000 líneas en 3 círculos puede tener
  1,5 millones de filas de precio.

## 9 · Lo que no se hace

- **No se reutiliza la CK para pedidos ni hilos.** Cada cosa con su clave (D-9; los hilos siguen con su CEK por
  elemento, ADR-004 D-5).
- **No hay precio de mercado cifrado.** `unit_price_ciphertext` (`0002`) sigue sin uso.
- **No se rota al entrar**, ni al desactivar a una persona, ni al suspender (D-5, D-7, D-8).
- **No recifra el servidor**, ni una Edge Function: tendría que tener la CK.
- **No se borran envolturas ni versiones viejas**: hacen falta para recifrar y una envoltura no se retira.

## 10 · Coste: lo que se sabe y lo que no

- **Entrar en un círculo** cuesta una envoltura por persona: barato.
- **Rotar** cuesta una envoltura por persona del círculo: barato.
- **Recifrar** cuesta por empresa lo que tenga con precio en ese círculo, hasta 500.000 filas (`0002:144`).
  **Sin medir.** Lo mide la tarea 1.3 en el navegador.
- **Umbral, escrito antes de medir** (para la tarea 1.3): recifrar 500.000 precios de un círculo en Chrome, en un
  portátil de gama media, termina en **menos de 10 minutos**, en segundo plano, sin bloquear la pantalla más de
  100 ms seguidos, y se reanuda tras cerrar la pestaña. Si no cabe, el ADR cambia antes del change: lotes en un
  *worker*, recifrado perezoso al leer, o las dos cosas.

## 11 · Preguntas para el PO

**Respondidas el 30-nov-2026: el PO acepta las cinco recomendaciones** («Acepto las cinco»).

| # | Pregunta | Recomendación (aceptada) |
|---|---|---|
| Q-1 | ¿Recibe la clave del círculo **toda la plantilla** activa de cada empresa miembro, o solo su ADMIN? | **Toda la plantilla.** El inventario de los socios ya lo ve hoy cualquier miembro (`0047`), y un EDITOR que prepara pedidos necesita el precio. Solo el ADMIN dejaría el pedido directo en una sola persona |
| Q-2 | Cuando una **persona** deja una empresa miembro, ¿se cambia la clave del círculo? | **No.** RLS deja de darle nada desde ese momento, como hoy con la mensajería. Rotar por cada baja de personal obligaría a recifrar el inventario de todas las empresas del círculo |
| Q-3 | Una empresa **suspendida por impago**, ¿deja de ver los precios? ¿Se cambia la clave? | **Deja de verlos y no se cambia la clave.** La suspensión es temporal: al pagar los vuelve a ver sin que nadie recifre nada |
| Q-4 | ¿Aceptamos para v1 que el servidor sea **curioso pero honesto**, o firmamos los precios para que ni un servidor malicioso pueda cambiarlos? | **Aceptarlo en v1** y que Fable 5.2 lo valore en el modelo de amenazas (tarea 1.5). Es el mismo supuesto que la mensajería desde el MVP. Firmar exige una clave de firma por empresa, otra pieza de ADR-001 |
| Q-5 | «Desde el navegador del siguiente socio que entre»: ¿vale que **cualquier socio cambie la clave** y que **cada empresa recifre sus propios precios** cuando entre alguien de ella? | **Sí.** Nadie puede escribir el precio de otra empresa, ni siquiera para recifrarlo. Si lo hiciera otra empresa, podría cambiarlo. La contrapartida: los precios de una empresa siguen pendientes hasta que entre alguien de ella |

## 12 · Siguiente paso

1. ~~Respuestas del PO a §11~~ (30-nov, las cinco aceptadas).
2. Revisión de Fable 5.2 de este borrador (`DECISIONES-V1.md`, 25-nov).
3. Tarea 1.3: la medida del recifrado contra el umbral de §10.
4. Con el ADR aceptado: escenarios de §7 en `add-trade-circles`, junto con los de ADR-004 §6.
