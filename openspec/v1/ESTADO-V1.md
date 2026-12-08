# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 14 de Ringworld · 8-dic-2026.** La 4.3 (INV-08, precios para socios) y la 4.4 (registro y panel del operador)
hechas, con CI verde y desplegadas; las dos esperan la C5 del PO, y la 4.3 una decisión suya (§3). Tres arreglos del
arnés (F-298, F-300) y una guarda contra correr Playwright en producción (F-299). Historia: `diario/rw-dia-12.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **CI de `360de5e`** | `gh run` 47799742539 (7-dic, 10:24 UTC) | Todos los jobs en verde: esquema, arnés, app, paridad de migraciones, Playwright y los dos despliegues |
| **Despliegue de `360de5e`** | `curl` del bundle de `ringworld.vercel.app` (8-dic, 10:15 UTC) | Contiene «Precios para socios», «Importar tarifa», `own_tariff_rows`, «Tipo de empresa», `set_org_market_access` y `confirm_circle_payment`; sin `背景` |
| **Paridad de migraciones con la `0095`** | Job de paridad de esa CI | Repo, producción y e2e coinciden |
| **Cliente** | `npm run test:arnes` (7-dic, con los dos artefactos) | 3.521 en verde, 143 saltados; `tsc` limpio |
| **INV-08 sin tocar el artefacto del Coder** | `vitest` de sus dos ficheros y `partner-prices.spec.ts` contra e2e (7-dic) | 93/93 y 7/7, con el fixture arreglado (F-298) |
| **OPER-CIRCULOS** | `vitest` de sus dos ficheros y `operator-circles.spec.ts` contra e2e (7-dic) | 57/57 y 10/10 (1 saltado) |
| **C4 tras el arreglo** | `check_idiomatic` sobre los ocho ficheros del Coder y `harness/tests/test_checks.py` (7-dic) | En verde; la prueba de INV-08 añadida |
| **El plazo mata el árbol** | `run_cmd` con un nieto que hereda las tuberías (7-dic) | Vuelve en 3,5 s con `124` (F-300) |
| **Playwright no corre contra producción** | `npx playwright test --list` con `app/.env` (7-dic) | Error; `e2e:e2e-project` lista 232 tests |
| **Producción tras la siembra accidental** | MCP `supabase-prod` (7-dic) | 14 organizaciones, ninguna desde el 10-oct; ningún círculo `ZZ e2e%` (F-299) |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer (`0080`–`0083`), VERA
  (Sonnet 5), banco SQL, e2e con tres cuentas (ALPHA, BETA, GAMMA).
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov). ADR-003 v2.4, ADR-004 y ADR-005 aceptados;
  modelo de amenazas `MODELO-AMENAZAS-1.5.md` aceptado (en v1 el E2EE no protege frente a un servidor activo, T-02).
- **`add-trade-circles`** (`openspec/changes/add-trade-circles/tasks.md`):
  - **Base**: `0084`–`0095`. Bancos `15`–`22`.
  - **Cliente**: 2.1–2.3 hechas.
  - **Pantallas**: 4.1 y 4.2 hechas y aprobadas (C5). **4.3 hecha** (`21d817b`, `1df5c3a`) salvo la ficha de la línea
    (§3). **4.4 hecha** (`5dfaac0`, `d2f0432`). C5 de las dos, pendiente. 4.5 (métricas por pantalla) y 4.6 abiertas.
  - **Avisos de círculo**: 7.1–7.3 hechas; 7.4, el correo, bloqueada por `F-223` (sin proveedor).
- **`add-purchase-orders`**: sin empezar; su numeración choca otra vez (§5).
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`: SOC-01, INV-08, PED-01, PED-02 y los
  complementos `-C`. No hay HTML de v1 de REG-00, ADMIN-01 ni ADMIN-02.

## 3 · Qué toca, en este orden

1. **C5 del PO** de INV-08 y de las piezas nuevas de REG-00, ADMIN-01 y ADMIN-02.
2. **Decisión del PO: el precio por círculo en la ficha de la línea de Inventario** (`circle-pricing`, «precio en la
   ficha de la línea»). El aprobado `INV-01-C` deja INV-01 «sin cambios» y no la dibuja; el «Editar» de INV-08 ya da un
   precio por círculo de cada referencia y marca. O se da por cubierto, o hace falta un HTML.
3. **Decisión del PO: referencia de la 4.4.** Se usaron los HTML del MVP de REG-00, ADMIN-01 y ADMIN-02 (decisión de
   Claude Code).
