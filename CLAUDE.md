# Ringworld — Reglas de proyecto (base heredada de Bearingworld.io V1)

> ⛔ **SPIN-OFF DEL 20-NOV-2026. LEE ESTO ANTES QUE NADA.** Este repositorio es **Ringworld**
> (`nortexsys/marketplace_Ringworld`), nacido de Bearingworld.io en el commit `1752bc1`. El resto
> de este fichero se hereda tal cual, y **todo lo que diga de infraestructura es de Bearingworld**:
> los proyectos de Supabase `troxminloxkjwihwfevs` y `ogdhyzgjjbbikjbkhxmu`, la ruta
> `C:\Users\admin\proyectos\Bearing.io\BearingWorld.io\app\.env`, el proyecto de Vercel
> `rin-world-io` y sus secretos. **Nada de eso se usa desde aquí: ni lectura, ni SQL por el MCP,
> ni despliegue, ni `demo:reset`, ni e2e.** Escribir ahí es escribir en la producción de otro
> producto con clientes reales, y no tiene vuelta atrás.
>
> Ringworld **todavía no tiene infraestructura propia**. Hasta que el PO la cree y la anote aquí,
> los refs del código son marcadores (`RINGWORLD_REF_PROD_PENDIENTE`, `RINGWORLD_REF_E2E_PENDIENTE`)
> y la CI no ejecuta ni la paridad de migraciones, ni el e2e, ni los despliegues: los bloquea la
> variable de repositorio `RINGWORLD_INFRA` mientras no valga `lista`. **Antes de cualquier
> operación contra una base o un despliegue, comprueba que el destino es de Ringworld. Si no lo
> es, para.**
>
> **Documento rector: `openspec/Portal de socios habituales sobre BearingWorld.md`. Manda sobre
> todo lo demás, ADR-003 incluido** (PO, 24-nov-2026). Documento fundacional, enmendado por él en su
> §13: `docs/ADR-003_Capa_de_integracion.md`. Estado del día:
> `openspec/v1/ESTADO-V1.md`. Encargo del PO: `instrucciones_iniciales.md`.

Plataforma B2B de distribución de rodamientos industriales. Búsqueda conversacional
(**VERA**, Claude Sonnet 5) sobre arquitectura **zero-knowledge** E2EE para precio,
cantidad y negociación entre organizaciones. Metodología: SDD con OpenSpec.

Este fichero es el contrato de trabajo del proyecto y se carga en cada sesión. El MVP se
cerró el 18-ago-2026 (`openspec/mvp/CIERRE-MVP.md`); desde el 22-ago estamos en **V1**, que es
**fábrica, no producto**: se construye y se mide el arnés (`harness/`) que genera pantallas
con un Coder externo. **El estado del día está en `openspec/v1/ESTADO-V1.md`** (§11 dice
cómo se lee y cómo se escribe).

---

## 1. Reglas no negociables

1. **Ninguna API key en ningún fichero versionado, nunca.** El repo es
   público/compartido: ni en código, ni en configs, ni en un `.env` que se suba.
   Las claves viven en dos sitios y solo en dos — **§10 dice cuál es cuál y no hay que
   adivinarlo**:
   - **`app/.env`** (ignorado por git) → todo lo del proyecto Supabase y las cuentas de
     prueba. **Es lo primero que se mira antes de tocar Supabase.**
   - **Entorno de usuario** (`os.environ` / `process.env`) → `SUPABASE_SERVICE_KEY` ·
     `DEEPSEEK_API_KEY` · `LANGSMITH_API_KEY`.

2. **Nomenclatura Rinworld_ ↔ Bearingworld.io.** Los ficheros se llaman `Rinworld_*`
   (herencia del repo `RinWorld.io`), pero **todo el contenido visible al usuario**
   (title, h1, textos, VERA, tooltips) dice siempre **"Bearingworld.io"**.
   Nunca al revés: jamás sustituir "Bearingworld.io" por "Rinworld" en contenido.

3. **Contrato aprobado = solo lectura.** No mover, renombrar ni editar:
   - HTML de `openspec/design-gui/specs y html aprobados/` (sirven GitHub Pages con
     rutas relativas — moverlos rompe producción).
   - Specs de `openspec/specs/` (9 capabilities cerradas).
   Son referencia de reproducción fiel, no material de trabajo.

4. **Commit + push tras cada bloque completado, sin pedir confirmación.** El PO prueba en
   el entorno desplegado (Vercel) o en su localhost; un cambio sin pushear es invisible
   para él. **Se empuja a `mvp/bootstrap`** (rama por defecto y la única que despliega);
   `main` está congelada en `43bb222` y solo sirve los prototipos de GitHub Pages.
   **El commit, el push y los PRs los ejecuta el subagente `git-ops` (Haiku,
   `.claude/agents/git-ops.md`), no el hilo principal**; un hook de `PreToolUse` bloquea
   `git commit`/`git push`/`gh pr create` fuera de él. El hilo principal le pasa ficheros,
   mensaje y trailer de autoría (§1.6).

