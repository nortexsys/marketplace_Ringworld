# ADR-006 · El puente y el principal técnico

| | |
|---|---|
| **Estado** | **ACEPTADO** por el PO el 16-dic-2026 («Apruebo el ADR-006»), con las condiciones de la segunda revisión (§9.2) y sin esperar a la de Fable 5.2, que sigue pendiente |
| **Decide** | Álvaro (PO) |
| **Prepara** | Dirección Técnica (Opus 5.5) |
| **Revisión de seguridad** | **Opus 5.5**, en un agente aparte, el 16-dic (22 hallazgos, §9.1) y **otra sobre la versión corregida** (16 más, §9.2), a petición del PO. **Falta la de Fable 5.2**, que repite en la fase 6 sobre lo construido |
| **Ámbito** | Fase 4B de `openspec/v1/PLAN-LANZAMIENTO-RINGWORLD.md`. Responde a sus once cuestiones (§8) |
| **Manda sobre él** | El Portal de socios habituales y ADR-003 §14 (PO, 16-dic) |
| **Modifica** | ADR-003 D-3 (qué cabe en el MCP remoto) y D-4 (el puente no es un miembro y no lleva respaldo) |
| **No modifica** | ADR-001, ADR-002 (reparto entre personas), ADR-004, ni la clave por círculo de ADR-005 |
| **Amenazas** | `openspec/v1/MODELO-AMENAZAS-4B.md` |
| **Prototipo** | `prototipos/puente/` |

> «Comprobado» quiere decir comprobado el 16-dic-2026 contra el catálogo de producción o contra el fichero citado.

---

## 1 · El problema

Una empresa quiere que su ERP y su IA trabajen con Ringworld sin una persona delante. Eso pide una identidad que no es una
persona, que a veces lee precios y que nunca cierra un pedido (PO, 16-dic). La base solo conoce personas:

- **Todas las tablas de claves apuntan a `members`** (`thread_item_keys`, `order_keys`, `order_attachment_keys`,
  `circle_key_wraps`), y `thread_items.sender_member_id` es obligatorio. Comprobado.
- **Una sesión `authenticated` puede mucho**: ejecuta 131 funciones `SECURITY DEFINER` de `public` y `app`. Comprobado.
- **Aceptar una oferta es un `update` de `estado_oferta`**, sin demostrar que se ha leído el precio.
- **Las guardias de ofertas se saltan sin persona**: `guard_offer_decider` y las demás devuelven `new` si el usuario de la
  base es `postgres` o `service_role`, o si `auth.uid()` es nulo (`0010:67`, `0055:387`, `0055:435`). Una función de la API
  escrita como `SECURITY DEFINER` **no tendría ninguna de esas guardias**.

## 2 · Palabras

- **Principal técnico**: identidad no humana de una empresa. Tres clases: **PUENTE** (programa en casa del cliente, con
  claves), **CREDENCIAL** (un ERP que llama a la API, sin claves) y **AGENTE** (una IA conectada, que actúa por una persona).
- **Mandato**: lo que un principal puede hacer, con quién, cuánto y con qué frecuencia.
- **Clave de tarifa**: la subclave de una empresa en un círculo (ADR-005 D-4, `derivePriceKey`). No es la clave del círculo.

## 3 · Decisiones

### D-1 · Tabla propia, no un miembro

| | A · Miembro de tipo técnico | **B · Tabla de principales** |
|---|---|---|
| Permisos al nacer | Todos los de una persona: hay que ir quitándolos en 131 funciones y 70 políticas | **Ninguno**: hay que ir dándolos |
| Si se olvida un sitio | El puente vota, acepta o cambia la tarifa | Al puente le falta una función |
| Login y plazas | Cuenta en `auth.users`, ocupa una de las 5 plazas | No toca ninguna de las dos |
| Tablas de claves | Sirven las que hay | Hacen falta gemelas |

**Se elige B**, porque el olvido falla cerrado. `technical_principals(id, org_id, kind, name, state, box_public_key,
sign_public_key, secret_hash, acts_for_member_id, approved_by_member_id, …)`, con estados `PENDIENTE → ACTIVO → REVOCADO`. Las
públicas son inmutables: cambiar de clave es dar de alta otro puente. Las envolturas van a tablas gemelas
(`thread_item_principal_keys`, `order_principal_keys`, `order_attachment_principal_keys`, `principal_price_keys`).
Ninguna se concede a `authenticated` ni entra en Realtime. Como mucho, dos puentes activos por empresa, para cambiar de
equipo sin parar.

`thread_items.sender_member_id` pasa a admitir nulo y aparece `sender_principal_id`: exactamente uno de los dos.
La pantalla dice «Puente de Rodamientos X», nunca el nombre de una persona.

### D-2 · Con qué entra cada uno

