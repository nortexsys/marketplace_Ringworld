# circle-pricing Specification

## Purpose
TBD - created by archiving change add-trade-circles. Update Purpose after archive.
## Requirements
### Requirement: circle-key-versions
El sistema SHALL tener una clave de círculo (CK) AES-256 por círculo y versión, generada en el navegador, con un
compromiso de 32 bytes (`HKDF-SHA-256(CK, info = "ringworld/circle-key-commit/v1")`) guardado en la base. El
navegador SHALL importar la CK como no extraíble para usarla y SHALL comprobar el compromiso antes de usar una CK
desenvuelta. En la versión 0 no SHALL haber precios.
[Origen: ADR-005 D-1, D-10; §12 hallazgos 1, 4 y 9]

#### Scenario: la versión 1 nace en el primer navegador
- GIVEN «Norte» recién `ACTIVO`, con `key_version = 0` y la rotación pendiente
- WHEN entra el primer miembro de una empresa con derecho de precio
- THEN su navegador genera la CK versión 1, su compromiso y las envolturas para quienes tienen derecho, y llama a
  `rotate_circle_key`
- AND hasta entonces ninguna escritura de precio se acepta en «Norte»

#### Scenario: el compromiso se comprueba
- GIVEN una envoltura que abre bien pero contiene una CK que no casa con el compromiso de su versión
- WHEN el navegador la desenvuelve
- THEN no la usa y la trata como envoltura mala (`circle-key-repair`)

#### Scenario: la CK no es extraíble
- GIVEN una CK desenvuelta en el navegador
- THEN la `CryptoKey` con la que se cifra y descifra tiene `extractable = false`
- AND ningún almacenamiento del navegador guarda sus bytes

---

### Requirement: circle-key-distribution
El sistema SHALL envolver la CK para cada miembro activo de cada empresa con derecho de precio, con X25519 efímero,
HKDF-SHA-256 y AES-256-GCM, usando como AAD e `info` la cadena `"ringworld/circle-key-wrap/v1" ‖ circle_id ‖ version
‖ recipient_member_id ‖ recipient_public_key`, y SHALL guardar las envolturas solo por RPC, que comprueba el derecho
de quien envuelve y de cada destinatario y su pública vigente. Las públicas de un círculo SHALL entregarse solo a
quien tiene derecho de precio en él.
[Origen: ADR-005 D-2, Q-1; I-K2, I-K7; T-37]

#### Scenario: envoltura ligada a su destinatario
- GIVEN una envoltura de «Norte» versión 3 para una persona de Beta
- WHEN se intenta abrir cambiando el círculo, la versión, el destinatario o la pública de la AAD
- THEN el descifrado falla

#### Scenario: la RPC rechaza destinatarios sin derecho
- GIVEN un navegador de Alpha con la CK vigente de «Norte»
- WHEN llama a `wrap_circle_key` o `rotate_circle_key` con un destinatario en `SALIDA`, suspendido en el círculo, de
  una empresa no miembro, inactivo, o con una pública que no es la suya vigente
- THEN la base rechaza la llamada entera (I-K2)
- AND `wrapped_by_member_id` lo fija la base con la persona que llama

#### Scenario: sin derecho, no se enumera el círculo
- GIVEN un miembro de una empresa sin derecho de precio en «Norte»
- WHEN llama a `circle_public_keys` o a `circle_key_pending` de «Norte»
- THEN no obtiene ninguna fila, igual que si el círculo no existiera

---

### Requirement: circle-key-pending
El sistema SHALL completar el reparto pendiente de la versión vigente así: a una persona nueva de una empresa que ya
tenía la CK, desde el navegador de cualquier miembro con la CK, avisando a los ADMIN de su empresa; a una empresa que
no tenía la CK, solo desde el navegador de un ADMIN de una empresa miembro como efecto de su propio voto favorable a
esa empresa, con el nombre de la empresa a la vista. Una versión no vigente SHALL envolverse a una persona solo si
su empresa tiene precios propios en esa versión.
[Origen: ADR-005 D-3, D-7; MODELO-AMENAZAS-1.5 T-03 y A-1 opción 2; I-K10]

#### Scenario: persona nueva en una empresa miembro
- GIVEN Beta, que ya tiene la CK vigente de «Norte», da de alta a una persona nueva
- WHEN entra un miembro de Alpha o de Beta con la CK
- THEN su navegador envuelve la CK para la persona nueva
- AND los ADMIN de Beta reciben el aviso «<persona> recibe la clave del círculo Norte»