5. **Repo correcto.** Este repo (Ringworld, remoto `github.com/nortexsys/marketplace_Ringworld`)
   es propio e independiente. `C:\Users\admin` es otro repo git mal configurado que se
   traga todo lo que cuelga de él: verificar `git rev-parse --show-toplevel` antes de
   commitear y no dejar caer cambios del MVP en ese repo padre.

6. **Autoría honesta en los commits.** El objetivo 4 del MVP es medir qué produce el
   arnés; si la autoría se mezcla, la medición no vale.
   - Código generado por el Coder → trailer
     `Co-Authored-By: deepseek-v4-flash <coder@harness.local>`.
   - Código escrito por Claude Code → trailer `Co-Authored-By` del modelo de Claude
     correspondiente. Nunca atribuir a Claude lo que escribió el Coder, ni al revés.
   - **Nunca mezclar código del Coder y código a mano en el mismo commit.** Van en
     commits separados, aunque pertenezcan a la misma tarea: primero el artefacto del
     Coder tal cual sale, después las correcciones a mano. Así el diff del segundo commit
     *es* la medida de cuánto hubo que arreglar.
   - **Los commits previsiblemente rojos llevan `[skip ci]`, con el motivo en el
     cuerpo** (F-063, decidido por el PO el 12-ago). Construir una pantalla por el arnés
     deja **dos commits que la CI no puede pasar por diseño**: el contrato de aceptación
     en rojo contra los esqueletos, y el artefacto del Coder antes de revisarlo. Si esos
     dos corren la CI, el rojo deja de significar nada — y un rojo que no significa nada
     es peor que no tener CI. **La CI entera va en el commit de la revisión a mano**, que
     es el primero que puede estar verde. No se pierde cobertura: se pierde ruido.
     **Un artefacto que sale verde del arnés no lleva `[skip ci]`**: si puede pasar, pasa.
   - Precedente documentado: `0623451` incumple esto y no se reescribe (ver F-009).

---

## 2. Estructura

Monorepo: `openspec/` (specs, fuente de verdad), `app/` (React + Vite + TS), `harness/` (el arnés),
`supabase/` (migraciones, siembras, tests de esquema). Specs y Coder en el mismo repo para que el arnés lea
y escriba en la misma pasada. Los HTML del prototipo no se tocan (§1.3).

---

## 3. Reparto de modelos (stack v1.2)

Se reparte por **coste del fallo**, no por dificultad.

- **Claude Opus 4.8 / Claude Code** → arquitectura y piezas donde el fallo es caro o
  silencioso: esquema de datos, RLS y políticas Supabase, wiring de Realtime, rebanada
  E2EE, máquina de estados de la oferta, herramientas de VERA y su orquestación.
- **DeepSeek-V4-Flash** (`deepseek-v4-flash`, DeepSeek oficial vía `DEEPSEEK_API_KEY`) →
  nodos Coder y Test-runner: alto volumen y mecánico con verdad de referencia visible
  (HTML aprobado → React, GIVEN/WHEN/THEN → Playwright, siembra de catálogo). Sustituye a
  GLM-5.2/DeepInfra del plan original (cambio por coste, decidido en SP-1 el 5-ago-2026;
  ver `openspec/mvp/findings-register.md` F-001).
- **VERA en producción** → **Claude Sonnet 5** (`claude-sonnet-5`, desde el 14-oct-2026, PO).
  Es la decisión de V1 (`DECISIONES-V1.md`, «VERA en producción») y sustituye al Sonnet 4.6
  del MVP (QA-A00-06). Hoy por `api.anthropic.com`; el paso a Vertex/Bedrock UE (entregable 6)
  está **en stand-by por decisión del PO (22-oct): no se propone ni se pregunta por él**. No se cambia por decisiones de testing/caching.

**Regla de integridad, innegociable:** **el Coder nunca escribe los tests que lo evalúan.**
El test es el contrato entre Planner y Coder; si el mismo modelo escribe prueba y código,
la prueba deja de verificar.

---

## 4. Seguridad y E2EE

- Los campos comerciales (precio, cantidad, plazo, transporte) van **cifrados**; el
  estado de la oferta y los timestamps son metadatos en claro (RNG-VND-01). Ninguna vista
  agregada muestra campos E2EE fuera del hilo cifrado.
- La clave de VERA (Sonnet 5) **nunca** llega al navegador: se usa vía Edge Function
  proxy en Supabase. Punto no negociable, no es un detalle de MVP.
- En el MVP las claves E2EE viven en memoria de sesión y se pierden al recargar: **sin
  backup, recuperación, passphrase ni rotación**. Es correcto para el MVP y **no debe
  confundirse con una implementación de ADR-001** (que sí las exige en V1).

---

## 5. Testing y prompt caching (contrato)

- **Mockeo obligatorio:** todos los tests unitarios mockean el cliente LLM. Solo los
  tests `@pytest.mark.integration` hacen llamadas reales, y **nunca en CI automático**.
- **Prompt caching de VERA:** el system prompt separa bloque estático (`cache_control`)
  del bloque dinámico desde el primer commit de código, no como optimización posterior.

---

## 6. Instrumentación (objetivo 4 del MVP)