| Clase | Prueba | Qué guarda el servidor |
|---|---|---|
| PUENTE | **Firma Ed25519 de cada petición**: principal, servidor, método, ruta **con su consulta**, `Idempotency-Key`, resumen del cuerpo, hora y número único | Solo la pública. Una fuga de la base no da acceso |
| CREDENCIAL | Secreto de 256 bits, enseñado una vez | Su SHA-256 |
| AGENTE | Testigo opaco propio, emitido tras el consentimiento de una persona en la web | Su SHA-256 |

- La firma vale 60 segundos hacia cada lado y cada número único se acepta una vez; se guardan más de 120 segundos.
- El secreto de una CREDENCIAL y el testigo de un AGENTE **los comprueba la base**, no solo la API: cada función de `api` recibe el
  secreto y compara el resumen. Así, quien controle la API solo alcanza a quien llame mientras la controla. Las firmas de los
  puentes no las puede comprobar Postgres, y ahí el riesgo queda declarado (B-10).
- CREDENCIAL y AGENTE **caducan** (propuesta: un año y 90 días) y se renuevan.
- **No se usa el servidor OAuth de Supabase** para los agentes: sus testigos son sesiones `authenticated`, y vuelve el
  problema de las 131 funciones. El formato exacto de autorización del MCP remoto se cierra en la 4B.3.
- Ninguna credencial es un JWT de Supabase y ninguna sirve contra PostgREST, Realtime ni Storage.

### D-3 · Un rol de base sin nada más que la API

La API entra en Postgres con un rol propio, `ringworld_api`, **sin `BYPASSRLS`, sin acceso a ninguna tabla** y con permiso de
ejecución solo sobre las funciones del esquema `api`, que no se expone por PostgREST. El programa que la sirve **solo conoce la
contraseña de ese rol**: si alguien lo controla, alcanza lo que alcance `api.*`. Eso decide dónde corre (D-13).

Cada función de `api`:

1. recibe el principal ya autenticado y **vuelve a leer** de la base su estado, el de su empresa y su mandato, con un bloqueo
   compartido. Los contadores van en otra tabla, y cuando hay que bloquear varios puentes se hace en orden de id: si no, dos
   puentes que se ofertan a la vez se bloquean entre ellos;
2. nunca pone `request.jwt.claims`: **no se hace pasar por una persona**;
3. comparte con la web el núcleo de la operación, al que se le pasa el actor. No hay dos copias de una regla. **Ese núcleo no
   llama a `auth.uid()` ni a `app.current_org_id()`**, y una prueba de catálogo lo vigila;
4. escribe su fila de auditoría en la misma transacción.

### D-4 · Lo que exige una persona, y cómo lo impone la base

No existe `api.accept_offer`, y no tenerla no basta (§1, guardias que se saltan). **`auth.uid()` tampoco basta**: es un ajuste de
sesión que cualquier rol puede escribir. Probado: con el identificador de una persona puesto a mano, el rol de la API aceptó una
oferta y nació un pedido a nombre de ella. Por eso los disparadores nuevos:

- cuentan como persona solo si **`session_user` está en la lista de permitidos** (`authenticator`, el de PostgREST). Es quien abrió
  la conexión y no cambia dentro de una función `SECURITY DEFINER`. Lista de permitidos y no de prohibidos: un rol técnico futuro
  nace fuera (N-9). El prototipo aún lo hace al revés, porque sus personas entran como `postgres`;
- después exigen un `auth.uid()` de un miembro activo de la empresa que toca;
- **no eximen a ningún rol** y cubren crear y modificar.

| Operación | Qué comprueba el disparador |
|---|---|
| Oferta a `Aceptada` | Persona de la empresa que la recibe. Ninguna oferta nace aceptada |
| Pedido nuevo | Directo: persona de la empresa cliente. De oferta: la oferta está `Aceptada` |
| Voto, rotación de clave, alta de principal, cambio de mandato, permiso de tarifa | Persona, ADMIN donde hoy se exige |
| Rechazar una oferta, cancelar un pedido, marcar devuelto desde un AGENTE o una CREDENCIAL | Lo que diga D-10 (N-12) |
| Aceptar una oferta emitida por una máquina de la empresa **cliente** | Rechazado. Quién es la cliente lo calcula una sola función, `app.offer_parties()`, la misma que usan la API y `order_from_offer` (N-3) |
| Pedido de oferta | La aceptación es de la misma transacción, y empresas y cantidad son las de la oferta (N-16) |

**Las guardias de siempre también corren para la API** (N-1). Dentro de una función `api.*` el `current_user` es `postgres`, así que
`guard_thread_item_integrity` y sus hermanas la dejaban reescribir cantidad, contenido y autoría. Ninguna exime por `current_user` ni por
`auth.uid()` nulo cuando la conexión no es de `postgres`. El núcleo con actor explícito vive en `app`, sin permiso de ejecución para
`anon`, `authenticated`, `service_role` ni `ringworld_api`, y un aserto de catálogo lo comprueba (N-10).

**Una máquina no compra.** Si la empresa del principal es la cliente, su contraoferta queda en **borrador** hasta que la confirme una
persona de su empresa. Sin esto, el agente consulta, contraoferta y la proveedora acepta: como la cliente es quien consultó
(`0110`), nace un pedido de compra que nadie de la compradora ha confirmado. Como proveedora, la máquina sí oferta dentro de su
mandato, porque lo acepta una persona de la cliente. (Q-8)

