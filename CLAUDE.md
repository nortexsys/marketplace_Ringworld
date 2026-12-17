# Ringworld — Reglas de proyecto (base heredada de Bearingworld.io V1)

> ⚠️ **LEE ESTO ANTES QUE NADA.** Este repositorio es **Ringworld**
> (`nortexsys/marketplace_Ringworld`), nacido de Bearingworld.io en el commit `1752bc1`. **Desde el
> 28-nov-2026 Ringworld usa toda la infraestructura ya construida de Bearingworld, sin duplicarla**
> (PO, `DECISIONES-V1.md`): Supabase de producción `troxminloxkjwihwfevs` y de e2e
> `ogdhyzgjjbbikjbkhxmu`, y en Vercel el proyecto `ringworld` del equipo `rin-world-io` (`https://ringworld.vercel.app`, 29-nov). Revoca el aviso del 20-nov que
> prohibía tocarla.
>
> - **El repositorio de Bearingworld (`C:\Users\admin\proyectos\Bearing.io\BearingWorld.io`) queda
>   congelado en `1752bc1`.** Solo este repositorio escribe migraciones y despliega; dos fuentes
>   escribiendo en la misma base acaban en migraciones con el mismo número y distinto contenido.
> - **Migraciones libres en las dos bases** (PO, 28-nov): no hace falta un OK por migración en
>   producción. Sigue valiendo el método: se aplican en el orden del repositorio y la paridad
>   (`app/scripts/paridad-migraciones.mjs`) se comprueba después.
> - **Antes de cualquier operación contra una base o un despliegue, comprueba que el destino es uno
>   de esos tres.** Cualquier otro ref o proyecto no es de este producto: para.
>   **Excepción, 17-dic-2026 (PO):** la API pública y el enviador de avisos (`api-publica/`) corren
>   en el **VPS de Arsys del PO**, no en Vercel. Claude Code no entra en el servidor: prepara los
>   ficheros de `api-publica/despliegue/vps/` y el PO los ejecuta por SSH. Contra la base de
>   producción sigue valiendo lo de arriba. La cuenta nueva de Vercel que el PO abrió no es destino.
> - La variable de repositorio `RINGWORLD_INFRA` vale `lista` desde el 29-nov-2026, con los
>   secretos ya en este repositorio de GitHub (`PLAN-LANZAMIENTO-RINGWORLD.md`, tarea 0.3), así
>   que la CI corre paridad, e2e y despliegues. Si se quita, esos jobs dejan de correr sin avisar
>   (`.github/workflows/ci.yml`).
>
> **Documento rector: `openspec/Portal de socios habituales sobre BearingWorld.md`. Manda sobre
> todo lo demás, ADR-003 incluido** (PO, 24-nov-2026). Documento fundacional, enmendado por él en su
> §13: `docs/ADR-003_Capa_de_integracion.md`. Estado del día:
> `openspec/v1/ESTADO-V1.md`. Encargo del PO: `instrucciones_iniciales.md`.

Plataforma B2B de distribución de rodamientos industriales. Búsqueda conversacional
(**VERA**, Claude Sonnet 5) sobre arquitectura **zero-knowledge** E2EE para precio
y negociación entre organizaciones. Metodología: SDD con OpenSpec.

Este fichero es el contrato de trabajo del proyecto y se carga en cada sesión. El MVP se
cerró el 18-ago-2026 (`openspec/mvp/CIERRE-MVP.md`); desde el 22-ago estamos en **V1**, que es
**fábrica, no producto**: se construye y se mide el arnés (`harness/`) que genera pantallas
con un Coder externo. **El estado del día está en `openspec/v1/ESTADO-V1.md`** (§11 dice
cómo se lee y cómo se escribe).

---

## 1. Reglas de trabajo

Cada regla lleva su motivo; la historia está en el hallazgo que se cita.

1. **Ninguna clave en un fichero versionado.** El repo es compartido. Las claves viven en
   `app/.env` (ignorado por git) o en el entorno de usuario (`SUPABASE_SERVICE_KEY`,
   `DEEPSEEK_API_KEY`, `LANGSMITH_API_KEY`). Se usan por tubería o variable de entorno y se
   comprueban por longitud o por efecto: no se imprimen, no se pegan en ficheros y no van como
   argumento de línea de comandos (`F-038`). Dónde viven:
   `docs/referencia/infra-bearingworld.md` §10.1.

