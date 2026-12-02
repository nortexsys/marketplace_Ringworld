# ADR-005 · Clave por círculo

| | |
|---|---|
| **Estado** | **ACEPTADO** — 30-nov-2026, PO: las cinco preguntas de la v1 («Acepto las cinco») y, tras la revisión de seguridad (§12), Q-4 reformulada y Q-6 nueva («Acepto las dos»). **Medida 1.3 hecha el 30-nov** (§10): el navegador recifra 500.000 precios en 15 s; quedan la red y la base, que se miden en la fase 3. Fable 5.2 repite la revisión en la fase 6. **1-dic**: D-3, D-4, D-9 y §8 recogen las respuestas del PO al modelo de amenazas (A-1, A-2, A-4) **Enmendado el 2-dic-2026 (§14, PO): el precio pasa de la línea a una tarifa por círculo, atada a referencia y marca.** |
| **Decide** | Álvaro (PO) |
| **Prepara** | Dirección Técnica (Opus 5.5; `CLAUDE.md` §3: criptografía, esfuerzo `xhigh`) |
| **Revisión de seguridad** | **Opus 5.5**, en un agente aparte que no escribió el ADR, el 30-nov. Se hizo con Opus porque Fable 5.2 no tenía créditos de uso. **Fable 5.2 la repite en la fase 6** (PO, 30-nov, `DECISIONES-V1.md`) |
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
(ADR-003 §13.1).

## 2 · Lo que hay construido

| Pieza | Estado comprobado | Puntero |
|---|---|---|
| Precio en el inventario | `inventory_lines.unit_price_ciphertext bytea` y `unit_price_iv bytea` (12 bytes), «Nunca en claro, nunca indexado» | `0002:90`, `0002:110` |
| Uso real de ese precio | **Ninguno.** La importación «No recibe precio […] nadie en el navegador tiene hoy una clave con la que cifrarlo para su lector». No hay filas con precio | `0044:36` |
| Quién escribe el inventario | Cualquier miembro activo de la empresa dueña, **`for all`**: también borra | `0002:239`, `0047:35` |
| Límite de inventario | 500.000 líneas `PUBLISHED` por organización | `0002:144` |
| Clave de cada miembro | Par X25519 por miembro; pública en `members.public_key` (32 bytes) | `0001:73`, `0001:93` |
| Respaldo de la privada | ADR-001, Argon2id | `0048`–`0054`, `key-backup.ts` |
| Envoltura por destinatario | X25519 efímero + HKDF-SHA-256 + AES-256-GCM. **Sin AAD**, y la clave desenvuelta se importa **extraíble** | `crypto.ts:357`, `crypto.ts:383` |
| Etiquetas de HKDF | `bearingworld.io/e2ee/cek-wrap/v1`, `bearingworld.io/demo-keys/v1` | `crypto.ts:51`–`52` |
| AAD | Solo el respaldo de la clave (`aadFor(memberId)`) | `key-backup.ts:216` |
| Reparto de la CEK de un elemento | Regla de ADR-002 Q-1; la base recalcula el reparto exacto | `0023`, `0024` |
| Una clave envuelta no se retira | `thread_item_keys` solo tiene SELECT e INSERT | `0003:351`, `0003:356` |
| Realtime | Solo `threads` y `thread_items` | `0011:67`, `0011:76` |

No hay ningún precio que migrar.

## 3 · Palabras

- **CK** (*circle key*): clave AES-256 de un círculo, en una **versión**. La genera un navegador; el servidor
  nunca la ve en claro.
- **Subclave de empresa**: la clave con la que una empresa cifra sus precios en un círculo, derivada de la CK.
- **Envoltura**: la CK cifrada para la pública X25519 de una persona.
- **Pendiente**: un precio cifrado con una versión que ya no es la vigente.

## 4 · Opciones

| | **A · Una CK por círculo, versionada** | B · Una CEK por línea, envuelta por miembro | C · Clave por pareja de empresas |
|---|---|---|---|
| Envolturas | Personas del círculo × versiones | Líneas × personas: 15 millones por empresa con 30 personas | Parejas × personas |
| Entra una empresa | Una envoltura por persona | Envolver cada línea para cada persona nueva | Una clave nueva por pareja |
| Un precio por círculo (§13.3) | Natural | Natural | **Contradice §13.3** |

**Se elige A.** Es la que §13.3 describe y la única cuyo coste al entrar no crece con el inventario.

## 5 · Decisión

### D-1 · La CK, sus versiones y su compromiso

