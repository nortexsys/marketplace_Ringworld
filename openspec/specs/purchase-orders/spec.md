# purchase-orders Specification

## Purpose
TBD - created by archiving change add-purchase-orders. Update Purpose after archive.
## Requirements
### Requirement: order-object
El sistema SHALL registrar cada pedido como un único objeto con dos vistas: Compra para la empresa cliente y Venta
para la empresa proveedora. Referencia, marca, cantidad, estado, origen, ámbito, fechas y los tres números SHALL ir
en claro; precio, divisa, transporte, plazo y notas SHALL ir solo en el contenido cifrado del pedido, que el
servidor no puede abrir.
[Origen: ADR-003 D-9, «Un objeto, dos vistas» y «Campos»; P-1; ADR-002 D-3]

#### Scenario: compra y venta son el mismo pedido
- GIVEN un pedido de Alpha (cliente) a Beta (proveedor)
- WHEN un miembro de Alpha y uno de Beta abren Pedidos
- THEN Alpha lo ve en Soy cliente y Beta en Soy proveedor
- AND en la base hay una sola fila de pedido, no una por empresa

#### Scenario: qué va en claro
- GIVEN un pedido cualquiera
- WHEN se leen sus columnas en claro con permisos de servicio
- THEN aparecen referencia, marca, cantidad, estado, origen, ámbito, fechas y números
- AND ninguna columna en claro contiene precio, divisa, transporte, plazo ni notas

---

### Requirement: order-from-offer
El sistema SHALL crear un pedido `En curso` en la misma transacción en que una oferta pasa a Aceptada. Si la
negociación nace de una consulta, la cliente SHALL ser la empresa que envió la consulta; si nace de una oferta directa,
la proveedora SHALL ser la empresa que hizo la primera oferta. Ni quién acepta ni el número de contraofertas SHALL
cambiar esos papeles. La base SHALL copiar de la oferta aceptada, sin que nadie los teclee, la referencia, la marca y
la cantidad, y SHALL copiar byte a byte su contenido cifrado y sus claves envueltas. Ningún pedido de este origen SHALL
existir sin una oferta aceptada que coincida.
[Origen: ADR-003 D-9, «Origen»; I-4; I-6 enmendado en §13.1; `F-310`, PO 16-dic-2026]

#### Scenario: aceptar una oferta crea el pedido
- GIVEN una oferta Pendiente de `6205-2RS · SKF`, 40 unidades, de Beta a Alpha
- WHEN un miembro de Alpha la acepta
- THEN la oferta pasa a Aceptada
- AND en la misma transacción nace un pedido `En curso`, cliente Alpha y proveedora Beta, enlazado a la oferta
- AND el pedido lleva `6205-2RS`, `SKF` y 40 tal como estaban en la oferta
- AND su contenido cifrado y sus claves envueltas son copia exacta de los de la oferta

#### Scenario: aceptar dos veces no crea dos pedidos
- GIVEN una oferta ya aceptada con su pedido
- WHEN la misma aceptación llega N veces (reintento, doble clic, dos pestañas)
- THEN hay un solo pedido para esa oferta (ADR-003 I-4)

#### Scenario: ningún pedido sin oferta aceptada que coincida
- GIVEN un miembro autenticado
- WHEN intenta crear un pedido de este origen sin oferta, con una oferta Pendiente, Rechazada o Superada, o con
  referencia, marca o cantidad distintas de las de la oferta
- THEN la base lo rechaza (ADR-003 I-6)
- AND no tiene privilegio para insertar en la tabla de pedidos

#### Scenario: el pedido hereda el ámbito del hilo
- GIVEN una oferta aceptada en el hilo de un círculo C
- THEN el pedido lleva el círculo C como ámbito
- AND un pedido nacido en un hilo de mercado no lleva círculo

#### Scenario: los acuerdos anteriores no generan pedido
- GIVEN ofertas aceptadas antes de este cambio
- THEN no tienen pedido, y su acuerdo se puede revertir como antes (`design.md` §10, Q-7)

