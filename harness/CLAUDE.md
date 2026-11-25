# harness/ — instrumentación (movido desde CLAUDE.md §6 el 25-nov-2026)

> Se carga solo al trabajar bajo `harness/`. La raíz conserva un resumen de dos líneas en §6.

## Instrumentación (objetivo 4 del MVP)

- Registrar **cada** tarea del arnés en `openspec/mvp/harness-metrics.csv`: modelo,
  tokens in/out, coste, intentos hasta verde, si escaló a humano, minutos y **`ficheros`**
  (los que escribió el Coder, separados por `;`). Cada reintento es una fila propia.
  Convención del fichero: **ningún valor lleva coma** — se usa `;` — para que el CSV se
  parsee sin comillas.
- **El coste que se registra es el coste real de la llamada, y el cache hit se declara.**
  Una cifra con cache alto no se extrapola nunca a coste por pantalla en frío (F-011).
  `coste_usd` del CSV y `cost_usd` del JSON de métricas **tienen que coincidir**; si no
  coinciden, gana el JSON recomputado, no la copia a mano (F-010).
- Los hallazgos van a `openspec/mvp/findings-register.md`, clasificados como
  `SPEC-GAP` · `HARNESS` · `MODEL` · `INFRA` · `DESIGN`. Ese fichero es un **índice de una
  línea por hallazgo**; el detalle va en `openspec/mvp/findings/F-NNN.md`. Nunca se lee de
  corrido: por identificador.
