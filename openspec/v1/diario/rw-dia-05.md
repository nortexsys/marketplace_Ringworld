# Ringworld · días 7 y 8 · 1 y 2-dic-2026

La **fase 2** del plan de lanzamiento (`PLAN-LANZAMIENTO-RINGWORLD.md`) se hace en una sesión y se cierra el 2-dic. Cubre la
especificación en OpenSpec de círculos y pedidos, los escenarios de abuso, la trazabilidad, el diseño HTML para el arnés y la
higiene heredada.

## add-trade-circles (tarea 2.1)

- El change se escribe en `1a8eb98`. Cubre:
  - círculos y admisión por unanimidad;
  - invitación de terceros;
  - suscripción por círculo y permiso de mercado;
  - guardias en los seis puntos;
  - ADR-004 y ADR-005 enteros;
  - la pantalla Socios.
- Las preguntas del change:
  - El PO acepta Q-1 y Q-3..Q-6 (`36f67aa`).
  - **Q-2 pidió una explicación.** Se le dio con el caso de dos competidoras que forman círculo. El PO eligió la opción A: INV-07 no se aplica entre socias (`6c7ce33`).

## add-purchase-orders (tareas 2.2 y 2.3)

- El change se escribe en `12de69f`. El pedido es un objeto con dos vistas.
- **Pedido que nace de una oferta.**
  - Lo crea un trigger al aceptarse la oferta.
  - El trigger copia byte a byte el cifrado y las claves de la oferta.
  - Así, I-6 se cumple por construcción.
- **Pedido directo.** Lo crea `app.create_direct_order`, con estas comprobaciones:
  - copia idéntica de la fila de precio (T-11);
  - versión de clave vigente (I-K11);
  - un único error para todos los rechazos (T-35);
  - el navegador del proveedor comprueba el precio y su frescura (I-K8, T-13).
- **Máquina de estados.**
  - Cuatro estados, con `for update` (T-20).
  - Eventos inmutables que hacen de outbox, con autor (P-2, A-4, T-26) y sin campos comerciales (T-40).
- **Adjuntos.**
  - Bucket privado y sin update/delete (T-41).
  - El PO acepta Q-1..Q-7 de una vez (`aadce27`).
- Un hallazgo de interpretación lo resolvió el propio change con P-3: un acuerdo con pedido no se revierte, pero tras Cancelado sí (Q-6).

## HTML para el arnés (tarea 2.4)

- **Primera entrega (`9d13a49`).** Llamaba «v1.1» a INV-01 y a otras tres pantallas aprobadas del MVP que solo dibujaban una parte.
- **El PO lo para.** La pantalla nueva no puede sustituir a la aprobada, y el nombre traería problemas.
- **Causa.** El arnés guarda tareas y métricas por identificador (`harness/tasks/INV-01.json`). Reutilizar el identificador mezcla la medida del MVP con la de v1. Como `approved_html`, además, invita al Coder a rehacer la pantalla entera.
- **Corrección (`d11b4f7`).** Cada pantalla nueva lleva un identificador propio: SOC-01, INV-08, PED-01 y PED-02. Lo que solo añade piezas a una pantalla aprobada es un complemento `-C` con banda y etiquetas «Nuevo»: INV-01-C, MSG-01-C, MSG-02-C, SRCH-01-C y PANEL-01-C. La regla queda escrita en el `README.md` de la carpeta.
- **Verificación.** Un subagente revisó en el navegador las nueve pantallas a 1440×900, sin errores de consola ni desbordes.
- **Aprobación.** El 2-dic el PO aprueba los HTML tal como están: «procede a cierre tal y como está todo».

## Higiene y 2.6 (`22bbb75`)

- Las specs vigentes pasan a `## Requirements`. Se archivan los nueve `add-*` del MVP, `amend-e2ee-key-verifier` y `amend-srch01`.
- La `matriz.md` de `amend-srch01` pasa a `trazabilidad.csv`, con 21 filas.
- La pantalla del ámbito por usuario no entra en v1.

## Puerta de la fase 2 (2-dic)

- **Validación.** `openspec validate --all --strict` da 11/11, y los dos changes salen válidos.
- **Trazabilidad.** El script sale con 0: cada escenario tiene su fila. Son 99 filas en `add-trade-circles` y 76 en `add-purchase-orders`.
- **Amenazas altas (27).**
  - 18 tienen escenario en los changes. T-40 ya estaba cubierta por `order-events` («la outbox no lleva contenido comercial»), pero sin etiqueta, y se le puso el 2-dic.
  - T-02 y T-12 son riesgo aceptado.
  - T-01, T-31, T-32, T-34 y T-48 tienen prueba en lo ya construido.
  - **T-23 y T-33 tienen control pero no aserto.** Pasan a la fase 3.

## Corrección (2-dic, tarde)

- El PO no había aprobado los HTML de v1. «Procede a cierre tal y como está todo» se leyó como aprobación y no lo era.
- Se revoca en `DECISIONES-V1.md`; README de `ringworld-v1` y tareas 0.6 vuelven a «pendiente». La fase 2 sigue abierta.
- La 1.1 de `add-trade-circles` (`23573b6`) se hizo antes de la puerta. Se deja: no construye nada contra los HTML.
