## ADDED Requirements

### Requirement: agent-consent
El sistema SHALL emitir el acceso de una IA a la empresa solo tras el consentimiento de una persona de esa empresa en la web, con la
contraseña escrita en los últimos 10 minutos, y SHALL avisar a toda la empresa de que se ha conectado. El acceso nace como un AGENTE que
actúa por esa persona, con un mandato fijo de lectura más consulta sin comentario que ninguna petición puede ampliar.
[Origen: ADR-006 D-2, D-5, D-12; PO, 18-dic-2026]

#### Scenario: una persona aprueba y nace el agente
- GIVEN una IA con un cliente registrado y a un miembro ADMIN de Alpha con la contraseña escrita hace menos de 10 minutos
- WHEN la IA inicia la autorización y el miembro aprueba en la web
- THEN existe un AGENTE de Alpha que actúa por ese miembro, con las acciones `search`, `read` e `inquiry.create` y ninguna más
- AND la empresa recibe un aviso

#### Scenario: sin contraseña reciente no se aprueba
- GIVEN un miembro cuya contraseña se escribió hace más de 10 minutos
- WHEN intenta aprobar a una IA
- THEN se rechaza y no nace ningún agente ni código

#### Scenario: un enlace ajeno no aprueba
- GIVEN un enlace de consentimiento iniciado por otra persona, o con un `state` que no es el de la sesión del miembro
- WHEN el miembro lo abre y pulsa aprobar
- THEN se rechaza sin crear agente

### Requirement: oauth-token-safety
El sistema SHALL exigir PKCE S256, `redirect_uri` exacto y de la lista permitida y un código de un solo uso de 60 segundos, y SHALL
guardar de cada testigo solo su SHA-256. Un testigo de refresco usado dos veces SHALL revocar toda su concesión.
[Origen: ADR-006 D-2; MCP, revisión 2026-07-28, autorización]

#### Scenario: un código se usa una sola vez
- GIVEN un código de autorización válido
- WHEN se canjea dos veces
- THEN el primer canje da un testigo y el segundo se rechaza y revoca lo emitido con ese código

#### Scenario: sin PKCE o con una redirección distinta no se emite nada
- GIVEN una autorización sin PKCE S256, o un canje con otro `redirect_uri` o con otro `code_verifier`
- WHEN se pide el testigo
- THEN se rechaza sin emitir nada

#### Scenario: el refresco rotatorio detecta la copia
- GIVEN un agente con un testigo de refresco ya canjeado
- WHEN se presenta de nuevo ese mismo refresco
- THEN se rechaza y el agente queda revocado, de modo que tampoco sirve el testigo nuevo

#### Scenario: la base no guarda testigos
- GIVEN agentes con testigos emitidos
- WHEN se vuelca el contenido de las tablas de OAuth
- THEN ningún valor es un testigo ni un código en claro

### Requirement: agent-scope
El sistema SHALL limitar a un AGENTE a lo que ve su persona, no solo su empresa, y SHALL revocar todos sus accesos cuando la persona o
la empresa dejan de estar activas o un ADMIN lo revoca. SHALL dejar que la persona vea lo que hizo su agente, y SHALL conservar lo
que escribió un agente aunque se borre a su persona.
[Origen: ADR-006 D-1, D-6, D-9, D-12, I-P4, I-P11]

#### Scenario: un editor restringido no ve lo de sus compañeros
- GIVEN un EDITOR de Alpha restringido a su ámbito y un hilo de un compañero fuera de él
- WHEN el agente de ese editor lista consultas, ofertas y pedidos
- THEN no aparece nada del hilo del compañero

#### Scenario: baja la persona y caen sus agentes
- GIVEN dos agentes de un miembro
- WHEN se da de baja al miembro, o se suspende la empresa
- THEN la siguiente petición de cada agente recibe 401

#### Scenario: un ADMIN revoca
- GIVEN un agente conectado
- WHEN un ADMIN de la empresa lo revoca desde «Integraciones»
- THEN su testigo de acceso y el de refresco dejan de valer y la revocación queda en la auditoría

#### Scenario: la persona ve la consulta de su agente
- GIVEN un EDITOR de Alpha restringido a su ámbito cuyo agente lanzó una consulta, y el agente de un compañero otra en el mismo hilo
- WHEN el EDITOR abre sus conversaciones en la web, o su agente lista consultas
- THEN ve la consulta de su agente y su hilo, y no la del agente del compañero; nadie más de Alpha ve algo que antes no viera

#### Scenario: borrar a la persona no borra lo que hizo su agente
- GIVEN una persona cuyo agente lanzó una consulta
- WHEN se borra a la persona (de Auth)
- THEN se borra; el hilo y la consulta siguen firmados por el agente, que queda revocado, sin persona y sin testigos, y su auditoría
  sigue entera

### Requirement: agent-never-commits
El sistema SHALL impedir que un AGENTE acepte, rechace o cancele nada, cree un pedido, suba stock, escriba números de pedido o de envío,
marque entregado, conteste «sin stock», lea un precio u oferte, y SHALL impedir que escriba texto que lea otra empresa.
[Origen: ADR-006 D-4, D-10, D-11, I-P1, I-P14]

