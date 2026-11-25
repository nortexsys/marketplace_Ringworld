# Propuesta · El método de trabajo de Ringworld con los modelos 5.5

**25-nov-2026 · Estado: propuesta, pendiente de decisión del PO.** No cambia nada hasta que cada punto
aceptado entre en `DECISIONES-V1.md`. Hasta entonces manda lo que dicen `CLAUDE.md` §3 y
`instrucciones_iniciales.md` §2.4 («seguiremos exactamente lo mismo que en ese proyecto»).

## Para qué sirve

El método de trabajo se diseñó en agosto, con Opus 4 de orquestador y un MVP de 15 días. Ahora trabajamos con
Opus 5.5, Sonnet 5.5 y Haiku 5.5, y empieza otro producto. Esta propuesta:

1. dice qué partes del método siguen ganándose el sitio y cuáles se crearon para compensar límites de modelos
   que ya no usamos;
2. presenta cada cambio como una decisión aparte, con su coste, cómo se mide y cómo se deshace;
3. deja fuera del método lo que **no** se toca: SDD, contrato de tests y E2EE.

## Lo medido, y contra qué

| Dato | Valor | Verificado contra |
|---|---|---|
| Intentos del arnés | 225, sobre 30 pantallas, del 5-ago al 16-nov-2026 | `openspec/mvp/harness-metrics.csv` |
| Modelo del Coder | `deepseek-v4-flash` en los 225 | ídem, columna `modelo` |
| Coste total del Coder | 9,33 USD | ídem, suma de `coste_usd` |
| Escalados a humano | 41 de 225 (18 %) | ídem, `escalado_a_humano` |
| Primer intento limpio | 7 «sí» frente a 14 «no» (en 204 filas vale «-»: no aplica o no se registró) | ídem, `primer_intento_limpio` |
| Experimento de dos brazos | los dos Coders escribieron código correcto; decidió la fiabilidad de la API | `experimento-dos-brazos.md` §8 |
| Settings de Claude Code hasta hoy | `model: sonnet` y `effortLevel: low`, globales | `~/.claude/settings.json` (corregido el 25-nov) |
| `CLAUDE.md` cargado en cada sesión | 22,6k caracteres → 13,2k | commit `1616e82` |
| Lectura obligatoria al arrancar | `ESTADO-V1.md` (120 líneas), `PROMPT-SIGUIENTE-SESION.md` (141) y seis documentos | los dos ficheros |

**Lectura:** el Coder sale barato (9 USD en tres meses). Lo caro está en otros tres sitios:
- los escalados, que acaba resolviendo a mano el hilo principal o el PO;
- la revisión a mano posterior;
- la ceremonia de contexto al principio de cada sesión.

Hasta hoy, además, el hilo principal arrancaba con el modelo pequeño y el esfuerzo mínimo.

## Lo que no cambia

- **SDD con OpenSpec:** changes, escenarios GIVEN/WHEN/THEN y `trazabilidad.csv`.
- **El Coder nunca escribe los tests que lo evalúan** (`CLAUDE.md` §3).
- **E2EE, RLS y la clave de VERA fuera del navegador** (§4), y **VERA solo responde desde sus herramientas** (§7).
- **La autoría honesta y los commits separados** entre Coder y revisión a mano (§1.6).
- **`git-ops` en Haiku para commit y push**, y el hook que lo obliga.
- **El umbral de la fábrica se escribe antes de medir** (`UMBRAL-FABRICA-V1.md` §5).
- Fuera de esta propuesta: el modelo de VERA y su paso a la UE (en stand-by por decisión del PO, 22-oct).

## Las decisiones que se piden

### D-A · Un brazo Sonnet 5.5 como Coder, en experimento y no como sustitución

- **Qué:** repetir el diseño de `experimento-dos-brazos.md` sobre la primera pantalla de Ringworld
  (Pedidos). Se mantienen la tarea, el contrato, los checks y el `MAX_ATTEMPTS`; solo cambia el Coder. El brazo
  Sonnet va en su propia rama y no se fusiona sin decisión.
- **Por qué:** DeepSeek se eligió por coste en agosto (`F-001`). Ahora, con 9 USD en tres meses, el coste no es
  lo que limita; los escalados (18 %) sí.