4. **Un contrato en rojo a la vez en el árbol** (F-298): commitear el contrato y correr su tarea antes del siguiente,
   o que C1 corra solo los unitarios de la tarea. Falta decidir cuál.
5. **Renumerar `add-purchase-orders`** antes de empezarlo (§5).
6. **Corregir ADR-003 §13.3** para que diga lo que manda ADR-005 Q-5: cada empresa recifra lo suyo.
7. **Probar bajo la CSP un evento de Realtime entrante de otra empresa y una descarga por `blob:`**.
8. **Sigue esperando al PO**: el círculo piloto, el precio del complemento, el foro en los círculos, el agente de la
   propiedad industrial, la compra del dominio y el proveedor de correo (7.4).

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
- **Ciberseguridad con Fable 5.2**: ADR-005 §14, el modelo de amenazas y las decisiones de detalle de `0084`–`0092`
  van a la fase 6.
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov).
- **Supabase solo por `supabase-e2e` y `supabase-prod` de `.mcp.json`**; el conector de claude.ai, inactivo (`F-289`).
- **Commits por `git-ops`**; un hook bloquea commit y push en el hilo principal.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🟡 | **Fable 5.2 sin créditos**: la fase 6 lo necesita, también para ADR-005 §14 (`F-288`) | PO |
| 🟡 | **`add-purchase-orders` reservaba `0089`–`0091` y el banco 18**; de la `0089` a la `0095` y los bancos 18–22 son ya de los círculos. Pasa a **`0096`–`0098` y bancos 23–25** en su `design.md`, `tasks.md` y `trazabilidad.csv` | Agente, antes de empezarlo |
| 🟡 | **`F-297`**, lo que queda: la C2 del arnés y la CI se pisan en la base de e2e (el plazo ya es 1.800 s, PO 6-dic) | Agente |
| 🟡 | **`F-293`**: la RLS de la `0084` deja leer el sentido de los votos abiertos a las socias activas; la pantalla no lo pide | Agente con Fable (fase 6) |
| 🟡 | **`F-295`**: un timeout del arnés cuenta el tiempo dormido; la corrida no lo detecta. Mitigado con la opción de la app que mantiene el equipo despierto | Agente |
| 🟡 | ADR-003 §13.3 dice que recifra «el siguiente socio que entre»; ADR-005 Q-5, que cada empresa lo suyo. Manda ADR-005 | Agente |
| 🟡 | **`F-298`**: dos contratos en rojo a la vez dejan C1 en rojo para cualquier tarea; falta la regla | Agente |
| 🟡 | Forma jurídica de la spin-off y cesión del código de la base | PO, con asesor legal |
| 🟡 | `F-286` punto 2 sigue abierto | Agente |

## 6 · Lo que este fichero NO sabe

- **Cómo se ve la 4.2 a ojos del PO con CIRCULO-1**: la e2e recorre un círculo de prueba, pero nadie ha mirado en
  pantalla un hilo de CIRCULO-1 ni el aviso de solo lectura contra los aprobados.
- **Si `thread_write_states` aguanta una lista llena** sin empeorar la lista de hilos: llama a `thread_write_state`
  fila a fila, como mucho 30 por página; no se ha medido.
- **Si las decisiones de detalle de `0084`–`0094`, la enmienda §14 de ADR-005 y el contrato de la 2.1 aguantan una
  revisión de seguridad**: los escribió Opus. Van a Fable 5.2 (fase 6).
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
- **Si con la CSP llega un evento de Realtime de otra empresa y funcionan las descargas por `blob:`**.
- **Si la marca de MGM en la EUIPO impide usar «Ringworld»**, ni si `ringworld.es` está libre de verdad.
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **La velocidad real del arnés en pantallas nuevas**: SOC-01, 3 intentos y 6,7 % tocado a mano; SOC-01-AVISOS,
  1 intento y nada tocado; MSG-AMBITO, 3 intentos (escalado solo por el plazo) y nada tocado; INV-08, 3 intentos
  (escalado por el arnés y el contrato, F-298) y nada tocado; OPER-CIRCULOS, 2 intentos y una línea (`harness-review.csv`). Tres puntos no son una serie (`UMBRAL-FABRICA-V1.md`).

---

*Día 14 de Ringworld · 8-dic-2026 (`date -u`: Tue Dec 8 10:09 UTC 2026). Comprobado el 7-dic contra la CI de
`360de5e`, Vitest, los e2e de INV-08 y OPER-CIRCULOS contra e2e, el arnés y producción por el MCP · Dirección Técnica,
Nortex Systems*
