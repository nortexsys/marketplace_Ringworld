# trade-circles Specification

## Purpose
TBD - created by archiving change add-trade-circles. Update Purpose after archive.
## Requirements
### Requirement: circle-lifecycle
El sistema SHALL gestionar cada círculo con los estados `FORMANDOSE`, `ACTIVO`, `SUSPENDIDO` y `DISUELTO`. Un
círculo SHALL estar `ACTIVO` si y solo si tiene al menos dos empresas `ACTIVA` al día en su suscripción;
`SUSPENDIDO` cuando, habiendo estado activo, quedan menos de dos empresas al día; y `DISUELTO`, de forma
definitiva, cuando quedan menos de dos empresas `ACTIVA` o cuando no llega a formarse. Ningún cambio de estado
SHALL borrar filas de mensajería ni de pedidos.
[Origen: Portal, «Modelo de Círculos»; ADR-004 §8; `design.md` §2.1; §10 Q-6]

#### Scenario: el círculo se activa
- GIVEN un círculo `FORMANDOSE` creado por Alpha, con Beta propuesta
- WHEN Beta acepta y las dos tienen la suscripción del círculo al día
- THEN el círculo pasa a `ACTIVO`
- AND la base deja `key_version = 0` y `key_rotation_pending = true`

#### Scenario: el círculo se suspende por falta de empresas al día
- GIVEN un círculo `ACTIVO` con Alpha y Beta al día
- WHEN vence la suscripción de Beta
- THEN Beta queda suspendida en el círculo y el círculo pasa a `SUSPENDIDO`
- AND cuando Beta vuelve a estar al día, el círculo vuelve a `ACTIVO` sin cambiar de clave

#### Scenario: el círculo se disuelve
- GIVEN un círculo `ACTIVO` con Alpha y Beta
- WHEN Beta sale del círculo
- THEN el círculo pasa a `DISUELTO`, que es definitivo
- AND Alpha conserva sus hilos del círculo en solo lectura (ADR-004 Q-3)
- AND ninguna fila de hilos, elementos, claves envueltas ni pedidos se borra

#### Scenario: un círculo que no llega a formarse caduca
- GIVEN un círculo `FORMANDOSE` sin una segunda empresa que haya aceptado
- WHEN pasan 30 días desde su creación, o la creadora lo retira
- THEN el círculo pasa a `DISUELTO` y sus invitaciones dejan de valer

---

### Requirement: circle-formation
El sistema SHALL permitir que un ADMIN de una empresa aprobada cree un círculo proponiendo a una o más empresas, y
SHALL exigir que cada empresa propuesta lo acepte por medio de un ADMIN propio, con la lista completa de empresas
fundadoras a la vista. Aceptar la formación SHALL registrarse como el voto favorable de esa empresa a cada una de
las demás fundadoras.
[Origen: Portal, «El flujo de alta», pasos 1 y 3; ADR-005 D-3 y T-03; `design.md` §3]

#### Scenario: crear un círculo
- GIVEN un ADMIN de Alpha
- WHEN crea el círculo «Norte» proponiendo a Beta y Gamma
- THEN el círculo nace `FORMANDOSE`, Alpha `ACTIVA` y Beta y Gamma `PROPUESTA`
- AND Beta y Gamma no ven nada del círculo salvo la propuesta

#### Scenario: aceptar con las fundadoras a la vista
- GIVEN Beta propuesta en «Norte»
- WHEN un ADMIN de Beta abre la propuesta
- THEN ve el nombre del círculo y de todas las empresas fundadoras, con su estado
- AND al aceptar, queda registrado su voto favorable a cada una de ellas, con su persona y su hora

#### Scenario: un EDITOR no crea ni acepta
- GIVEN un EDITOR de Alpha o de Beta
- WHEN intenta crear un círculo o aceptar una propuesta, por la pantalla o llamando a la RPC
- THEN la base lo rechaza

---