- La genera el navegador (256 bits al azar). Para usarla se importa **no extraíble**; solo el código que la
  envuelve tiene los bytes, y no los guarda.
- `circle_keys(circle_id, version, key_commitment, created_by_member_id, created_at)`, clave primaria
  `(circle_id, version)`. `key_commitment = HKDF-SHA-256(CK, info = "ringworld/circle-key-commit/v1")`, 32 bytes.
  **Quien desenvuelve una CK comprueba el compromiso antes de usarla.** Así nadie puede colar otra clave en una
  envoltura, ni una CK de otro círculo, ni basura (§12, hallazgo 1).
- `circles.key_version` dice la vigente; `circles.key_rotation_pending` dice si hay que cambiarla.
- **Versión 1**: al quedar el círculo `ACTIVO`, la base deja `key_version = 0` y `key_rotation_pending = true`, y
  el primer navegador de un miembro que entre crea la 1 por D-6. **En la versión 0 no hay precios ni pedido
  directo.**
- Una versión queda **retirada** cuando ningún precio la usa; desde entonces no se envuelve para nadie.

### D-2 · Quién recibe la CK, y cómo

Cada **miembro activo de cada empresa con derecho de precio** (D-5), ADMIN y EDITOR (Q-1, aceptada).

- `circle_key_wraps(circle_id, version, recipient_member_id, recipient_public_key, wrapped_key, wrap_iv,
  ephemeral_public_key, wrapped_by_member_id, created_at)`, clave primaria `(circle_id, version,
  recipient_member_id)`.
- **AAD de la envoltura**: `"ringworld/circle-key-wrap/v1" ‖ circle_id (16) ‖ version (u32be) ‖
  recipient_member_id (16) ‖ recipient_public_key (32)`. La etiqueta `info` de HKDF es la misma cadena. La
  primitiva de `crypto.ts` pasa a aceptar `info` y AAD como parámetros; el reparto de los hilos (`0023`) no
  cambia.
- **Inserción solo por RPC** (`wrap_circle_key`, `rotate_circle_key`). La base fija `wrapped_by_member_id =
  auth.uid()`, comprueba que quien llama tiene derecho de precio, que cada destinatario lo tiene, que
  `recipient_public_key` es su pública vigente y que la versión existe.
- **Reparación**: si una envoltura no abre o su CK no casa con el compromiso, el destinatario la anula con
  `reject_circle_wrap(circle_id, version)`. Es la única forma de quitar una fila, solo la propia, y la persona
  vuelve a quedar pendiente (D-3). Sin esto, una envoltura mala dejaría a alguien sin clave para siempre.
- **Lectura**: la persona destinataria, si es miembro activo y su empresa tiene derecho de precio.
- `circle_public_keys(circle_id)` devuelve las públicas de quienes tienen derecho de precio, **solo si quien
  llama también lo tiene en ese círculo**. Si no, no devuelve nada, y así no se puede saber quién está en un
  círculo ajeno.

### D-3 · El reparto pendiente

- `circle_key_pending(circle_id)`, con la misma guarda que `circle_public_keys`, devuelve qué personas con derecho
  no tienen envoltura de la versión vigente: altas de empresa, personas nuevas (`0037`), públicas nuevas tras
  recuperar la privada (ADR-001) y envolturas anuladas.
- Al iniciar sesión, el navegador de cualquier miembro con la CK vigente completa lo pendiente. Si dos lo hacen
  a la vez, la segunda inserción se descarta. Una envoltura mala se repara por D-2.
- **Versiones viejas**: a una persona solo se le envuelve una versión no vigente si **su empresa tiene precios
  propios en esa versión**. Como solo se escribe con la vigente (D-4) y los precios de la empresa que sale se
  borran (D-6), eso equivale a «versiones que su empresa ya tuvo». Una empresa readmitida no recibe nunca una
  versión del tiempo en que estuvo fuera (§12, hallazgo 2; I-K10).
- **Empresa nueva: solo con voto** (T-03 del modelo de amenazas; PO, 1-dic, A-1 opción 2). Lo pendiente de una
  empresa que no tenía la CK **no** lo completa cualquier navegador: la CK se le envuelve solo desde el navegador de
  un ADMIN de una empresa miembro, como efecto de **su propio voto de admisión** de esa empresa, con su nombre a la
  vista. Una fila de miembro que el servidor cree sin voto no recibe la CK de nadie.
- **Persona nueva en una empresa miembro**: se completa como hasta ahora, y el navegador que envuelve avisa a los
  ADMIN de esa empresa («X recibe la clave del círculo Y»). Detecta, no impide.