2. **Ficheros `Rinworld_*`, contenido visible «Bearingworld.io».** Los nombres de fichero vienen
   del repo `RinWorld.io`; el title, los h1, los textos, VERA y los tooltips dicen
   «Bearingworld.io». No se cambia la marca en el contenido hasta que el PO decida la de Ringworld.

3. **El contrato aprobado es de solo lectura.** Los HTML de `openspec/design-gui/specs y html
   aprobados/` sirven GitHub Pages con rutas relativas, así que moverlos rompe producción; las specs
   de `openspec/specs/` son nueve capabilities cerradas. Se reproducen, no se editan.

4. **Commit y push a `mvp/bootstrap` tras cada bloque, sin pedir confirmación.** El PO prueba lo
   desplegado o su localhost, y un cambio sin subir no lo ve. `main` está congelada en `43bb222` y
   solo sirve los prototipos de GitHub Pages. Commit, push y PR los hace el subagente `git-ops`
   (Haiku, `.claude/agents/git-ops.md`); un hook de `PreToolUse` los bloquea en el hilo principal,
   que le pasa ficheros, mensaje y trailer (§1.6). **La CI también es suya** (PO, 16-dic): tras el
   push espera la corrida y devuelve el resultado o el job que falla; el hook bloquea `gh run` y
   `gh workflow` en el hilo principal, que se queda con el diagnóstico y el arreglo.

5. **Repo correcto.** Este es Ringworld, remoto `github.com/nortexsys/marketplace_Ringworld`.
   `C:\Users\admin` es otro repo git que se traga lo que cuelga de él: antes de commitear,
   `git rev-parse --show-toplevel`.

6. **Autoría honesta en los commits.** El objetivo 4 es medir qué produce el arnés, y con la
   autoría mezclada la medida no vale.
   - Código del Coder: trailer `Co-Authored-By: deepseek-v4-flash <coder@harness.local>`. Código
     de Claude Code: el trailer de su modelo. Nunca al revés.
   - Coder y mano en commits separados, aunque sean de la misma tarea: primero el artefacto tal
     cual sale, después las correcciones. El diff del segundo es la medida de lo arreglado.
   - Los dos commits que la CI no puede pasar por diseño —el contrato en rojo contra los
     esqueletos y el artefacto antes de revisarlo— llevan `[skip ci]` con el motivo en el cuerpo
     (`F-063`, PO 12-ago). La CI corre en el commit de la revisión a mano. Un artefacto que sale
     verde del arnés no lleva `[skip ci]`.
   - `0623451` incumple esto y no se reescribe (`F-009`).

---

## 2. Estructura

Monorepo: `openspec/` (specs, fuente de verdad), `app/` (React + Vite + TS), `harness/` (el arnés),
`supabase/` (migraciones, siembras, tests de esquema). Specs y Coder en el mismo repo para que el arnés lea
y escriba en la misma pasada. Los HTML del prototipo no se tocan (§1.3).

---

## 3. Reparto de modelos

Se reparte por el coste del fallo, no por la dificultad (`DECISIONES-V1.md`, D-E, 25-nov-2026).

| Trabajo | Modelo |
|---|---|
| Arquitectura, esquema, RLS y políticas, Realtime, E2EE, máquina de estados, herramientas de VERA, ADR | Opus 5.5 en el hilo principal, esfuerzo `high`; `xhigh` en criptografía y RLS |
| Changes de OpenSpec, escenarios, revisión a mano de pantallas | Opus 5.5 o Sonnet 5.5, esfuerzo `high` |
| Exploración amplia del código | subagente `Explore` |
| Commit, push y PR | `git-ops` (Haiku) |
| Coder del arnés | **DeepSeek-V4.1-Flash** (`DEEPSEEK_API_KEY`; PO, 25-nov, `F-286`). Elegido por coste (`F-001`); el PO lo mantiene frente a Sonnet 5.5 (D-A, 25-nov) |
| Tests que evalúan al Coder (contrato en rojo: Vitest, Playwright, banco SQL) | **Sonnet 5.5** (PO, 25-nov). El Test-runner del arnés no lleva LLM: ejecuta y lee códigos de salida |
| Reviewer del arnés | Opus 5.5 (D-B, 25-nov; construido en `93ab462`, apagado por defecto). Lee diff, HTML aprobado y checks antes de escalar a humano; no escribe código ni tests |
| Ciberseguridad: modelo de amenazas, auditoría de RLS, E2EE, Edge Functions y VERA, revisión de ADR criptográficos | **Claude Fable 5.2** (PO, 25-nov; `PLAN-LANZAMIENTO-RINGWORLD.md` fases 4B.1 y 6; PO, 16-dic). Audita lo que construye Opus 5.5 |
| VERA en producción | Claude Sonnet 5 (`claude-sonnet-5`, PO, 14-oct). Va por `api.anthropic.com`; el paso a la UE está en stand-by (PO, 22-oct) y no se propone ni se pregunta. No cambia por decisiones de testing o caching |