### Requirement: circle-admission
El sistema SHALL admitir una empresa en un círculo `ACTIVO` solo por unanimidad: un ADMIN de una empresa `ACTIVA`
y al día la propone, cada empresa `ACTIVA` y al día en el momento de cerrar la votación emite un voto por medio de un
ADMIN, un solo `NO` la rechaza y el `SI` que completa la unanimidad la aprueba en la misma transacción. Una empresa
suspendida en el círculo por impago SHALL NOT proponer ni votar, y no cuenta para la unanimidad. Cada voto SHALL
guardar la empresa, la persona y la hora.
[Origen: Portal, «Modelo de Círculos» y paso 4; T-04, T-27; `design.md` §3; enmienda PO 6-dic-2026 (suspendida no vota)]

#### Scenario: admisión por unanimidad
- GIVEN «Norte» `ACTIVO` con Alpha, Beta y Gamma, y una admisión abierta de Delta propuesta por Alpha
- WHEN Alpha, Beta y Gamma votan `SI`
- THEN Delta pasa a `ACTIVA` con el último voto, en la misma transacción
- AND Delta no recibe la clave del círculo salvo por `circle-pricing/circle-key-pending`

#### Scenario: un no la rechaza
- GIVEN la misma admisión con dos votos `SI`
- WHEN Gamma vota `NO`
- THEN la admisión queda `RECHAZADA` y Delta no entra
- AND Delta no ve quién votó qué

#### Scenario: voto de quien no es ADMIN
- GIVEN un EDITOR de Beta
- WHEN emite un voto en la admisión de Delta llamando directamente a la RPC
- THEN la base lo rechaza y no cuenta como voto de Beta

#### Scenario: voto de una empresa ajena o repetido
- GIVEN un ADMIN de una empresa que no está `ACTIVA` en «Norte» (no miembro, `PROPUESTA` o `SALIDA`), o un ADMIN de
  Beta cuando Beta ya ha votado
- WHEN emite un voto
- THEN la base lo rechaza
- AND un voto ya emitido no se puede cambiar ni borrar

#### Scenario: una empresa suspendida no vota ni cuenta
- GIVEN «Norte» `ACTIVO` con Alpha y Beta al día y Gamma suspendida por impago, y una admisión abierta de Delta
- WHEN un ADMIN de Gamma intenta votar o proponer una admisión
- THEN la base lo rechaza
- AND con los `SI` de Alpha y Beta Delta queda admitida, sin esperar a Gamma
- AND si Gamma paga con la votación aún abierta, su voto vuelve a hacer falta

#### Scenario: registro del voto
- GIVEN una admisión cerrada
- WHEN un ADMIN de una empresa miembro consulta la votación
- THEN ve, por empresa, el voto, la persona que lo emitió y la hora
- AND esas filas no se pueden modificar por ninguna vía de la API

---

### Requirement: circle-exit
El sistema SHALL permitir que un ADMIN saque a su empresa de un círculo en cualquier momento, y que las demás
empresas `ACTIVA` y al día expulsen a una por unanimidad (una suspendida por impago no propone ni vota ni cuenta). Salir o ser expulsada SHALL dejar a la empresa en `SALIDA`, sin
derecho de lectura sobre los hilos del círculo, y SHALL disparar la rotación de la clave y el borrado de sus precios
en ese círculo. Una empresa readmitida SHALL recuperar sus hilos.
[Origen: Portal, decisión 5 del 23-nov; ADR-004 D-3, D-5, Q-1; ADR-005 D-6; `design.md` §10 Q-3]

#### Scenario: salir del círculo
- GIVEN Beta `ACTIVA` en «Norte»
- WHEN un ADMIN de Beta confirma la salida
- THEN la pantalla le ha advertido antes de que pierde las conversaciones del círculo y de que lo ya descifrado no se
  recupera
- AND Beta queda en `SALIDA`, el círculo marca la rotación pendiente y los precios de Beta en el círculo se borran