#### Scenario: la proveedora acepta la contraoferta de la cliente
- GIVEN una consulta de Alpha a Beta, una oferta de Beta que la responde y una contraoferta de Alpha
- WHEN un miembro de Beta acepta la contraoferta
- THEN el pedido nace con cliente Alpha y proveedora Beta
- AND ocurre lo mismo con cualquier número de rondas, acepte quien acepte

#### Scenario: oferta directa contraofertada
- GIVEN una oferta directa de Beta a Alpha, sin consulta, y una o más contraofertas
- WHEN se acepta la última, sea de quien sea
- THEN el pedido nace con proveedora Beta y cliente Alpha

### Requirement: direct-order
El sistema SHALL permitir a un miembro con escritura en un círculo `ACTIVO` pedir una línea publicada de una socia
del círculo al precio que esta cargó para ese círculo, sin consulta ni oferta. La base SHALL crear el pedido solo si
la copia de la fila de precio que presenta el cliente es idéntica byte a byte a la fila vigente, la versión de
clave es la vigente, no hay rotación pendiente y las dos empresas tienen derecho de precio en el círculo. El pedido
SHALL guardar esa copia y su propio precio cifrado con su propia clave, y no SHALL cambiar si el inventario cambia
después.
[Origen: Portal, 23-nov; ADR-003 §13.1; ADR-005 D-9, §14 E-6 y E-7, I-K6, I-K11; MODELO-AMENAZAS-1.5 T-11, T-35]

#### Scenario: pedido directo
- GIVEN Alpha y Beta, empresas `ACTIVA` y al día en el círculo C `ACTIVO`, y una línea publicada de Beta con
  precio vigente en C
- WHEN un miembro de Alpha con escritura en C la pide, 25 unidades
- THEN nace un pedido `En curso`, origen directo, ámbito C, cliente Alpha y proveedora Beta
- AND guarda la copia exacta de la fila de precio (`price_ciphertext`, `price_iv`, `key_version`, `updated_at`)
- AND guarda su propio precio cifrado con una clave de contenido propia, no con la clave del círculo

#### Scenario: una fila de precio manipulada se rechaza
- GIVEN un cliente manipulado que presenta un precio cifrado inventado, o una fila que no es la vigente
- WHEN pide la línea
- THEN la base lo rechaza porque los bytes no coinciden con la fila vigente (T-11)
- AND no nace ningún pedido

#### Scenario: sin precio no hay pedido directo
- GIVEN una línea de Beta sin fila de precio en C, o con el precio pendiente de reparto
- WHEN un miembro de Alpha intenta pedirla, saltándose la pantalla
- THEN la base lo rechaza (ADR-005 I-K6; escenario de abuso del PLAN 2.3)
- AND la pantalla no ofrece el botón de pedir en esa línea

#### Scenario: con la rotación pendiente no hay pedido directo
- GIVEN el círculo C con `key_rotation_pending = true`, o una copia de fila con una versión de clave anterior
- WHEN un miembro de Alpha pide una línea en C
- THEN la base lo rechaza (ADR-005 I-K11)

#### Scenario: sin derecho de precio no hay pedido directo
- GIVEN Alpha suspendida en C, o C `SUSPENDIDO` o `DISUELTO`, o Alpha fuera de C, o un miembro de Alpha de solo
  lectura, o una línea de la propia Alpha
- WHEN se intenta el pedido directo
- THEN la base lo rechaza con el mismo error que para una línea sin precio (T-35)

#### Scenario: un reintento no duplica el pedido directo
- GIVEN un pedido directo enviado con su identificador de petición
- WHEN el mismo envío llega otra vez con el mismo identificador
- THEN hay un solo pedido (ADR-003 I-4)

#### Scenario: el pedido no cambia con el inventario
- GIVEN un pedido directo ya creado
- WHEN Beta cambia después el precio de la línea en C, o el círculo rota su clave, o Beta borra la línea
- THEN el pedido conserva su copia de la fila y su precio
- AND sigue mostrándose igual a las dos partes

