# `harness/` — el arnés del MVP

> **Nota.** Este README es del arnés del MVP (agosto de 2026). El arnés sigue en uso en V1 y desde entonces
> ha medido cientos de intentos; los resultados están en `openspec/mvp/harness-metrics.csv` y el estado
> vigente en [`openspec/v1/ESTADO-V1.md`](../openspec/v1/ESTADO-V1.md).

Grafo LangGraph de **dos nodos**: Coder + Test-runner. Ni uno más. Planner, Evaluator,
Reviewer y Escalation quedan fuera del MVP (`Plan §6`) porque sus umbrales se calibran
con datos de fallo reales, que es justo lo que estos 15 días van a generar.

Las decisiones y su porqué están en
[`openspec/mvp/Dia-04_decisiones_arnes.md`](../openspec/mvp/Dia-04_decisiones_arnes.md).
Aquí solo va cómo se usa.

```
harness/
├── dia-03-catalogo/   ← la corrida del día 3, intacta. Es la evidencia de F-022
├── core/              ← extraído de run_coder.py sin cambiar lógica
│   ├── llm.py         ← cliente + contabilidad de tokens (F-005)
│   ├── pricing.py     ← tabla de precios y coste (F-010, F-011)
│   ├── parse.py       ← ===FILE:=== / ===ENDFILE===
│   └── metrics.py     ← el JSON del intento, y el CSV derivado de él
├── graph/
│   ├── state.py       ← estado y MAX_ATTEMPTS
│   ├── checks.py      ← C3 (paleta) y C4 (idiomático), puros
│   ├── nodes/         ← coder.py · test_runner.py
│   └── run.py         ← compila el grafo y lo lanza
├── tasks/             ← una tarea por pantalla, formato congelado
└── tests/             ← dry_run.py · test_checks.py
```

## Correr

```bash
python -m harness.graph.run harness/tasks/MSG-01.json
```

Antes de gastar un token, en seco — Coder y npm simulados, cero coste:

```bash
python -m harness.graph.run harness/tasks/MSG-01.json --seco
```

`--seco` valida primero **la tarea que recibió**, no un fixture propio (`B-007`,
`F-042`): que los ficheros de `inputs` y de `acceptance` existan en el repo, que
`outputs` no esté vacío y que `component_api` cubra cada `.tsx` de `outputs`. Si
algo falta, para ahí — código 1, cero llamadas al grafo — antes de que una tarea
mal formada revienta con el modelo ya pagado. Solo si la tarea es válida sigue con
los tres escenarios de siempre (ciclo, tope de intentos, CSV).

Y las piezas puras, que no tocan ni red ni npm:

```bash
python -m harness.tests.test_checks
```

### El plazo de pared (`--plazo`)

Cada **paso** del grafo —una llamada al modelo, o una tanda de checks— corre bajo un plazo
de **1200 s** contado por un hilo de este mismo proceso. Al vencer, el arnés vuelca lo que
ya tenía medido, suelta el cerrojo y sale con **código 4**, que no es ninguno de los otros:
0 verde, 2 escalado, 3 cerrojo ocupado.

```bash
python -m harness.graph.run harness/tasks/MSG-01.json --plazo 900
python -m harness.graph.run harness/tasks/MSG-01.json --plazo 0   # sin límite
```

Los 1200 s no son redondos: la llamada más larga medida son **781 s** (`SRCH-01`,
remedición 04, intento 1), así que dejan un 54 % de margen sobre lo peor visto. Si se sube
una tarea que legítimamente tarde más, hay que subir esto — un plazo que corta una corrida
sana es peor que no tenerlo.

⚠ **`--plazo 0` deja un cuelgue sin límite.** El 29-ago `SRCH-01` estuvo nueve horas parada
en la primera llamada, con `urlopen(timeout=300)` puesto y sin que saltara: un timeout de
socket acota cada operación de socket, no la llamada entera (`F-119`, `F-122`).

## Lo que hay que saber antes de tocar nada