#### Scenario: expulsión por unanimidad de las demás
- GIVEN «Norte» con Alpha, Beta y Gamma `ACTIVA`
- WHEN Alpha propone expulsar a Gamma y Alpha y Beta votan `SI`
- THEN Gamma queda en `SALIDA` con el mismo efecto que una salida
- AND el voto de Gamma no cuenta ni se le pide
- AND si Beta está suspendida por impago, basta el `SI` de Alpha y Beta no puede votar

#### Scenario: readmisión
- GIVEN Beta en `SALIDA` de «Norte»
- WHEN vuelve a ser admitida por unanimidad
- THEN vuelve a leer los hilos que tenía en el círculo (ADR-004 Q-1)
- AND no recibe ninguna versión de la clave del tiempo en que estuvo fuera (ADR-005 I-K10)

---

### Requirement: third-party-invitation
El sistema SHALL permitir que un ADMIN de una empresa de un círculo invite a una empresa que no está registrada,
con un enlace de un solo uso, caducidad de 7 días y el círculo de origen. La solicitud SHALL pasar por la
aprobación del operador de plataforma como cualquier alta y, aprobada, la empresa SHALL quedar propuesta en el
círculo de origen y sujeta a la formación o a la votación de admisión.
[Origen: Portal, «Invitación a un tercero» y paso 2; VERIFICACION 1.4 (`0028`, `0040`, `0041`); `design.md` §3.4]

#### Scenario: alta de un tercero invitado
- GIVEN un ADMIN de Alpha en «Norte» `ACTIVO`
- WHEN invita a Épsilon, que se registra con el enlace y el operador aprueba la solicitud
- THEN Épsilon queda `PROPUESTA` en «Norte» con una admisión abierta propuesta por Alpha, en la que Alpha ya
  cuenta como `SI`
- AND Épsilon no entra en el círculo hasta que voten `SI` las demás empresas `ACTIVA`

#### Scenario: la invitada no distribuidora nace sin mercado
- GIVEN Épsilon declara en el registro que no es distribuidora
- WHEN el operador aprueba la solicitud
- THEN Épsilon queda con tipo `OTRA` y sin permiso de mercado

#### Scenario: el enlace es de un solo uso
- GIVEN un enlace de invitación ya usado, caducado o de un círculo `DISUELTO`
- WHEN alguien intenta registrarse con él
- THEN el alta se rechaza sin decir a qué círculo pertenecía

---

### Requirement: circle-subscription
El sistema SHALL llevar una suscripción por empresa y círculo, separada de la cuenta de facturación del mercado. Al
vencer, la empresa SHALL quedar suspendida solo en ese círculo: lee sus hilos, no escribe en ellos y no ve precios,
y la clave no rota. El operador SHALL confirmar los pagos a mano y cada confirmación SHALL quedar registrada.
[Origen: Portal, decisión 3 del 23-nov; ADR-004 D-3; ADR-005 D-5, Q-3; VERIFICACION 1.4, consecuencia 1;
`design.md` §10 Q-5]

#### Scenario: impago en un círculo
- GIVEN Gamma `ACTIVA` en «Norte» y «Sur», al día solo en «Sur»
- WHEN vence su suscripción de «Norte»
- THEN Gamma queda suspendida en «Norte»: lee sus hilos, no escribe y no ve precios
- AND en «Sur» y en el mercado sigue exactamente igual
- AND la clave de «Norte» no rota

#### Scenario: el pago reactiva
- GIVEN Gamma suspendida en «Norte»
- WHEN el operador confirma su pago del círculo
- THEN Gamma vuelve a escribir y a ver precios en «Norte»
- AND la confirmación queda registrada con el operador y la hora

#### Scenario: la suspensión global del mercado no cambia
- GIVEN una empresa suspendida en el mercado (`organizations.status = 'SUSPENDED'`, `0069`)
- THEN no lee ni escribe nada por la API, tampoco en sus círculos, como hoy
- AND la suscripción de un círculo no la reactiva

---

