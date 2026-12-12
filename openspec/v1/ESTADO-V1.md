# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 18 de Ringworld · 12-dic-2026.** Cerrada la 4.5 de `add-trade-circles`. `add-purchase-orders` construido de la
1.1 a la 6.1 y con la trazabilidad hecha (6.2); falta el visto bueno del PO para archivarlo. Las cuatro pantallas
de pedidos pasaron por el arnés y esperan la C5 del PO. VERA ya lleva a Pedidos con un número en el buscador.
Historia: `diario/rw-dia-13.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **CI de `0829983`** (el test de herramientas de VERA mockea los pedidos) | `gh run` 48874145611 (12-dic) | `success`; estaba en rojo desde `933c60e` |
| **`0103` y `0104` aplicadas** | `apply_migration` en e2e y producción, `get_project_url` antes de cada una; `paridad-migraciones.mjs` (11-dic) | Repositorio, producción y e2e cuadran (104 ficheros); banco 26 en verde |
| **Las cuatro pantallas de pedidos** | Arnés y contrato de Sonnet: PED-01 96/96, PED-02 134/134, SRCH-PEDIR 74/74 y PANEL-PEDIDOS en verde en el intento 3; e2e de pedidos, ficha, búsqueda (24/24) y cobros (15/15) contra e2e (10 y 11-dic) | En verde tras la revisión a mano; ver `metricas-por-pantalla.md` |
| **Carreras de pedidos (6.1)** | `e2e/pedidos-carreras.spec.ts` contra e2e (11-dic) | 10 aceptaciones simultáneas dan 1 pedido; Cancelado contra Entregado, un ganador en 5 rondas |
| **VERA y pedidos (5.1, 5.2)** | `vera-tools.pedidos.test.ts`, `vera-tools.test.ts` y `vera-prompt.test.ts` (11-dic) | Ningún retorno lleva precio, divisa, notas, cifrado ni adjunto |
| **`navegar` con `buscar` a Pedidos** | `tsc` y Vitest de orders, vera, App y shell, 829/829 (12-dic) | Compila y no rompe nada; **sin test propio** (vera-orders#3 en PARCIAL) |
| **Trazabilidad (6.2)** | `trazabilidad.csv`, rellenada por Sonnet 5.5 leyendo las pruebas (11 y 12-dic) | 62 CUBIERTO, 15 PARCIAL, 0 NO_IMPLEMENTADO |
| **order-from-offer#5 y orders-screen#7** (pruebas de Sonnet 5.5) | `run.sh` entero en Postgres desechable, exit 0 («26 · PEDIDOS VERDE»); `e2e/pedidos-tiempo-real.spec.ts` contra e2e, una corrida (12-dic) | En verde; la e2e lleva dos esperas fijas de 2 s porque la app no avisa de que el canal está listo |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer (`0080`–`0083`), VERA
  (Sonnet 5), banco SQL, e2e con tres cuentas (ALPHA, BETA, GAMMA).
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov). ADR-003 v2.4, ADR-004 y ADR-005 aceptados;
  modelo de amenazas `MODELO-AMENAZAS-1.5.md` aceptado (en v1 el E2EE no protege frente a un servidor activo, T-02).
- **`add-trade-circles`** (`openspec/changes/add-trade-circles/tasks.md`): base `0084`–`0098`, bancos `15`–`25`.
  Pantallas 4.1–4.6 cerradas con su C5. **4.5 cerrada** (`74a1306`, 11-dic). Abiertas:
  - 3.1–3.3 (contrato del bloque);
  - 5.1 y 5.2 (VERA y círculos);
  - 7.4 (correo);
  - 6.1 (trazabilidad);
  - 6.2 (Fable).
- **`add-purchase-orders`** (`openspec/changes/add-purchase-orders/tasks.md`): base `0099`–`0104`, bancos 26–28.
  - 1.1–6.1 hechas.
  - **6.2**: trazabilidad hecha; archivar espera al PO.
  - **6.3**: Fable, más tarde (PO, 9-dic).
  - Pantallas PED-01, PED-02, SRCH-PEDIR y PANEL-PEDIDOS construidas, **sin C5 del PO**.
- **Arnés**: C1 corre el typecheck y solo los unitarios de la tarea (F-298, PO 9-dic). Nada que compile se edita
  mientras corre (`F-305`).
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`: SOC-01, INV-08, PED-01, PED-02 y los
  complementos `-C`.

## 3 · Qué toca, en este orden

1. **C5 del PO de las cuatro pantallas de pedidos**, en su localhost (apunta a producción):
   - PED-01: Pedidos, en la navegación;
   - PED-02: la ficha de un pedido;
   - SRCH-PEDIR: «Pedir» en Buscar, solo con precio de socio;
   - PANEL-PEDIDOS: el bloque del Panel.
2. **Los parciales de `trazabilidad.csv`**, con tests de Sonnet 5.5:
   - `vera-orders#3` (`navegar` con `buscar`);
   - `vera-orders#4` (aserto sobre el catálogo);
   - la e2e `pedidos-directo`, en `test.skip` porque la demo no tiene círculo con tarifa.
