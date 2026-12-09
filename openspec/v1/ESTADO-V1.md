# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 15 de Ringworld · 9-dic-2026.** La 4.3 y la 4.4 cerradas con la C5 del PO. C1 del arnés corre solo los
unitarios de la tarea (F-298). `add-purchase-orders` renumerado, ADR-003 §13.3 corregido y la CSP probada con Realtime
entrante y descarga `blob:`. El PO ordena que el piloto y sus asuntos propios no paren el desarrollo, deja el correo
pendiente, apaga el foro fuera del MERCADO y retrasa Fable. Historia: `diario/rw-dia-12.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **CI de `b3f3137`** (C1 solo con los unitarios de la tarea) | `gh run` 48295635551 (9-dic) | `success` |
| **C1 nuevo** | `harness/tests/test_checks.py` y `npm run test:arnes --` con los dos ficheros de OPER-CIRCULOS (9-dic) | Todo en verde; corre 2 ficheros y 57 tests |
| **CSP con Realtime entrante y descarga `blob:`** | Build contra e2e con las cabeceras de `vercel.json` (solo cambia el host de Supabase) y `report-uri`; Playwright: Beta envía a Alpha, y «Exportar resumen» de SRCH-02 (9-dic) | Alpha recibe sin recargar; descarga correcta; 0 violaciones |
| **`add-purchase-orders` renumerado** | `git grep` de `0089`–`0091` y de los bancos 18–20 en el repositorio (9-dic) | Ninguna referencia que quede |
| **ADR-003 §13.3 contra el código** | `app/src/lib/circle-reencrypt.ts` y `screens/inventory/PartnerPrices.tsx` (9-dic) | Cada empresa recifra lo suyo al abrir INV-08 |
| **Revisión de seguridad de `0084`–`0095`** | Opus 5.5 aparte, solo lectura, catálogo de e2e; Claude Code relee H-1 a H-4 en el `.sql` (9-dic) | Sin fugas de precio ni de clave por RLS; cuatro hallazgos reales, F-301 a F-304 (`revisiones/`) |
| **`0096` (F-301 a F-304) aplicada** | `run.sh` entero en verde con el banco 23; `md5(prosrc)` igual en e2e y producción; `has_function_privilege`; `paridad-migraciones.mjs`; e2e de Socios y operador contra e2e, 18 verdes y 1 saltado (9-dic) | Cerrados los cuatro; producción no tenía invitaciones de círculo |
| **4.6 · SRCH-CIRCULO (`0098`)** | Banco 25 y `run.sh` en verde; `inquiry_scopes` con el mismo `md5` en e2e y producción, invoker y sin `anon`; arnés verde en 2 intentos; e2e `search-circulo` y `thread-scope-circulo` contra e2e, 8 verdes (9-dic) | La línea «solo socios» lleva insignia; con varios círculos se elige y la consulta queda en el hilo elegido |
| **Foro solo para el MERCADO (`0097`)** | Banco 24 y `run.sh` en verde; las 10 políticas del foro con `is_market_member`, mismo `md5` en e2e y producción; paridad; e2e del foro y Socios contra e2e, 28 verdes (9-dic) | Sin mercado no se lee ni se escribe; «Foros» no sale en la navegación |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer (`0080`–`0083`), VERA
  (Sonnet 5), banco SQL, e2e con tres cuentas (ALPHA, BETA, GAMMA).
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov). ADR-003 v2.4, ADR-004 y ADR-005 aceptados;
  modelo de amenazas `MODELO-AMENAZAS-1.5.md` aceptado (en v1 el E2EE no protege frente a un servidor activo, T-02).
- **`add-trade-circles`** (`openspec/changes/add-trade-circles/tasks.md`):
  - **Base**: `0084`–`0098`. Bancos `15`–`25`.
  - **Cliente**: 2.1–2.3 hechas.
  - **Pantallas**: 4.1 y 4.2 hechas y aprobadas (C5). **4.3 cerrada** (`21d817b`, `1df5c3a`; PO, 8-dic: «el Editar de
    INV-08 lo cubre, 4.3 cerrada»). **4.4 cerrada** (`5dfaac0`, `d2f0432`; C5 del PO,
    9-dic: «Approve C5»). **4.6 hecha** (SRCH-CIRCULO, 9-dic), pendiente de la C5 del PO. 4.5 (métricas por pantalla) abierta.
  - **Foro**: global, sin guardia de permiso de mercado en la base ni en el cliente (búsqueda del 9-dic).
  - **Avisos de círculo**: 7.1–7.3 hechas; 7.4, el correo, pendiente con el proveedor de correo (PO, 9-dic).
- **`add-purchase-orders`**: sin empezar; renumerado por cuarta vez el 9-dic a las migraciones `0099`–`0101` y los bancos 26–28.
- **Arnés**: C1 corre el typecheck y solo los unitarios de la tarea (F-298, PO 9-dic).
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`: SOC-01, INV-08, PED-01, PED-02 y los
  complementos `-C`. No hay HTML de v1 de REG-00, ADMIN-01 ni ADMIN-02.