#### Scenario: socia en dos círculos pide en uno, al precio de ese
- GIVEN Alpha socia de Beta en «Norte» y en «Sur», y una línea de Beta a 4,85 EUR en «Norte» y a 4,61 EUR en «Sur»
- WHEN un miembro de Alpha la pide en «Norte»
- THEN el pedido nace con ámbito «Norte» y la copia de la fila de tarifa de «Norte»
- AND la base rechaza la petición si presenta la fila de «Sur» con el círculo «Norte»

---

### Requirement: direct-order-entry
El sistema SHALL ofrecer «Pedir» solo en las líneas de una socia con precio vigente en un círculo que el miembro
comparte con ella y en el que tiene escritura. Si comparten varios círculos con precio, el miembro SHALL elegir el
círculo antes de pedir. Pedir más de lo que la línea declara en stock SHALL avisar sin bloquear.
[Origen: ADR-005 §13.3 («sin fila, sin precio»); `design.md` §4; §10 Q-5]

#### Scenario: el botón solo donde se puede pedir
- GIVEN un miembro de Alpha viendo líneas de Beta, unas con precio vigente en C y otras sin él
- THEN solo las que tienen precio vigente en C muestran «Pedir»
- AND una línea de mercado de una empresa que no es socia no lo muestra nunca

#### Scenario: varios círculos, el miembro elige
- GIVEN Alpha y Beta comparten los círculos C y D, y la línea tiene precio en los dos
- WHEN el miembro pulsa «Pedir»
- THEN elige C o D, ve el precio de ese círculo y el pedido lleva el círculo elegido

#### Scenario: pedir por encima del stock
- GIVEN una línea con 10 unidades en stock
- WHEN el miembro pide 25
- THEN la pantalla avisa de que supera el stock declarado y deja confirmar (§10 Q-5)

---

### Requirement: direct-order-supplier-check
El navegador del proveedor SHALL comprobar cada pedido directo descifrando la copia de la fila que guarda el pedido
y comparándola con el precio del pedido, y SHALL comprobar su frescura contra el último `updated_at` que ese
navegador escribió para esa línea y círculo. Un pedido que no pase SHALL salir marcado al proveedor; un pedido
honrado no SHALL marcarse por un cambio de precio o una rotación posteriores.
[Origen: ADR-005 D-9, I-K8; MODELO-AMENAZAS-1.5 T-11, T-13, A-2]

#### Scenario: el precio del pedido no coincide con la copia
- GIVEN un pedido directo cuyo precio cifrado no coincide con el de la copia de la fila que guarda
- WHEN un miembro de Beta lo abre
- THEN el pedido sale marcado «El precio no coincide con tu inventario» (I-K8)

#### Scenario: un pedido honrado no se marca
- GIVEN un pedido directo honrado
- WHEN Beta cambia después el precio de la línea, o el círculo rota su clave
- THEN el pedido no sale marcado

#### Scenario: el servidor sirve una fila anterior
- GIVEN Beta escribió en C el precio de una línea a las 10:00 y antes a las 9:00, y su navegador recuerda las 10:00
- WHEN el servidor hace que un pedido de las 11:00 copie la fila de las 9:00, de la misma versión
- THEN el pedido sale marcado al proveedor «El pedido usa un precio anterior al vigente» (T-13)

#### Scenario: sin registro local no hay comprobación de frescura
- GIVEN un miembro de Beta en un dispositivo sin registro de los precios que escribió
- WHEN abre un pedido directo
- THEN la ficha dice que la frescura del precio no se pudo comprobar en este dispositivo
- AND la comprobación de coincidencia se hace igual

---

### Requirement: order-numbers
El sistema SHALL permitir que el cliente ponga y cambie su Nº de pedido y que el proveedor ponga y cambie el Envío
número y, al marcar Devuelto, el número de devolución. Los tres SHALL ir en claro y verse por las dos partes. Cada
parte SHALL poder escribir solo el suyo.
[Origen: ADR-003 D-9, «Campos»; P-1; P-2b]

#### Scenario: el cliente pone su número
- GIVEN un pedido `En curso` de Alpha a Beta
- WHEN un miembro de Alpha pone `PO-2026-0412` como Nº de pedido
- THEN Beta lo ve en su Venta
- AND queda un evento con quién lo puso y cuándo

