# ADR-006 · El puente y el principal técnico

| | |
|---|---|
| **Estado** | **PROPUESTO**, 16-dic-2026. Lo aprueba el PO antes de construir la 4B.2 |
| **Decide** | Álvaro (PO) |
| **Prepara** | Dirección Técnica (Opus 5.5) |
| **Revisión de seguridad** | **Pendiente** (§9). La hace Fable 5.2 sobre este diseño, y otra vez en la fase 6 sobre lo construido |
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
| PUENTE | **Firma Ed25519 de cada petición**: principal, método, ruta, resumen del cuerpo, hora y número único | Solo la pública. Una fuga de la base no da acceso |
| CREDENCIAL | Secreto de 256 bits, enseñado una vez | Su SHA-256 |
| AGENTE | Testigo opaco propio, emitido tras el consentimiento de una persona en la web | Su SHA-256 |

- La firma vale 60 segundos y cada número único se acepta una vez.
- **No se usa el servidor OAuth de Supabase** para los agentes: sus testigos son sesiones `authenticated`, y vuelve el
  problema de las 131 funciones. El formato exacto de autorización del MCP remoto se cierra en la 4B.3.
- Ninguna credencial es un JWT de Supabase y ninguna sirve contra PostgREST, Realtime ni Storage.

### D-3 · Un rol de base sin nada más que la API

La API entra en Postgres con un rol propio, `ringworld_api`, **sin `BYPASSRLS`, sin acceso a ninguna tabla** y con permiso de
ejecución solo sobre las funciones del esquema `api`, que no se expone por PostgREST. El programa que la sirve **solo conoce la
contraseña de ese rol**: si alguien lo controla, alcanza lo que alcance `api.*`. Eso decide dónde corre (D-13).

Cada función de `api`:

1. recibe el principal ya autenticado y **vuelve a leer** de la base su estado, el de su empresa y su mandato, con la fila
   bloqueada;
2. nunca pone `request.jwt.claims`: **no se hace pasar por una persona**;
3. comparte con la web el núcleo de la operación, al que se le pasa el actor. No hay dos copias de una regla;
4. escribe su fila de auditoría en la misma transacción.

### D-4 · Aceptar exige una persona, y lo impone la base

No existe `api.accept_offer`. Y como no tenerla no basta (§1, guardias que se saltan), **un disparador nuevo sin excepción de
rol** rechaza todo paso a `Aceptada` que no lleve un `auth.uid()` de un miembro activo de la empresa que recibe la oferta. El
mismo cierre vale para el pedido directo, votar, rotar claves, dar de alta principales y cambiar mandatos.

Coste medido con el prototipo: el banco SQL de hoy acepta ofertas como `postgres` sin persona (la primera,
`01_schema_smoke.sql:352`). Con el disparador se para ahí, así que la 4B.2 adapta esas pruebas; no se afloja el disparador.

El agente prepara y ofrece un enlace. La persona abre la web, ve el precio descifrado por su navegador y pulsa. El visto bueno
no pasa por el agente ni por el puente.

### D-5 · Alta del puente

1. El ADMIN pulsa «Añadir un puente» y recibe un **código de alta** de un solo uso, válido 10 minutos.
2. El puente genera sus dos pares **en el equipo del cliente** y envía las públicas con el código, firmadas. Queda `PENDIENTE`.
3. El puente enseña su **huella**: 80 bits de `SHA-256("ringworld/bridge-fingerprint/v1" ‖ org_id ‖ principal_id ‖
   pública X25519 ‖ pública Ed25519)`, 16 caracteres en grupos de cuatro.
4. El ADMIN **la escribe** en la web. Su navegador la calcula con las públicas que le da el servidor y compara.
   Escribirla obliga a mirar el puente; un botón «coinciden» no.
5. Al aprobar, el navegador manda las públicas que comprobó, y la base exige que sean las de la fila.

Aprobar un puente pide haber escrito la contraseña en los últimos 10 minutos y avisa a toda la empresa. Es la acción más
valiosa para quien robe una sesión: un puente propio seguiría leyendo cuando la sesión ya no exista.