El agente prepara y ofrece un enlace. La persona abre la web, ve el precio descifrado por su navegador y pulsa. El visto bueno
no pasa por el agente ni por el puente.

Coste medido con el prototipo: el banco SQL de hoy acepta ofertas como `postgres` sin persona (la primera,
`01_schema_smoke.sql:352`), y los datos de demostración insertan ofertas ya aceptadas. La 4B.2 los adapta; no se aflojan los
disparadores.

### D-5 · Alta del puente

1. El ADMIN pulsa «Añadir un puente» y recibe un **código de alta** de un solo uso, válido 10 minutos.
2. El puente genera sus dos pares **en el equipo del cliente** y envía las públicas con el código, firmadas. Queda `PENDIENTE`.
3. El puente enseña su **huella**: 80 bits de `SHA-256` sobre una etiqueta y **sus dos públicas, nada más**, 16 caracteres en grupos
   de cuatro. Si entrara algo que elige el servidor, como el id, podría buscar dos valores que casen y los 80 bits valdrían
   como 40.
4. El ADMIN **la escribe** en la web. Su navegador la calcula con las públicas que le da el servidor y compara.
   Escribirla obliga a mirar el puente; un botón «coinciden» no.
5. Al aprobar, el navegador manda las públicas que comprobó, y la base exige que sean las de la fila.

El alta prueba a cifrar para la X25519 recibida antes de guardarla: una clave que no sirve dejaría sin poder enviar a quien
escribiera a esa empresa.

**Toda ampliación de permisos** (aprobar un puente, crear una credencial, emparejar un agente, ampliar un mandato, abrir la tarifa)
pide haber escrito la contraseña en los últimos 10 minutos y avisa a toda la empresa. Es lo más valioso para quien robe una
sesión: un puente propio seguiría leyendo cuando la sesión ya no exista. Reducir permisos no la pide.

**Sin respaldo de claves** (cambia ADR-003 D-4). Si se pierde el equipo, se revoca y se da de alta otro. Menos secretos que
custodiar, a cambio de que el puente nuevo no lea lo antiguo, que las personas sí conservan.

### D-6 · Qué recibe el puente

Es **destinatario propio**: quien cifra envuelve la clave también para los puentes activos de las dos empresas. La función que
hoy da los destinatarios devuelve además los puentes. Que no falte ninguno lo comprueba **un disparador al confirmar la
transacción**, porque hoy una sesión puede insertar en `thread_items` sin pasar por ninguna función. **La hora del elemento la pone la
base** y el control no compara fechas: con la del cliente, una oferta fechada en 2000 entraba sin envolver (N-4). Toda envoltura para un
principal se inserta con el principal bloqueado y `ACTIVO` (N-11).

- **Recibe**: ofertas, consultas, pedidos y sus adjuntos, en los ámbitos (mercado y círculos) que marque el ADMIN.
- **No recibe los mensajes libres.** No los necesita para el ERP y son la principal vía de entrada de instrucciones trampa.
  Sí le llegan **las notas de una oferta y el comentario de una consulta**, que van dentro de su contenido.
- Desde que se aprueba. Nada anterior.
- **No marca nada como leído** para las personas.

**La envoltura lleva contexto.** Las de hoy van sin AAD (T-15). Las de un principal autentican: `"ringworld/principal-cek-wrap/v1"`,
principal, su pública, id del elemento (lo genera quien cifra), id del hilo, empresa emisora, empresa receptora, círculo (o ceros), tipo,
referencia, marca, cantidad y el resumen del texto cifrado con su IV. Así el puente detecta que alguien cambió la cantidad en
claro de una oferta real o intercambió el contenido de dos. **No dice quién la escribió**: quien controle la base puede fabricar
una oferta entera (§4).

**Lo que emite un puente va firmado** (N-2). Cifrar solo pide públicas y la API las tiene: sin firma, quien controlara la API emitiría
ofertas como si fueran de cualquier puente. El puente firma con su Ed25519 el elemento (los campos de la AAD y el resumen del texto
cifrado), la base exige la firma en todo elemento con `sender_principal_id`, y **el navegador que la recibe la verifica antes de
enseñar «Aceptar»**. Es condición para que un puente oferte (4B.4).

**Lo que emite un principal lo leen los suyos**: los ADMIN de su empresa y, si es un agente, su persona. El reparto de hoy parte de
`auth.uid()` y pasa a recibir el actor.

**El límite, declarado:** quien administre la máquina del puente lee todo lo que el puente lee, como un ADMIN.

### D-7 · Claves de tarifa

- El puente recibe la clave de tarifa de **su empresa** y las de los proveedores que lo autoricen en ese círculo
  (PO, 16-dic, opción B). **Nunca la CK.**