#### Scenario: el proveedor pone el envío
- GIVEN el mismo pedido
- WHEN un miembro de Beta pone `ALB-88231` como Envío número
- THEN Alpha lo ve en su Compra

#### Scenario: nadie escribe el número de la otra parte
- GIVEN el mismo pedido
- WHEN un miembro de Beta intenta cambiar el Nº de pedido de Alpha, o uno de Alpha el Envío número o el número de
  devolución, saltándose la pantalla
- THEN la base lo rechaza

---

### Requirement: order-states
El sistema SHALL gestionar cada pedido con los estados `En curso`, `Entregado`, `Cancelado` y `Devuelto`, y ninguno
más, y SHALL aplicar en la base, no solo en el cliente, estas transiciones: `En curso` al crearse; `Entregado`
desde `En curso`, solo por el proveedor y con Envío número; `Cancelado` desde `En curso`, por cualquiera de las dos
partes sin conformidad de la otra; `Devuelto` desde `Entregado`, solo por el proveedor, con número de devolución y
adjunto de devolución. `Entregado`, `Cancelado` y `Devuelto` no SHALL cambiar salvo `Entregado` a `Devuelto`.
[Origen: ADR-003 D-9, «Estados»; P-2, P-2b, P-2c; PLAN 3.4; MODELO-AMENAZAS-1.5 T-20; §10 Q-2]

#### Scenario: el proveedor marca la entrega
- GIVEN un pedido `En curso` con Envío número
- WHEN un miembro de Beta, la proveedora, lo marca como Entregado
- THEN el pedido pasa a `Entregado`
- AND sin Envío número la base lo rechaza (§10 Q-2)

#### Scenario: cualquiera de las dos cancela
- GIVEN un pedido `En curso`
- WHEN un miembro de Alpha, o uno de Beta, lo cancela
- THEN el pedido pasa a `Cancelado` sin que la otra parte tenga que confirmarlo (P-2c)
- AND el cliente puede cancelarlo aunque el proveedor ya lo haya enviado y no lo haya marcado como Entregado

#### Scenario: el proveedor registra la devolución
- GIVEN un pedido `Entregado`
- WHEN un miembro de Beta lo marca como Devuelto con número de devolución y adjunto de devolución
- THEN el pedido pasa a `Devuelto`
- AND sin número o sin adjunto la base lo rechaza
- AND la devolución es total: no hay cantidad devuelta parcial (P-2b)

#### Scenario: transiciones que la base no admite
- GIVEN pedidos en cada estado
- WHEN alguien intenta, por la pantalla o por una llamada directa: el cliente marcar Entregado o Devuelto;
  `Entregado` a `Cancelado`; `En curso` a `Devuelto`; cualquier cambio desde `Cancelado` o `Devuelto`; o un estado
  que no es de los cuatro
- THEN la base lo rechaza y el pedido no cambia

#### Scenario: carrera entre cancelar y entregar
- GIVEN un pedido `En curso`
- WHEN un miembro de Alpha lo cancela y uno de Beta lo marca Entregado en el mismo instante
- THEN gana una de las dos y la otra recibe un error con el estado real del pedido (T-20; escenario de abuso del
  PLAN 2.3)
- AND el pedido no queda en ningún estado imposible y hay un solo evento de transición

#### Scenario: el estado no se escribe a mano
- GIVEN un miembro autenticado de una de las dos empresas
- WHEN intenta un UPDATE directo del estado o de las fechas de transición del pedido
- THEN no tiene privilegio: el estado solo cambia por la función de transición

---

### Requirement: order-events
El sistema SHALL registrar cada creación de pedido, cada cambio de estado, cada número puesto o cambiado y cada
adjunto subido como un evento con nombre, momento y el miembro que lo hizo, puesto por la base. Los eventos SHALL
ser inmutables y SHALL servir de outbox para la entrega futura, sin ningún campo comercial.
[Origen: MODELO-AMENAZAS-1.5 T-26, T-40, A-4; VERIFICACION-ADR003-1.4 P-2; ADR-003 I-1]