### Requirement: market-access
El sistema SHALL distinguir el tipo de empresa (`DISTRIBUIDOR` u `OTRA`) y SHALL dar permiso de mercado a las
distribuidoras y, a las demás, solo si lo concede el operador. Una empresa sin permiso de mercado SHALL no aparecer
en el Directorio, la búsqueda, VERA, favoritos ni watchers de quien no es su socio, SHALL no ver el mercado y SHALL no
abrir ni escribir en hilos de mercado. Las empresas existentes antes de este change SHALL quedar distribuidoras con
permiso de mercado.
[Origen: Portal, decisión 4 del 23-nov; ADR-003 §13.1; ADR-004 D-6; T-24; `design.md` §4, §10 Q-1]

#### Scenario: las empresas heredadas no notan nada
- GIVEN las empresas y los hilos que existían antes de la migración
- THEN todas son `DISTRIBUIDOR` con permiso de mercado
- AND la suite e2e y el banco SQL heredados siguen en verde sin cambios (ADR-004 I-C6)

#### Scenario: sin permiso no se abre un hilo de mercado
- GIVEN Épsilon sin permiso de mercado
- WHEN intenta abrir un hilo, una consulta o una oferta de mercado con cualquier empresa, por la pantalla o por
  cualquiera de las RPC de escritura
- THEN la base lo rechaza
- AND en sus hilos de círculo escribe con normalidad

#### Scenario: sin permiso, fuera del mercado en los dos sentidos
- GIVEN Épsilon sin permiso de mercado, socia de Alpha en «Norte»
- WHEN Beta, que no es su socia, busca una referencia que Épsilon tiene en stock o abre el Directorio
- THEN Épsilon no aparece
- AND cuando Épsilon busca o abre el Directorio, solo ve a sus socias

#### Scenario: el operador concede el permiso
- GIVEN Épsilon sin permiso de mercado
- WHEN el operador se lo concede
- THEN Épsilon entra en el mercado en los dos sentidos
- AND el cambio queda registrado con el operador y la hora, y ninguna persona de una empresa puede hacerlo

---

### Requirement: partner-visibility
El sistema SHALL calcular las socias de una empresa como las empresas con las que comparte al menos un círculo
`ACTIVO` en el que las dos están `ACTIVA` y al día, con una sola función evaluada una vez por consulta, y SHALL
usarla junto con el mercado visible en la visibilidad del inventario, el Directorio, las claves públicas, favoritos
y watchers. La lista de exclusión de INV-07 SHALL aplicarse solo en el mercado.
[Origen: Portal, «Qué falta», puntos 1, 2, 4 y 5; VERIFICACION 1.4 (`0064`, `0069`); A-5; T-36;
`design.md` §5, §10 Q-2]

#### Scenario: una socia ve mi inventario
- GIVEN Alpha y Beta `ACTIVA` y al día en «Norte»
- WHEN Beta busca una referencia que Alpha tiene publicada
- THEN la encuentra, por la búsqueda, por el catálogo y por VERA

#### Scenario: suspendida, deja de ser socia
- GIVEN Beta suspendida en «Norte», su único círculo con Alpha
- WHEN Beta busca líneas «solo socios» de Alpha
- THEN no las encuentra
- AND sigue viendo las líneas de mercado de Alpha si las dos tienen permiso de mercado

#### Scenario: INV-07 no separa a dos socias
- GIVEN Alpha con Beta en su lista de exclusión de INV-07 y las dos socias en «Norte»
- WHEN Beta busca líneas de Alpha
- THEN las encuentra
- AND si dejan de ser socias, la exclusión vuelve a aplicarse

#### Scenario: claves públicas solo de quien puedo contactar
- GIVEN Épsilon sin permiso de mercado, sin círculo ni hilo con Beta
- WHEN un miembro de Beta pide las claves públicas de Épsilon (`org_public_keys`, `thread_public_keys`)
- THEN no obtiene ninguna fila
- AND la función sigue devolviendo las de una empresa del mercado de Beta, de una socia o de la contraparte de un
  hilo que Beta puede escribir