**El ciclo.** `coder → test_runner → ¿verde?`. Verde sale; rojo vuelve al Coder con el
feedback; al **tercer** intento escala al humano, marca `escalado_a_humano = si` en el CSV
y sale con código 2. No hay nodo Escalation, así que escalar es parar y decirlo — y ese
dato es el que `Plan §11` pide medir.

**El veredicto lo escribe el Test-runner, no la arista.** Una función de enrutado de
LangGraph decide por dónde salir pero no toca el estado; si el escalado viviera solo en la
arista, el estado final diría `en_curso` y el CSV se quedaría sin la marca.

**El Coder no ve los tests.** No solo no los escribe (`CLAUDE.md` §3, regla innegociable):
si los ve, escribe para el test. Los tests de aceptación los escribe Claude Code **antes**,
en un commit propio (`CLAUDE.md` §1.6).

**El Test-runner no lleva LLM.** Ejecuta procesos y lee códigos de salida. Es la lección de
`generate_screen.py` en `Plan §6`: un LLM revisando la salida de otro LLM sin verdad de
referencia. El modelo que `CLAUDE.md` §3 asigna a este nodo queda sin usar, a propósito.

**El feedback al Coder es salida cruda.** Compilador, test, nombre del token infractor.
Nada redactado: un feedback redactado inyecta la solución y el intento 2 deja de medir al
Coder.

**Un check que no puede ejecutarse es rojo** (F-015, que ya dio dos verdes falsos), y
**C3 se valida contra §1.1 + §1.4 + §1.5** del sistema de diseño, nunca contra §1.1 a secas
(F-003, que ya rechazó output correcto una vez).

**C5 no está aquí.** "¿Lo mantendrías?" lo contesta el PO. El grafo llega a C4.

## El nodo Reviewer (D-B, 25-nov-2026), apagado por defecto

```bash
python -m harness.graph.run harness/tasks/MSG-01.json --reviewer   # o HARNESS_REVIEWER=1
```

Con la bandera, un rojo en el intento `MAX_ATTEMPTS` no escala todavía: el Reviewer
(`claude-opus-5-5`, esfuerzo `high`) lee el diff del último intento contra `HEAD`, el HTML
aprobado, los tokens y la salida cruda de C1–C4, y devuelve causas probables con su
evidencia. Esas causas van **detrás** de la salida cruda como feedback de **un** intento
más del Coder; si vuelve a salir rojo, escala. El Reviewer no escribe código ni tests (su
esquema de salida no tiene sitio para ello) y no decide el veredicto. Si su llamada falla o
se niega, la corrida escala igual que sin él. Sin la bandera, el grafo es el de dos nodos.

Código: `graph/nodes/reviewer.py` (prompt y nodo) y `core/reviewer_llm.py` (cliente,
tarifa y contabilidad de la cache). El prompt lleva dos bloques de sistema con
`cache_control`: las instrucciones, idénticas en toda tarea, y el contexto de la tarea
(HTML y tokens); el diff y los checks van en el turno de usuario.

**Medida.** La llamada del Reviewer es una fila propia del CSV y su JSON es
`reviewer_tras_intento_N.json`. La columna `reviewer` dice el papel de cada fila:
`apagado` · `encendido` (intentos 1..3 con la bandera puesta) · `revision` (la llamada de
Opus; `intentos` es el intento que revisó) · `tras-revision` (el intento extra, que mide
Coder + Reviewer y no se agrega con los demás) · `-` (filas anteriores al 25-nov).

`ANTHROPIC_API_KEY` es obligatoria con la bandera puesta y se comprueba antes del primer
intento pagado. Tarifa por defecto (USD por millón, 2026-11-03): `RV_PRICE_IN` 4,00 ·
`RV_PRICE_CACHE_WRITE` 5,00 · `RV_PRICE_CACHE_READ` 0,20 · `RV_PRICE_OUT` 20,00. Sin
`fallbacks` a otro modelo: re-facturaría a otra tarifa dentro de la misma llamada y el
coste registrado dejaría de ser el de Opus 5.5.