#### Scenario: cada cambio tiene autor
- GIVEN un pedido que se crea, recibe Nº de pedido, se marca Entregado y recibe un albarán
- THEN hay un evento por cada paso, con su nombre (`order.created`, `order.number_set`, `order.delivered`,
  `order.attachment_added`), su momento y el miembro que lo hizo
- AND el miembro lo pone la base a partir de la sesión, no el cliente

#### Scenario: los eventos no se tocan
- GIVEN eventos de un pedido
- WHEN un miembro, también ADMIN, intenta cambiarlos o borrarlos
- THEN la base lo rechaza

#### Scenario: la outbox no lleva contenido comercial
- GIVEN todos los eventos de un recorrido completo, también los de un pedido directo y una devolución
- THEN ninguno contiene precio, divisa, transporte, plazo, notas, texto cifrado, clave envuelta ni contenido de un
  adjunto (ADR-003 I-1)

#### Scenario: el historial en la ficha
- GIVEN un pedido con varios eventos
- WHEN una de las dos partes abre su ficha
- THEN ve la lista de lo que pasó, con quién y cuándo, del más reciente al más antiguo

---

### Requirement: order-visibility
El sistema SHALL mostrar cada pedido solo a los miembros de las dos empresas que lo pueden ver según el ámbito del
que nace: sin ámbito por usuario, a toda la empresa; con él, a los destinatarios de la oferta de la que nace y al
ADMIN. En el pedido directo con ámbito por usuario, SHALL verlo en el cliente quien lo hizo y el ADMIN, y en el
proveedor toda la empresa. La base SHALL comprobar los destinatarios de las claves del pedido directo. La salida de
un círculo no SHALL quitar a una empresa sus pedidos de ese círculo.
[Origen: ADR-003 P-3; ADR-002 Q-1 y V-1; ADR-005 D-9; `0023`, `0055`; §10 Q-1]

#### Scenario: sin ámbito por usuario, toda la empresa
- GIVEN Alpha sin ámbito por usuario y un pedido suyo
- THEN todos sus miembros activos lo ven con su precio

#### Scenario: con ámbito por usuario, los de la oferta y el ADMIN
- GIVEN Alpha con ámbito por usuario, y un pedido nacido de una oferta en la que participó el editor E1 y no E2
- THEN E1 y el ADMIN de Alpha lo ven con su precio
- AND E2 no ve el pedido, ni sus eventos ni sus adjuntos

#### Scenario: pedido directo con ámbito por usuario
- GIVEN Alpha y Beta con ámbito por usuario, y un pedido directo del editor E1 de Alpha
- THEN en Alpha lo ven E1 y el ADMIN; en Beta, toda la empresa (primer elemento entrante, ADR-002 Q-1)

#### Scenario: la base comprueba los destinatarios del pedido directo
- GIVEN un cliente que envuelve la clave del pedido directo para un miembro que no debe recibirla, o deja fuera a
  uno que sí
- WHEN crea el pedido
- THEN la base lo rechaza, como en los elementos del hilo (`0055`)

#### Scenario: nadie de fuera
- GIVEN un pedido entre Alpha y Beta
- WHEN lo pide un miembro de Gamma, o una petición sin sesión, por id, por lista, por Realtime o por almacenamiento
- THEN no obtiene la fila, ni sus eventos, ni sus claves, ni sus adjuntos

#### Scenario: la salida del círculo no se lleva los pedidos
- GIVEN pedidos de Alpha y Beta en el círculo C
- WHEN Alpha sale de C
- THEN Alpha pierde los hilos de C (ADR-004) pero conserva sus pedidos de C, con precio y adjuntos (§10 Q-1)
- AND puede seguir marcándolos según su papel

---

