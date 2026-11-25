# Ringworld · día 3 · 25-nov-2026

## Qué pidió el PO

Responder a las tres propuestas que bloqueaban la spec de Pedidos: el detalle de Devuelto (P-2b), quién
ve cada pedido (P-3) y la posición de Pedidos en el menú.

## Qué decidió

- **Devuelto (P-2b):** acepta la propuesta entera. Lo marca el proveedor cuando recibe la mercancía, solo
  desde Entregado, solo devolución total en la primera versión, con número de devolución y adjunto cifrado.
- **Pedido que no llega a entregarse:** no acepta que se quede En curso para siempre. Pide un estado
  **Cancelado**, a instancias del cliente o del proveedor. Revoca el «no hay estado Anulado» del 21-nov.
  Queda abierto si basta con que lo marque una parte o hace falta la conformidad de la otra (**P-2c**).
- **Visibilidad (P-3):** acepta que el pedido herede el ámbito de la oferta, y pregunta si ese ámbito por
  usuario existía de verdad en la base, porque no lo recordaba configurado.
- **Menú:** acepta Panel, Vendiendo, Comprando, Hilos, Pedidos, Inventario.

## Qué se comprobó

La duda del PO sobre el ámbito por usuario tenía fundamento. El ámbito **existe en la base**:
`members.visibility_scope` (`0018`), el interruptor `organizations.visibility_scope_enabled` (`0019`) y las
políticas de hilos y elementos que lo aplican, todo según ADR-002 (D-7: apagado por defecto, lo enciende el
administrador; D-9: irreversible hacia atrás). Pero **ninguna pantalla lo ofrece**: en `app/src` solo
aparece en un comentario. Por eso nunca se vio configurado. Mientras no haya interfaz, todas las empresas
están en «todos ven todo», y P-3 se reduce en la práctica a «el pedido lo ve toda la empresa».

La CI de los cinco pushes del 24-nov salió verde; el run de `a0c8b60` se canceló porque lo sustituyó el
siguiente.

## Qué se hizo

- ADR-003 pasa a v2.4: D-9 con cuatro estados y la posición del menú; §10.2 con P-2b y P-3 cerradas y P-2c
  nueva.
- `DECISIONES-V1.md`: fila nueva, y el «no hay estado Anulado» del 21-nov tachado.
- Relevo reescrito como día 3.

## Segunda parte: P-2c

Se pregunta al PO si Cancelado lo marca una parte sola o una lo pide y la otra da su conformidad. La
recomendación era la conformidad, para que un cliente no pueda cancelar a espaldas de un proveedor que ya ha
enviado. El PO: *«Basta una parte»*. Se registra con esa consecuencia declarada. La especificación funcional
de Pedidos queda cerrada; lo siguiente son los dos ADR de Círculos.

## Tercera parte: audio de visión del proyecto

A petición del PO, un audio de unos 16 minutos (voz sintética de Windows, Helena es-ES) que explica
Ringworld de punta a punta: origen y tesis, ADR-001, ADR-002, Círculos según el Portal, ADR-003, Pedidos,
método (OpenSpec, arnés, reparto de modelos), estado del día 3 y perspectivas de venta. El guion sale solo de
los documentos leídos ese día (Portal, ADR-001 a 003, relevo, encargo inicial); en ventas dice lo decidido
(mercado gratuito, Círculos como complemento por círculo pagado por cada empresa, venta directa) y declara
lo que no se sabe (precio, piloto, ERP, marca, forma jurídica). No se inventa ninguna cifra.

Audio y guion se entregaron fuera del repositorio; no se versionan. Sin cambios de producto, decisiones,
hallazgos ni métricas: el relevo del día 3 sigue siendo cierto y no se reescribe.
