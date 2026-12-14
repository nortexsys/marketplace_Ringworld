# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 20 de Ringworld · 14-dic-2026.** `add-trade-circles` y `add-purchase-orders` **archivados** con el visto bueno
del PO, en `openspec/changes/archive/2026-12-14-*`. Sus specs ya están en `openspec/specs` y sus matrices en
`openspec/v1/trazabilidad.csv`. No queda ningún change abierto. Fable y el correo de avisos siguen aplazados.
Historia: `diario/rw-dia-14.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **CI de `9f48e84`** | `gh run` 49282531498 (14-dic) | `success` en todos los jobs, Playwright y los dos despliegues incluidos |
| **Vercel despliega otra vez** | El bundle de `ringworld.vercel.app` (14-dic) | Contiene «Anular adjunto» y `estado_precio_socio`; ya no hay `TEAM_ACCESS_REQUIRED` |
| **Archivo de los dos changes** | `openspec validate --all --strict` (14-dic) | 12 de 12 specs válidas; `openspec/changes` sin changes abiertos |
| **Matriz central** | `python -m harness.tests.test_checks`, C-1 (14-dic) | «Todas en verde»: cada escenario de `openspec/specs` tiene fila y cada prueba citada existe |
| **`0105` (anular adjunto)** | Banco 29 y `run.sh` en verde; `apply_migration` en e2e y producción; `paridad-migraciones.mjs` (13-dic) | Paridad: 106 registradas en las dos bases |
| **e2e de la sesión de Playwright** | `circulo-tiempo-real-salida` + `partner-prices` + `zz-h5` contra e2e, en el orden de la CI (14-dic) | 11 pasados |
| **C5 de pedidos y anular adjunto** | El PO, en su localhost contra producción (13-dic) | «todo probado y todo correcto» |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer, VERA (Sonnet 5), banco SQL
  (bancos hasta el 29), e2e con tres cuentas (ALPHA, BETA, GAMMA).
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov). ADR-003 v2.4, ADR-004 y ADR-005 aceptados;
  modelo de amenazas `MODELO-AMENAZAS-1.5.md` aceptado (en v1 el E2EE no protege frente a un servidor activo, T-02).
- **Círculos de socios** (`archive/2026-12-14-add-trade-circles`), construidos con su C5:
  - Socios, hilos por ámbito, precios para socios (INV-08), operador y búsqueda por círculo.
  - Avisos dentro de Socios.
  - VERA dice el ámbito de cada hilo, lleva a Socios y da el estado del precio de socio, nunca el importe.
  - Base `0084`–`0098`.
- **Pedidos** (`archive/2026-12-14-add-purchase-orders`), construidos con su C5:
  - PED-01, PED-02, «Pedir» en la búsqueda (pedido directo al precio de socio), bloque del Panel y VERA.
  - Adjuntos cifrados que se anulan, no se borran.
  - Base `0099`–`0105`.
- **Arnés**: C1 corre el typecheck y solo los unitarios de la tarea (F-298). Nada que compile se edita mientras corre
  (`F-305`). Las tareas de pantalla apuntan sus specs a las rutas archivadas.
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`.

## 3 · Qué toca, en este orden

No hay change abierto. Lo siguiente lo decide el PO a partir del `PLAN-LANZAMIENTO-RINGWORLD.md`. Pendiente de él:

1. **Escribir a una empresa suspendida en la plataforma**: hoy se puede, en mercado y en círculos, y la otra no lo lee
   hasta que la reactiven. ¿Se bloquea? Pregunta sin responder del 13-dic.
2. **Limpieza de `partners.spec`**: ¿hallazgo para que borre al empezar los círculos que deja una CI cancelada?
   Pregunta sin responder del 14-dic.
3. Lo aplazado: Fable 5.2 (API, MCP y puente) y el correo de los avisos (proveedor de correo).

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **El localhost del PO apunta a producción** (`app/.env`): lo que se hace ahí es real. CIRCULO-1 existe en producción.
  La suite e2e va con `npm run e2e:e2e-project`; `playwright.config.ts` rechaza producción (F-299).
- **e2e es la base de la puerta de Playwright**: nada que tome bloqueos o carga con la CI en marcha (`F-291`). Dos
  corridas e2e a la vez se pisan la demo. En un e2e, `signOut` siempre con `scope: 'local'`.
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
| 🟡 | **Fable 5.2** sobre círculos y pedidos (adjuntos, pedido directo, `0105`) | PO, cuando existan API, MCP y puente |
| 🟡 | **Piloto, marca, dominio y precio de Círculos**: del PO, sin bloquear el desarrollo | PO |
| 🟡 | **Seed de e2e sin círculo con tarifa**: `pedidos-directo.spec.ts` sigue en `test.skip` | Agente |
| 🟡 | **La siembra de cobros de e2e caduca** con el mes (el 11-dic hubo que volver a correr `demo_billing.sql`) | Agente |
| 🟡 | **CI cancelada deja restos en e2e** (un círculo de `partners.spec` a medias el 13-dic) | Agente, si el PO lo quiere |
| 🟡 | **`F-297`**: la C2 del arnés y la CI se pisan en la base de e2e | Agente |
| 🟡 | **`F-293`**: las socias activas leen el sentido de los votos (impacto menor) | Agente |
| 🟡 | **`F-295`**: un timeout del arnés cuenta el tiempo dormido | Agente |
| 🟡 | `F-286` punto 2 sigue abierto | Agente |

## 6 · Lo que este fichero NO sabe

- **Si «Pedir» funciona de punta a punta en producción con un pedido real**: el PO lo probó el 13-dic con el precio de
  Nordwälz en CIRCULO-1; ninguna e2e lo recorre (falta el círculo con tarifa en la demo).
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

*Día 20 de Ringworld · 14-dic-2026 (`date -u`: Mon Dec 14 12:58 UTC 2026). Comprobado el 14-dic contra la CI de
`9f48e84`, el bundle de Vercel, `openspec validate --strict` y el check C-1 del arnés · Dirección Técnica, Nortex Systems*