#### Scenario: el Directorio lista lo que se puede ver
- GIVEN un miembro de Alpha
- WHEN abre el Directorio
- THEN ve su empresa, las empresas de su mercado visible, sus socias y las contrapartes de hilos que puede leer
- AND no ve ninguna otra

---

### Requirement: partners-only-lines
El sistema SHALL permitir marcar una línea de inventario como «solo socios». Una línea así SHALL no verse en el
mercado (ni en la búsqueda, ni en el catálogo, ni en VERA para quien no es socio) y SHALL verse para las socias de la
empresa dueña en todos sus círculos. El control SHALL estar en la base, no solo en la pantalla.
[Origen: ADR-003 §13.3, «Stock solo para socios»; `design.md` §5, §10 Q-4]

#### Scenario: la línea no sale en el mercado
- GIVEN una línea de Alpha marcada «solo socios»
- WHEN Beta, sin círculo con Alpha, la busca por la pantalla, por VERA o por un SELECT directo
- THEN no obtiene la línea

#### Scenario: la línea sí sale para las socias
- GIVEN la misma línea y Gamma socia de Alpha
- WHEN Gamma la busca
- THEN la encuentra, con su precio de círculo si lo tiene (`circle-pricing`)

---

### Requirement: circle-thread-scope
El sistema SHALL dar a cada hilo un ámbito, mercado o un círculo, fijado al crearlo y que no cambia nunca, y SHALL
permitir que una pareja de empresas tenga un hilo de mercado y uno por cada círculo que comparta. Una consulta sobre
una línea «solo socios» SHALL ir a un hilo de un círculo que la pareja comparta, elegido por el usuario si hay
varios.
[Origen: ADR-004 D-1, D-2, D-6, D-9; T-18]

#### Scenario: un hilo por pareja y ámbito
- GIVEN Alpha y Beta con un hilo de mercado, y socias en «Norte» y «Sur»
- WHEN un miembro de Alpha escribe a Beta desde «Norte»
- THEN el mensaje va a un hilo de «Norte», distinto del de mercado y del de «Sur»
- AND la lista de hilos muestra el ámbito de cada uno y la pantalla del hilo de Beta ofrece un selector de ámbito

#### Scenario: el ámbito no cambia
- GIVEN un hilo de «Norte»
- WHEN cualquier miembro, ADMIN incluido, intenta cambiar su `circle_id`, `org_low_id` u `org_high_id` por UPDATE
  directo o por RPC
- THEN la base lo rechaza (ADR-004 I-C3)

#### Scenario: consulta sobre una línea solo para socios
- GIVEN una línea «solo socios» de Alpha y Beta socia en «Norte» y «Sur»
- WHEN un miembro de Beta la consulta
- THEN la pantalla le pide elegir entre «Norte» y «Sur» y la consulta va al hilo elegido
- AND la base rechaza una consulta sobre esa línea en un hilo de mercado

---

### Requirement: circle-thread-access
El sistema SHALL decidir la lectura y la escritura de un hilo de círculo según la situación de las dos empresas en
el círculo y el estado de este (ADR-004 D-3), en un único embudo evaluado una vez por consulta, y SHALL aplicarlo a
todos los miembros, ADMIN incluido, y a toda vía de acceso: SELECT, RPC, vista, claves envueltas y Realtime. Salir de
un círculo SHALL no borrar ni modificar ninguna fila.
[Origen: ADR-004 D-3, D-4, D-5, Q-2; I-C1, I-C2, I-C5; T-29, T-39]

#### Scenario: quién escribe
- GIVEN un hilo de «Norte» entre Alpha y Beta
- WHEN un miembro de Alpha envía un mensaje, una consulta o una oferta
- THEN la base lo acepta solo si Alpha y Beta están `ACTIVA`, al día, y «Norte» está `ACTIVO`
- AND en cualquier otro caso de ADR-004 D-3 lo rechaza, por inserción directa y por cada RPC (I-C2)

