# Diseño HTML de Ringworld v1

**Estado:** propuesto el 1-dic-2026 (Opus 5.5) y **aprobado por el PO el 3-dic-2026** «todos los html aprobados. Ahora si, indicalo en estado», con
INV-08 e INV-01-C rehechas el 2-dic (tarifa por círculo, ADR-005 §14; INV-08 abre sin filas). El 2-dic se dio por
aprobado por error y se revocó (`DECISIONES-V1.md`). Tarea 2.4 del `PLAN-LANZAMIENTO-RINGWORLD.md` y tareas 0.6 de
`add-trade-circles` y `add-purchase-orders`. Cada tarea del arnés los cita como `approved_html`; desde ahora son
contrato y, como los del MVP, no se editan sin un OK del PO.

## Regla: ningún HTML nuevo sustituye a uno aprobado

Los HTML aprobados del MVP (`../specs y html aprobados/`) no se tocan (`CLAUDE.md` §1.3) y **ningún HTML de esta
carpeta reutiliza su identificador**. El arnés guarda tareas y métricas por identificador (`harness/tasks/INV-01.json`,
`harness/metrics/INV-01/`), así que un «INV-01 v1.1» mezclaría la medida nueva con la del MVP y, como `approved_html`,
invitaría al Coder a rehacer la pantalla entera con lo poco que dibuja. Corregido el 1-dic-2026 a instancias del PO: la
primera entrega llamaba «v1.1» a cuatro pantallas que solo dibujaban una parte.

Hay dos clases de HTML:

- **Pantalla nueva**, con identificador propio que no existía: `SOC-01`, `INV-08`, `PED-01`, `PED-02`. Dibuja la
  pantalla entera.
- **Complemento** de una pantalla aprobada, con el identificador de la base y el sufijo `-C`: `INV-01-C`, `MSG-01-C`,
  `MSG-02-C`, `SRCH-01-C`, `PANEL-01-C`. Arriba lleva una banda que dice cuál es la base y qué añade; las piezas
  nuevas llevan la etiqueta «Nuevo», y lo que no cambia aparece como un recuadro gris «sin cambios». **La tarea del
  arnés de un complemento recibe dos cosas: el HTML aprobado de la base y el complemento**. Es la costumbre que ya
  siguió el arnés con `MSG-HILO-PESTANAS` y `MSG-03-FORM`.

## Cómo se generan

Cada HTML es **autocontenido**: el Coder del arnés solo lee el fichero de `approved_html`, así que el shell, el CSS y
el JS van dentro de cada uno. Los genera `_generar.py` a partir de `_base.py` (shell del aprobado
`Rinworld_app_shell.html`, tokens de `openspec/architecture/design-system.md`) y de `pantallas_circulos.py` y
`pantallas_pedidos.py`. **No se editan los HTML a mano**: se edita el `.py` y se regenera.

```
python openspec/design-gui/ringworld-v1/_generar.py
```

