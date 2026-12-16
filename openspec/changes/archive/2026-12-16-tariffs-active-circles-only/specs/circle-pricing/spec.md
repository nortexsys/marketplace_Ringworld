## ADDED Requirements

### Requirement: tariff-circles-active
«Precios para socios» SHALL listar solo los círculos `ACTIVO` en los que la empresa está `ACTIVA`. Un círculo
`SUSPENDIDO` o `DISUELTO` no SHALL salir, ni con su resumen ni con sus avisos, aunque la empresa siga `ACTIVA` en él.
[Origen: recorrido de la fase 4 del PO, 15-dic-2026; `circle-price-rights` (derecho de precio solo en `ACTIVO`)]

#### Scenario: un círculo disuelto deja de salir
- GIVEN Alpha `ACTIVA` en «Norte»
- WHEN «Norte» está `ACTIVO`
- THEN Alpha lo ve en «Precios para socios»
- AND cuando «Norte» pasa a `SUSPENDIDO`, o a `DISUELTO` con Alpha aún `ACTIVA`, deja de verlo