#### Scenario: empresa nueva, solo con voto
- GIVEN Delta admitida en «Norte» por unanimidad
- WHEN un ADMIN de Alpha, que votó `SI` a Delta, confirma «Entregar la clave de Norte a Delta» con el nombre de Delta
  a la vista
- THEN su navegador envuelve la CK vigente para las personas de Delta
- AND ningún otro navegador lo hace por su cuenta al iniciar sesión

#### Scenario: una fila de miembro sin voto no recibe la clave
- GIVEN una fila de `circle_members` de Zeta en `ACTIVA` creada sin ningún voto ni aceptación registrados
- WHEN entran los miembros de las demás empresas
- THEN ningún navegador envuelve la CK para Zeta
- AND `circle_key_pending` no la ofrece como pendiente de completar automáticamente

#### Scenario: la readmitida no recibe el pasado
- GIVEN X sale de «Norte», la clave rota; Y sale, la clave rota; X vuelve a entrar
- WHEN se completa su reparto
- THEN X recibe solo la versión vigente y ninguna de las creadas mientras estuvo fuera (I-K10)

---

### Requirement: circle-key-repair
El sistema SHALL permitir que el destinatario de una envoltura que no abre o cuya CK no casa con el compromiso la
anule con `reject_circle_wrap`, que es la única forma de quitar una envoltura y solo la propia, y SHALL volver a
dejarlo pendiente.
[Origen: ADR-005 D-2; I-K12; T-14]

#### Scenario: envoltura con otra clave
- GIVEN una envoltura para una persona de Beta que contiene la CK de otro círculo
- WHEN su navegador la desenvuelve y el compromiso no casa
- THEN llama a `reject_circle_wrap`, la envoltura desaparece y la persona vuelve a quedar pendiente
- AND el siguiente navegador con la CK le envuelve la buena

#### Scenario: no se anula la de otro
- GIVEN un miembro de Alpha
- WHEN llama a `reject_circle_wrap` sobre una envoltura de una persona de Beta, o intenta borrarla por DELETE directo
- THEN la base lo rechaza

---

### Requirement: circle-price-storage
El sistema SHALL guardar el precio de un círculo como una fila de tarifa por empresa, círculo, referencia
normalizada (`part_key`) y marca normalizada (`brand_key`), sin atarla a una línea de inventario, cifrada en el
navegador con AES-256-GCM, IV de 12 bytes al azar, la subclave de la empresa dueña derivada de la CK, un texto en
claro rellenado a 64 bytes y la AAD `"ringworld/circle-price/v2" ‖ SHA-256(part_key ‖ 0x00 ‖ brand_key) ‖ circle_id ‖
owner_org_id ‖ key_version ‖ updated_at`. Una línea SHALL mostrar en cada círculo el precio de la fila de su
referencia y marca. Borrar o reemplazar líneas SHALL no tocar la tarifa. La base SHALL dar `updated_at` (`circle_price_stamp()`) antes de cifrar, porque va en la AAD, y SHALL aceptarla de vuelta solo si no es futura, tiene como mucho 15 minutos y es posterior a la de la fila que reemplaza; SHALL fijar `updated_by_member_id`, SHALL exigir la versión vigente y SHALL
rechazar la escritura con la rotación pendiente. Solo la empresa dueña SHALL escribir sus precios. Sin fila, la línea
SHALL verse sin precio.
[Origen: ADR-005 D-4, D-10, §14 E-1..E-3; A-4; I-K4, I-K5, I-K11; T-16, T-17, T-25, T-42; `design.md` §7, §10 Q-7]

#### Scenario: precio atado a su contexto
- GIVEN un precio cifrado de Alpha en «Norte» para 6205-2RS SKF
- WHEN se intenta descifrar cambiando la referencia o la marca, el círculo, la empresa, la versión o la marca de
  tiempo de la AAD
- THEN el descifrado falla (I-K4)

#### Scenario: la longitud no dice la magnitud
- GIVEN dos precios de Alpha en «Norte», uno de 0,85 EUR y otro de 148.250,00 EUR
- WHEN se cifran
- THEN los dos textos cifrados tienen la misma longitud

#### Scenario: nadie escribe el precio de otra empresa
- GIVEN un miembro de Beta, socia de Alpha en «Norte»
- WHEN intenta escribir, recifrar o borrar un precio de una línea de Alpha, por RPC o directamente
- THEN la base lo rechaza (I-K5)

