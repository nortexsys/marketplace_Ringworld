## MODIFIED Requirements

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