Cada tarea del arnés deja fila en `openspec/mvp/harness-metrics.csv` (coste real, cache declarado) y cada
hallazgo, fila en `findings-register.md` + `findings/F-NNN.md`. **El detalle está en `harness/CLAUDE.md`;
léelo antes de registrar una métrica o un hallazgo.**

---

## 7. Riesgo #1 — VERA inventando datos

Sonnet responde con fluidez impecable tenga o no la herramienta para saberlo. El
fallo grave no es el silencio, es afirmar con aplomo un dato falso delante del socio.
Defensa única: **VERA responde exclusivamente desde el retorno de sus herramientas** y
dice "no tengo ese dato" en cuanto sale de ahí.

---

## 8. Detalles de UI

- **Logo:** `<img src="intentologo.png" style="height:46px;width:auto">` (fichero externo;
  el logo en base64 no renderiza — no usarlo).
- **Sistema de diseño:** fuente única en `openspec/architecture/design-system.md`
  (tokens, layout del shell, componentes, protocolo de verificación). Todo componente
  React usa esos tokens, no valores inventados.

---

## 9. Documentos de referencia

Se leen **cuando la tarea toca el tema**, no al arrancar:

- `openspec/v1/UMBRAL-FABRICA-V1.md` — **antes de tocar la fábrica o medir una pantalla.** Es
  el umbral escrito antes de medir y no se reescribe después de ver un resultado.
- `openspec/v1/DECISIONES-V1.md` — todas las decisiones de V1, con quién y cuándo.
- `openspec/v1/FUNDACION-V1.md` — los seis entregables de infraestructura.
- `docs/ADR-002` §10 (Q-1), **entero**, antes de tocar mensajería o reparto de claves.
- `docs/ADR-001` / `openspec/architecture/ADR-001_E2EE_Key_Backup_1.md` — criptografía.
- `openspec/v1/entornos.md` — CI/CD y mapa de entornos.
- `openspec/v1/vera-vertex-eu-migracion.md` — antes de tocar `vera/index.ts`.
- `openspec/mvp/CIERRE-MVP.md` — acta del MVP; **lee primero su bloque de corrección**.
- `openspec/gaps-register.md` · `openspec/product-decisions.md` — debates de producto.

---

## 10. Supabase

> ⛔ **En Ringworld esto aún no existe** (aviso de cabecera): ni proyecto, ni credenciales, ni MCP contra una
> base nuestra. La referencia de método heredada de Bearingworld —dónde viven las credenciales, por qué el SQL
> va por el MCP y no por la CLI, nombres de columna que se suelen adivinar mal, el estado de demo efímero— está
> en `docs/referencia/infra-bearingworld.md`. **Sus refs y rutas son de Bearingworld y no se usan.** Léela
> antes de la primera consulta en cuanto el PO cree la infraestructura de Ringworld, y reescribe esta sección.

---

## 11. El relevo, sus reglas y el ritual de cierre

### 11.1 Al arrancar

1. `openspec/v1/ESTADO-V1.md`: primero su §6 (lo que no se sabe) y después su §3 (lo que toca).
2. Lo de §9 que toque la tarea, y nada más. `findings-register.md` y `diario/`, solo por
   identificador o por fecha.

Si la sesión arranca en un worktree viejo (sin `harness/` ni `app/`), la skill `cierre-relevo` dice cómo ponerlo al día.

### 11.2 Las cinco reglas del relevo

Salen de errores reales; el hallazgo de cada una cuenta la historia.

1. **Cita, no parafrasees.** Estados y asignaciones de modelo se copian con su puntero al lado.
2. **Lo que el relevo afirme se comprueba el día que se escribe, contra el código o la base**,
   nunca contra otro documento (`F-129`, `F-132`). Privilegios, RLS y permisos, contra el
   catálogo (`pg_proc`, `pg_policies`, `pg_default_acl`), no contra el `.sql` (`F-146`).
3. **La fecha se lee de la máquina** (`date -u`), nunca de memoria (`F-109`).
4. **Se cierra cuando se acaba, no cuando parece que se acaba.** Si el trabajo sigue después
   del cierre, se reabre y se reescribe.
5. **Una evidencia que depende de que alguien se acuerde de producirla no es evidencia**
   (`F-136`). Mira quién la produce y qué pasa si se distrae.

Y una sexta, de forma: **el relevo solo lleva estado.** Nada de historia, crónicas ni
justificaciones: eso va al diario o al hallazgo. **El código, las migraciones y las tareas no
citan el relevo** (se reescribe cada día y el puntero caduca): citan `F-NNN`, un ADR o
`DECISIONES-V1.md`.

### 11.3 Ritual de cierre (obligatorio, sin pedir confirmación)

Al cerrar, ejecuta la skill `cierre-relevo` (`.claude/skills/cierre-relevo/SKILL.md`): fecha de la máquina,
`ESTADO-V1.md` sobrescrito entero (máx. 150 líneas, lo vigila `.githooks/pre-commit`), diario, decisiones,
hallazgos y métricas, commit y push por `git-ops`, despliegue comprobado por contenido si hubo código, y
`git status --short` limpio.