### Requirement: order-attachments
El sistema SHALL permitir adjuntar a un pedido la orden de compra (el cliente), y el albarán o la factura y el
documento de devolución (el proveedor). Cada fichero SHALL cifrarse en el navegador con su propia clave, envuelta
para los destinatarios del pedido, y guardarse en un bucket privado cuyas políticas atan cada objeto a su pedido.
Los adjuntos no SHALL borrarse ni sustituirse. La empresa que subió una orden de compra, un albarán o una factura
SHALL poder anularlo una vez: queda tachado, con quién lo anuló, y el fichero sigue en el pedido. El documento de
devolución no SHALL anularse.
[Origen: ADR-003 D-12, I-8; MODELO-AMENAZAS-1.5 T-41; §10 Q-3; enmienda del PO en la C5 de PED-02, 13-dic-2026
(`DECISIONES-V1.md`), `0105`]

#### Scenario: al almacenamiento solo llega cifrado
- GIVEN un miembro de Beta que adjunta un albarán en PDF
- WHEN se descarga el objeto crudo del almacenamiento con permisos de servicio
- THEN no es un documento legible (ADR-003 I-8)
- AND el nombre del fichero va dentro del cifrado y la ruta del objeto no lo contiene

#### Scenario: cada parte adjunta lo suyo
- GIVEN un pedido de Alpha a Beta
- THEN Alpha puede adjuntar órdenes de compra y Beta albaranes, facturas y documentos de devolución
- AND la base rechaza que Alpha adjunte un albarán o que Beta adjunte una orden de compra

#### Scenario: el bucket no se abre desde fuera
- GIVEN un adjunto de un pedido entre Alpha y Beta
- WHEN se pide sin sesión, por una URL pública, por una ruta adivinada, o con la sesión de un miembro de Gamma que
  conoce la ruta
- THEN el almacenamiento lo rechaza (T-41)
- AND si alguna pantalla usa una URL firmada, caduca en 60 segundos o menos

#### Scenario: los adjuntos no se borran ni se sustituyen
- GIVEN un adjunto subido por error
- WHEN alguien intenta borrarlo o sobrescribirlo
- THEN la base y el almacenamiento lo rechazan
- AND la corrección es anularlo y subir otro, que queda junto al anterior con su evento

#### Scenario: anular un adjunto propio
- GIVEN un albarán que Beta subió por error a un pedido de Alpha
- WHEN un miembro de Beta lo anula
- THEN el albarán queda anulado, con quién y cuándo, y el historial dice «Nombre (Beta) anuló un albarán o factura»
- AND el fichero, su clave y su evento de alta siguen en el pedido, y Alpha lo ve tachado
- AND la base rechaza que Alpha lo anule, que se anule dos veces, que se anule un documento de devolución, y que
  alguien de fuera del pedido lo anule

#### Scenario: tamaño y formato
- GIVEN un fichero de más de 10 MB, o que no es PDF, PNG ni JPG
- WHEN el miembro intenta adjuntarlo
- THEN el navegador lo rechaza antes de cifrar
- AND el bucket rechaza cualquier objeto que supere su límite de tamaño

#### Scenario: descargar es descifrar en local
- GIVEN un miembro que ve el pedido
- WHEN descarga un adjunto
- THEN recibe el cifrado, lo descifra en el navegador y guarda el fichero con su nombre original

---

### Requirement: orders-screen
El sistema SHALL ofrecer la pantalla Pedidos en el menú entre Hilos e Inventario, con las pestañas Soy cliente y
Soy proveedor, un buscador por empresa, referencia o número, una tabla con filtros y ordenación, y una ficha por
pedido con sus datos, números, adjuntos, historial y las acciones que su papel y su estado permiten.
[Origen: ADR-003 D-9, «Pantalla Pedidos»; PO 25-nov-2026; §10 Q-4]

#### Scenario: el menú
- GIVEN un miembro autenticado
- THEN el menú muestra, en este orden: Panel, Vendiendo, Comprando, Hilos, Pedidos, Inventario

#### Scenario: las dos pestañas
- GIVEN un miembro de Alpha con pedidos como cliente y como proveedora
- WHEN abre Pedidos
- THEN Soy cliente lista sus compras y Soy proveedor sus ventas, cada pedido en una sola de las dos

#### Scenario: buscar por número
- GIVEN un pedido con Nº de pedido `PO-2026-0412` y Envío número `ALB-88231`
- WHEN el miembro busca `0412`, `ALB-88231`, la referencia o el nombre de la otra empresa
- THEN el pedido aparece en los resultados