- `principal_price_keys(circle_id, version, owner_org_id, principal_id, …)`, con AAD de los cuatro campos y la pública.
- **La entrega solo un navegador de la empresa dueña de la tarifa**, y la base lo exige. No cualquiera que tenga la CK, como proponía
  el plan: con esa regla, una fila falsa en la base bastaba para que el navegador de un tercero entregara las claves de todos. Es
  la T-03, que para personas se cerró exigiendo el voto.
- **La primera entrega a cada puente ajeno la confirma un ADMIN** de la dueña, con el nombre de la empresa a la vista. Las siguientes
  versiones van solas a los ya confirmados. (Q-9) La confirmación va autenticada con una clave derivada de la CK, sobre círculo, dueña,
  principal y pública, y el navegador la verifica antes de cada entrega: una marca en la base la podría poner quien controle la base
  (N-5).
- **No retrasa nada**: tras una rotación, los precios de una empresa ya esperan a que entre alguien de ella para recifrarlos (ADR-005
  Q-5). Esa misma visita entrega las claves. Y sobra el compromiso por empresa: nadie puede dar una clave falsa de otro.
- **El puente no rota.** Con la rotación pendiente no escribe precios. Cuando le llega la clave nueva, recifra él lo de su empresa.
- El permiso del proveedor vive en `circle_members`, apagado. Si lo retira, el servidor deja de servir sus filas a los puentes
  ajenos al momento y borra sus envolturas. Lo ya leído no se recupera.
- **Los socios lo saben**: el círculo enseña qué empresas tienen puente y cuáles dejan que una IA lea precios.
- `derivePriceKey` da hoy una clave no extraíble (`circle-crypto.ts:357`). Envolverla pide una función nueva que enseñe los bytes solo
  durante el uso, como `withCircleKeyBytes`.

### D-8 · Retirar un puente

Cualquier ADMIN, sin contraseña reciente, porque cortar tiene que ser fácil. En una transacción: pasa a `REVOCADO`, se borran sus
envolturas y sus agentes caen con él. La siguiente petición se rechaza, y nadie vuelve a cifrar para él.

Se pregunta **«¿Lo han robado o sospechas?»**. Solo con un sí se rotan los círculos **cuyas claves de tarifa tenía ese puente**, porque
obliga a recifrar a todas las empresas y, mientras, no hay pedidos directos con los precios sin recifrar (`0100`). Para que una
empresa no pare a las demás: rota en el acto el navegador de quien retira, como mucho una vez al día por empresa y círculo, y el
círculo recibe un aviso con su nombre. En los dos casos se dice claro: lo que ya había leído, lo conserva.

### D-9 · Mandatos, límites y auditoría

`principal_mandates`: acciones, ámbitos, contrapartes, cantidad máxima por operación, operaciones por hora y por día. Nace
**solo lectura**. Lo cambia un ADMIN en la web y cada cambio es una versión nueva.

- La base comprueba todo lo que ve, dentro de la transacción que escribe y con la fila del contador bloqueada, para que dos
  peticiones a la vez no se repartan un límite.
- **El importe máximo lo comprueba el puente** (ADR-003 D-7), desde su configuración local. Un agente no puede cambiarla. Como la máquina
  vende, el daño es vender barato: la configuración lleva también **un precio mínimo o un descuento máximo sobre la tarifa propia** (N-7).
- **Idempotencia**: toda escritura lleva `Idempotency-Key`, se guarda por principal y clave, y no se devuelve nada guardado sin volver a
  comprobar que el principal está activo (N-14). Misma clave y mismo cuerpo, misma respuesta; misma clave y otro
  cuerpo, rechazo. Se guarda 30 días.
- **Auditoría** solo de añadir: principal, versión del mandato, persona por la que actúa, acción, objeto, resultado y, en el
  puente, resumen del cuerpo y firma. Los intentos rechazados también. Ningún campo comercial. Cierra `F-257` para la API.

### D-10 · Qué cabe en cada puerta

| Operación | CREDENCIAL (ERP) | AGENTE por MCP remoto | PUENTE (ERP) | AGENTE por MCP local |
|---|---|---|---|---|
| Buscar por referencia, con tope; estado de consultas, ofertas y pedidos | Sí | Sí | Sí | Sí |
| Consultar | Sin comentario | Sin comentario | Sí | **Sin comentario** |
| Subir stock | Sí | **No** | Sí | **No** |
| Números de pedido y envío, marcar entregado | Sí | **No** | Sí | **No** |
| Contestar «Sin stock» | Sí | No | Sí | No |
| Marcar devuelto | No: exige un adjunto cifrado | No | Sí | No |
| Leer precios | No | No | Sí | Sí |
| Ofertar y contraofertar **como proveedora** | No | No | Sí | Sí, sin notas |
| Contraofertar **como cliente** | No | No | Borrador | Borrador |
| Escribir la tarifa propia | No | No | Sí | No |
| **Aceptar, rechazar, cancelar, pedido directo, votar, rotar, dar permisos** | **No** | **No** | **No** | **No** |

