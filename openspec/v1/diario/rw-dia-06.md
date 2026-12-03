# Ringworld · día 9 · 2 y 3-dic-2026

La sesión arranca el 2-dic con la fase 3 como siguiente paso del relevo y acaba el 3-dic con la **fase 2 cerrada de
verdad**: el PO aprueba los nueve HTML de v1 después de revisarlos y de cambiar el diseño de los precios de círculo.

## Tarea 1.1 de add-trade-circles (`23573b6`)

- Aserto de catálogo T-21 al final de `01_schema_smoke.sql`. Comprueba dos cosas sobre las funciones `security definer`
  de `app` y `public` (salvo las de extensiones):
  - que todas fijan `search_path`;
  - que ninguna pone `pg_temp` el primero.
- En verde con `0001`–`0083`: 83 funciones. Probado en rojo en un Postgres aparte con una función sin ruta y otra con
  `pg_temp` delante.
- Se hizo antes de que el PO aprobara los HTML (`F-287`). Se deja: no depende de ellos.

## La aprobación que no lo era (`f45bbcd`, `F-287`)

- El cierre del 2-dic (`84fc61c`) dio los HTML por aprobados a partir de «procede a cierre tal y como está todo».
- El PO lo corrige: «todavía no he aprobado los HTML y por lo tanto no se continúa avanzando de fase».
- Se revoca en `DECISIONES-V1.md` (fila tachada, con la corrección encima), en el README de `ringworld-v1`, en las tareas
  0.6 y en el relevo.

## Preguntas del PO y lo que cambiaron

1. **Canales de ingesta con círculos.** Se responde con ADR-003 D-5 y `add-trade-circles` §7:
   - la web, el Excel y el correo traen stock;
   - el precio de círculo solo entra cifrado desde el navegador.
   - Quedan abiertos el puente como canal de precio y una contradicción entre ADR-003 §13.3 y ADR-005 Q-5 (manda ADR-005).
2. **Mercado más dos círculos, desde el cliente.** Pensándolo como el cliente que carga el inventario sale `F-288`: el
   precio atado a `line_id` se perdía con cada recarga en «Reemplazo total».
   - Propuesta: un solo stock y una tarifa por círculo.
3. **Precios distintos por círculo.** Una tarifa por círculo. Si una empresa comparte varios círculos con el proveedor,
   ve los dos precios. El PO elige la **opción a**: ve un precio por círculo y pide dentro de uno.
   - Aplicado en `8cbc4e6`: ADR-005 §14 (E-1..E-7); `add-trade-circles` §1, §5, §7 y Q-7; dos requirements nuevos;
     `add-purchase-orders` §4; INV-08 e INV-01-C rehechas.
4. **INV-08.** El PO pregunta para qué sirven «Copiar de otro círculo» e «Importar tarifa», y para qué enseñar filas con
   inventarios de miles de líneas. Se aplica en `e2338f9`:
   - se quita la copia;
   - se añade «Descargar tarifa»;
   - la pantalla abre con un resumen por círculo (metadatos) y la tabla vacía; las filas, y su descifrado, solo al
     buscar o al filtrar.
5. **Orden de compra al pedir.** Hoy se adjunta en la ficha del pedido (PED-02), no en «Pedir». Se propone añadirla al
   diálogo y el PO dice «No, déjalo así».

## Cierre

- 3-dic: el PO aprueba los nueve HTML («todos los html aprobados. Ahora si, indicalo en estado»). Fase 2 cerrada; abre
  la fase 3.
- Revisión en el navegador integrado, por subagente, a 1440×900. Encontró un desborde que ya estaba en el diálogo
  «Editar» de INV-08 y un texto de paginación fijo; los dos se corrigieron.
- Comprobado al cerrar:
  - `openspec validate --all --strict` da 11/11 y los dos changes salen válidos;
  - la trazabilidad de los dos changes sale sin problemas.