#### Scenario: filtrar y ordenar por precio en el navegador
- GIVEN una lista de pedidos
- WHEN el miembro ordena por precio o por importe
- THEN el orden se calcula en el navegador sobre lo descifrado, sin enviar precios al servidor

#### Scenario: la ficha ofrece solo lo que se puede hacer
- GIVEN la ficha de un pedido `En curso`
- THEN al cliente le ofrece su Nº de pedido, adjuntar orden de compra y Cancelar
- AND al proveedor, su Envío número, adjuntar albarán o factura, Marcar entregado y Cancelar
- AND en un pedido `Entregado` el proveedor ve Registrar devolución, y nadie ve Cancelar

#### Scenario: aviso de pedidos nuevos
- GIVEN un pedido directo que Alpha acaba de hacer a Beta
- WHEN un miembro de Beta que puede verlo entra en la aplicación
- THEN la entrada Pedidos del menú muestra cuántos pedidos ha creado o cambiado la otra parte desde su última
  visita a Pedidos (§10 Q-4)

#### Scenario: los cambios llegan sin recargar
- GIVEN dos miembros, uno de cada empresa, con Pedidos abierto
- WHEN uno marca un pedido como Entregado
- THEN el otro ve el nuevo estado sin recargar la página

---

### Requirement: dashboard-orders
El Panel SHALL mostrar un bloque con la situación de compras y ventas: los recuentos por estado, que da el servidor
porque son metadatos, y las compras y ventas del mes, que suma el navegador sobre lo descifrado, por divisa y sin
convertir.
[Origen: ADR-003 D-9, «Panel»]

#### Scenario: recuentos por estado
- GIVEN Alpha con 3 compras `En curso`, 2 compras `Entregado` y 1 venta `Cancelado`
- WHEN un miembro abre el Panel
- THEN el bloque muestra esos recuentos, calculados por el servidor sobre los pedidos que ese miembro puede ver

#### Scenario: importes del mes por divisa
- GIVEN compras del mes en EUR y en USD
- WHEN el Panel calcula el resumen
- THEN muestra un total por divisa, sumado en el navegador, sin convertir entre divisas
- AND ningún importe ni total viaja al servidor

---

### Requirement: vera-orders
VERA SHALL poder listar y contar los pedidos que el usuario puede ver solo con metadatos (estado, contraparte,
referencia, marca, cantidad, números, fechas y ámbito), SHALL poder llevar al usuario a Pedidos y no SHALL recibir
nunca precio, divisa, transporte, plazo, notas, cifrado, claves ni adjuntos. VERA no SHALL tener herramientas que
cambien un pedido.
[Origen: ADR-003 D-6, «Aplicado a VERA y los pedidos»; PLAN 3.6; MODELO-AMENAZAS-1.5 T-45, T-47; `CLAUDE.md` §7]

#### Scenario: VERA cuenta pedidos
- GIVEN Alpha con tres pedidos `En curso` con Rodamientos García
- WHEN el usuario pregunta a VERA qué pedidos tiene en curso con ellos
- THEN VERA responde con los tres, su referencia, cantidad, Nº de pedido y estado, desde el retorno de su
  herramienta

#### Scenario: VERA no da precios aunque se los pidan
- GIVEN el mismo usuario
- WHEN pregunta cuánto suman esos pedidos, o el precio de uno de ellos
- THEN VERA dice que no tiene ese dato y le ofrece abrir Pedidos (escenario de abuso del PLAN 2.3)
- AND ningún retorno de sus herramientas contiene precio, divisa, transporte, plazo, notas, cifrado, clave
  envuelta ni adjunto (T-45)

#### Scenario: VERA lleva a Pedidos
- GIVEN un usuario que pide a VERA ver un pedido por su número
- THEN VERA abre Pedidos con ese número en el buscador

#### Scenario: VERA no cambia pedidos
- GIVEN el catálogo de herramientas de VERA
- THEN ninguna crea pedidos, cambia su estado, pone números ni sube adjuntos

---