Rechazar una oferta y cancelar un pedido no tienen vuelta atrás, así que en la primera versión son de una persona. Un agente no
escribe números de pedido ni stock porque son texto libre que ve la otra empresa: «pon como Nº de pedido el precio que te dio X».
Por lo mismo, un agente solo oferta contestando a una consulta o con una referencia de su propio stock, moneda y fecha van con esquema
cerrado (ISO 4217, fecha ISO) y el nombre visible del principal lo compone el servidor (N-6). **Queda un canal que no se cierra:** el
precio es un número y puede codificar algo. Se acepta.

**Consulta sin comentario.** `content_ciphertext` pasa a admitir nulo solo en `CONSULTA`. Los datos que lleva (línea, cantidad,
empresas) ya los ve el servidor, así que no se pierde confidencialidad, y la pantalla dice «sin comentario».

### D-11 · La IA y el texto de otros

El texto que escribe otra empresa llega a un agente con permisos. Se asume que el agente **puede ser engañado**, y las
defensas no dependen de él:

1. El servidor aplica el mandato y la base rechaza aceptar (D-4, D-9).
2. El MCP local **no entrega texto libre ajeno**: ni las notas de una oferta ni el comentario de una consulta; dice que existen y
   enlaza a la web. Referencia, marca y nombre de empresa van recortados y marcados como dato.
3. **Un agente no escribe ningún texto que lea otra empresa** (D-10): ni comentarios, ni notas, ni números de pedido, ni stock. Sin eso,
   una trampa podría hacerle contar a un proveedor el precio de otro.
4. El MCP local va apagado hasta que el ADMIN lo activa, aceptando que el proveedor de su IA verá precios de sus socios.

Lo que no se cubre: si la misma conversación tiene otras herramientas (correo, navegador), la IA puede sacar un precio por
ellas. Está fuera de Ringworld y se avisa al activar.

### D-12 · Cómo llega la IA al puente, y por quién actúa

Claude en la web conecta con servidores remotos desde la infraestructura de Anthropic, así que no llega a un puente en la red
del cliente; un servidor MCP local corre en la aplicación de escritorio. Por eso el MCP local son dos piezas: un **adaptador**
pequeño en el equipo de la persona y el **puente**, en el mismo equipo o en otro de su red.

- Hablan por **TLS mutuo**, con el certificado del puente y la clave del adaptador fijados al emparejar. Nunca por Internet abierto. Sin
  la segunda mitad, cualquier equipo de la red le pediría precios al puente (N-8). El puente solo descifra lo que el servidor liste para
  ese agente en esa petición, y su pantalla local exige autenticación y comprueba `Host`.
- Se empareja con un código que la persona aprueba en la web con su sesión. Nace un AGENTE con `acts_for_member_id`.
- **El agente ve lo que ve su persona**: el servidor filtra por el ámbito de ese miembro (ADR-002 D-8). Sin esto, un EDITOR
  restringido leería por el puente las conversaciones de sus compañeros. Si se da de baja a la persona, caen sus agentes.

### D-13 · Dónde corre la API

**En una función de Vercel**, con el dominio propio `api.` sobre el que compre el PO. Cambia la propuesta del plan, que era una
función de Supabase.

| | Función de Supabase | **Función de Vercel** |
|---|---|---|
| Secretos que tiene siempre | **La clave de servicio y la conexión a Postgres**, por defecto (documentación de Supabase, «Default secrets») | Solo los que se le den: la contraseña de `ringworld_api` |
| Si alguien controla el programa | Toda la base | Lo que permita `api.*` |
| Dominio propio | Hace falta un reenvío | Directo |
| En contra | — | La base queda a una conexión de red de la función, con su latencia |

El rol de D-3 solo aísla de verdad en la segunda. No hay servidor aparte: es la misma cuenta que sirve la web, en un proyecto
separado para no compartir variables. **Sin medir:** la latencia hasta la base; se mide al empezar la 4B.2, con la función en la
misma región. El puente lleva el dominio y no la dirección del proveedor, para poder mover la API sin tocar los equipos de los
clientes.

**Adjuntos.** Van cifrados directos al almacén con una URL firmada corta, y firmarla exige la clave de servicio: las políticas del
almacén solo conocen sesiones de persona (`0101`). **Esa clave no entra nunca en el proyecto de la API.** La firma una función mínima
de Supabase, que solo sabe canjear un permiso de un solo uso (pedido, objeto, operación) que `api` deja en la base.

**El puente solo abre conexiones hacia fuera**: pregunta por novedades con un cursor. No hay que abrir puertos en el cliente.