#### Scenario: aceptar con un agente da 403
- GIVEN un agente y una oferta de otra empresa
- WHEN el agente pide aceptarla
- THEN la base contesta 403 `person_required` y la oferta no cambia ni nace pedido

#### Scenario: las escrituras que el mandato no tiene se rechazan
- GIVEN un agente con el mandato fijo
- WHEN intenta subir stock, escribir un Nº de pedido o marcar entregado
- THEN la base contesta 403 `action_not_allowed` y queda en la auditoría

#### Scenario: una consulta del agente no lleva texto
- GIVEN un agente
- WHEN crea una consulta
- THEN se acepta solo sin comentario, y el hilo la muestra como «sin comentario» y de ese agente

### Requirement: remote-mcp-catalog
El servidor MCP remoto SHALL ofrecer solo `search_inventory`, `list_inquiries`, `list_offers`, `list_orders`, `get_order`,
`create_inquiry` y `get_price`, SHALL devolver únicamente metadatos y SHALL marcar y recortar como dato lo que escribió otra empresa.
`get_price` SHALL contestar siempre que el precio no se puede ver por esta vía, sin consultar la base.
[Origen: ADR-003 D-3; ADR-006 D-10, D-11; PO, 18-dic-2026]

#### Scenario: quién tiene 500 unidades del 6205
- GIVEN un agente de Alpha y a Beta con 800 unidades del 6205 publicadas en un círculo común
- WHEN la IA llama a `search_inventory` con referencia 6205 y cantidad mínima 500
- THEN recibe a Beta con su cantidad, plazo y país, sin precio

#### Scenario: pedir un precio
- GIVEN un agente conectado
- WHEN la IA llama a `get_price` por una línea o una oferta
- THEN recibe que los precios solo se ven en la web o con el puente
- AND ninguna respuesta del servidor contiene un precio, una divisa, un transporte ni texto libre ajeno

#### Scenario: el catálogo no tiene nada más
- GIVEN el servidor MCP
- WHEN la IA pide `tools/list`
- THEN recibe exactamente las siete herramientas, y cualquier otra llamada da `Method not found`

#### Scenario: sin testigo no se entra
- GIVEN una petición a `/mcp` sin testigo, caducado o revocado
- WHEN llega
- THEN contesta 401 con `WWW-Authenticate` y la dirección de los metadatos del recurso

### Requirement: agent-expiry-notice
El sistema SHALL avisar dentro de la web de que un acceso de IA (AGENTE) o una credencial de ERP (CREDENCIAL) va a caducar, **con una antelación de al menos 7 días y de 1 día**, a los ADMIN de su empresa y, si es un agente, también a la persona por la que actúa, y SHALL permitir renovarlo desde el propio aviso. Un acceso caduca en una fecha fija (90 días desde la aprobación) que ni el uso ni la rotación del testigo de refresco alargan; solo lo renueva una persona.
La credencial de ERP caduca al año (ADR-006 D-2) y se renueva rotando su secreto, como hoy.
[Origen: PO, 18-dic-2026 («Sí, inclúyelas», las credenciales de ERP); PO, 18-dic-2026 («es importante prever un mecanismo para que la aplicación le informe al usuario de la caducidad […] con una antelación de al menos 7 días y 1 día»); ADR-006 D-2]

#### Scenario: a 7 días sale el aviso
- GIVEN un agente de Alpha que caduca dentro de 7 días o menos
- WHEN la persona del agente o un ADMIN de Alpha abre la web
- THEN ve un aviso con el nombre de la IA y los días que le quedan, y un botón «Renovar»
- AND un miembro que no es ni esa persona ni ADMIN no lo ve

#### Scenario: una credencial de ERP avisa igual
- GIVEN una credencial de ERP de Alpha que caduca dentro de 7 días o menos
- WHEN un ADMIN de Alpha abre la web
- THEN ve el aviso con el nombre de la credencial y los días que le quedan, y «Renovar» abre la renovación del secreto
- AND ningún otro miembro lo ve, y a 1 día o menos es urgente igual que el de un agente

#### Scenario: a 1 día el aviso es urgente
- GIVEN un agente que caduca dentro de 1 día o menos
- WHEN la persona abre la web
- THEN el aviso dice que caduca mañana (u hoy) y se muestra por encima de los demás avisos de integraciones

#### Scenario: el aviso no depende de un trabajo programado
- GIVEN un agente a 6 días de caducar y ninguna tarea programada ejecutada en las últimas 48 horas
- WHEN la persona abre la web
- THEN el aviso aparece igualmente, porque se calcula al leer desde la fecha de caducidad

#### Scenario: renovar quita el aviso y no cambia el mandato
- GIVEN un agente con aviso
- WHEN la persona lo renueva con la contraseña escrita en los últimos 10 minutos
- THEN su caducidad pasa a 90 días desde ese momento, el aviso desaparece y el mandato no cambia
- AND la renovación queda en la auditoría

#### Scenario: caducado, deja de valer
- GIVEN un agente cuya fecha de caducidad ha pasado
- WHEN la IA presenta su testigo de acceso o su refresco
- THEN recibe 401 y no puede renovarse sin un consentimiento nuevo de una persona