**Sin respaldo de claves** (cambia ADR-003 D-4). Si se pierde el equipo, se revoca y se da de alta otro. Menos secretos que
custodiar, a cambio de que el puente nuevo no lea lo antiguo, que las personas sí conservan.

### D-6 · Qué recibe el puente

Es **destinatario propio**: quien cifra envuelve la clave también para los puentes activos de las dos empresas. La función que
hoy da los destinatarios devuelve además los puentes, y la base exige que no falte ninguno ni sobre ninguno.

- **Recibe**: ofertas, consultas, pedidos y sus adjuntos, en los ámbitos (mercado y círculos) que marque el ADMIN.
- **No recibe los mensajes libres.** No los necesita para el ERP y son la principal vía de entrada de instrucciones trampa.
- Desde que se aprueba. Nada anterior.
- **No marca nada como leído** para las personas.

**La envoltura lleva contexto.** Las de hoy van sin AAD (T-15). Las de un principal autentican: `"ringworld/principal-cek-wrap/v1"`,
principal, su pública, empresa emisora, empresa receptora, círculo (o ceros), tipo, referencia, marca, cantidad y el resumen
del texto cifrado con su IV. Así el puente detecta que alguien cambió la cantidad en claro de una oferta o intercambió el
contenido de dos.

**El límite, declarado:** quien administre la máquina del puente lee todo lo que el puente lee, como un ADMIN.

### D-7 · Claves de tarifa

- El puente recibe la clave de tarifa de **su empresa** y las de los proveedores que lo autoricen en ese círculo
  (PO, 16-dic, opción B). **Nunca la CK.**
- `principal_price_keys(circle_id, version, owner_org_id, principal_id, …)`, con AAD de los cuatro campos y la pública.
- **La entrega cualquier navegador con la CK**: el que rota lo hace en el acto, y el reparto pendiente de ADR-005 D-3 completa lo
  que falte. Todos pueden derivar las subclaves, así que no se revela nada nuevo a quien entrega.
- **Compromiso por empresa**: quien rota publica `HKDF(clave de tarifa, "ringworld/circle-price-key-commit/v1")` de cada empresa.
  El puente lo comprueba antes de usar la clave, y los navegadores con CK lo verifican al entrar. Sin esto, un socio podría
  dar al puente una clave falsa y dejarle publicar una tarifa ilegible.
- **El puente no rota.** Con la rotación pendiente no escribe precios: espera a que entre una persona de cualquier empresa del
  círculo. Cuando le llega la clave nueva, recifra él lo de su empresa.
- El permiso del proveedor vive en `circle_members`, apagado. Si lo retira, el servidor deja de servir sus filas a los puentes
  ajenos al momento y borra sus envolturas. Lo ya leído no se recupera.
- **Los socios lo saben**: el círculo enseña qué empresas tienen puente y cuáles dejan que una IA lea precios.

### D-8 · Retirar un puente

Cualquier ADMIN, sin contraseña reciente, porque cortar tiene que ser fácil. En una transacción: pasa a `REVOCADO`, se borran sus
envolturas y sus agentes caen con él. La siguiente petición se rechaza, y nadie vuelve a cifrar para él.

Se pregunta **«¿Lo han robado o sospechas?»**. Solo con un sí se marca la rotación de los círculos cuyas claves de tarifa tenía,
porque obliga a recifrar a todas las empresas. En los dos casos se dice claro: lo que ya había leído, lo conserva.

### D-9 · Mandatos, límites y auditoría

`principal_mandates`: acciones, ámbitos, contrapartes, cantidad máxima por operación, operaciones por hora y por día. Nace
**solo lectura**. Lo cambia un ADMIN en la web y cada cambio es una versión nueva.

- La base comprueba todo lo que ve, dentro de la transacción que escribe y con la fila del principal bloqueada, para que dos
  peticiones a la vez no se repartan un límite.