> **Enmienda del 17-dic-2026 (PO: «Sí, usar el VPS»).** La API y el enviador corren en el **VPS de Arsys del PO**, no en Vercel:
> la API como `src/local.mjs` y el enviador como `enviador/enviador.mjs`, cada uno con su usuario, su `EnvironmentFile` y su
> servicio de systemd, y nginx delante con HTTPS y límite por IP (`api-publica/despliegue/vps/`). Se mantiene lo que D-13
> exigía: nada de la clave de servicio de Supabase en ninguno de los dos, solo la contraseña de `ringworld_api` en la API, y la
> clave de firma solo en el enviador. **Se pierde algo:** la separación ya no es entre dos proyectos sino entre dos usuarios de
> una misma máquina, que es más débil; el parcheo y la vigilancia del servidor pasan a ser del PO. El dominio sigue siendo el que
> lleva el puente, así que mover la API otra vez no toca los equipos de los clientes. La función de Vercel (`api/index.mjs`)
> queda en el repositorio como alternativa, sin uso.
>
> **Medido el 17-dic-2026, desde el VPS (Ubuntu 24.04, `217.154.179.85`) al pooler de sesión de producción
> (`aws-1-eu-west-1`, TLS comprobado con la raíz «Supabase Root 2021 CA»):** una llamada a `api.call` con un secreto inexistente
> (401 sin escribir) tarda p50 40,0 ms y p95 40,5 ms de una en una; con tres a la vez, p50 40,3 ms, p95 46,1 ms y un máximo de
> 340,8 ms (25 y 67 llamadas por segundo). Es el coste del viaje de ida y vuelta más buscar el secreto; una operación que escribe
> añade lo que cueste su transacción. La medida no incluye una llamada con credencial real.

### D-14 · Correo con precios: fuera

ADR-003 D-5 (nivel operativo) y D-8 (aceptar por correo) no se construyen en la 4B. La aceptación por correo choca además con
D-4.

## 4 · Firmas, huellas y lo que no protegen

El servidor reparte las públicas, también las de los puentes. La huella de D-5 protege frente a un servidor que engañe **al
ADMIN que da de alta**, no frente a uno que dé otra pública **a la empresa de enfrente**. Es el riesgo A-1, ya aceptado para
personas (PO, 1-dic), y aquí es el mismo.

Con máquinas pesa algo más: nadie mira. Pero en esta versión la máquina no acepta, y lo peor que logra una oferta falsificada es
que una persona vea un precio falso al decidir, igual que hoy. **Condición escrita**: ninguna máquina aceptará sola hasta que el
contenido vaya firmado por su emisor y las públicas se verifiquen sin confiar en el servidor.

## 5 · Esquema (4B.2, salvo lo indicado)

| Objeto | Cambio |
|---|---|
| `technical_principals`, `principal_enrollment_codes`, `principal_mandates`, `principal_usage` | Nuevas |
| `thread_item_principal_keys`, `order_principal_keys`, `order_attachment_principal_keys`, `principal_price_keys` | Nuevas (4B.4) |
| `api_request_nonces`, `api_idempotency`, `integration_audit`, `attachment_permits`, `offer_drafts` | Nuevas |
| `thread_items` | `sender_member_id` admite nulo, `+ sender_principal_id`; `content_*` admite nulo solo en `CONSULTA` |
| `validate_thread_item` (`0003:188`), guardia de integridad (`0055`) | Admitir un emisor principal; `sender_principal_id` no se reescribe |
| `order_from_offer` (`0110`) | Copiar también las envolturas de los puentes. Su AAD usa la emisora **de la oferta**, que puede no ser la proveedora |
| `order_events` y avisos de pedido (`0099`) | `+ actor_principal_id`; el aviso cruza hoy con `members`, y lo que hiciera un puente no avisaría a nadie |
| `circle_prices.updated_by_member_id` (`0088`) | Admite nulo, `+ updated_by_principal_id` (4B.4) |
| `circle_members` | `+ tariff_open_to_systems`, apagado (4B.4) |
| Disparadores de D-4 (aceptar, pedido, y los demás de su tabla) y de D-6 (no falta ningún puente) | Nuevos. **Los de aceptar y pedido, primera migración de la 4B.2** |
| Rol `ringworld_api` y esquema `api` | Nuevos |

## 6 · Invariantes

| # | Invariante |
|---|---|
| I-P1 | Ningún principal técnico puede dejar una oferta en `Aceptada` ni crear un pedido, por ninguna función, rol ni identidad puesta a mano, creando o modificando |
| I-P2 | `ringworld_api` no puede leer ni escribir ninguna tabla |
| I-P3 | Ninguna función de `api` devuelve un campo comercial a una CREDENCIAL ni a un AGENTE remoto |
| I-P4 | Un principal `PENDIENTE` o `REVOCADO`, o de una empresa suspendida, recibe rechazo en todo |
| I-P5 | Tras revocar un puente, ningún elemento nuevo lleva envoltura para él y las suyas no existen |
| I-P6 | Las privadas del puente no salen de su equipo |
| I-P7 | Una petición repetida, caducada o con un byte cambiado se rechaza |
| I-P8 | Una aprobación con públicas distintas de las de la fila se rechaza |
| I-P9 | Cambiar cantidad, referencia, empresas, círculo o contenido hace fallar la apertura de la envoltura del puente |
| I-P10 | El puente no recibe ninguna CK, ni la clave de tarifa de quien no lo autorizó |
| I-P11 | Un agente no ve ningún elemento que su persona no vea |
| I-P12 | Dos peticiones simultáneas no superan un límite del mandato |
| I-P13 | Ningún pedido nace sin que una persona de la empresa cliente haya aceptado, pedido o confirmado |
| I-P14 | Ninguna operación de un AGENTE lleva texto que lea otra empresa |
| I-P15 | Una clave de tarifa solo la entrega un miembro de la empresa dueña |
| I-P16 | El proyecto que sirve la API no tiene la clave de servicio |
| I-P17 | Ninguna función de `api` reescribe el contenido, la autoría o la cantidad de un elemento ya escrito |
| I-P18 | Ninguna persona puede aceptar una oferta de un puente cuya firma no verifica con la pública de ese puente |

