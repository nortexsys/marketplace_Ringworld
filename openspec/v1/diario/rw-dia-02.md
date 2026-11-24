# Ringworld · día 2 · 24-nov-2026

Los días de Ringworld se cuentan desde el arranque (día 0, 21-nov) y llevan el prefijo `rw-` para no
chocar con los `dia-NN` de la base. El día 0 no tiene fichero: su detalle está en `c0f2cae` y `12e2417`.
El día 1 (23-nov) fue solo instalar el plugin EGM (`17788e8`).

## Qué pidió el PO

Un estudio de situación: no tenía claro si existían specs de ADR-003 ni si los cambios de frontend
para los pedidos de compra tenían spec, y pidió poner orden y actualizarlo todo.

## Qué se encontró

1. **Pedidos no existe fuera de los documentos.** Ni pantalla, ni ruta, ni migración, ni change de
   OpenSpec. Se buscó en el código, en los artifacts de claude.ai y en las sesiones de Claude Code
   anteriores. La única especificación es ADR-003 D-9 más el encargo (`instrucciones_iniciales.md` §3).
2. **Los «cambios de frontend» recientes son los de Hilos** (pestañas Mensajes, Soy cliente y Soy
   proveedor, etiqueta de referencia, sin leer), hechos en la base y terminados el 20-nov, a partir de
   `docs/Cambios_Frontend_Hilos.md`. **Esos sí tienen spec**: el change
   `amend-msg-hilos-pestanas-y-etiqueta` se archivó en `specs/messaging-and-negotiation` el 20-nov. Son
   el patrón que la pantalla Pedidos debe copiar, pero no son Pedidos.
3. **ADR-003 no tiene specs.** Está aceptado y en v2.2, pero no hay capability ni change. Su §11.6 ya lo
   dejaba pendiente.
4. **Dos líneas de arquitectura sin cruzar.** El 23-nov se escribió en claude.ai «Portal de socios
   habituales sobre BearingWorld» (copia sin versionar en `openspec/`). Recomienda Círculos como modo
   dentro de Bearingworld y descarta el fork, cuando el fork ya se había hecho el 21-nov. Recoge cuatro
   decisiones del PO del 23-nov (cada empresa paga su parte; no distribuidores solo en círculos; quien
   sale pierde las conversaciones del círculo; se ve el precio del inventario dentro del círculo) y una
   quinta aprobada (pedido directo dentro del círculo, que enmienda ADR-003 D-9). Ninguna está en
   `DECISIONES-V1.md`. A la vez destapa un hueco de ADR-003: Ringworld son «círculos privados», pero el
   esquema del §6 no tiene objeto círculo.
5. **El push y la CI, que el relevo daba por pendientes, ya están:** `mvp/bootstrap` es la rama por
   defecto y la CI sale verde en lo que corre (app, esquema, arnés); lo demás se salta por
   `RINGWORLD_INFRA`.
6. **Higiene de OpenSpec heredada:** nueve changes `add-*` del MVP que nunca se retiraron, un amend
   aceptado sin archivar y otro a falta de una tarea.

## Qué se hizo

- `ESTADO-V1.md` reescrito con lo anterior y un orden de trabajo nuevo, que pone primero la decisión de
  rumbo sobre Círculos.
- No se tocó código, ni specs, ni el documento «Portal de socios» (es del PO: se versiona o se retira
  según lo que decida).

## Segunda parte: el Portal manda

El PO, tras leer el estudio: *«El documento Portal de socios habituales es imperativo y manda sobre el
resto»*. En consecuencia:

- Se registran en `DECISIONES-V1.md` la precedencia y las siete decisiones de Círculos del 23-nov.
- ADR-003 pasa a v2.3 con un §13 que cruza el Portal con el ADR, cosa que el Portal no había hecho:
  queda enmendado D-9 (pedido directo), I-6 (el pedido puede nacer de condiciones pactadas), «un hilo
  por par» del §6 (hilos marcados por círculo), el esquema (objetos de círculo) y el precio del
  inventario (clave por círculo, con ADR propio). El zero-knowledge no se enmienda.
- `CLAUDE.md` nombra el Portal como documento rector.
- El Portal se versiona tal cual, sin tocar su texto.
- Queda una contradicción que solo puede cerrar el PO: el Portal descarta el fork, y el fork es este
  repositorio. Y falta `add-trade-circles`, que el Portal cita y no está.

## Tercera parte: se construye en Ringworld

El PO: *«Esta carpeta y este repositorio heredan todo, a partir de ahora son proyectos INDEPENDIENTES.
Nosotros nos centramos en RingWorld y nos olvidamos de BearingWorld»*. Cierra el primer punto de
ADR-003 §13.2: los Círculos se construyen aquí, como modo dentro de la única app y base de Ringworld.
`add-trade-circles` no existe en ninguna parte y se escribe aquí. El PO confirma lo que encontró el
estudio: no hay specs de pedidos ni de devoluciones.

## Cuarta parte: condiciones pactadas y una línea con dos audiencias

El PO elige la opción a: el pedido directo se hace al precio del inventario. Y señala un caso que no
estaba contemplado: el mismo inventario se publica con precio para el círculo y sin precio para el
resto. Comprobado en el código que la mitad «sin precio» ya es así: la importación no acepta precio
(`0044`), `unit_price_ciphertext` está siempre vacío (`0002`) y un test prohíbe la columna de precio en
la tabla de resultados. La mitad «con precio» es nueva. Se registra la decisión y se dejan en ADR-003
§13.2 los cuatro casos que faltan: un precio o uno por círculo, stock solo para el círculo, línea sin
precio y salida de un socio.

## Quinta parte: los cuatro casos, cerrados

El PO cierra los casos de una línea con dos audiencias: precio por círculo desde la primera versión
(no acepta la recomendación de un único precio), stock solo para socios, sin precio no hay pedido
directo, y recifrado automático desde el navegador del siguiente socio que entre cuando sale uno.
ADR-003 §13.3. Para el design del change quedan dos detalles de forma: cómo se teclean varios precios
y si «solo socios» apunta a círculos concretos.