3. **Visto bueno del PO para archivar** `add-purchase-orders` (6.2).
4. Lo abierto de `add-trade-circles`: 3.1–3.3, 5.1–5.2 y 6.1.

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **El localhost del PO apunta a producción** (`app/.env`): lo que se hace ahí es real. CIRCULO-1 existe en producción.
  La suite e2e va con `npm run e2e:e2e-project`; `playwright.config.ts` rechaza producción (F-299).
- **e2e es la base de la puerta de Playwright**: nada que tome bloqueos o carga con la CI en marcha (`F-291`). Dos
  corridas e2e a la vez se pisan la demo.
- **Fable 5.2 entra cuando existan la API, el MCP y el puente** (PO, 9-dic). Hasta entonces, otra revisión de
  seguridad la hace Opus 5.5 si Claude Code la propone y el PO la llama.
- **El piloto, la marca, el dominio y el precio de Círculos son del PO y no paran el desarrollo** (PO, 9-dic).
- **Sin foro de círculo: el foro solo existe en el MERCADO** (PO, 9-dic; Q-1 de `add-trade-circles`).
- **La orden de compra se adjunta en la ficha del pedido** (PO, 3-dic); **el pedido es registro fiscal**
  (`add-purchase-orders` Q-1, Q-6); **INV-07 no se aplica entre socias** (1-dic).
- **El zero-knowledge es innegociable** para los campos comerciales (D-12); **pero en v1 no protege frente a un
  servidor activo** (A-1, 1-dic).
- **Una aprobación del PO se cita y tiene que nombrar lo aprobado** (`F-287`).
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov).
- **Supabase solo por `supabase-e2e` y `supabase-prod` de `.mcp.json`**; el conector de claude.ai, inactivo (`F-289`).
- **Commits por `git-ops`**, un autor por commit; un hook bloquea commit y push en el hilo principal.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🟡 | **C5 de las cuatro pantallas de pedidos** y visto bueno para archivar `add-purchase-orders` | PO |
| 🟡 | **Proveedor de correo**, y con él la 7.4 de círculos: pendiente | PO |
| 🟡 | **Piloto, marca, dominio y precio de Círculos**: del PO, sin bloquear el desarrollo | PO |
| 🟡 | **Seed de e2e sin círculo con tarifa**: `pedidos-directo.spec.ts` sigue en `test.skip` | Agente |
| 🟡 | **La siembra de cobros de e2e caduca** con el mes: el 11-dic hubo que volver a correr `demo_billing.sql` | Agente |
| 🟡 | **`F-297`**: la C2 del arnés y la CI se pisan en la base de e2e | Agente |
| 🟡 | **`F-293`**: las socias activas leen el sentido de los votos (impacto menor) | Agente |
| 🟡 | **`F-295`**: un timeout del arnés cuenta el tiempo dormido | Agente |
| 🟡 | `F-286` punto 2 sigue abierto | Agente |

## 6 · Lo que este fichero NO sabe

- **Cómo se ven las cuatro pantallas de pedidos a ojos del PO**: la revisión fue contra el HTML aprobado y los
  tests, no en pantalla.
- **Si «Pedir» funciona de punta a punta en producción**: ninguna e2e recorre un pedido directo (falta el círculo
  con tarifa en la demo), y en producción nadie ha cargado todavía tarifa en CIRCULO-1.
- **Si VERA usa bien `buscar`**: el modelo real no se ha probado con «enséñame el pedido X»; solo el código.
- **Si el despliegue de la función `vera` en producción lleva ya `buscar`**: lo despliega la CI del commit de hoy.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido.
- **Si las carreras aguantan carga real**: E4 son 10 a 20 llamadas simultáneas con supabase-js, no k6.
- **Cómo se ve la 4.2 a ojos del PO con CIRCULO-1**, ni INV-08 y las piezas de la 4.4: revisadas contra el HTML.
- **Si la clave de CIRCULO-1 se genera y reparte bien en producción**: ninguna socia ha abierto INV-08 allí.
- **Si `thread_write_states` aguanta una lista llena** sin empeorar la lista de hilos: no se ha medido.
- **Si los trabajos de `pg_cron` de los círculos hacen lo que deben** en una base real.
- **Si el puente (ADR-003 D-4) puede cargar tarifas**: ningún ADR dice si recibe la CK del círculo.
- **Si enseñarle el fichero actual al Coder sería mejor que escribir lo arreglado en la tarea** (`F-296`).
- **Qué empresas harán el piloto ni qué ERP usan**: aún no hay ninguna (PO, 9-dic).
- **La velocidad real del arnés en pantallas nuevas**: nueve pantallas desde SOC-01 (`harness-review.csv` y
  `metricas-por-pantalla.md` de cada change). En pedidos, 1 de 4 sin escalar y una sola revisión con líneas del
  Coder tocadas (SRCH-PEDIR). Sigue sin ser una serie con la que reescribir el umbral (`UMBRAL-FABRICA-V1.md`).

---

*Día 18 de Ringworld · 12-dic-2026 (`date -u`: Sat Dec 12 13:05 UTC 2026). Comprobado el 12-dic contra la CI de
`0829983`, la paridad, el arnés, Playwright contra e2e y Vitest · Dirección Técnica, Nortex Systems*