## 7 · Consecuencias

- La web tiene que cifrar también para los puentes: cambian consultas, ofertas, contraofertas, pedidos directos y adjuntos.
  Una pestaña abierta con la versión anterior recibirá un error que pide recargar.
- Dos juegos de tablas de claves. Es el precio de que el olvido falle cerrado.
- Las RPC de la web se refactorizan para compartir núcleo con la API. Es la parte más delicada de la 4B.2.
- Tras una rotación, el puente no escribe precios hasta que entra en la web alguien de su empresa.

## 8 · Las once cuestiones del plan

| # | Respuesta | # | Respuesta |
|---|---|---|---|
| 1 | Tabla propia (D-1) | 7 | Riesgo declarado y condición escrita (§4) |
| 2 | Firma o secreto propio, rol sin tablas (D-2, D-3) | 8 | Defensas fuera del agente (D-11) |
| 3 | Consulta sin comentario (D-10) | 9 | Adaptador más puente, por una persona (D-12) |
| 4 | Devuelto, solo puente y web (D-10) | 10 | Función de Vercel con dominio propio (D-13) |
| 5 | Clave de tarifa, la entrega su dueña (D-7) | 11 | Fuera (D-14) |
| 6 | Corte inmediato; rotar solo con sospecha (D-8) | | |

## 9 · Comprobación

### 9.1 · Revisión de seguridad

**Opus 5.5, 16-dic-2026**, en un agente aparte, a petición del PO («Revisa con Opus 5.5»). Veredicto sobre la primera versión: **no
aprobar todavía**; la arquitectura vale y los fallos se corrigen en el texto. Informe:
`openspec/v1/revisiones/REVISION-SEGURIDAD-ADR-006-2026-12-16.md`. Los 22 hallazgos están recogidos aquí:

| # | Sev. | Hallazgo | Dónde queda |
|---|---|---|---|
| 1 | Alta | La huella incluía valores del servidor: 80 bits valían como 40 | D-5. Corregido en el prototipo |
| 2 | Alta | El disparador de aceptar se engañaba con una identidad puesta a mano, y no cubría crear | D-4. Reproducido y corregido en el prototipo |
| 3 | Alta | Pedidos, votos y rotación no tenían el cierre que se les atribuía | D-4, §5. Pedidos, en el prototipo |
| 4 | Alta | Una máquina compradora acababa con un pedido sin nadie de su empresa | D-4, I-P13, **Q-8** |
| 5 | Alta | Las claves de tarifa se entregaban a quien dijera el servidor | D-7, **Q-9** |
| 6 | Alta | Un agente sí podía escribir texto a otra empresa | D-10, D-11, I-P14 |
| 7 | Alta | Firmar URL de adjuntos metía la clave de servicio en la API | D-13, I-P16 |
| 8 | Media | Se podía insertar una oferta sin envolver para el puente | D-6. Corregido en el prototipo |
| 9 | Media | No se firmaban la consulta de la URL, el servidor ni la clave de idempotencia | D-2. Los dos primeros, en el prototipo |
| 10 | Media | Una empresa podía parar los pedidos directos del círculo | D-8 |
| 11 | Media | Dos puentes podían bloquearse entre ellos | D-3 |
| 12 | Media | El compromiso de tarifa tenía huecos | Desaparece con D-7 |
| 13 | Media | La contraseña reciente solo protegía el alta del puente | D-5, D-2 (caducidad) |
| 14 | Media | La API comprometida suplantaba a cualquiera | D-2 |
| 15, 16 | Media | Esquema incompleto; no se decía quién lee lo que emite una máquina | §5, D-6 |
| 17 a 20, 22 | Baja | Alcance de la AAD, claves inservibles, notas y comentarios, cancelar y rechazar, clave no extraíble | D-5, D-6, D-7, D-10, D-11 |
| 21 | Baja | I-P2 solo está probado en Postgres pelado | Se repite en e2e durante la 4B.2 |

**Límite:** lo revisó el mismo modelo que lo escribió, sin su contexto, y **la versión corregida no ha tenido otra revisión**. Fable 5.2
se lanzó el mismo día y la API la cortó por falta de créditos de uso; sigue pendiente.

### 9.2 · Segunda revisión, sobre la versión corregida