## Variables de entorno

`DEEPSEEK_API_KEY` es obligatoria. `DS_PRICE_IN_HIT` · `DS_PRICE_IN_MISS` · `DS_PRICE_OUT`
tienen valor por defecto de la tarifa verificada el 25-nov-2026 (F-286) y **el arnés no arranca si alguna está a cero**
(F-010). Ninguna clave en ningún fichero, nunca (`CLAUDE.md` §1.1).

---

## Coste de orquestación (28-ago, F-113)

`harness/core/orchestration_metrics.py` mide lo que este arnés no mide: el coste de las
sesiones de Claude Code que diseñan el esquema, escriben el cifrado y revisan cada
entrega — lo que la Tabla 5 del plan (v2.3) llama **"el modelo de orquestación… no está
instrumentado en ninguna parte"**.

```bash
python -m harness.core.orchestration_metrics
```

Escanea las transcripciones de `~/.claude/projects/` de **todos los worktrees vivos de
este repo** (vía `git worktree list`, no un directorio supuesto) y escribe
`openspec/mvp/orchestration-metrics.csv`, una fila por (sesión, modelo).

**Es un precio-sombra, no una factura.** El proyecto paga Claude Code por suscripción
(Max/Pro): no hay coste marginal real por sesión. Lo que calcula este módulo es "cuánto
costaría facturado por token, a la tarifa pública de la API" — la tarifa vive en
`harness/core/orchestration_pricing.py`, con el mismo `PRICE_TABLE_DATE` y aviso de
caducidad que `pricing.py`. Es la única cifra que permite comparar "cuánto costó
orquestar esta pieza" con "cuánto costó generarla" (`harness-metrics.csv`), medidos con
el mismo criterio.

⚠ `fecha` es el día del primer turno de la sesión, no cada día que abarcó — una sesión
larga que sigue abierta días después de empezar concentra su coste en el día de
arranque. Vale para comparar sesión contra sesión; no para una serie diaria fiable.

---

## Los dos registros de medida, y cuál responde a qué (F-033, 12-ago)

| Fichero | Una fila por | Responde a |
|---|---|---|
| `openspec/mvp/harness-metrics.csv` | **intento** | coste, tokens, caché, minutos, y **qué checks miraron y cuáles no** |
| `openspec/mvp/harness-review.csv` | **corrida** | **la métrica del objetivo 4**: líneas tocadas en la revisión a mano sobre líneas del artefacto, y ficheros sin tocar |

**«Intentos hasta verde» ya no es la cifra con la que se decide si el arnés sirve en V1.**
No porque estuviera mal medida, sino porque **es frágil por construcción**: mide el bucle
tanto como al modelo, y el bucle estuvo roto tres días sin que nadie lo notara (F-064) más
otro con la entrada corrompida por códigos de color (F-068). De las 24 filas de intento
sobre pantallas, solo **3** las produjo un instrumento que hoy creemos sano.

Las dos medidas de `harness-review.csv` **han sobrevivido a los cuatro problemas** porque no
dependen ni del bucle ni de la rúbrica. Y cada fila lleva `commit_artefacto` y
`commit_revision`: **se recomputan desde git**, no hay que fiarse de que alguien las tecleara
bien.

### El tercer estado de un check

`verde` · `rojo` (miró el artefacto y dijo que no) · `inejecutable` (**no llegó a mirar**).

Para **decidir** los dos últimos son fallo, y eso no ha cambiado (F-015): una corrida con un
check ciego no se da por buena. Para **medir** son cosas distintas, y solo `rojo` dice algo
del modelo.

⚠ **No se deduce del código de salida.** Comprobado sobre las corridas guardadas:
`MSG-01/corrida-01` salía con **127** (comando no encontrado) pero `corrida-02` con **1** —
vitest arrancó, dijo *"No test files found"* y devolvió 1, **indistinguible de un test que
falla de verdad**. Cada check lo declara en el sitio donde sabe que no miró; el código de
salida es solo la red de seguridad.
