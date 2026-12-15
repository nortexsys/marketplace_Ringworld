## ADDED Requirements

### Requirement: partners-notices-placement
En la pantalla Socios, la sección «Avisos de tus círculos» SHALL ir la última, después de «Tus círculos», para que
los datos de cada círculo se vean sin bajar por el historial de avisos.
[Origen: PO, 15-dic-2026, recorrido de la fase 4; `partners-screen`; `circle-notifications`]

#### Scenario: los avisos van al final
- GIVEN un ADMIN de Alpha con un círculo y avisos de los últimos 30 días
- WHEN abre Socios
- THEN ve antes «Tus círculos», con el estado, las empresas y los botones de cada círculo, y después «Avisos de tus
  círculos»
