# Medida 1.8 · Coste de los círculos en la lista de hilos y en la búsqueda

`add-trade-circles` tarea 1.8. Dos medidas sobre `ogdhyzgjjbbikjbkhxmu` (ringworld-e2e, eu-west-1):

- **A.** La de ADR-004 §9: hilos por círculo (`0086`).
- **B.** La de `design.md` §5, «su coste sobre 500.000 líneas se mide con la tarea 1.8»: la visibilidad del
  inventario entre socias (`0085`) con la rama TARIFA (`0088`).

## Umbrales, escritos antes de medir

**A**, copiado de `docs/ADR-004_Hilos_por_circulo.md` §9:

> la lista de hilos y la lectura de un hilo con 1.000 elementos no empeoran más de un 10 % en p95 frente a la misma
> consulta sin el predicado, con una empresa en 10 círculos.

**B**: `design.md` no tenía umbral. Este se escribió el 4-dic-2026 a las 11:12 UTC, antes de sembrar el inventario
y antes de cualquier número de B (Opus 5.5):

> Con 500.000 líneas publicadas de una proveedora, la búsqueda (`search_part_keys` más `search_offers`, página 1)
> hecha por una socia suya en un círculo con ámbito TODO, y por una socia en un círculo con ámbito TARIFA (con la
> mitad de sus referencias en tarifa), no empeora más de un 10 % en p95 frente a la misma búsqueda hecha por una
> empresa que la ve por el mercado; y las tres quedan por debajo de 1 s en p95, la octava parte del límite de 8 s
> de PostgREST.

La comparación es contra el mercado porque esa es la vía que existía antes de los círculos, con la misma
proveedora y el mismo inventario.

## A · Hilos

Medido el 4-dic-2026 (Opus 5.5) con `hilos-1.8/` (`medir.sql` y `correr.mjs`). Empresa M con una ADMIN y una
EDITOR de ámbito propio, en 10 círculos con 10 socias cada uno y 20 socias más; 120 hilos con 3 elementos y un
hilo con 1.000 elementos más. Tres variantes de la base, que cada llamada deja como estaban al terminar en error:
**sin** (las funciones y políticas de antes de la 0086), **con** (la 0086 tal cual) y **arr** (candidata: una
`circle_read_ids` directa sobre `circle_members`, sin pasar por `circle_access`). 900 muestras por caso y
variante, con el orden de las variantes rotando en cada llamada. Datos: `hilos-1.8/resultados-sin-arr-con.json`.
`resultados-con-sin.json` **no vale**: se tomó con la CI corriendo contra la misma base (`F-291`).

| Caso (p50 / p95, ms) | sin | con (0086) | arr |
|---|---|---|---|
| Lista, ADMIN | 3,74 / 3,91 | 5,13 / 5,39 (**+37,9 %**) | 4,50 / 7,10 (una llamada ruidosa) |
| Lista, EDITOR | 3,80 / 4,80 | 5,26 / 6,86 (**+42,9 %**) | 4,53 / 4,75 (−1,1 %) |
| Hilo de 1.000, ADMIN | 121,8 / 135,4 | 123,6 / 133,8 (−1,2 %) | 123,0 / 182,9 (una llamada ruidosa) |
| Hilo de 1.000, EDITOR | 131,9 / 190,0 (ruidosa) | 131,9 / 136,2 | 132,7 / 135,9 |

**Veredicto A: la lectura del hilo cumple; la lista de hilos no cumple** el 10 %. El coste es fijo y pequeño,
unos +1,4 ms por consulta, pero sobre una base de unos 4 ms es un +38–43 % en p95. El plan dice de dónde sale: el
InitPlan de `circle_read_ids()` (0,89 ms y 31 búferes) y un `BitmapAnd` con `threads_circle_idx` (unos 0,9 ms).
**arr** lo deja en la mitad (unos +0,75 ms): en p50 sigue por encima del 10 %, y en p95 el ruido de una sola
llamada no deja afirmarlo. El umbral no se reescribe.

## B · Inventario

Medido el 4-dic-2026 (Opus 5.5) con `inventario-1.8/`. Proveedora P con mercado y 500.000 líneas publicadas
(5 familias × 10.000 referencias, 8 marcas, 4 países); VM la ve por el mercado; VT es socia suya en un círculo
con ámbito TODO; VF, en un círculo con ámbito TARIFA y la mitad de los pares (referencia, marca) en la tarifa
(`circle_prices`). VT y VF no tienen mercado. Búsqueda `6205-12`: 60 claves y 1.110 ofertas (568 para VF).
Una muestra es `search_part_keys` más `search_offers` de la página 1. La siembra se retiró el mismo día y el
catálogo de e2e quedó comprobado: sin filas e18/e19 y la política de la 0088 en su sitio.

| Quién (p50 / p95, ms) | Muestras | Resultado | Frente al mercado (p95) |
|---|---|---|---|
| Mercado (VM) | 180 | 496 / 511 | — |
| Socia TODO (VT) | 180 | 468 / 476 | −6,9 % |
| Socia TARIFA (VF), 0088 | 0 | **no termina en 120 s** (límite de `database/query`), ni con una sola repetición | — |
| Socia TARIFA, variante «conjunto» (no aplicada) | 3 | 2.767 / 2.987 | +506 % |

Datos: `inventario-1.8/resultados-mercado-todo.json` y `resultados-tarifa-mercado-todo-conjunto.json`.

**Veredicto B: mercado y TODO cumplen** (por debajo de 1 s, y TODO no empeora); **TARIFA no cumple**, y la de la
0088 no es usable: con el límite de 8 s de `authenticated`, una socia con ámbito TARIFA de una proveedora grande
no puede buscar.

**Por qué.** El error sale en `tariff_line_visible` → `partner_circle_scopes` → `is_active_member`. La búsqueda
filtra con `part_key like '620512%'`, que no es *leakproof*; con RLS el planificador no puede usarlo antes de la
política, así que recorre las 500.000 líneas de P y evalúa la política en cada una. En la rama TARIFA eso es una
llamada a `tariff_line_visible` por fila, que es SECURITY DEFINER (no se expande) y recalcula
`partner_circle_scopes()` en cada llamada. El mismo recorrido completo es lo que cuesta medio segundo al mercado:
viene de la 0076 y no de los círculos, pero deja la mitad del presupuesto de 1 s gastada antes de empezar.

**Variante probada** (`inventario-1.8/variante-conjunto.sql`, dentro de la transacción de la medida y deshecha
con ella): la rama compara `(org_id, part_key, upper(btrim(brand)))` contra el conjunto de una
`app.partner_tariff_lines()` calculada una vez por consulta. Pasa de más de 120 s a unos 3 s y ve exactamente
la mitad (568 de 1.110). Sigue lejos del umbral. Lo que falta está en el recorrido: o la búsqueda deja de
recorrer el inventario entero de la proveedora (que el filtro por referencia llegue al índice, por ejemplo
con una búsqueda SECURITY DEFINER que aplique la visibilidad ella misma), o la tarifa se cruza por índice desde
`circle_prices` en vez de por fila desde las líneas.

## Qué queda

Las dos cosas que no cumplen necesitan una migración (0089) o que el PO acepte el resultado y lo deje escrito.
Ninguna de las dos se decide aquí. TARIFA es la que bloquea: sin arreglo, el ámbito TARIFA no sirve con un
inventario grande.