- **El importe máximo lo comprueba el puente** (ADR-003 D-7), desde su configuración local. Un agente no puede cambiarla.
- **Idempotencia**: toda escritura lleva `Idempotency-Key`. Misma clave y mismo cuerpo, misma respuesta; misma clave y otro
  cuerpo, rechazo. Se guarda 30 días.
- **Auditoría** solo de añadir: principal, versión del mandato, persona por la que actúa, acción, objeto, resultado y, en el
  puente, resumen del cuerpo y firma. Los intentos rechazados también. Ningún campo comercial. Cierra `F-257` para la API.

### D-10 · Qué cabe en cada puerta

| Operación | API con credencial y MCP remoto | Puente y MCP local |
|---|---|---|
| Buscar por referencia, con tope | Sí | Sí |
| Estado de consultas, ofertas y pedidos | Sí, metadatos | Sí |
| Subir stock | Sí | Sí |
| Consultar | **Sin comentario** | Con o sin comentario |
| Poner números de pedido, marcar entregado | Sí | Sí |
| Marcar devuelto | **No**: exige un adjunto cifrado | Sí |
| Leer precios, ofertar, contraofertar, tarifa propia | No | Sí |
| **Aceptar, pedido directo, votar, rotar, dar permisos** | **No** | **No** |

**Consulta sin comentario.** `content_ciphertext` pasa a admitir nulo solo en `CONSULTA`. Los datos que lleva (línea, cantidad,
empresas) ya los ve el servidor, así que no se pierde confidencialidad, y la pantalla dice «sin comentario».

### D-11 · La IA y el texto de otros

El texto que escribe otra empresa llega a un agente con permisos. Se asume que el agente **puede ser engañado**, y las
defensas no dependen de él:

1. El servidor aplica el mandato y la base rechaza aceptar (D-4, D-9).
2. El MCP local **no entrega texto libre ajeno**: devuelve campos con forma fija. Referencia, marca y nombre de empresa van
   recortados y marcados como dato.
3. **Un agente no escribe texto libre a otra empresa**: sus ofertas son precio, plazo, transporte y cantidad. Sin eso, una trampa
   podría hacerle contar a un proveedor el precio de otro.
4. El MCP local va apagado hasta que el ADMIN lo activa, aceptando que el proveedor de su IA verá precios de sus socios.

Lo que no se cubre: si la misma conversación tiene otras herramientas (correo, navegador), la IA puede sacar un precio por
ellas. Está fuera de Ringworld y se avisa al activar.

### D-12 · Cómo llega la IA al puente, y por quién actúa

Claude en la web conecta con servidores remotos desde la infraestructura de Anthropic, así que no llega a un puente en la red
del cliente; un servidor MCP local corre en la aplicación de escritorio. Por eso el MCP local son dos piezas: un **adaptador**
pequeño en el equipo de la persona y el **puente**, en el mismo equipo o en otro de su red.

- Hablan por TLS con el certificado del puente fijado al emparejar. Nunca por Internet abierto.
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
clientes. Los adjuntos no pasan por la función: se suben cifrados con una URL firmada corta.

**El puente solo abre conexiones hacia fuera**: pregunta por novedades con un cursor. No hay que abrir puertos en el cliente.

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
| `technical_principals`, `principal_enrollment_codes`, `principal_mandates` | Nuevas |
| `thread_item_principal_keys`, `order_principal_keys`, `order_attachment_principal_keys`, `principal_price_keys` | Nuevas (4B.4) |
| `api_request_nonces`, `api_idempotency`, `integration_audit` | Nuevas |
| `thread_items` | `sender_member_id` admite nulo, `+ sender_principal_id`; `content_*` admite nulo solo en `CONSULTA` |
| `order_events` | `+ actor_principal_id` |
| `circle_members` | `+ tariff_open_to_systems`, apagado (4B.4) |
| `circle_owner_key_commitments` | Nueva (4B.4) |
| Disparador «aceptar exige persona» | Nuevo, sin excepción de rol. **Primera migración de la 4B.2** |
| Rol `ringworld_api` y esquema `api` | Nuevos |

## 6 · Invariantes