## 3 · Qué toca, en este orden

El piloto no para nada (PO, 9-dic). Lo que se puede construir:

1. **C5 de SRCH-CIRCULO**: que el PO vea la insignia «Solo socios» y el diálogo «¿En qué círculo consultas?» frente al
   aprobado `SRCH-01-C` y diga si lo mantendría.
2. **4.5 · métricas por pantalla** en `harness-metrics.csv`.
3. **`add-purchase-orders`**, desde la 1.1 (`0099`, banco `26_pedidos.sql`).

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **El localhost del PO apunta a producción** (`app/.env`): lo que se hace ahí es real. CIRCULO-1 existe en producción.
  La suite e2e va con `npm run e2e:e2e-project`; `playwright.config.ts` rechaza producción (F-299).
- **e2e es la base de la puerta de Playwright**: nada que tome bloqueos o carga con la CI en marcha (`F-291`).
- **Una suspendida por impago no vota, no propone y no cuenta para la unanimidad** (PO, 6-dic). Que no proponga es
  lectura de Claude Code, anotada como tal.
- **Avisos de círculo**: ADMIN de las empresas del hecho; el voto, «X ha votado» sin el sentido; dentro de Socios
  ahora, por correo cuando haya proveedor (PO, 5-dic).
- **Medida 1.8 aceptada con TARIFA a +67 % del mercado** (PO, 4-dic). El umbral no se reescribe.
- **El zero-knowledge es innegociable** para los campos comerciales (D-12); **pero en v1 no protege frente a un
  servidor activo** (A-1, 1-dic).
- **Un stock y una tarifa por círculo** (PO, 2-dic); **INV-08** sin «copiar de otro círculo» (PO, 2-dic); **la orden
  de compra se adjunta en la ficha del pedido** (PO, 3-dic); **INV-07 no se aplica entre socias** (1-dic); **el pedido
  es registro fiscal** (`add-purchase-orders` Q-1, Q-6).
- **Una aprobación del PO se cita y tiene que nombrar lo aprobado** (`F-287`).
- **Fable 5.2 entra cuando existan la API, el MCP y el puente** (PO, 9-dic). Hasta entonces, otra revisión de
  seguridad la hace Opus 5.5 si Claude Code la propone y el PO la llama.
- **El piloto, la marca, el dominio y el precio de Círculos son del PO y no paran el desarrollo** (PO, 9-dic).
- **Sin foro de círculo: el foro solo existe en el MERCADO** (PO, 9-dic; Q-1 de `add-trade-circles`).
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov).
- **Supabase solo por `supabase-e2e` y `supabase-prod` de `.mcp.json`**; el conector de claude.ai, inactivo (`F-289`).
- **Commits por `git-ops`**; un hook bloquea commit y push en el hilo principal.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🟡 | **Proveedor de correo**, y con él la 7.4: pendiente; el PO le pasa la aplicación de Hetzner a un agente aparte | PO |
| 🟡 | **Piloto, marca, dominio y precio de Círculos**: del PO, sin bloquear el desarrollo | PO |
| 🟡 | **`F-297`**, lo que queda: la C2 del arnés y la CI se pisan en la base de e2e (el plazo ya es 1.800 s, PO 6-dic) | Agente |
| 🟡 | **`F-293`**: las socias activas leen el sentido de los votos; en una votación abierta solo hay SÍ (un NO la cierra), así que el impacto es menor | Agente |
| 🟡 | **`F-295`**: un timeout del arnés cuenta el tiempo dormido; la corrida no lo detecta. Mitigado con la opción de la app que mantiene el equipo despierto | Agente |
| 🟡 | Forma jurídica de la spin-off y cesión del código: mucho más adelante (PO, 9-dic) | PO, con asesor legal |
| 🟡 | `F-286` punto 2 sigue abierto | Agente |