### D-4 · El precio, una fila por línea y círculo

> **Enmendada el 2-dic-2026 (§14).** La fila ya no es por línea sino por **empresa, círculo, referencia y marca**
> (tabla `circle_prices`), sin clave foránea a la línea ni borrado en cascada, y la AAD cambia `line_id` por el
> resumen de referencia y marca. Lo demás de D-4 sigue en pie. Donde abajo dice «línea», léase §14.

`inventory_line_circle_prices(line_id, circle_id, owner_org_id, key_version, price_ciphertext, price_iv,
updated_at, updated_by_member_id)`, clave primaria `(line_id, circle_id)`, clave foránea `(circle_id, key_version) → circle_keys`.

- **Sin fila, sin precio**: se ve sin precio y no admite pedido directo (§13.3).
- **Subclave de empresa**: `K = HKDF-SHA-256(CK, salt = circle_id, info = "ringworld/circle-price-key/v1" ‖
  owner_org_id)`. Cada empresa cifra con la suya. El límite de AES-GCM con IV al azar (2³² cifrados por clave)
  pasa a contar **por empresa y versión**, no por círculo (§12, hallazgo 5).
- **Cifrado**: AES-256-GCM, IV de 12 bytes al azar en cada cifrado.
- **Texto en claro de longitud fija**: `{importe, moneda, unidad}` con el importe en decimal de formato fijo,
  rellenado hasta **64 bytes**. Así la longitud del texto cifrado no dice el orden de magnitud del precio.
- **AAD**: `"ringworld/circle-price/v1" ‖ line_id (16) ‖ circle_id (16) ‖ owner_org_id (16) ‖ key_version
  (u32be) ‖ updated_at (i64be, microsegundos)`.
- **`updated_at` lo pone la base** (`now()`) en cada escritura de precio, y el recifrado (D-6) **lo conserva**.
  El navegador primero pide la marca a la RPC y después cifra.
- **Autor** (T-25; PO, 1-dic, A-4): `updated_by_member_id` lo pone la base con `auth.uid()` en cada escritura de
  precio; el recifrado lo conserva, como `updated_at`. Es metadato en claro y no entra en la AAD.
- **Escritura**: solo miembros activos de la empresa dueña con derecho de precio en el círculo, por RPC. La base
  exige `key_version = circles.key_version` y **rechaza la escritura si `key_rotation_pending`**: con la rotación
  pendiente, la clave vigente es la que se llevó la empresa que salió (§12, hallazgo 3). El navegador que quiera
  escribir y encuentre la rotación pendiente rota primero (D-6) y después escribe.
- **Borrar una línea** (`inventory_write_own` es `for all`, `0002:239`) borra sus precios en cascada. Los pedidos
  no quedan sin referencia porque guardan su propia copia (D-9).
- **Lectura**: miembros activos de empresas con derecho de precio en el círculo.
- `inventory_lines.unit_price_ciphertext` **no se usa** (`0002`). No hay precio de mercado.

### D-5 · Derecho de precio

`app.circle_access()` (ADR-004 D-4) añade una tercera lista, **precio**. Es la de **escritura** de ADR-004 D-3:
empresa `ACTIVA`, no suspendida, en un círculo `ACTIVO`.

| Situación de mi empresa | Estado del círculo | Hilos (ADR-004) | Precios |
|---|---|---|---|
| `ACTIVA` | `ACTIVO` | Leo y escribo | **Veo** |
| Suspendida por impago | cualquiera | Leo | **No veo**, sin rotar (Q-3, aceptada) |
| `ACTIVA` | `SUSPENDIDO` | Leo | **No veo** |
| Miembro al disolverse | `DISUELTO` | Leo | **No veo** |
| `SALIDA` | cualquiera | No | **No veo**, y la CK rota (D-6) |

### D-6 · Rotación

**Cuándo**: cuando una empresa pasa a `SALIDA` (un trigger pone `key_rotation_pending = true`), al crear la
versión 1 (D-1) y **cada 90 días** aunque nadie salga (Q-6, aceptada): la base marca la rotación cuando la versión vigente cumple 90 días.

**Paso 1, rotar.** El navegador del primer miembro que entre, de cualquier empresa con derecho de precio, genera
la CK `v + 1`, su compromiso y las envolturas para quienes tienen derecho, y llama a `rotate_circle_key`. La RPC:

- bloquea la fila del círculo (`select … for update`), para que un alta o una baja a la vez no la desordene;
- exige `p_new_version = key_version + 1` y la rotación pendiente;
- exige que **ningún destinatario carezca de derecho** y que todas las envolturas lleven el mismo compromiso. **No
  exige el conjunto exacto**: quien falte lo completa D-3. Exigir el conjunto exacto haría que un círculo con
  altas frecuentes no pudiera rotar nunca (§12, hallazgo 8);
- crea la versión, guarda las envolturas, sube `key_version` y quita la marca, todo de una vez.

Si dos navegadores rotan a la vez, el segundo recibe un error, descarta su clave y toma la que quedó.

**Paso 2, al salir: borrar los precios de quien sale.** Sus filas de precio en ese círculo se borran al pasar a
`SALIDA`. Son catálogo, no historia comercial: los pedidos guardan su copia (D-9). Si no se borraran, su versión
no quedaría nunca retirada (§12, hallazgo 2).

**Paso 3, recifrar.** Cada empresa recifra **solo los suyos** (Q-5, aceptada), con `reencrypt_circle_prices`: lee
las filas con versión vieja, descifra con la subclave vieja, cifra con la nueva, **mismo `updated_at`**, IV nuevo.
Es reanudable porque `key_version` dice qué falta. Mientras tanto, esos precios están **pendientes** y no
admiten pedido directo.

**Lo que no se puede revocar**: lo que la empresa que sale ya descifró, y los precios suyos y de los demás con
la versión vieja que se hubiera guardado antes de salir.

### D-7 · Entrada de una empresa

No rota. Recibe la versión vigente por D-3 y ninguna anterior. Una empresa que vuelve tras salir entra igual.

### D-8 · Personas que dejan una empresa miembro

No rota por cada baja (Q-2, aceptada). RLS le niega todo desde el momento de la baja. **Pero se lleva la CK
vigente**, y con ella podría descifrar todo lo que se escriba con esa versión hasta la siguiente rotación, si
consiguiera el texto cifrado: por una fuga de la base, una copia de seguridad o un servidor comprometido. Frente
a ex-empleados, la confidencialidad del precio depende de RLS y de la seguridad del servidor hasta la siguiente
rotación, que llega como mucho a los 90 días (Q-6, aceptada).

### D-9 · Pedido directo

**Clave**: su propia CEK, no la CK, repartida con la regla de ADR-002 Q-1 (`0023`): quien emite, el ADMIN de las
dos empresas y, como primer elemento entrante, toda la empresa proveedora.

**Qué copia el pedido**: los **bytes exactos** de la fila de precio que usó (`price_ciphertext`, `price_iv`,
`key_version`, `updated_at`), además de su propio precio cifrado con su CEK.

**Qué comprueba la base, sin descifrar**: que esos bytes son **idénticos** a la fila vigente en ese momento, que
la versión es la vigente, que no hay rotación pendiente y que las dos empresas tienen derecho de precio. Un
comprador con el cliente manipulado no puede presentar un precio cifrado inventado: no coincidiría byte a byte.

**Qué comprueba el proveedor**: su navegador descifra la **copia** de la fila que guarda el pedido (no la fila
actual, que puede haber cambiado después) y la compara con el precio del pedido. Si no coinciden, el pedido sale
marcado **«El precio no coincide con tu inventario»**. Un cambio de precio posterior, o una rotación, no marcan
un pedido honrado.

**Frescura** (T-13; PO, 1-dic, A-2): el navegador del proveedor guarda el último `updated_at` que escribió por
referencia, marca y círculo (§14, E-7). Si la copia del pedido es anterior a ese valor y al pedido, sale marcado **«El pedido usa un
precio anterior al vigente»**. Así un servidor que sirva una fila vieja no pasa sin aviso. Límite: lo guarda el
navegador; en un dispositivo nuevo o con la caché borrada no hay con qué comparar.

**Lo que no cubre**: un socio que actúe de acuerdo con un servidor comprometido puede escribir un precio falso en
la fila del proveedor (tiene la CK y puede derivar su subclave), y el pedido pasaría las dos comprobaciones. Es la
Q-4 reformulada.

### D-10 · Primitivas

- Las de `crypto.ts` (X25519, HKDF-SHA-256, AES-256-GCM). La envoltura recibe `info` y AAD como parámetros.
- Etiquetas nuevas, todas en el espacio `ringworld/`: `circle-key-wrap/v1`, `circle-key-commit/v1`,
  `circle-price-key/v1`, `circle-price/v1`. Son constantes técnicas, no marca (`CLAUDE.md` §1.2): no cambian si
  cambia la marca.