**El Coder nunca escribe los tests que lo evalúan.** El test es el contrato entre quien lo
escribe y el Coder; si el mismo modelo escribe prueba y código, la prueba deja de verificar.

---

## 4. Seguridad y E2EE

- Los campos comerciales (precio, plazo, transporte) van **cifrados**; la cantidad (ADR-002 D-3,
  `F-311`), el estado de la oferta y los timestamps son metadatos en claro (RNG-VND-01). Ninguna vista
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

Es la infraestructura heredada de Bearingworld, en uso desde el 28-nov-2026 (aviso de cabecera). Dónde
viven las credenciales, por qué el SQL va por el MCP y no por la CLI, nombres de columna que se suelen
adivinar mal y el estado de demo efímero: `docs/referencia/infra-bearingworld.md`. **Léela antes de la
primera consulta.** Las credenciales siguen en el `app/.env` del repositorio congelado de Bearingworld
hasta que se copien al `app/.env` de este (ignorado por git; §1.1).

---

## 11. El relevo, sus reglas y el ritual de cierre

### 11.1 Al arrancar

`ESTADO-V1.md` es el único traspaso entre sesiones; no hay prompt de siguiente sesión, porque
dos copias del estado acaban contradiciéndose (D-C, 25-nov; `F-129`).

1. `openspec/v1/ESTADO-V1.md`: primero su §6 (lo que no se sabe) y después su §3 (lo que toca).
2. De §9, solo lo que toque la tarea. `findings-register.md` y `diario/` se leen por
   identificador o por fecha, no de corrido.

Si la sesión arranca en un worktree viejo (sin `harness/` ni `app/`), la skill `cierre-relevo` dice
cómo ponerlo al día.

### 11.2 Las reglas del relevo

1. **Cita, no parafrasees.** Estados y asignaciones de modelo se copian con su puntero al lado,
   porque una paráfrasis cambia el sentido sin que se note.
2. **Lo que el relevo afirme se comprueba el día que se escribe, contra el código o la base**, no
   contra otro documento (`F-129`, `F-132`). Privilegios, RLS y permisos, contra el catálogo
   (`pg_proc`, `pg_policies`, `pg_default_acl`), porque el `.sql` puede no ser lo aplicado (`F-146`).
3. **La fecha se lee de la máquina** con `date -u` (`F-109`).
4. **Se cierra cuando se acaba.** Si el trabajo sigue después del cierre, se reabre y se reescribe.
5. **Una evidencia que depende de que alguien se acuerde de producirla no es evidencia** (`F-136`):
   mira quién la produce y qué pasa si se distrae.
6. **El relevo solo lleva estado.** La historia va al diario o al hallazgo. El código, las
   migraciones y las tareas no citan el relevo, porque se reescribe cada día y el puntero caduca:
   citan `F-NNN`, un ADR o `DECISIONES-V1.md`.

### 11.3 Ritual de cierre (obligatorio, sin pedir confirmación)

Al cerrar, ejecuta la skill `cierre-relevo` (`.claude/skills/cierre-relevo/SKILL.md`): fecha de la máquina,
`ESTADO-V1.md` sobrescrito entero (máx. 150 líneas, lo vigila `.githooks/pre-commit`), diario, decisiones,
hallazgos y métricas, commit y push por `git-ops`, despliegue comprobado por contenido si hubo código, y
`git status --short` limpio.
