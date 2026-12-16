# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 22 de Ringworld · 16-dic-2026.** **Fase 4 superada**: el PO recorrió el flujo con tres empresas y el operador
(15-dic). Lo que pidió está en producción: avisos de Socios al final y aviso de stock al proveedor, este con un hueco
(`F-308`). Cuatro changes construidos, sin archivar. Historia: `diario/rw-dia-15.md`.

---

## 1 · Qué se ha comprobado, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **CI de `0c833a8`** | `gh run` 49656250157 (15-dic) | `success` en todos los jobs, Playwright y los dos despliegues incluidos |
| **Producción sirve `0c833a8`** | El bundle de `ringworld.vercel.app` (16-dic) | Contiene el SHA; el 15-dic, también `orders_over_stock` |
| **`0106`, `0107` y `0108` en las dos bases** | `schema_migrations` (16-dic) y job de paridad de la CI | 109 registradas en cada una |
| **Banco SQL hasta el 32** | `supabase/tests/run.sh` en local (15-dic) | «ESQUEMA VERDE» |
| **Specs y changes** | `openspec validate --all --strict`, 1.4.1 (16-dic) | 16 de 16 |
| **Matriz central** | `python -m harness.tests.test_checks` (16-dic) | «Todas en verde». Los cuatro changes llevan la suya aparte |
| **Puerta de la fase 4** | El PO, en su localhost contra e2e (15-dic) | «Todas las pruebas han sido realizadas y son correctas» |
| **e2e limpia tras el recorrido** | Consulta a la base (16-dic) | 0 círculos vivos, 0 pedidos |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer, VERA (Sonnet 5), banco SQL
  (bancos hasta el 32), e2e con tres cuentas (ALPHA, BETA, GAMMA).
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov). ADR-003 v2.4, ADR-004 y ADR-005 aceptados;
  modelo de amenazas `MODELO-AMENAZAS-1.5.md` aceptado (en v1 el E2EE no protege frente a un servidor activo, T-02).
- **Círculos de socios** (`archive/2026-12-14-add-trade-circles`), construidos con su C5:
  - Socios, hilos por ámbito, precios para socios (INV-08), operador y búsqueda por círculo.
  - Avisos dentro de Socios.
  - VERA dice el ámbito de cada hilo, lleva a Socios y da el estado del precio de socio, nunca el importe.
  - Base `0084`–`0098`. Después: `0106` (no se escribe a una suspendida) y `0108` (tarifas solo de círculos activos).
- **Pedidos** (`archive/2026-12-14-add-purchase-orders`), construidos con su C5:
  - PED-01, PED-02, «Pedir» en la búsqueda (pedido directo al precio de socio), bloque del Panel y VERA.
  - Adjuntos cifrados que se anulan, no se borran.
  - Base `0099`–`0105`. Después: `0107`, aviso de stock al proveedor, solo con pedidos directos (`F-308`).