- Codificación de AAD de longitud fija: UUID en 16 bytes, enteros en big-endian.
- Todo va al paquete compartido de ADR-003 §12.3.

### D-11 · VERA

VERA no ve precios de círculo (ADR-003 D-6; `CLAUDE.md` §4). Solo puede devolver el **estado** del precio de una
línea en un círculo (con precio, sin precio o pendiente), y solo a quien tiene derecho de precio en ese círculo,
porque lee con su sesión.

### D-12 · Realtime

`circle_prices` (§14) y `circle_key_wraps` **no entran** en la publicación de Realtime (`0011`). El
navegador las pide al iniciar sesión y al abrir el inventario. Si algún día entran, I-K7 se prueba también por
Realtime.

## 6 · Impacto en el esquema

Una migración aditiva, después de la de `add-trade-circles` y la de ADR-004.

| Objeto | Cambio |
|---|---|
| `circles` | `+ key_version int not null default 0`, `+ key_rotation_pending boolean not null default false` |
| `circle_keys` | Nueva, con `key_commitment` (D-1) |
| `circle_key_wraps` | Nueva; INSERT solo por RPC; DELETE solo por `reject_circle_wrap`, de la propia (D-2) |
| `circle_prices` | Nueva, con FK a `circle_keys`, **sin** FK a `inventory_lines` ni borrado en cascada (§14, E-1, E-3) |
| `app.circle_access()` | + lista de precio (D-5) |
| `circle_public_keys`, `circle_key_pending` | Nuevas, `security definer`, `search_path` fijado, guarda de derecho de precio de quien llama |
| `wrap_circle_key`, `rotate_circle_key`, `reject_circle_wrap`, `write_circle_price`, `reencrypt_circle_prices` | Nuevas RPC con las guardias de D-2, D-4 y D-6 |
| Trigger de salida en `circle_members` | Marca la rotación y borra los precios de la empresa que sale |
| `crypto.ts` | La envoltura acepta `info` y AAD; la CK se importa no extraíble |
| `inventory_lines`, `thread_item_keys`, `0011`, `0023`, `0024` | **Sin cambios** |

## 7 · Invariantes, cada una con su prueba

| # | Invariante | Prueba |
|---|---|---|
| I-K1 | El servidor no recibe nunca una CK ni un precio en claro | Vitest: espía sobre las llamadas a Supabase |
| I-K2 | Solo recibe envoltura quien tiene derecho de precio en ese momento | Banco SQL: las RPC rechazan destinatarios `SALIDA`, suspendidos, no miembros o inactivos |
| I-K3 | Tras la salida de una empresa, nada escrito o recifrado después es legible con las claves que tuvo | Vitest + banco SQL: tres empresas, salida, rotación, recifrado |
| I-K4 | Un precio no se descifra fuera de su referencia y marca, círculo, empresa, versión o marca de tiempo (§14, E-2) | Vitest: cambiar cualquiera de los seis campos de la AAD hace fallar el descifrado |
| I-K5 | Nadie escribe, recifra ni borra el precio de otra empresa | Banco SQL, como miembro de otra empresa del mismo círculo |
| I-K6 | Un precio pendiente no admite pedido directo | Banco SQL |
| I-K7 | Sin derecho de precio no se obtiene ninguna fila de precios, envolturas, públicas ni pendientes, por ninguna vía | Banco SQL con los estados de D-5, también por `circle_public_keys` y `circle_key_pending` |
| I-K8 | Un pedido con el precio alterado en el cliente se rechaza o sale marcado al proveedor | Vitest + Playwright |
| I-K9 | Dos rotaciones simultáneas dejan una sola versión nueva y nadie se queda sin clave | Banco SQL: dos `rotate_circle_key` en paralelo, más un alta a la vez |
| I-K10 | Una empresa readmitida no recibe ninguna versión del tiempo en que estuvo fuera | Banco SQL: X sale, rota, Y sale, rota, X vuelve |
| I-K11 | Con la rotación pendiente no se escribe ningún precio ni se emite ningún pedido directo | Banco SQL |
| I-K12 | Una envoltura con otra clave se detecta y se repara | Vitest: envoltura con la CK de otro círculo; el compromiso no casa, se anula y vuelve a pendiente |

## 8 · Consecuencias aceptadas, y lo que no se cubre

- **Lo que una empresa ya descifró antes de salir no se recupera** (D-6).
- **Un socio puede filtrar la CK o los precios**. Ningún sistema lo impide.
- **Ex-empleados**: se llevan la CK vigente (D-8). Hasta la siguiente rotación, su acceso solo lo frena RLS más la
  seguridad del servidor.