#### Scenario: con la rotación pendiente no se escribe
- GIVEN «Norte» con `key_rotation_pending = true`, o una escritura con una versión que no es la vigente
- WHEN un miembro de Alpha escribe un precio
- THEN la base lo rechaza (I-K11)
- AND el navegador rota primero y después escribe

#### Scenario: autor y marca de tiempo los controla la base
- GIVEN un miembro de Alpha que escribe un precio
- THEN `updated_at` es una marca que dio la base hace como mucho 15 minutos, no futura y posterior a la de la fila
  que reemplaza, y `updated_by_member_id` es esa persona, aunque el cliente envíe otros valores
- AND la base rechaza una marca futura, una de más de 15 minutos o una anterior a la de la fila que reemplaza
- AND el recifrado conserva los dos
- (Enmienda del 13-dic-2026, PO: la spec decía «la hora de la base», pero la marca va en la AAD y el navegador la
  necesita antes de cifrar; así lo construye `0088`, decisión de detalle 1.)

#### Scenario: sin fila, sin precio
- GIVEN una línea de Alpha sin precio en «Norte»
- WHEN Beta la ve
- THEN se muestra «Sin precio en este círculo» y no admite pedido directo

#### Scenario: el precio sobrevive a la recarga del stock
- GIVEN Alpha con 6205-2RS SKF a 4,85 EUR en la tarifa de «Norte»
- WHEN un día la importa en «Reemplazo total» sin esa referencia, y al día siguiente vuelve a traerla
- THEN la línea nueva se ve en «Norte» a 4,85 EUR sin volver a cargar el precio

#### Scenario: dos almacenes, un precio
- GIVEN Alpha con 6205-2RS SKF en un almacén de España y otro de Portugal, y un precio en «Norte»
- WHEN Beta, socia en «Norte», ve las dos líneas
- THEN las dos muestran el mismo precio de «Norte»

---

### Requirement: circle-price-rights
El sistema SHALL dar derecho de precio en un círculo solo a las empresas `ACTIVA`, al día, en un círculo `ACTIVO`, y
SHALL aplicar ese derecho a precios, envolturas, públicas y pendientes por toda vía de acceso. Ni los precios ni las
envolturas SHALL entrar en la publicación de Realtime.
[Origen: ADR-005 D-5, D-12, Q-3; I-K7; T-35, T-37]

#### Scenario: la socia al día ve los precios
- GIVEN Alpha y Beta `ACTIVA` y al día en «Norte» `ACTIVO`
- WHEN Beta abre una línea de Alpha con precio en «Norte»
- THEN ve el precio descifrado en su navegador

#### Scenario: la suspendida deja de verlos, sin rotar
- GIVEN Beta suspendida en «Norte», o «Norte» `SUSPENDIDO` o `DISUELTO`
- WHEN Beta pide precios o envolturas de «Norte»
- THEN no obtiene ninguna fila
- AND la clave de «Norte» no rota por ello

#### Scenario: ninguna vía sin derecho
- GIVEN un miembro de una empresa en cada estado sin derecho de ADR-005 D-5
- WHEN pide `circle_prices`, `circle_key_wraps`, `circle_public_keys` o `circle_key_pending` por
  SELECT, RPC o vista
- THEN no obtiene ninguna fila (I-K7)

#### Scenario: fuera de Realtime
- GIVEN la publicación de Realtime
- THEN no contiene `circle_prices` ni `circle_key_wraps`

---

### Requirement: circle-key-rotation
El sistema SHALL marcar la rotación de la CK cuando una empresa pasa a `SALIDA`, al crear la versión 1 y cuando la
versión vigente cumple 90 días. El primer navegador con derecho de precio SHALL rotar con `rotate_circle_key`, que
bloquea el círculo, exige la versión siguiente y la rotación pendiente, y crea versión, compromiso y envolturas en
una sola transacción. Al pasar una empresa a `SALIDA` SHALL borrarse su fila de precios en ese círculo.
[Origen: ADR-005 D-6, Q-5, Q-6; I-K3, I-K9; T-16, T-30, T-50]

#### Scenario: la salida rota y borra los precios de quien sale
- GIVEN Gamma sale de «Norte»
- THEN el círculo queda con la rotación pendiente
- AND los precios de Gamma en «Norte» se borran en la misma transacción
- AND los pedidos que los usaron conservan su propia copia

