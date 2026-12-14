## MODIFIED Requirements

### Requirement: offer-card
El sistema SHALL ofrecer la tarjeta de oferta con los campos part_number,
brand (heredados del contexto del hilo o de la consulta a la que responde,
no editables salvo cambio explícito de referencia), unit_price, currency
y quantity como obligatorios, y lead_time_days, shipping_cost,
shipping_cost_currency, valid_until y notes (máximo 500 caracteres) como
opcionales, con un campo estado_oferta que toma los valores Pendiente,
Aceptada, Rechazada o Superada por contraoferta, mostrando el coste de
transporte como línea separada del total solo cuando se ha informado.
Aceptar una oferta SHALL crear su pedido (ADR-003 D-9).
[Origen: Módulo 04 v1.5, secciones 6.1, 6.2 y 6.4; CA-MSG-06, CA-MSG-08B;
ADR-003 D-9, «Origen»]

#### Scenario: oferta como respuesta a una consulta
- GIVEN una tarjeta de consulta pendiente de respuesta
- WHEN el distribuidor crea una tarjeta de oferta de respuesta
- THEN part_number, brand y quantity se pre-rellenan heredados de la consulta
- AND quantity permanece editable, permitiendo ofertar una cantidad distinta
- AND la tarjeta de consulta transiciona su estado a "Respondida con oferta"
- AND la nueva tarjeta de oferta nace con estado_oferta=Pendiente

#### Scenario: oferta directa sin consulta previa
- GIVEN un hilo ya existente entre dos organizaciones
- WHEN cualquiera de las dos partes pulsa "Crear oferta" sin que exista
  una consulta previa pendiente
- THEN el sistema permite crear la tarjeta de oferta directamente
- AND requiere como mínimo part_number, brand, unit_price, currency y quantity

#### Scenario: aceptación de oferta
- GIVEN una tarjeta de oferta con estado_oferta=Pendiente, recibida y visible
  para el receptor
- WHEN el receptor pulsa "Aceptar oferta"
- THEN estado_oferta transiciona a Aceptada
- AND en la misma transacción nace el pedido de esa oferta, con el receptor como
  cliente y quien la emitió como proveedor (purchase-orders, order-from-offer)

#### Scenario: rechazo de oferta
- GIVEN una tarjeta de oferta con estado_oferta=Pendiente, recibida y visible
  para el receptor
- WHEN el receptor pulsa "Rechazar oferta"
- THEN estado_oferta transiciona a Rechazada

#### Scenario: contraoferta marca la anterior como superada
- GIVEN una tarjeta de oferta con estado_oferta=Pendiente
- WHEN el receptor responde con una contraoferta en lugar de aceptar o rechazar
- THEN estado_oferta de la oferta anterior transiciona a Superada por contraoferta,
  sin eliminarse del historial
- AND la nueva tarjeta de oferta nace con estado_oferta=Pendiente

#### Scenario: coste de transporte informado
- GIVEN una tarjeta de oferta donde quien la emite introduce un valor
  en shipping_cost
- WHEN se renderiza la tarjeta
- THEN se muestra una línea separada del total de producto con el importe
  y su divisa (shipping_cost_currency, por defecto la misma que currency)

#### Scenario: coste de transporte no informado
- GIVEN una tarjeta de oferta donde shipping_cost no recibió valor
- WHEN se renderiza la tarjeta
- THEN no aparece ninguna línea de coste de transporte
- AND no se muestra un importe "0" engañoso

#### Scenario: oferta con fecha de validez expirada
- GIVEN una tarjeta de oferta con valid_until informado, ya pasada,
  y estado_oferta=Pendiente
- WHEN el receptor visualiza la tarjeta
- THEN se muestra el aviso "Esta oferta ha expirado" de forma local
- AND el receptor puede aceptarla igualmente — la fecha es orientativa,
  no contractual en V1

---

### Requirement: thread-lifecycle
El sistema SHALL gestionar el ciclo de vida del hilo con los estados ABIERTO,
CON CONSULTA PENDIENTE, CON OFERTA PENDIENTE, ACUERDO ALCANZADO y CERRADO
SIN ACUERDO, calculando toda transición exclusivamente a partir de metadatos
de tipo de elemento y estado de tarjeta, sin requerir descifrado de contenido.
Un acuerdo cuya oferta tiene un pedido que no está Cancelado SHALL no revertirse.
[Origen: Módulo 04 v1.5, sección 7; RNG-MSG-02; VERIFICACION-ADR003-1.4 P-3]

#### Scenario: transición a CON OFERTA PENDIENTE
- GIVEN un hilo en estado ABIERTO o CON CONSULTA PENDIENTE
- WHEN se envía una tarjeta de oferta con estado_oferta=Pendiente
- THEN el hilo transiciona a CON OFERTA PENDIENTE

#### Scenario: aceptación de oferta
- GIVEN una tarjeta de oferta pendiente recibida
- WHEN el receptor pulsa "Aceptar oferta"
- THEN el hilo transiciona a ACUERDO ALCANZADO

#### Scenario: rechazo de oferta — el hilo vuelve a su estado previo
- GIVEN un hilo en estado CON OFERTA PENDIENTE
- WHEN el receptor rechaza la oferta (estado_oferta transiciona a Rechazada)
- THEN si la oferta no respondía a ninguna consulta pendiente, el hilo
  transiciona a ABIERTO
- AND si existe otra tarjeta de consulta en el mismo hilo aún pendiente
  de respuesta, el hilo transiciona a CON CONSULTA PENDIENTE en su lugar

#### Scenario: contraoferta marca la anterior como superada
- GIVEN una tarjeta de oferta pendiente
- WHEN el receptor responde con una contraoferta en lugar de aceptar o rechazar
- THEN la oferta anterior se marca como "Superada por contraoferta"
  en el historial visual, sin eliminarse
- AND la nueva tarjeta de oferta queda pendiente
- AND el hilo permanece en CON OFERTA PENDIENTE, ahora referido a la
  nueva oferta

#### Scenario: reversión de acuerdo alcanzado
- GIVEN un hilo en estado ACUERDO ALCANZADO cuyas ofertas aceptadas no tienen
  pedido, o lo tienen Cancelado
- WHEN cualquiera de las dos partes solicita revertir el acuerdo
- THEN el hilo transiciona de vuelta a ABIERTO
- AND la reversión no tiene periodo de gracia ni valor contractual

#### Scenario: cierre sin acuerdo no afecta al marcado de consulta
- GIVEN un hilo que transiciona manualmente a CERRADO SIN ACUERDO
- WHEN se evalúa el estado de las líneas previamente consultadas en ese hilo
- THEN el marcado de "línea consultada" permanece sin cambios,
  independiente del estado del hilo

#### Scenario: un acuerdo con pedido no se revierte
- GIVEN un hilo en estado ACUERDO ALCANZADO con una oferta aceptada cuyo pedido
  está En curso, Entregado o Devuelto
- WHEN cualquiera de las dos partes solicita revertir el acuerdo, por la pantalla
  o por una llamada directa
- THEN la base lo rechaza y el hilo sigue en ACUERDO ALCANZADO
- AND la pantalla ofrece en su lugar cancelar el pedido, si está En curso
  (VERIFICACION-ADR003-1.4 P-3)
- AND una vez Cancelado el pedido, el acuerdo se puede revertir (design §10 Q-6)
