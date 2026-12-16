## ADDED Requirements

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
