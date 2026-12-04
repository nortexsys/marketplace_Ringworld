# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 11 de Ringworld · 4-dic-2026.** `add-trade-circles` cierra la base de datos entera (tareas 1.4–1.8: `0086`–`0089`)
y las dos primeras de la criptografía del cliente (2.1 contrato en rojo, 2.2 código). La medida 1.8 dejó dos umbrales
sin cumplir; la `0089` arregla uno y el PO acepta el resto (`F-292`). Siguiente: la 2.3. Historia: `diario/rw-dia-09.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **Las dos bases están en la `0089`** | `app/scripts/paridad-migraciones.mjs` (4-dic, 15:35 UTC) | 90 migraciones en cada base, 89 ficheros; «cuadran» |
| **`0089` aplicada tal como está en el repo** | Catálogo de las dos bases por el MCP (4-dic) | `circle_read_ids` en plpgsql, `tariff_line_visible` borrada, política de inventario sin función por fila, hilos con `CASE`, `search_where` con `starts_with`; privilegios y `search_path` bien |
| **El banco SQL pasa entero, con el 18 nuevo** | `supabase/tests/run.sh` (4-dic) | Verde con la `0089`; rojo sin ella, en el primer aserto del 18 |
| **La búsqueda con TARIFA cabe sobre 500.000 líneas** | `medidas/inventario-1.8/` contra e2e, la `0089` dentro de una transacción deshecha (4-dic) | p95: mercado 41 ms, TODO 40, TARIFA 68 (+67 %, aceptado) |
| **La lista de hilos cumple ADR-004 §9 con la `0089`** | `medidas/hilos-1.8/`, ronda `nueva` (4-dic) | +5 % en p50; ver `MEDIDA-1.8-circulos.md` sobre el ruido del p95 |
| **e2e sin restos de las medidas** | Consulta por el MCP tras cada limpieza (4-dic) | 0 organizaciones, líneas ni usuarios e18/e19 |
| **El cliente cifra precios de círculo** | Vitest: los 92 casos de la 2.1, la suite entera, `tsc` y build (4-dic) | 3.116 tests en verde |
| **Producción responde con la app** | `curl https://ringworld.vercel.app` (4-dic) | `<title>Bearingworld.io</title>` |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer (`0080`–`0083`), VERA
  (Sonnet 5), banco SQL, e2e con dos cuentas. Corre en `troxminloxkjwihwfevs`.
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov).
- **ADR aceptados**: ADR-003 v2.4, ADR-004 (hilos por círculo) y ADR-005 (clave por círculo, enmendado en §14 el
  2-dic). Modelo de amenazas `MODELO-AMENAZAS-1.5.md` aceptado (1-dic): en v1 el E2EE no protege frente a un
  servidor que actúa (T-02).
- **`add-trade-circles`** (`openspec/changes/add-trade-circles/tasks.md`):
  - **Base hecha (1.1–1.8)**: `0084` círculos, `0085` visibilidad, `0086` hilos por círculo, `0087` invitación de
    terceros, `0088` clave y tarifa, `0089` rendimiento. Bancos `15`, `15b`, `16`, `17`, `18`; `06_privilegios`
    con las reglas K, L y M (T-22). Cada migración lleva sus decisiones de detalle en la cabecera, para Fable.
  - **Cliente**: 2.1 (contrato en rojo, Sonnet 5.5, `10a61bd`) y 2.2 (`crypto.ts` con `info` y AAD,
    `circle-crypto.ts`, `circle-prices.ts`, Opus 5.5, `54c1579`). Sin pantalla todavía.
  - Lado de la aplicación que la base ya espera y nadie llama: `access-request` debe insertar `org_kind` y llamar a
    `attach_circle_invitation` (4.4); el cliente trocea en lotes de 5.000 (`F-290`, ya en `circle-prices.ts`).