#### Scenario: nada nuevo es legible para quien salió
- GIVEN Gamma, que tenía las versiones 1 a 3 de «Norte», sale y la clave rota a la 4
- WHEN Alpha escribe o recifra precios después
- THEN ninguno se descifra con las versiones 1 a 3 (I-K3)

#### Scenario: dos rotaciones a la vez
- GIVEN dos navegadores que rotan «Norte» a la vez mientras se admite una empresa
- WHEN llaman a `rotate_circle_key`
- THEN queda una sola versión nueva, el segundo recibe un error y toma la que quedó
- AND nadie con derecho se queda sin envoltura: lo que falte lo completa el reparto pendiente (I-K9)

#### Scenario: rotación cada 90 días
- GIVEN «Norte» con la versión vigente creada hace 90 días y nadie que haya salido
- THEN la base marca la rotación pendiente y el siguiente navegador con derecho rota

---

### Requirement: circle-price-reencryption
El sistema SHALL hacer que cada empresa recifre solo sus propios precios desde su navegador tras una rotación,
conservando `updated_at` y el autor, con IV nuevo, de forma reanudable y en segundo plano. Mientras un precio esté
cifrado con una versión no vigente SHALL mostrarse como «pendiente» y SHALL no admitir pedido directo.
[Origen: ADR-005 D-6, Q-5, §10; ADR-003 §13.3]

#### Scenario: cada empresa recifra lo suyo
- GIVEN «Norte» rotado a la versión 4 y precios de Alpha y Beta en la 3
- WHEN entra un miembro de Alpha
- THEN su navegador recifra los precios de Alpha a la versión 4 con `reencrypt_circle_prices`, con el mismo
  `updated_at` y el mismo autor
- AND no toca los de Beta, y la base rechaza que lo haga

#### Scenario: pendientes mientras tanto
- GIVEN precios de Beta todavía en la versión 3
- WHEN Alpha los ve
- THEN se muestran como «Precio pendiente de actualizar» y no admiten pedido directo

#### Scenario: se reanuda
- GIVEN un recifrado de Alpha interrumpido al cerrar la pestaña
- WHEN vuelve a entrar un miembro de Alpha
- THEN el recifrado sigue con las filas que aún están en la versión vieja
- AND la pantalla no se bloquea más de 100 ms seguidos mientras dura

---

### Requirement: circle-price-entry
El sistema SHALL separar la carga del stock de la carga de la tarifa de cada círculo. El stock (por la web, la
importación de Excel o el correo) SHALL no llevar precio: cualquier columna de precio SHALL descartarse y el resumen
SHALL decirlo. La tarifa de un círculo SHALL cargarse en INV-08, solo en el navegador, con un fichero con una
columna por círculo o con un fichero por círculo, y también desde la ficha de una línea; y SHALL poder descargarse
con el mismo formato, descifrada en el navegador. Todo precio SHALL cifrarse en el navegador antes de salir. INV-08
SHALL abrir con un resumen por círculo hecho solo con metadatos y sin filas, y SHALL mostrar y descifrar filas solo
al buscar o al elegir un filtro. El servidor SHALL no recibir nunca un precio en claro ni una CK.
[Origen: ADR-003 §13.1, §13.3; ADR-003 D-5; ADR-005 D-4, §14 E-4; I-K1; T-44; `design.md` §7, §10 Q-4, Q-7]

#### Scenario: precio en la ficha de la línea
- GIVEN un miembro de Alpha socia en «Norte» y «Sur»
- WHEN abre una línea en Inventario
- THEN ve un precio por círculo, cada uno con su estado: con precio, sin precio o pendiente
- AND puede escribir uno distinto en cada círculo, que se guarda en la tarifa de esa referencia y marca

#### Scenario: importación con una columna por círculo
- GIVEN un fichero de tarifa con las columnas «Referencia», «Marca», «Precio · Norte» y «Precio · Sur»
- WHEN Alpha lo importa en INV-08
- THEN cada precio se cifra en el navegador para su círculo
- AND una columna de precio sin círculo se rechaza con el motivo: no hay precio de mercado

#### Scenario: el correo no trae precios
- GIVEN un correo de inventario de Alpha con un Excel que lleva una columna de precio
- WHEN lo procesa la ingestión por correo
- THEN las líneas se cargan sin precio y el resumen dice que la columna de precio se ha descartado y que el precio
  se carga en «Precios para socios»