#### Scenario: el ex-socio no lee nada
- GIVEN Beta en `SALIDA` de «Norte»
- WHEN cualquier miembro de Beta, ADMIN incluido, pide hilos, elementos o claves envueltas de «Norte» por SELECT,
  RPC o vista
- THEN no obtiene ninguna fila (I-C1)

#### Scenario: Realtime tampoco
- GIVEN un miembro de Beta suscrito a cambios de `threads` y `thread_items` antes de salir de «Norte»
- WHEN, después de la salida, Alpha escribe en el hilo de «Norte»
- THEN Beta no recibe el cambio

#### Scenario: la que se queda conserva el hilo en solo lectura
- GIVEN Beta sale de «Norte» y Alpha se queda
- WHEN un miembro de Alpha abre el hilo de «Norte» con Beta
- THEN lo lee entero con el aviso «Cerrado por salida del círculo» y sin campo de escribir
- AND las consultas y ofertas pendientes se muestran sin cambiar de estado

#### Scenario: salir no toca las filas
- GIVEN los hilos, elementos y claves envueltas de «Norte»
- WHEN Beta sale
- THEN el recuento y el hash de esas filas son idénticos antes y después (I-C5)

---

### Requirement: partners-screen
El sistema SHALL ofrecer una pantalla Socios con los círculos de la empresa, su estado, las empresas de cada uno con
su estado y su situación de pago, las propuestas y votaciones abiertas, y las acciones de crear, invitar, proponer,
votar, aceptar, salir y expulsar, disponibles solo para ADMIN. Los textos visibles SHALL decir «Bearingworld.io»
mientras el PO no decida la marca.
[Origen: Portal, paso 4 de «Pasos propuestos»; ADR-004 D-9; `CLAUDE.md` §1.2]

#### Scenario: lo que ve cualquier miembro
- GIVEN un EDITOR de Alpha
- WHEN abre Socios
- THEN ve los círculos de Alpha, su estado, las empresas de cada uno y si Alpha está al día en cada círculo
- AND no ve botones de crear, invitar, proponer, votar, aceptar, salir ni expulsar

#### Scenario: lo que hace un ADMIN
- GIVEN un ADMIN de Alpha
- WHEN abre Socios
- THEN puede crear un círculo, invitar a un tercero, proponer una admisión o una expulsión, votar, aceptar y salir
- AND cada votación abierta muestra qué empresas han votado, sin el sentido del voto hasta que se cierra

#### Scenario: avisos de clave
- GIVEN una persona nueva de Beta que acaba de recibir la clave de «Norte»
- WHEN un ADMIN de Beta abre Socios
- THEN ve el aviso «<persona> recibe la clave del círculo Norte» (ADR-005 D-3)

---

### Requirement: vera-circles
El sistema SHALL dar a VERA los mismos límites que al usuario sobre círculos, porque lee con su sesión, y SHALL
añadir a sus herramientas de hilos el nombre del círculo de cada hilo. VERA SHALL no recibir nunca precios de
círculo, claves ni cifrados, y SHALL poder llevar al usuario a la pantalla Socios.
[Origen: ADR-004 D-8; ADR-005 D-11; ADR-003 D-6; `CLAUDE.md` §4 y §7; T-45]

#### Scenario: el ámbito en los metadatos
- GIVEN un miembro de Alpha con hilos de mercado y de «Norte»
- WHEN pide a VERA sus hilos abiertos
- THEN la respuesta dice el ámbito de cada hilo, sacado del retorno de `listar_mis_hilos`
- AND no incluye hilos de círculos de los que Alpha salió

#### Scenario: VERA no ve precios de círculo
- GIVEN un miembro de Beta socia de Alpha en «Norte»
- WHEN pide a VERA el precio de una línea de Alpha en «Norte»
- THEN VERA responde que no tiene ese dato
- AND ningún retorno de herramienta enviado a la función `vera` contiene `price_ciphertext`, `wrapped_key` ni un
  importe