| # | Invariante |
|---|---|
| I-P1 | Ningún principal técnico puede dejar una oferta en `Aceptada` ni crear un pedido directo, por ninguna función ni rol |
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

## 7 · Consecuencias

- La web tiene que cifrar también para los puentes: cambian consultas, ofertas, contraofertas, pedidos directos y adjuntos.
  Una pestaña abierta con la versión anterior recibirá un error que pide recargar.
- Dos juegos de tablas de claves. Es el precio de que el olvido falle cerrado.
- Las RPC de la web se refactorizan para compartir núcleo con la API. Es la parte más delicada de la 4B.2.
- Si nadie de ninguna empresa entra en la web, un círculo con la rotación pendiente deja a los puentes sin escribir precios.

## 8 · Las once cuestiones del plan

| # | Respuesta | # | Respuesta |
|---|---|---|---|
| 1 | Tabla propia (D-1) | 7 | Riesgo declarado y condición escrita (§4) |
| 2 | Firma o secreto propio, rol sin tablas (D-2, D-3) | 8 | Defensas fuera del agente (D-11) |
| 3 | Consulta sin comentario (D-10) | 9 | Adaptador más puente, por una persona (D-12) |
| 4 | Devuelto, solo puente y web (D-10) | 10 | Función de Vercel con dominio propio (D-13) |
| 5 | Clave de tarifa, la entrega quien tiene la CK (D-7) | 11 | Fuera (D-14) |
| 6 | Corte inmediato; rotar solo con sospecha (D-8) | | |

## 9 · Comprobación

### 9.1 · Revisión de Fable 5.2: pendiente

Lanzada el 16-dic-2026 y cortada por la API antes de devolver nada: la cuenta no tiene créditos de uso para ese modelo. **Este ADR
no ha tenido revisión independiente.** Lo único revisado es lo que repasó quien lo escribió, que corrigió D-13.

### 9.2 · Prototipo: hecho

`prototipos/puente/`, sobre las 111 migraciones reales en un Postgres desechable y con el `crypto.ts` de la aplicación. El recorrido
de la puerta funciona en el navegador, y 14 pruebas automáticas pasan.

| Comprobado | Falta por comprobar |
|---|---|
| I-P1 en ofertas, I-P2, I-P4 salvo empresa suspendida, I-P5 en ofertas, I-P6, I-P7, I-P8, I-P9 | I-P3, I-P10, I-P11 e I-P12: no hay credenciales, tarifas, agentes ni mandatos en el prototipo |
| La oferta que llega mientras se retira el puente espera y se rechaza | Contraofertas, consultas, pedidos directos y adjuntos |
| Sin el disparador de D-4, el bloqueo, la comparación de públicas o el borrado, alguna prueba falla | Contraseña reciente y aviso a la empresa (D-5), protección de las claves en disco |

## 10 · Preguntas para el PO

| # | Pregunta | Recomendación |
|---|---|---|
| Q-1 | Una consulta enviada por la API o por el MCP remoto, ¿puede ir sin comentario y sin cifrar? | **Sí.** El servidor ya ve la línea y la cantidad |
| Q-2 | ¿El puente va sin respaldo de claves? Si se pierde el equipo, se da de alta otro, que no lee lo antiguo | **Sí.** Las personas conservan el histórico |
| Q-3 | ¿El puente deja fuera los mensajes libres? | **Sí.** No hacen falta para el ERP y son la vía de las trampas |
| Q-4 | ¿Se prohíbe que una IA escriba texto libre a otra empresa? Solo precio, plazo, transporte y cantidad | **Sí**, en la primera versión |
| Q-5 | Al retirar un puente, ¿se cambian las claves del círculo solo si hay robo o sospecha? | **Sí.** Cambiarlas obliga a recifrar a todas las empresas |
| Q-6 | ¿Queda fuera el correo con precios y la aceptación por correo? | **Sí** |
| Q-7 | ¿La API corre en Vercel y no en Supabase, como proponía el plan? | **Sí.** En Supabase, quien controlara la función tendría toda la base |