#### Scenario: el servidor no ve el precio
- GIVEN cualquier flujo de este requirement
- THEN ninguna llamada a Supabase lleva un importe en claro ni los bytes de una CK (I-K1)

#### Scenario: un fichero por círculo
- GIVEN Alpha con un fichero de precios para «Sur» con «Referencia», «Marca» y «Precio»
- WHEN lo importa en INV-08 eligiendo «Sur» y «reemplazar la tarifa de este círculo»
- THEN la tarifa de «Sur» queda exactamente con esas referencias
- AND la de «Norte» no cambia

#### Scenario: descargar la tarifa
- GIVEN Alpha con tarifa en «Norte» y en «Sur»
- WHEN un miembro de Alpha descarga la tarifa de los dos círculos
- THEN obtiene un fichero con «Referencia», «Marca», «Precio · Norte» y «Precio · Sur», generado en su navegador
- AND al importarlo sin cambios en «añadir y actualizar», ningún precio cambia
- AND ninguna llamada a Supabase lleva un importe en claro (I-K1)

#### Scenario: el fichero de stock no lleva precio
- GIVEN un fichero de stock de Alpha con una columna «Precio»
- WHEN lo importa en Inventario
- THEN las líneas se cargan, la columna de precio se descarta y el resumen remite a «Precios para socios»
- AND la tarifa de ningún círculo cambia

#### Scenario: la pantalla abre con el resumen y sin filas
- GIVEN Alpha con 12.480 precios en «Norte» y una tarifa pendiente de recifrar en «Centro»
- WHEN un miembro de Alpha abre INV-08
- THEN ve por círculo cuántos precios tiene, cuántos pendientes, cuántos en tarifa sin stock y la última carga
- AND la tabla está vacía y no se ha descifrado ningún precio
- AND al buscar una referencia aparecen sus filas con el precio de cada círculo

---

### Requirement: circle-price-multi-circle
El sistema SHALL mostrar a una empresa que comparte varios círculos con el proveedor un precio por cada uno de
esos círculos, cada uno con el nombre de su círculo, y el pedido directo SHALL aplicar el precio del círculo en el
que se hace. Ningún precio SHALL ocultarse ni sustituirse por otro de referencia.
[Origen: ADR-005 §14 E-6; PO, 2-dic-2026, opción a; `design.md` §7, §10 Q-7]

#### Scenario: socia en dos círculos ve dos precios
- GIVEN Alpha con 6205-2RS SKF a 4,85 EUR en «Norte» y a 4,61 EUR en «Sur», y Beta socia de Alpha en los dos
- WHEN Beta ve la línea
- THEN ve «Norte · 4,85 EUR» y «Sur · 4,61 EUR»

#### Scenario: socia en un solo círculo ve solo el suyo
- GIVEN la misma tarifa y Gamma socia de Alpha solo en «Norte»
- WHEN Gamma ve la línea
- THEN ve solo «Norte · 4,85 EUR»
- AND no obtiene la fila de «Sur» por ninguna vía (I-K7)

---

### Requirement: circle-price-vera
El sistema SHALL permitir que VERA devuelva solo el estado del precio de una línea en un círculo (con precio, sin
precio o pendiente), y solo a quien tiene derecho de precio en ese círculo.
[Origen: ADR-005 D-11; ADR-003 D-6; `CLAUDE.md` §4 y §7; T-45]

#### Scenario: VERA dice el estado, no el precio
- GIVEN Beta socia de Alpha en «Norte»
- WHEN pregunta a VERA si una línea de Alpha tiene precio en «Norte»
- THEN VERA responde con el estado sacado del retorno de su herramienta
- AND si se le pide el importe, responde que no tiene ese dato

### Requirement: tariff-circles-active
«Precios para socios» SHALL listar solo los círculos `ACTIVO` en los que la empresa está `ACTIVA`. Un círculo
`SUSPENDIDO` o `DISUELTO` no SHALL salir, ni con su resumen ni con sus avisos, aunque la empresa siga `ACTIVA` en él.
[Origen: recorrido de la fase 4 del PO, 15-dic-2026; `circle-price-rights` (derecho de precio solo en `ACTIVO`)]

#### Scenario: un círculo disuelto deja de salir
- GIVEN Alpha `ACTIVA` en «Norte»
- WHEN «Norte» está `ACTIVO`
- THEN Alpha lo ve en «Precios para socios»
- AND cuando «Norte» pasa a `SUSPENDIDO`, o a `DISUELTO` con Alpha aún `ACTIVA`, deja de verlo