#### Scenario: navegar a Socios
- GIVEN un miembro que pide a VERA ir a sus círculos
- THEN `navegar` abre la pantalla Socios

---

### Requirement: security-definer-hygiene
El sistema SHALL fijar `search_path` en toda función `SECURITY DEFINER` y SHALL comprobarlo contra el catálogo en
el banco SQL desde la primera migración de este change. Ninguna tabla ni función nueva SHALL ser legible o
ejecutable por `anon`.
[Origen: MODELO-AMENAZAS-1.5 §6, T-21; T-22; `0022`, `0071`]

#### Scenario: aserto de search_path
- GIVEN el catálogo después de aplicar las migraciones
- WHEN corre `01_schema_smoke.sql`
- THEN falla si alguna función con `prosecdef` de los esquemas `app` o `public` no tiene `search_path` en
  `proconfig`
- AND el aserto existe y está en verde antes de que se cree ninguna función de círculos

#### Scenario: privilegios de lo nuevo
- GIVEN las tablas, vistas y funciones nuevas de este change
- WHEN corre `06_privilegios_asserts.sql`
- THEN ninguna es legible ni ejecutable por `anon`
- AND ninguna tabla de círculos, votos, suscripciones, claves o precios admite INSERT, UPDATE ni DELETE directo de
  `authenticated`: se escribe solo por RPC

---

### Requirement: circle-inventory-scope
El sistema SHALL permitir al ADMIN de una empresa elegir, para cada círculo en el que está, si ese círculo ve todo
su inventario (`TODO`, por defecto) o solo las líneas cuya referencia y marca tienen precio en la tarifa de ese
círculo (`TARIFA`), pendientes incluidas; y SHALL permitirle ocultar todo su inventario al mercado. La misma línea
SHALL poder verse en un círculo y no en otro. El control SHALL estar en la base, no solo en la pantalla.
[Origen: PO, 2-dic-2026, Q-7; ADR-005 §14 E-5; `design.md` §5, §7]

#### Scenario: por defecto el círculo lo ve todo
- GIVEN Alpha en «Norte» sin cambiar el ajuste, y Beta socia en «Norte»
- WHEN Beta busca una línea de Alpha sin precio en «Norte»
- THEN la encuentra, sin precio

#### Scenario: en modo tarifa solo ve lo que tiene precio
- GIVEN Alpha con «Sur» en `TARIFA` y 6205-2RS SKF en la tarifa de «Sur», y Delta socia de Alpha solo en «Sur»
- WHEN Delta busca líneas de Alpha por la pantalla, por VERA o por un SELECT directo
- THEN encuentra 6205-2RS SKF y ninguna línea de Alpha que no esté en la tarifa de «Sur»

#### Scenario: la misma línea, dos audiencias de círculo
- GIVEN Alpha con «Norte» en `TODO` y «Sur» en `TARIFA`, y una línea sin precio en «Sur»
- WHEN la buscan Beta, socia solo en «Norte», y Delta, socia solo en «Sur»
- THEN Beta la encuentra y Delta no

#### Scenario: el mercado no ve mi inventario
- GIVEN Alpha con «el mercado no ve mi inventario» activado
- WHEN Épsilon, del mercado y sin círculo con Alpha, busca sus líneas
- THEN no encuentra ninguna
- AND las socias de Alpha las siguen viendo según el ajuste de cada círculo

#### Scenario: solo el ADMIN lo cambia
- GIVEN un miembro de Alpha que no es ADMIN, o un miembro de Beta
- WHEN intenta cambiar el ajuste de Alpha en un círculo o el del mercado, por RPC o directamente
- THEN la base lo rechaza