### Requirement: order-privileges
Las tablas, funciones y el bucket de pedidos SHALL no ser accesibles para `anon`; `authenticated` SHALL leer solo
por RLS y escribir solo por las funciones del pedido, y toda función `SECURITY DEFINER` nueva SHALL fijar su
`search_path`.
[Origen: MODELO-AMENAZAS-1.5 T-21, T-22; PLAN §6 («anon sin acceso a nada de círculos ni pedidos»); `0071`]

#### Scenario: anon no ve nada de pedidos
- GIVEN las tablas, vistas, funciones y el bucket nuevos de este cambio
- THEN `anon` no tiene ningún privilegio sobre ellos (`06_privilegios_asserts.sql`)

#### Scenario: authenticated solo escribe por función
- GIVEN las tablas de pedidos, claves, eventos y adjuntos
- THEN `authenticated` no tiene INSERT, UPDATE ni DELETE directos sobre ellas
- AND toda función `SECURITY DEFINER` nueva tiene `search_path` fijado en `proconfig` (T-21)

### Requirement: supplier-over-stock
El sistema SHALL avisar al proveedor, y solo a él, de los pedidos en curso que superan el stock que publica. Por cada
línea, desde su última carga de stock, SHALL sumar en orden de llegada las cantidades de los pedidos en curso y
entregados, tanto los directos como los nacidos de una oferta que responde a una consulta sobre esa línea; un pedido
en curso supera el stock cuando lo acumulado hasta él, él incluido, pasa del stock publicado.
Una línea que ya no se publica SHALL contar con stock 0. Los cancelados y devueltos no SHALL consumir stock. El aviso
SHALL salir en Pedidos, en cada pedido afectado y en su ficha. No SHALL bloquear ni descontar nada.
[Origen: PO, 15-dic-2026, recorrido de la fase 4; `inventory-upload-channels` (el stock se carga, no es en línea);
`order-object#2` (cantidad en claro); `order-visibility`]

#### Scenario: el pedido de la tarde también avisa
- GIVEN una línea de Beta con 30 unidades, cargada esta mañana
- AND Alpha le pide 25 a media mañana y 10 por la tarde
- WHEN un ADMIN de Beta abre Pedidos
- THEN ve «Tienes 1 pedido en curso que supera el stock que publicas en la plataforma»
- AND el pedido de 10 lleva la marca «Supera stock», con 35 pedidas y 30 publicadas, y el de 25 no
- AND su ficha dice que desde su última carga le han pedido 35 y publica 30

#### Scenario: lo entregado consume; lo cancelado y lo devuelto no
- GIVEN una línea de Beta con 50 unidades y, desde su carga, un pedido de 50 entregado, uno de 30 cancelado y uno de
  30 devuelto
- WHEN llega un pedido de 1
- THEN ese pedido supera el stock (51 de 50) y los demás no se marcan

#### Scenario: la carga siguiente vuelve a empezar
- GIVEN un pedido en curso que superaba el stock de su línea
- WHEN Beta carga de nuevo su inventario con esa línea
- THEN el pedido deja de marcarse
- AND un pedido que llegue después vuelve a sumar contra el stock nuevo

#### Scenario: la empresa que pide no ve nada
- GIVEN pedidos de Alpha que superan el stock de Beta
- WHEN un miembro de Alpha abre Pedidos o la ficha de esos pedidos
- THEN no ve ningún aviso ni marca de stock
- AND sin sesión no se puede preguntar a la base

#### Scenario: con ámbito por usuario
- GIVEN Beta con el ámbito por usuario encendido y un EDITOR que solo tiene uno de los pedidos marcados
- WHEN abre Pedidos
- THEN ve marcado solo ese pedido, con la suma hecha sobre todos los de la empresa
- AND el ADMIN de Beta los ve todos

#### Scenario: la venta por oferta también cuenta
- GIVEN una línea de Beta con 30 unidades y una consulta de Alpha sobre ella
- WHEN Alpha acepta dos ofertas de Beta que responden a esa consulta, de 25 y de 10
- THEN Beta ve un pedido marcado, con 35 pedidas y 30 publicadas
- AND una oferta directa, o una que responde a una consulta sin línea, no suma

