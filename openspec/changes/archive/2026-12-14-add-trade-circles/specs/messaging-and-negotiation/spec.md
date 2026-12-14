## MODIFIED Requirements

### Requirement: single-thread-model
El sistema SHALL mantener un único hilo de conversación por par de organizaciones y ámbito
(mercado, o cada círculo que compartan), capaz de contener mensajes libres, tarjetas de
consulta y tarjetas de oferta, y SHALL reutilizar el hilo existente de ese ámbito ante
cualquier vía de contacto hacia una organización con la que ya existe conversación en él,
sin crear nunca un segundo hilo del mismo ámbito. Los mensajes libres se muestran en la
pestaña Mensajes; las consultas y las ofertas, en las tablas Soy cliente y Soy proveedor.
[Origen: Módulo 04 v1.5, sección 4.1; RNG-MSG-06; CA-MSG-01, CA-MSG-02;
`docs/Cambios_Frontend_Hilos.md`; DECISIONES-V1, 14-nov-2026; ADR-004 D-1, D-2]

#### Scenario: reutilización de hilo existente
- GIVEN dos organizaciones con un hilo ya existente entre ellas en un ámbito
- WHEN cualquiera de las dos inicia contacto de nuevo por cualquier vía
  (Contactar, Consultar, oferta directa) en ese mismo ámbito
- THEN el sistema reutiliza el hilo existente
- AND no aparece un segundo hilo distinto entre esas mismas dos organizaciones
  y ese ámbito en CONVERSACIÓN

#### Scenario: cada tipo de elemento en su sitio
- GIVEN un hilo con mensajes libres, consultas y ofertas
- WHEN un miembro abre el hilo
- THEN los mensajes libres aparecen en la pestaña Mensajes, del más reciente al más antiguo
- AND las consultas y las ofertas aparecen en Soy cliente o Soy proveedor, según el papel
  del miembro en cada referencia
- AND ninguna consulta ni oferta aparece a la vez en las dos tablas

#### Scenario: agrupación de consultas en lote al mismo distribuidor
- GIVEN un comprador que ejecuta "Consultar Seleccionados" sobre varias líneas
  del mismo distribuidor
- WHEN el sistema procesa el envío
- THEN todas las tarjetas de consulta resultantes se añaden al único hilo
  existente con ese distribuidor en el ámbito elegido
- AND nunca se crea un hilo separado por referencia

#### Scenario: un hilo por ámbito
- GIVEN dos organizaciones con un hilo de mercado y socias en un círculo
- WHEN una escribe a la otra desde el círculo
- THEN el elemento va al hilo de ese círculo, distinto del de mercado
- AND la base rechaza un segundo hilo de mercado o un segundo hilo del mismo círculo
  entre las dos (unicidad `(org_low_id, org_high_id, circle_id)` con `nulls not distinct`)

#### Scenario: los hilos heredados son de mercado
- GIVEN los hilos que existían antes de los círculos
- THEN todos tienen ámbito mercado y se comportan exactamente como antes (ADR-004 I-C6)

---

### Requirement: thread-rate-limiting
El sistema SHALL limitar a 25 los hilos nuevos de mercado que una organización puede
iniciar por día natural, sin que este límite afecte al envío de elementos en hilos ya
existentes ni a la creación de hilos de círculo.
[Origen: Módulo 04 v1.5, sección 10; RNG-MSG-09; ADR-004 D-6, Q-4]

#### Scenario: límite diario de hilos nuevos alcanzado
- GIVEN una organización que ya ha iniciado 25 hilos nuevos de mercado en el día natural
- WHEN intenta iniciar un hilo de mercado número 26 con una organización distinta
- THEN el sistema bloquea la creación del hilo nuevo
- AND el envío de elementos en cualquiera de sus 25 hilos ya existentes
  no se ve afectado

#### Scenario: los hilos de círculo no cuentan
- GIVEN una organización que ya ha iniciado 25 hilos nuevos de mercado en el día natural
- WHEN inicia un hilo en un círculo con una socia
- THEN el sistema lo crea
- AND ese hilo no cuenta para el límite de mercado

---

### Requirement: message-reference-tag
El sistema SHALL permitir que cada mensaje libre lleve como etiqueta una referencia
(part_number + brand) que exista en una consulta, una oferta u otro mensaje del mismo hilo, o
que sea una línea publicada de la otra empresa del hilo visible en el ámbito del hilo (PO,
20-nov-2026, `0083`; ADR-004 D-7), o ninguna si es conversación general. La etiqueta SHALL ir
en claro, como en consultas y ofertas; el texto del mensaje SHALL seguir cifrado. El rechazo
de una etiqueta SHALL no revelar si existe una línea que no se ve en ese ámbito.
[Origen: `docs/Cambios_Frontend_Hilos.md`, «Etiqueta de referencia en los mensajes»;
ADR-004 D-7; MODELO-AMENAZAS-1.5 T-38]

#### Scenario: la etiqueta es la referencia buscada
- GIVEN un miembro en la pestaña Mensajes de un hilo con las referencias
  `6205-2RS · SKF` y `6206-ZZ · FAG`
- WHEN ha elegido `6206-ZZ · FAG` en el buscador y escribe un mensaje
- THEN el mensaje se envía etiquetado `6206-ZZ · FAG`
- AND sin ninguna referencia buscada, el mensaje se envía como conversación general
- AND no hay un selector «Sobre:» aparte: lo quitó el PO el 17-nov-2026 porque duplicaba el
  buscador
- AND el texto de ayuda del campo dice cuál de los dos casos es: «Escribe sobre 6206-ZZ · FAG:
  el mensaje irá etiquetado con esta referencia» o «Inicia una conversación nueva, sin
  referencia (para escribir sobre una, búscala arriba)» (PO, 18-nov-2026)

#### Scenario: escribir desde una fila
- GIVEN un miembro en Soy cliente o Soy proveedor
- WHEN pulsa la Referencia de una fila
- THEN se abre la pestaña Mensajes filtrada por esa referencia, y lo que escriba la lleva

#### Scenario: qué referencias valen como etiqueta
- GIVEN un mensaje etiquetado con una referencia que no está en ninguna consulta, oferta ni
  mensaje de ese hilo, y que no es una línea publicada de la otra empresa (una del propio
  inventario, una en borrador, la misma referencia con otra marca)
- WHEN se intenta guardar
- THEN la base lo rechaza
- AND una línea publicada de la otra empresa sí vale, y la otra parte puede contestar con la
  misma etiqueta aunque la línea deje de estar publicada

#### Scenario: etiqueta visible
- GIVEN un mensaje etiquetado `6205-2RS · SKF`
- THEN el mensaje muestra la etiqueta
- AND la pantalla no ofrece cambiarla después (PO, 18-nov-2026: el desplegable «no sirve
  para nada»). La base sigue dejando que solo la organización que lo envió la cambie (0080),
  pero ninguna pantalla lo usa

#### Scenario: mensajes anteriores
- GIVEN los mensajes que existían antes de este cambio
- THEN no llevan etiqueta y cuentan como conversación general

#### Scenario: la etiqueta no es un oráculo de líneas solo para socios
- GIVEN una línea publicada «solo socios» de Alpha y un hilo de mercado entre Alpha y Beta,
  que no son socias
- WHEN un miembro de Beta envía un mensaje etiquetado con esa referencia
- THEN la base lo rechaza con el mismo error que para una referencia que no existe
  (ADR-004 I-C4)
- AND en un hilo de un círculo que Alpha y Beta comparten, la misma etiqueta vale