- **`add-purchase-orders`**: sin empezar; su numeración choca con lo de hoy (§5).
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`: pantallas nuevas SOC-01, INV-08,
  PED-01, PED-02 y complementos `-C` (INV-01-C, MSG-01-C, MSG-02-C, SRCH-01-C, PANEL-01-C). Son contrato; se
  regeneran con `_generar.py`. **Ningún HTML nuevo reutiliza un identificador del MVP**.
- **Fundación reestimada**: ≈ 10–14 semanas (P-1..P-3, 1-dic).

## 3 · Qué toca, en este orden

1. **2.3 de `add-trade-circles`**: reparto pendiente con la regla de T-03 (solo con voto), reparación, rotación y
   recifrado en *worker* reanudable. Se apoya en `circle-prices.ts`; el recifrado necesita
   `reencrypt_circle_prices` en lotes de 5.000.
2. **3.x, contrato en rojo de las pantallas** (Sonnet 5.5): Playwright con tres cuentas y Vitest; después 4.x con el
   Coder.
3. **Renumerar `add-purchase-orders`** antes de empezarlo (§5).
4. **Corregir ADR-003 §13.3** para que diga lo que manda ADR-005 Q-5: cada empresa recifra lo suyo.
5. **Probar bajo la CSP un evento de Realtime entrante de otra empresa y una descarga por `blob:`**: necesita dos
   sesiones abiertas a la vez; el PO entra con las suyas.
6. **Sigue esperando al PO**: qué empresas forman el círculo piloto, el precio del complemento, el foro en los
   círculos, el agente de la propiedad industrial y la compra del dominio.

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **e2e es la base de la puerta de Playwright**: nada que tome bloqueos o carga (medidas, montajes, `alter`) con la
  CI en marcha; los lanzadores de las medidas lo comprueban solos (`F-291`).
- **Medida 1.8 aceptada con TARIFA a +67 % del mercado** (68 ms frente a 41 ms de p95; PO, 4-dic). El umbral no se
  reescribe; el modo «contiene» y la búsqueda solo por marca siguen recorriendo lo visible.
- **El zero-knowledge es innegociable** para los campos comerciales (D-12); **pero en v1 no protege frente a un
  servidor activo** (A-1, 1-dic).
- **Un stock y una tarifa por círculo** (PO, 2-dic): el stock no lleva precio por ningún canal; la tarifa va por
  referencia y marca; cada círculo ve «todo» o «solo su tarifa»; quien comparte varios círculos con el proveedor ve
  un precio por círculo y pide en uno (opción a).
- **INV-08**: sin «copiar de otro círculo», con «descargar tarifa»; abre con un resumen y la tabla vacía (PO, 2-dic).
- **La orden de compra se adjunta en la ficha del pedido**, no en «Pedir» (PO, 3-dic).
- **INV-07 no se aplica entre socias** (Q-2 de `add-trade-circles`, opción A, 1-dic).
- **El pedido es registro fiscal**: quien sale del círculo conserva sus pedidos (`add-purchase-orders` Q-1, Q-6; P-3).
- **Una aprobación del PO se cita y tiene que nombrar lo aprobado** (`F-287`).
- **Ciberseguridad con Fable 5.2**: ADR-005 (§14), el modelo de amenazas y las decisiones de detalle de `0084`–`0089`
  y del contrato de la 2.1 (`tasks.md`) van a la fase 6.
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov).
- **Supabase solo por `supabase-e2e` y `supabase-prod` de `.mcp.json`**, o la Management API con el token de
  `app/.env`; el conector de claude.ai queda inactivo y no se reactiva (PO, 4-dic, `F-289`).
- **Commits por `git-ops`**; un hook bloquea commit y push en el hilo principal.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🟡 | **Fable 5.2 sin créditos**: la fase 6 lo necesita, también para ADR-005 §14 (`F-288`) | PO |
| 🟡 | **`add-purchase-orders` reservaba `0089`–`0091` y el banco `18_pedidos.sql`**; la `0089` y el banco 18 son ya de los círculos. Pasa a `0090`–`0092` y bancos 19–21 en `design.md`, `tasks.md` y `trazabilidad.csv` | Agente, antes de empezarlo |
| 🟡 | ADR-003 §13.3 dice que recifra «el siguiente socio que entre»; ADR-005 Q-5, posterior, que cada empresa lo suyo. Manda ADR-005 | Agente |
| 🟡 | `F-290`: el lado de la base está; falta que la 2.3 y la 4.3 usen los lotes del cliente | Agente |
| 🟡 | Forma jurídica de la spin-off y cesión del código de la base | PO, con asesor legal |
| 🟡 | `F-286` punto 2 sigue abierto | Agente |

## 6 · Lo que este fichero NO sabe

- **Si la enmienda §14 de ADR-005, las decisiones de detalle de `0084`–`0089` y el contrato criptográfico de la 2.1
  aguantan una revisión de seguridad**: los escribió Opus en el hilo principal. Van a Fable 5.2 (fase 6).
- **Por qué Vercel bloquea ahora el despliegue** (`54c1579`, run `47365662618`): todo el CI en verde salvo «app
  (Vercel)», `TEAM_ACCESS_REQUIRED` («the commit author doesn't have access to this team»), también al relanzarlo. El
  mismo autor y trailer desplegaron `71a345b` horas antes: cambió algo en el equipo `rin-world-io`. Producción sigue
  en `71a345b`; la 2.2 no tiene pantalla, así que no falta nada visible. Lo arregla el PO en Vercel.
- **Cuánto tarda con TARIFA la búsqueda en modo «contiene» o solo por marca** en producción real: unos 3 s sobre
  500.000 líneas en e2e, medido con una variante, no con la `0089`.
- **Si el puente (ADR-003 D-4) puede cargar tarifas**: ningún ADR dice si recibe la CK del círculo.
- **Si el arnés sabe trabajar con complementos `-C`**: con las pantallas de v1 no se ha probado.
- **Cuánto cuesta pintar mientras se recifra con la ventana en pantalla** (`MEDIDA-RED-recifrado.md` §2).
- **Si con la CSP llega un evento de Realtime de otra empresa y funcionan las descargas por `blob:`**.
- **Si los trabajos de `pg_cron` de los círculos (vencimientos y rotación de 90 días) hacen lo que deben** en una base
  real: el banco llama a las funciones, no espera a la hora.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido: escrito en
  `order-visibility`, no comprobado contra ADR-002 Q-1 en la base.
- **Si la marca de MGM en la EUIPO impide usar «Ringworld»** en las clases 9, 35 y 42, ni si `ringworld.es` está
  libre de verdad.
- **Si el recifrado sigue en 10 min con una subida peor** que los 7–9 Mbit/s medidos, ni en un portátil de gama baja.
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **La velocidad real del arnés en pantallas nuevas** (`UMBRAL-FABRICA-V1.md`).

---

*Día 11 de Ringworld · 4-dic-2026 (`date -u`: Fri Dec 4 15:33 UTC 2026). Comprobado el 4-dic contra la paridad de las
dos bases, su catálogo, el banco SQL, las medidas en e2e, Vitest y la URL de producción · Dirección Técnica, Nortex
Systems*