- **Qué se mide:** las ocho cifras del umbral, con atención a escalados y a minutos de revisión a mano.
- **Pregunta abierta:** `DECISIONES-V1.md` exige que el generador de código corra en la UE (DeepSeek vía
  Foundry UE). Hay que decidir si el brazo Sonnet va por un proveedor UE (Bedrock o Vertex) o si, por ser un
  experimento sin datos de cliente, puede ir por `api.anthropic.com`.
- **Cómo se deshace:** no se fusiona la rama.

### D-B · Un nodo Reviewer (Opus 5.5) antes de escalar a humano

- **Qué:** cuando el Test-runner deja la pantalla en rojo al final de los reintentos, el Reviewer lee el diff,
  el HTML aprobado y la salida de los checks, y devuelve una lista de causas. Esa lista se usa como feedback de
  un último intento. No escribe código ni tests.
- **Por qué:** `harness/README.md` dejó fuera Planner, Evaluator y Reviewer «hasta calibrar con datos de fallo
  reales». Esos datos ya existen: 41 escalados.
- **Qué se mide:** la tasa de escalado y el coste por pantalla antes y después, con el cache declarado (`F-011`).
- **Cómo se deshace:** el nodo se apaga con una bandera; el grafo de dos nodos sigue intacto.

### D-C · Un solo documento de relevo

- **Qué:** `ESTADO-V1.md` queda como único traspaso entre sesiones. `PROMPT-SIGUIENTE-SESION.md` se retira:
  repite lo que ya dicen ESTADO y `CLAUDE.md`, y dos copias del estado acaban contradiciéndose (`F-129`). Al
  arrancar se lee ESTADO §6 y §3, más lo que toque la tarea.
- **Por qué:** con los modelos 5.5 el riesgo no es olvidar: es empezar la sesión con miles de tokens de
  instrucciones que esa tarea no necesita.
- **Cómo se deshace:** el fichero sigue en el historial de git.

### D-D · Reglas con su porqué y sin énfasis

- **Qué:** reescribir `CLAUDE.md` §1 y §11 con este formato: la regla en una línea, el motivo en otra y el
  `F-NNN` como puntero. La historia del hallazgo se queda en su fichero. Se retiran «innegociable», ⛔ y la
  negrita repetida, salvo en las prohibiciones de seguridad (infraestructura de Bearingworld, claves, E2EE).
- **Por qué:** los modelos 5.5 siguen las instrucciones de forma más literal que Opus 4. El énfasis repetido
  los vuelve rígidos en casos que la regla no pensaba, y la historia les quita atención.
- **Cómo se deshace:** `git revert` del commit.

### D-E · Un reparto de modelos actualizado (`CLAUDE.md` §3)

| Trabajo | Modelo y esfuerzo |
|---|---|
| Arquitectura, esquema, RLS, criptografía, máquina de estados, ADR | Opus 5.5, esfuerzo `high` (`xhigh` en criptografía) |
| Changes de OpenSpec, escenarios, revisión de pantallas, VERA (herramientas) | Opus 5.5 o Sonnet 5.5, `high` |
| Exploración del código y búsquedas amplias | subagente `Explore` (Sonnet 5.5) |
| Commit, push y PR | `git-ops`, Haiku 5.5 |
| Coder del arnés | DeepSeek hasta que D-A tenga resultado |

- **Por qué:** el §3 vigente cita Opus 4.8 y lo escribió el arranque del MVP. Los settings globales ya no fijan
  modelo ni esfuerzo bajo (25-nov).
- **Cómo se deshace:** `git revert`.

## Orden sugerido

1. **D-C y D-D:** solo tocan documentos, se hacen en una sesión y no cambian nada medido.
2. **D-E:** en el mismo commit que D-D.
3. **D-A,** con la primera pantalla de Ringworld (después del change `add-purchase-orders`, `ESTADO-V1.md` §3).
4. **D-B,** solo si D-A no reduce los escalados por sí sola. Así cada cambio se mide por separado.

## Para decidir

- [ ] D-A, brazo Sonnet 5.5, y por qué proveedor
- [ ] D-B, nodo Reviewer
- [ ] D-C, relevo único
- [ ] D-D, reglas con su porqué
- [ ] D-E, reparto de modelos
- [ ] Enmienda a `instrucciones_iniciales.md` §2.4: la metodología cambia en los puntos aceptados