## 6 · Lo que este fichero NO sabe

- **Cómo se ve la 4.2 a ojos del PO con CIRCULO-1**: la e2e recorre un círculo de prueba, pero nadie ha mirado en
  pantalla un hilo de CIRCULO-1 ni el aviso de solo lectura contra los aprobados.
- **Si `thread_write_states` aguanta una lista llena** sin empeorar la lista de hilos: llama a `thread_write_state`
  fila a fila, como mucho 30 por página; no se ha medido.
- **Si la `0096` y el cifrado del cliente (enmienda §14 de ADR-005, contrato de la 2.1) aguantan otra mirada**: la
  revisión del 9-dic fue de la base hasta la `0095`, y la `0096` la escribió el mismo Opus que la arregla. Fable, más tarde.
- **Si la clave de CIRCULO-1 se genera y reparte bien en producción**: la 4.3 la rota al abrir INV-08 (probado en e2e
  con un círculo de prueba), pero ninguna socia ha abierto todavía INV-08 en producción.
- **Por qué la suite e2e completa falló entera** en la corrida de OPER-CIRCULOS (7-dic, 01:45–11:05): tras reponer la
  demo de e2e, su spec pasa sola; la suite completa pasó después en la CI de `360de5e` (F-300).
- **Cómo se ven INV-08 y las piezas de la 4.4 a ojos del PO**: la revisión fue contra el HTML, no en pantalla.
- **Cuánto tarda con TARIFA la búsqueda en modo «contiene» o solo por marca** en producción real (unos 3 s en e2e).
- **Si el puente (ADR-003 D-4) puede cargar tarifas**: ningún ADR dice si recibe la CK del círculo.
- **Si enseñarle el fichero actual al Coder sería mejor que escribir lo arreglado en la tarea** (`F-296`).
- **Si los trabajos de `pg_cron` de los círculos (vencimientos, rotación, cierre de votaciones tras una suspensión)
  hacen lo que deben** en una base real: el banco llama a las funciones, no espera a la hora.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido.
- **Si la marca de MGM en la EUIPO impide usar «Ringworld»**, ni si `ringworld.es` está libre de verdad (del PO).
- **Qué empresas harán el piloto ni qué ERP usan**: aún no hay ninguna (PO, 9-dic).
- **Por qué `demo:reset:e2e-project` falló el 9-dic** («Nordwälz Lager (2)»): la reposición de Playwright pasó justo
  después y el reposo la dejó congelada.
- **La velocidad real del arnés en pantallas nuevas**: SOC-01, 3 intentos y 6,7 % tocado a mano; SOC-01-AVISOS,
  1 intento y nada tocado; MSG-AMBITO, 3 intentos (escalado solo por el plazo) y nada tocado; INV-08, 3 intentos
  (escalado por el arnés y el contrato, F-298) y nada tocado; OPER-CIRCULOS, 2 intentos y una línea (`harness-review.csv`). Tres puntos no son una serie (`UMBRAL-FABRICA-V1.md`).

---

*Día 15 de Ringworld · 9-dic-2026 (`date -u`: Wed Dec 9 14:11 UTC 2026). Comprobado el 9-dic contra la CI de
`b3f3137`, el arnés, Playwright contra e2e con la CSP servida y el código · Dirección Técnica, Nortex Systems*
