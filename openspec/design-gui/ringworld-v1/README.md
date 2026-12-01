# Diseño HTML de Ringworld v1

**Estado:** propuesto el 1-dic-2026 (Opus 5.5), **pendiente de aprobación del PO**. Tarea 2.4 del
`PLAN-LANZAMIENTO-RINGWORLD.md` y tareas 0.6 de `add-trade-circles` y `add-purchase-orders`. Cuando el PO los apruebe,
cada tarea del arnés los cita como `approved_html`. Hasta entonces, nadie construye contra ellos.

No tocan los HTML aprobados del MVP (`../specs y html aprobados/`, `CLAUDE.md` §1.3): las pantallas que ya existían y
cambian (Hilos, Inventario, Panel) van aquí como versión 1.1, nueva, y el original queda como estaba.

## Cómo se generan

Cada HTML es **autocontenido**: el Coder del arnés solo lee el fichero de `approved_html`, así que el shell, el CSS y
el JS van dentro de cada uno. Los genera `_generar.py` a partir de `_base.py` (shell del aprobado
`Rinworld_app_shell.html`, tokens de `openspec/architecture/design-system.md`) y de `pantallas_circulos.py` y
`pantallas_pedidos.py`. **No se editan los HTML a mano**: se edita el `.py` y se regenera.

```
python openspec/design-gui/ringworld-v1/_generar.py
```

Las cajas con borde discontinuo «Solo maqueta» cambian lo que se ve (ADMIN o EDITOR, cliente o proveedor, hilo activo
o de solo lectura). **No son parte de la pantalla**: el Coder no las reproduce.

## Pantallas

| HTML | Pantalla | Escenarios que dibuja |
|---|---|---|
| `SOC-01 · Socios v1.0` | Socios: círculos, empresas con su estado y pago, votaciones, invitaciones, avisos y entrega de clave | `trade-circles/partners-screen#1..#3`; `circle-formation`, `circle-admission`, `circle-exit`, `third-party-invitation`; `circle-pricing/circle-key-pending#1`, `#2` |
| `MSG-01 · Hilos con ambito v1.1` | Lista de hilos con el ámbito de cada uno, filtro por ámbito y solo lectura | `trade-circles/circle-thread-scope#1`; `circle-thread-access` |
| `MSG-02 · Hilo con selector de ambito v1.1` | Selector de ámbito en el hilo; aviso de solo lectura | `trade-circles/circle-thread-scope#1`; `circle-thread-access`; `messaging-and-negotiation/single-thread-model#4` |
| `INV-01 · Inventario con precio por circulo v1.1` | Precio por círculo con su estado, «solo socios», rotación en curso, columnas de importación | `circle-pricing/circle-price-entry#1`, `#2`; `circle-price-reencryption`; `trade-circles/partners-only-lines` |
| `PED-01 · Pedidos v1.0` | Pedidos: Soy cliente y Soy proveedor, filtros, buscador, orden por precio, aviso de lo nuevo, marca del proveedor | `purchase-orders/orders-screen#1..#4`, `#6`; `vera-orders#1`, `#2` |
| `PED-02 · Ficha del pedido v1.0` | Ficha: datos, números, acciones según papel y estado, adjuntos, historial, marcas, cancelar y devolución | `purchase-orders/orders-screen#5`; `order-numbers`; `order-states`; `order-attachments`; `order-events#4`; `direct-order-supplier-check#1`, `#4` |
| `PED-03 · Pedir a una socia v1.0` | Resultados con precio de socio, «Pedir» solo con precio vigente, elección de círculo, aviso de stock; consulta de una línea «solo socios» | `purchase-orders/direct-order-entry#1..#3`; `circle-pricing` («Sin precio en este círculo», «Precio pendiente de actualizar»); `trade-circles/circle-thread-scope#3` |
| `PANEL-01 · Panel con pedidos v1.1` | Bloque de pedidos: recuentos por estado, importes del mes por divisa | `purchase-orders/dashboard-orders#1`, `#2` |

## Decisiones de forma que aprueba el PO

Lo que los specs no fijan y estos HTML proponen:

1. **Menú**: Panel, Vendiendo, Comprando, Hilos, Pedidos, Inventario, **Socios**, Empresas, Foros, Contacto. Pedidos
   va donde decidió el PO (25-nov); **Socios, después de Inventario**, es propuesta.
2. **Columnas de Pedidos**: Nº de pedido (con el Envío número debajo y un clip con el número de adjuntos), Empresa (con
   el ámbito debajo), Referencia + Marca, Cantidad, Precio, Importe, Estado, Fecha. Ocho columnas, para que quepan junto
   a VERA a 1440 px.
3. **Selector de ámbito** como botones segmentados en la cabecera del hilo (Mercado y un botón por círculo), con punto
   azul si ese ámbito tiene algo sin leer.
4. **«Pedir»** abre un diálogo sobre los resultados de búsqueda; con varios círculos se elige con botones de radio que
   muestran el precio de cada uno.
5. **La entrega de clave** a una empresa admitida (T-03) pide escribir el nombre de la empresa para confirmar.
6. El contenido visible dice «Bearingworld.io» (`CLAUDE.md` §1.2).