- **Empresa suspendida**: conserva la CK vigente; lo que se escriba durante la suspensión solo lo protege RLS. Si
  la suspensión acaba en `SALIDA`, rota por D-6.
- **Integridad**: sin firmas, un socio que actúe de acuerdo con un servidor comprometido puede falsificar el
  precio de otra empresa (D-9, Q-4). Un servidor solo, sin la CK, no puede **inventar** un precio: la AAD lo
  impide. **Sí puede devolver un precio anterior** de la misma línea, círculo y versión (T-13 de
  `openspec/v1/MODELO-AMENAZAS-1.5.md`, 1-dic; corrige la v2 de este apartado). La comprobación de frescura de
  D-9 lo marca mientras el proveedor conserve su registro local.
- **Servidor activo** (PO, 1-dic, A-1 opción 2): el cifrado de extremo a extremo de v1 vale frente a un servidor
  que mira, **no frente a uno que actúa**. Un operador o un servidor comprometido que sustituya la pública de una
  persona lee lo que se cifre para ella (T-02); no hay huellas en v1. Una persona inventada dentro de una empresa
  miembro recibe la CK, con aviso a sus ADMIN (T-03). Una empresa inventada, no: D-3 exige el voto. Lo que se
  diga al socio de cara afuera no puede prometer que «ni el operador puede ver sus precios». Fable 5.2 lo valora en
  la fase 6.
- **Metadatos en claro que ve el servidor**: qué líneas tienen precio en qué círculo, cuándo cambia cada precio
  (`updated_at`) y quién está en cada círculo. La magnitud del precio no, por el relleno de D-4.
- **Pendientes**: los precios de una empresa siguen pendientes hasta que entre alguien de ella.
- **Más filas**: una empresa con 500.000 líneas en 3 círculos puede tener 1,5 millones de filas de precio.

## 9 · Lo que no se hace

- **No se reutiliza la CK para pedidos ni hilos** (D-9; ADR-004 D-5).
- **No hay precio de mercado cifrado** (`0002`).
- **No se rota al entrar, ni por cada baja de personal, ni al suspender.**
- **No recifra el servidor**, ni una Edge Function: tendría que tener la CK.

## 10 · Coste: lo que se sabe y lo que no

- Entrar y rotar cuestan una envoltura por persona del círculo: barato.
- **Recifrar** cuesta por empresa lo que tenga con precio en el círculo, hasta 500.000 filas (`0002:144`). **Sin
  medir.** Lo mide la tarea 1.3.
- **Umbral, escrito antes de medir**: recifrar 500.000 precios de un círculo en Chrome, en un portátil de gama
  media, termina en **menos de 10 minutos**, en segundo plano, sin bloquear la pantalla más de 100 ms seguidos,
  y se reanuda tras cerrar la pestaña. Si no cabe, el ADR cambia antes del change. Con la rotación de Q-6, este
  coste se paga además una vez cada 90 días.
- **Medido el 30-nov-2026** (`openspec/v1/medidas/MEDIDA-1.3-recifrado.md`): en un Intel Core Ultra 5 125U,
  **14,5–15,4 s** de navegador para 500.000 precios en un *worker*, en tres ejecuciones, y cero tareas largas en el
  hilo de la pantalla. La carga a subir es de 146,5 MB en JSON con bytea en hexadecimal. **La red y la escritura en
  la base no se midieron**: a 5 Mbit/s de subida se estiman unos 4 minutos, dentro del umbral con poco margen. Se
  miden en la fase 3 sobre `ringworld-e2e`. El diseño no cambia.

## 11 · Preguntas para el PO

Q-1, Q-2, Q-3 y Q-5: **aceptadas el 30-nov-2026** («Acepto las cinco») y siguen en pie tras la revisión.
**Q-4** (reformulada tras la revisión) y **Q-6** (nueva): **aceptadas el 30-nov-2026** («Acepto las dos»).