Para verlos: servidor `diseno-v1` de `.claude/launch.json` (http://127.0.0.1:5198/).

Las cajas con borde discontinuo gris «Solo maqueta» cambian lo que se ve (ADMIN o EDITOR, cliente o proveedor, hilo
activo o de solo lectura). **No son parte de la pantalla**: el Coder no las reproduce. Tampoco la banda de complemento
ni las etiquetas «Nuevo».

## Pantallas nuevas

| HTML | Pantalla | Escenarios que dibuja |
|---|---|---|
| `SOC-01 · Socios v1.0` | Socios: círculos, empresas con su estado y pago, votaciones, invitaciones, avisos y entrega de clave | `trade-circles/partners-screen#1..#3`; `circle-formation`, `circle-admission`, `circle-exit`, `third-party-invitation`; `circle-pricing/circle-key-pending#1`, `#2` |
| `INV-08 · Precios para socios v1.0` | La tarifa de cada círculo, por referencia y marca (una columna por círculo bajo «Precio para socios»), con su estado; qué ve del inventario el mercado y cada círculo; «solo socios»; renovación de clave en curso; importar tarifa (columna por círculo o fichero por círculo, añadir o reemplazar) y descargarla. **Abre con un resumen por círculo y la tabla vacía**: las filas salen al buscar o al pulsar un filtro de trabajo. **Rehecha el 2-dic** (Q-7, ADR-005 §14; PO, 2-dic, sin «copiar de otro círculo») | `circle-pricing/circle-price-entry#1`, `#2`, `#5`, `#6`, `#8`; `circle-price-storage#7`, `#8`; `circle-price-reencryption`; `trade-circles/partners-only-lines`; `trade-circles/circle-inventory-scope` |
| `PED-01 · Pedidos v1.0` | Pedidos: Soy cliente y Soy proveedor, filtros, buscador, orden por precio, aviso de lo nuevo, marca del proveedor | `purchase-orders/orders-screen#1..#4`, `#6`; `vera-orders#1`, `#2` |
| `PED-02 · Ficha del pedido v1.0` | Ficha: datos, números, acciones según papel y estado, adjuntos, historial, marcas, cancelar y devolución | `purchase-orders/orders-screen#5`; `order-numbers`; `order-states`; `order-attachments`; `order-events#4`; `direct-order-supplier-check#1`, `#4` |

## Complementos

| HTML | Base aprobada | Qué añade | Escenarios |
|---|---|---|---|
| `INV-01-C · Complemento de Inventario v1.0` | `INV-01 · INV v1.0` | Botón «Precios para socios» que abre INV-08; la subida de stock descarta el precio y lo dice | `circle-pricing/circle-price-entry#1`, `#7` |
| `MSG-01-C · Complemento de Hilos v1.0` | `MSG-01 · MSG v1.0` | Etiqueta de ámbito por hilo, filtro por ámbito, «Solo lectura» | `trade-circles/circle-thread-scope#1`; `circle-thread-access` |
| `MSG-02-C · Complemento del hilo v1.0` | `MSG-02 · MSG v1.0` | Selector de ámbito, aviso de solo lectura, ámbito en la ayuda del campo | `trade-circles/circle-thread-scope#1`; `circle-thread-access`; `messaging-and-negotiation/single-thread-model#4` |
| `SRCH-01-C · Complemento de busqueda Pedir v1.0` | `SRCH-01 · SRCH v1.0` | Columna «Precio de socio», «Pedir» con su diálogo, elección de círculo al consultar una línea «solo socios» | `purchase-orders/direct-order-entry#1..#3`; `circle-pricing` («Sin precio en este círculo», «Precio pendiente de actualizar»); `trade-circles/circle-thread-scope#3` |
| `PANEL-01-C · Complemento del Panel v1.0` | `PANEL-01 · PANEL v1.0` | Bloque «Pedidos»: recuentos por estado, importes del mes por divisa | `purchase-orders/dashboard-orders#1`, `#2` |

## Decisiones de forma que aprueba el PO

Lo que los specs no fijan y estos HTML proponen:

1. **Menú**: Panel, Vendiendo, Comprando, Hilos, Pedidos, Inventario, **Socios**, Empresas, Foros, Contacto. Pedidos
   va donde decidió el PO (25-nov); **Socios, después de Inventario**, es propuesta.
2. **Precios para socios en pantalla propia (INV-08)**, a la que se llega desde un botón de INV-01. Las columnas se
   agrupan bajo «Precio para socios», una por círculo («Círculo Norte», «Círculo Centro»: nombres de ejemplo que
   pone quien crea el círculo).
3. **Columnas de Pedidos**: Nº de pedido (con el Envío número debajo y un clip con el número de adjuntos), Empresa (con
   el ámbito debajo), Referencia + Marca, Cantidad, Precio, Importe, Estado, Fecha. Ocho columnas, para que quepan junto
   a VERA a 1440 px.
4. **Selector de ámbito** como botones segmentados en la cabecera del hilo (Mercado y un botón por círculo), con punto
   azul si ese ámbito tiene algo sin leer.
5. **«Pedir»** abre un diálogo sobre los resultados de búsqueda; con varios círculos se elige con botones de radio que
   muestran el precio de cada uno.
6. **La entrega de clave** a una empresa admitida (T-03) pide escribir el nombre de la empresa para confirmar.
7. El contenido visible dice «Bearingworld.io» (`CLAUDE.md` §1.2).
