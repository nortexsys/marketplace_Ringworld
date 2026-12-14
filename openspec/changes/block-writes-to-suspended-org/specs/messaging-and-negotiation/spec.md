## ADDED Requirements

### Requirement: suspended-counterparty
El sistema SHALL rechazar en la base toda escritura en un hilo, de mercado o de círculo, cuya otra empresa no esté
`APPROVED` en la plataforma (suspendida por impago), por inserción directa y por cada RPC, y SHALL seguir dejando
leer el hilo entero a la empresa que escribe. La pantalla del hilo SHALL anunciarlo sin decir el motivo.
[Origen: PO, 14-dic-2026; ADR-004 D-4 (un único embudo); 0034 (el cobro no se enseña a otra empresa)]

#### Scenario: no se escribe a una suspendida
- GIVEN un hilo de mercado y otro de «Norte» entre Alpha y Beta, y Beta suspendida en la plataforma
- WHEN un miembro de Alpha envía un mensaje, una consulta, una oferta o una contraoferta, o responde a una de Beta,
  por RPC o por inserción directa
- THEN la base lo rechaza sin dejar filas
- AND Alpha sigue leyendo los dos hilos enteros

#### Scenario: la pantalla lo dice sin decir por qué
- GIVEN Beta suspendida en la plataforma
- WHEN un miembro de Alpha abre su hilo con Beta, de mercado o de círculo
- THEN lo ve con el aviso «Esta empresa no está disponible en Bearingworld.io ahora mismo» y sin campo de escribir
- AND el aviso no menciona el impago ni la suspensión

#### Scenario: al reactivarla se vuelve a escribir
- GIVEN Beta suspendida en la plataforma y después reactivada
- WHEN un miembro de Alpha escribe en los mismos hilos
- THEN la base lo acepta