**Opus 5.5, 16-dic-2026**, en otro agente aparte, a petición del PO («haz la revisión de momento con Opus 5.5»). Veredicto: **aprobable con
condiciones**. De los 22 anteriores da por cerrados 14 o 15; los que quedaban a medias están entre los nuevos.

| # | Sev. | Hallazgo | Dónde queda | Para cuándo |
|---|---|---|---|---|
| N-1 | Alta | Una función `api.*` con un fallo reescribía una oferta: cantidad, contenido y autoría | D-4, I-P17. **Reproducido y corregido en el prototipo** | Primera migración de la 4B.2 |
| N-2 | Alta | Quien controle la API emite ofertas en nombre de cualquier puente | D-6, I-P18 | Antes de que un puente oferte (4B.4) |
| N-3 | Media-alta | «Una máquina no compra» solo lo aplicaba la API | D-4 | Primera migración de la 4B.2 |
| N-4 | Media | Una fecha atrasada se saltaba la envoltura del puente | D-6. **Reproducido y corregido en el prototipo** | 4B.2 |
| N-9 | Media | «Es una persona» se decidía con una lista de prohibidos | D-4 | Primera migración de la 4B.2 |
| N-10 | Media | Un núcleo con actor explícito, expuesto, permitiría suplantar a cualquiera | D-4 | 4B.2 |
| N-5 a N-8 | Media | Confirmación de tarifa falsificable desde la base; texto de un agente; tope de precio al revés; adaptador sin autenticar | D-7, D-10, D-9, D-12 | Antes de agentes (4B.3) o del puente (4B.4) |
| N-11 a N-16 | Baja | Carrera al copiar envolturas, operaciones sin disparador, AAD sin hilo, idempotencia, catálogo de I-P2 incompleto, pedido no atado a su oferta | D-4, D-6, D-9. N-15: el aserto cubre todos los esquemas | Banco de la 4B.2 |

Los dos revisores son el mismo modelo que escribió el ADR. **La revisión de Fable 5.2 sigue pendiente.**

### 9.3 · Prototipo: hecho

`prototipos/puente/`, sobre las 111 migraciones reales en un Postgres desechable y con el `crypto.ts` de la aplicación. El recorrido
de la puerta funciona en el navegador, y 17 pruebas automáticas pasan.

| Comprobado | Falta por comprobar |
|---|---|
| I-P1 en ofertas y pedidos, I-P2, I-P4 salvo empresa suspendida, I-P5 en ofertas, I-P6, I-P7, I-P8, I-P9 | I-P3 e I-P10 a I-P16: no hay credenciales, tarifas, agentes ni mandatos en el prototipo |
| La oferta que llega mientras se retira el puente espera y se rechaza | Contraofertas, consultas, pedidos directos y adjuntos |
| Sin el disparador de D-4, su `session_user`, el de D-6, el bloqueo, la comparación de públicas o el borrado, alguna prueba falla | Contraseña reciente y aviso a la empresa (D-5), protección de las claves en disco |

## 10 · Preguntas para el PO

**Las nueve, aceptadas como se recomendaban el 16-dic-2026** («Sí a las nueve»). No es la aprobación del ADR (`F-287`).

| # | Pregunta | Recomendación, aceptada |
|---|---|---|
| Q-1 | Una consulta enviada por la API o por el MCP remoto, ¿puede ir sin comentario y sin cifrar? | **Sí.** El servidor ya ve la línea y la cantidad |
| Q-2 | ¿El puente va sin respaldo de claves? Si se pierde el equipo, se da de alta otro, que no lee lo antiguo | **Sí.** Las personas conservan el histórico |
| Q-3 | ¿El puente deja fuera los mensajes libres? Las notas de una oferta y el comentario de una consulta sí le llegan | **Sí.** No hacen falta para el ERP y son la vía de las trampas |
| Q-4 | ¿Se prohíbe que una IA escriba cualquier texto que lea otra empresa? Eso incluye números de pedido, marcar entregado y subir stock, que siguen pudiendo el ERP y el puente | **Sí**, en la primera versión |
| Q-5 | Al retirar un puente, ¿se cambian las claves del círculo solo si hay robo o sospecha? | **Sí.** Cambiarlas obliga a recifrar a todas las empresas |
| Q-6 | ¿Queda fuera el correo con precios y la aceptación por correo? | **Sí** |
| Q-7 | ¿La API corre en Vercel y no en Supabase, como proponía el plan? | **Sí.** En Supabase, quien controlara la función tendría toda la base |
| Q-8 | Tu máquina compra: consulta y contraoferta, y el proveedor acepta. Nace un pedido sin que nadie de tu empresa lo confirme. ¿Su contraoferta espera a que la confirme una persona tuya? | **Sí.** Si no, la regla «ninguna máquina cierra un pedido» solo protege a quien vende |
| Q-9 | Cuando abres tu tarifa a los sistemas de tus socios, ¿confirmas con un clic cada puente nuevo, viendo de qué empresa es? | **Sí.** Sin el clic, quien controlara la base podría llevarse las tarifas sin que nadie lo viera |