| # | Pregunta | Recomendación | Estado |
|---|---|---|---|
| Q-1 | ¿Recibe la clave del círculo toda la plantilla activa de cada empresa miembro, o solo su ADMIN? | Toda la plantilla | Aceptada, 30-nov |
| Q-2 | Cuando una persona deja una empresa miembro, ¿se cambia la clave del círculo? | No. Q-6 acota el riesgo | Aceptada, 30-nov |
| Q-3 | Una empresa suspendida por impago, ¿deja de ver los precios? ¿Se cambia la clave? | Deja de verlos; no se cambia | Aceptada, 30-nov |
| Q-4 | **(Reformulada.)** Sin firmas, un **socio que actúe de acuerdo con un servidor comprometido** puede falsificar el precio de otra empresa en un pedido directo. ¿Lo aceptamos en v1 o se firma cada precio con una clave de firma por empresa? | **Aceptarlo en v1** y que Fable 5.2 lo valore en la fase 6. Exige comprometer el servidor y además un socio. Firmar exige una clave de firma por empresa con su respaldo: otra pieza de ADR-001 | Aceptada, 30-nov |
| Q-5 | ¿Cambia la clave cualquier socio y cada empresa recifra lo suyo? | Sí | Aceptada, 30-nov |
| Q-6 | **(Nueva.)** ¿Se cambia la clave del círculo además **cada 90 días**, aunque nadie salga? | **Sí.** Acota a 90 días lo que puede leer un ex-empleado con la clave que se llevó (D-8). Usa el mismo mecanismo de D-6; el coste es un recifrado por empresa y periodo, que mide la tarea 1.3 | Aceptada, 30-nov |

## 12 · Revisión de seguridad, 30-nov-2026 (Opus 5.5)

Diez hallazgos contra la v1 de este ADR, comprobados contra el código. Lo que se cambió:

| # | Severidad | Hallazgo | Dónde queda |
|---|---|---|---|
| 1 | Alta | La envoltura no lleva AAD ni compromiso de clave: se podía colar otra CK o basura, sin reparación (`crypto.ts:357`) | D-1, D-2, I-K12 |
| 2 | Alta | Una empresa readmitida podía recibir versiones del tiempo en que estuvo fuera | D-3, D-6 paso 2, I-K10 |
| 3 | Alta | Con la rotación pendiente se escribían precios con la clave que se llevó la empresa que salió | D-4, D-6, I-K11 |
| 4 | Media | La baja de una persona se lleva la CK vigente, y la clave era extraíble (`crypto.ts:383`) | D-1, D-8, Q-6 |
| 5 | Media | El límite de AES-GCM se contaba por empresa y es por clave | D-4 (subclave de empresa) |
| 6 | Media | La comprobación del pedido se podía engañar o marcaba pedidos honrados | D-4 (`updated_at` de la base), D-9, Q-4 |
| 7 | Media | La longitud del texto cifrado revelaba la magnitud del precio | D-4 (relleno), §8 |
| 8 | Media | Funciones que enumeraban círculos ajenos; carrera en la rotación; «conjunto exacto» sin vivacidad | D-2, D-3, D-6 |
| 9 | Baja | Codificación de la AAD sin fijar; la versión 0 sin regla | D-1, D-10 |
| 10 | Baja | La suspensión sin rotar no estaba declarada | §8 |

## 13 · Siguiente paso

1. ~~Respuestas del PO a Q-4 y Q-6~~ (30-nov, aceptadas).
2. ~~Tarea 1.3~~ (30-nov): navegador dentro del umbral; red y base, en la fase 3.
3. Con el ADR aceptado: escenarios de §7 en `add-trade-circles`, junto con los de ADR-004 §6.
4. Fase 6: Fable 5.2 repite la revisión de seguridad sobre el ADR y su implementación.

---

## 14 · Enmienda del 2-dic-2026: tarifa por círculo (PO)

**Por qué.** El PO planteó el caso de una empresa en el mercado y en dos círculos que carga su inventario
(2-dic). Con D-4 tal como estaba, el precio iba atado a `line_id`, y eso falla en el uso normal:

- La importación en «Reemplazo total» pasa a `DELETED` lo que no viene en el fichero (`0046:95`) y, si la referencia
  vuelve otro día, **inserta una línea nueva** con otro `id` (`0046:124`). Con un stock diario, **cualquier
  referencia que se quede un día sin existencias pierde sus precios de círculo**.
- La misma referencia en dos almacenes (dos `location_country`) son dos líneas: el precio se teclearía dos veces,
  cuando una tarifa B2B va por referencia.
- El stock cambia a diario y viaja por cualquier canal, correo incluido; el precio cambia poco y solo puede viajar
  cifrado desde el navegador o el puente (ADR-003 D-5). Atarlos a la misma fila obliga a cargarlos juntos.

**Decisión del PO** (2-dic, «en todo de acuerdo pues, la opcion a) es la mejor, procede con los cambios»): **un
solo stock y una tarifa por círculo**. Nunca un inventario por audiencia.

### E-1 · La fila de precio es de la tarifa, no de la línea