### Requirement: circle-notifications
El sistema SHALL avisar a los ADMIN de las empresas de un círculo de estos hechos: una empresa propuesta rechaza
entrar; una empresa vota en una admisión o una expulsión; una votación se cierra; una admisión se aprueba; el círculo
queda constituido parcial o totalmente; el círculo se disuelve. Cada hecho SHALL quedar guardado en la base en el
momento en que ocurre, en la misma transacción que lo produce, y no se SHALL poder modificar. El aviso SHALL verse en
la pantalla Socios. Mientras la plataforma no tenga proveedor de correo, ningún texto SHALL decir que se ha enviado
un correo; cuando lo tenga, cada aviso SHALL enviarse además por correo a esos mismos ADMIN. Ningún aviso SHALL
llevar el sentido de un voto de una votación abierta, un precio, una cantidad ni material de clave.
[Origen: PO, 5-dic-2026 (`DECISIONES-V1.md`, cinco filas); `partners-screen`; F-223; F-293; `design.md` §11]

#### Scenario: una empresa rechaza entrar
- GIVEN «Norte» con Alpha y Beta `ACTIVA` y JULSA propuesta como fundadora
- WHEN un ADMIN de JULSA rechaza la formación
- THEN los ADMIN de Alpha y Beta ven en Socios el aviso de que JULSA ha rechazado entrar en «Norte»
- AND el hecho queda guardado aunque la fila de JULSA en el círculo se borre

#### Scenario: un voto se avisa sin su sentido
- GIVEN una admisión abierta de Delta en «Norte», con Alpha, Beta y Gamma `ACTIVA`
- WHEN Beta vota
- THEN los ADMIN de Alpha, Beta y Gamma ven el aviso «Beta ha votado» en la admisión de Delta
- AND ni el aviso ni lo guardado para él dicen si Beta votó `SI` o `NO` mientras la votación siga abierta

#### Scenario: el resultado se avisa al cerrar
- GIVEN la misma admisión
- WHEN se cierra, aprobada o rechazada, o se cierra una expulsión
- THEN los ADMIN de las empresas activas del círculo ven el resultado de la votación
- AND el aviso de una votación rechazada no dice qué empresa votó `NO`

#### Scenario: admisión aprobada
- GIVEN la admisión de Delta en «Norte»
- WHEN el último `SI` la aprueba
- THEN los ADMIN de las empresas del círculo y los de Delta ven el aviso de que Delta entra en «Norte»
- AND el aviso no promete ver los precios: eso llega con la clave del círculo (`circle-pricing/circle-key-pending`)

#### Scenario: constitución parcial y total
- GIVEN «Norte» `FORMANDOSE` con Alpha y Beta `ACTIVA` y Gamma propuesta como fundadora
- WHEN el círculo pasa a `ACTIVO` con Gamma aún propuesta
- THEN los ADMIN de Alpha, Beta y Gamma ven el aviso de que «Norte» queda constituido parcialmente
- AND cuando la última fundadora propuesta acepta, ven el aviso de que «Norte» queda constituido del todo

#### Scenario: disolución
- GIVEN «Norte» con empresas `ACTIVA` y alguna fundadora aún propuesta
- WHEN el círculo pasa a `DISUELTO`, por salida, expulsión o caducidad
- THEN los ADMIN de las empresas que estaban en el círculo, también las propuestas, ven el aviso de la disolución

#### Scenario: quién ve los avisos
- GIVEN un aviso de «Norte»
- WHEN lo intenta leer un EDITOR de una empresa del círculo, o un ADMIN de una empresa que nunca estuvo en él
- THEN la base no se lo devuelve
- AND sin proveedor de correo no se envía nada ni ningún texto dice que se ha enviado

### Requirement: partners-notices-placement
En la pantalla Socios, la sección «Avisos de tus círculos» SHALL ir la última, después de «Tus círculos», para que
los datos de cada círculo se vean sin bajar por el historial de avisos.
[Origen: PO, 15-dic-2026, recorrido de la fase 4; `partners-screen`; `circle-notifications`]

#### Scenario: los avisos van al final
- GIVEN un ADMIN de Alpha con un círculo y avisos de los últimos 30 días
- WHEN abre Socios
- THEN ve antes «Tus círculos», con el estado, las empresas y los botones de cada círculo, y después «Avisos de tus
  círculos»