- **Fase 4**: `app/e2e/recorrido-fase4.spec.ts` la ensaya en cada CI; guion del PO en `GUION-DEMO-FASE4.md`.
- **Arnés**: C1 corre el typecheck y solo los unitarios de la tarea (F-298). Nada que compile se edita mientras corre
  (`F-305`). Las tareas de pantalla apuntan sus specs a las rutas archivadas.
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`.

## 3 · Qué toca, en este orden

1. **`F-308`**: que el aviso de stock cuente también los pedidos que nacen de una oferta. Cierra lo que pidió el PO.
2. **Archivar los cuatro changes** (`block-writes-to-suspended-org`, `partners-notices-last`,
   `supplier-over-stock-notice`, `tariffs-active-circles-only`): necesita el visto bueno del PO. El tercero, tras `F-308`.
3. **Fase 5**, estrés y carga (`PLAN-LANZAMIENTO-RINGWORLD.md`): contra e2e o un proyecto desechable, nunca producción.
4. Lo aplazado: Fable 5.2 (API, MCP y puente) y el correo de los avisos (proveedor de correo).

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **`npm run dev` apunta a producción** (`app/.env`): lo que se hace ahí es real. CIRCULO-1 existe en producción. Para
  probar contra e2e, `npm run dev:e2e-project` (puerto 5180); lo que se deje ahí puede poner la CI en rojo.
  La suite e2e va con `npm run e2e:e2e-project`; `playwright.config.ts` rechaza producción (F-299).
- **e2e es la base de la puerta de Playwright**: nada que tome bloqueos o carga con la CI en marcha (`F-291`). Dos
  corridas e2e a la vez se pisan la demo. En un e2e, `signOut` siempre con `scope: 'local'`.
- **El aviso de stock es solo para el proveedor** y cuenta desde la última carga de la referencia (PO, 15-dic).
- **Vercel se despliega sin `.git`** (`F-307`): no volver a mandar los metadatos.
- **Un adjunto del pedido no se borra: se anula**, solo una vez y por la empresa que lo subió. El de devolución no se
  anula (PO, 13-dic).
- **La marca de tiempo del precio de socio la da la base** antes de cifrar y vale 15 minutos (PO, 13-dic; `0088`).
- **Fable 5.2 entra cuando existan la API, el MCP y el puente** (PO, 9-dic).
- **El piloto, la marca, el dominio y el precio de Círculos son del PO y no paran el desarrollo** (PO, 9-dic).
- **Sin foro de círculo: el foro solo existe en el MERCADO** (PO, 9-dic).
- **El zero-knowledge es innegociable** para los campos comerciales (D-12); **pero en v1 no protege frente a un
  servidor activo** (A-1, 1-dic).
- **Una aprobación del PO se cita y tiene que nombrar lo aprobado** (`F-287`).
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov).
- **Supabase solo por `supabase-e2e` y `supabase-prod` de `.mcp.json`** (`F-289`).
- **Commits por `git-ops`**, un autor por commit; un hook bloquea commit y push en el hilo principal.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🟡 | **Proveedor de correo**, y con él el correo de los avisos de círculo | PO |
| 🟡 | **Fable 5.2** sobre círculos y pedidos (adjuntos, pedido directo, `0105`–`0108`) | PO, cuando existan API, MCP y puente |
| 🟡 | **Piloto, marca, dominio y precio de Círculos**: del PO, sin bloquear el desarrollo | PO |
| 🟡 | **`F-308`**: el aviso de stock no cuenta los pedidos que nacen de una oferta | Agente |
| 🟡 | **La siembra de cobros de e2e caduca** con el mes (el 11-dic hubo que volver a correr `demo_billing.sql`) | Agente |
| 🟡 | **`F-297`**: la C2 del arnés y la CI se pisan en la base de e2e | Agente |
| 🟡 | **`F-293`**: las socias activas leen el sentido de los votos (impacto menor) | Agente |
| 🟡 | **`F-295`**: un timeout del arnés cuenta el tiempo dormido | Agente |
| 🟡 | `F-286` punto 2 sigue abierto | Agente |

## 6 · Lo que este fichero NO sabe

- **Cuántas ventas por oferta se quedan fuera del aviso de stock**, ni en qué elementos del hilo viene la línea (`F-308`).
- **Si un círculo disuelto asoma en otra pantalla**: `own_tariff_rows` y las políticas de admisiones y expulsiones no
  miran el estado del círculo (`F-309`).
- **Qué arregló `F-307`**: el PO reconectó la cuenta en Vercel el mismo día que se quitó `.git`.
- **Si VERA usa bien `estado_precio_socio`, el ámbito de los hilos y `buscar` en Pedidos** con el modelo real: solo
  se prueban los retornos y el prompt (regla de no llamar al LLM en tests).
- **Si el recifrado de tarifas cumple el límite de 100 ms por tarea** en un navegador real: medido a mano una vez
  (`circle-price-reencryption#3`, PARCIAL).
- **Si quedan en producción pedidos o adjuntos de la prueba del PO del 13-dic** que convenga distinguir de los reales:
  son registro fiscal y no se borran.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido.
- **Si los trabajos de `pg_cron` de los círculos hacen lo que deben** en una base real.
- **Si el puente (ADR-003 D-4) puede cargar tarifas**: ningún ADR dice si recibe la CK del círculo.
- **Si `thread_write_states` aguanta una lista llena** sin empeorar la lista de hilos: no se ha medido.
- **Si enseñarle el fichero actual al Coder sería mejor que escribir lo arreglado en la tarea** (`F-296`).
- **Qué empresas harán el piloto ni qué ERP usan**: aún no hay ninguna (PO, 9-dic).
- **La velocidad real del arnés en pantallas nuevas**: trece pantallas desde SOC-01 (`harness-review.csv` y
  `metricas-por-pantalla.md` de cada change archivado). Sigue sin ser una serie con la que reescribir el umbral.

---

*Día 22 de Ringworld · 16-dic-2026 (`date -u`: Wed Dec 16 08:19 UTC 2026). Comprobado contra la CI de `0c833a8`, el
bundle de Vercel, el catálogo de las dos bases, `openspec validate` y el check C-1 · Dirección Técnica, Nortex Systems*