`circle_prices(owner_org_id, circle_id, part_key, brand_key, key_version, price_ciphertext, price_iv, updated_at,
updated_by_member_id)`, clave primaria `(owner_org_id, circle_id, part_key, brand_key)`, clave foránea
`(circle_id, key_version) → circle_keys`.

- `part_key` es la clave normalizada de la referencia, la misma función que `inventory_lines.part_key`
  (`0073`–`0075`, F-254). `brand_key` es `upper(btrim(brand))`, la comparación de marca de la importación
  (`0046:101`).
- Una línea muestra, en cada círculo, el precio de la fila `(dueña, círculo, part_key, brand_key)`. Todas las
  líneas de esa referencia y marca, en cualquier almacén, comparten precio en ese círculo.
- Lo demás de D-4 no cambia: subclave de empresa, AES-256-GCM, IV al azar, relleno a 64 bytes, `updated_at` y
  autor puestos por la base, versión vigente obligatoria y escritura rechazada con la rotación pendiente.
- **Metadato nuevo que ve el servidor**: qué referencias tiene una empresa en la tarifa de un círculo aunque no
  tenga stock. Es de la misma clase que lo que ya veía (qué líneas tienen precio, D-4): referencia y marca van en
  claro en el inventario. Se acepta.

### E-2 · AAD

`"ringworld/circle-price/v2" ‖ SHA-256(part_key ‖ 0x00 ‖ brand_key) (32) ‖ circle_id (16) ‖ owner_org_id (16) ‖
key_version (u32be) ‖ updated_at (i64be, microsegundos)`. La etiqueta sube a `v2` porque cambia la forma. Siguen
siendo seis campos (I-K4): un precio no se puede mover a otra referencia, otra marca, otro círculo ni otra
empresa sin que falle el descifrado.

### E-3 · Borrado

Borrar o reemplazar una línea **no toca** la tarifa. Una fila de tarifa se borra:

- cuando la borra su empresa (RPC, una a una, o «reemplazar la tarifa de este círculo» al importar);
- al salir la empresa del círculo (D-6, paso 2, sin cambios).

Los pedidos siguen guardando su copia (D-9).

### E-4 · Cargar y descargar la tarifa, siempre en el navegador

1. **Un fichero con una columna por círculo** («Precio · Norte», «Precio · Sur»).
2. **Un fichero por círculo**, como la lista de precios por cliente que exportan los ERP.
3. **Descargar la tarifa** de un círculo, o de todos con una columna por círculo: el navegador descifra las filas
   de su empresa y genera el fichero en local, con el mismo formato que se importa. Ningún importe en claro sale
   hacia el servidor (I-K1). Así se corrige en Excel lo que ya está cargado.

Al importar se elige «añadir y actualizar» o «reemplazar la tarifa de este círculo». El fichero de stock **no**
lleva precio. El correo sigue descartando cualquier columna de precio (ADR-003 D-5).

> **Retirado el 2-dic (PO, «Sí, aplícalos»): «copiar de otro círculo con un ajuste».** La regla no podía guardarse
> en el servidor sin revelar la relación entre los precios de dos círculos, y solo la recordaba un navegador. Lo
> cubre la importación de la lista por grupo de clientes que exporta el ERP. Se reconsidera si lo pide el piloto.

### E-5 · Audiencia por círculo

No es criptografía: lo decide `add-trade-circles` (`design.md` §5). Aquí solo consta que el modo «solo lo que está
en su tarifa» usa la **existencia** de la fila de E-1, que el servidor ya ve, y no revela nada nuevo.

### E-6 · Quien comparte varios círculos con el proveedor ve todos sus precios (opción a)

Tiene la CK de cada círculo, así que ve un precio por círculo, cada uno con el nombre de su círculo. El pedido
directo se hace **dentro de un círculo** y aplica el precio de ese círculo. No se esconde ninguno ni se fuerza
uno de referencia: el proveedor sabe con quién comparte cada círculo y fija cada tarifa sabiéndolo (PO, 2-dic,
opción a).

### E-7 · Pedido directo

D-9 no cambia salvo la fila que se copia: la de `circle_prices` para `(proveedora, círculo, part_key, brand_key)`
de la línea pedida. La frescura del proveedor se guarda por `(part_key, brand_key, circle_id)`.

### Lo que esta enmienda no ha tenido

**Revisión de seguridad aparte.** La v1 de este ADR la tuvo (§12); esta enmienda la ha escrito Opus 5.5 en el hilo
principal. Va a la revisión de Fable 5.2 de la fase 6, junto con el resto del ADR.
