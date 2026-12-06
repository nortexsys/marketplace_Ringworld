# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Días 12 y 13 de Ringworld · 5 y 6-dic-2026.** Socios (SOC-01) sale de la fábrica y el PO la aprueba (C5). Entran
los avisos de círculo (`0091`, `SOC-01-AVISOS`, verde a la primera) y la regla de que una empresa suspendida no vota
(`0092`). Siguiente: 4.2. Historia: `diario/rw-dia-10.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **Las dos bases están en la `0092`** | `supabase_migrations.schema_migrations` por el MCP (6-dic, 12:40 UTC) | 93 en cada una; `0091_avisos_de_circulo` y `0092_suspendida_no_vota` con el mismo nombre en las dos |
| **`0091` aplicada como en el repo** | Catálogo de las dos bases (6-dic) | `circle_events` con RLS y una sola política de SELECT; sin anon, sin escritura, fuera de Realtime; 6 disparadores; internas sin EXECUTE |
| **`0092` aplicada como en el repo** | Catálogo de las dos bases (6-dic) | Las 6 funciones con la regla `suspended_since`; privilegios de la 0084 intactos (anon no, authenticated sí en las RPC) |
| **El banco SQL pasa entero, con el 19 y el 20** | `supabase/tests/run.sh` (6-dic) | ESQUEMA VERDE y CATÁLOGO VERDE |
| **Cliente** | `tsc`, `vitest run` y `test:arnes` (6-dic) | 3.314 y 3.237 en verde |
| **CIRCULO-1 en producción** | Consulta por el MCP (6-dic) | ACTIVO; Ibéricos y Nordwälz al día; JULSA y Levante ACTIVA y suspendidas (sin pagar); avisos VOTO×2, VOTACION_CERRADA y ADMITIDA de Levante |
| **Producción sirve los avisos de Socios** | `curl` del bundle de `ringworld.vercel.app` (6-dic) | Contiene «Avisos de tus círculos» (despliegue de `3a9648a`, CI en verde) |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer (`0080`–`0083`), VERA
  (Sonnet 5), banco SQL, e2e con tres cuentas (ALPHA, BETA, GAMMA). Corre en `troxminloxkjwihwfevs`.
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov). ADR-003 v2.4, ADR-004 y ADR-005 aceptados;
  modelo de amenazas `MODELO-AMENAZAS-1.5.md` aceptado (en v1 el E2EE no protege frente a un servidor activo, T-02).
- **`add-trade-circles`** (`openspec/changes/add-trade-circles/tasks.md`):
  - **Base**: `0084`–`0092`. Bancos `15`–`20`. Cada migración lleva sus decisiones de detalle para Fable.
  - **Cliente**: 2.1–2.3 hechas (cifrado de precios, llavero, reparto, rotación, recifrado).
  - **Pantallas**: 4.1 Socios hecha y aprobada (C5 del PO, 6-dic). 4.2–4.4 pendientes.
  - **Avisos de círculo** (`circle-notifications`, enmienda del 5-dic): 7.1–7.3 hechas; 7.4, el correo, bloqueada
    por `F-223` (sin proveedor).
  - **Enmienda del 6-dic**: una empresa suspendida por impago no vota, no propone y no cuenta (`circle-admission#6`).
  - Lado de la aplicación que la base ya espera y nadie llama: `access-request` debe insertar `org_kind` y llamar a
    `attach_circle_invitation` (4.4).
- **`add-purchase-orders`**: sin empezar; su numeración choca otra vez (§5).
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`: SOC-01, INV-08, PED-01, PED-02 y los
  complementos `-C`. Son contrato; se regeneran con `_generar.py`. Ningún HTML nuevo reutiliza un id del MVP.
- **Fundación reestimada**: ≈ 10–14 semanas (P-1..P-3, 1-dic).

## 3 · Qué toca, en este orden

1. **4.2, lista de hilos con ámbito y selector de ámbito en el hilo**: contrato en rojo (Sonnet 5.5) y Coder, como
   SOC-01. Si la pantalla ya pasó por el Coder, lo arreglado a mano va escrito en la tarea (`F-296`).
2. **4.3 tarifas en INV-08** y **4.4 registro y panel del operador**, por el mismo camino.
3. **Renumerar `add-purchase-orders`** antes de empezarlo (§5).
4. **Corregir ADR-003 §13.3** para que diga lo que manda ADR-005 Q-5: cada empresa recifra lo suyo.
5. **Probar bajo la CSP un evento de Realtime entrante de otra empresa y una descarga por `blob:`** (el PO entra con
   dos sesiones).
6. **Sigue esperando al PO**: el círculo piloto, el precio del complemento, el foro en los círculos, el agente de la
   propiedad industrial, la compra del dominio y el proveedor de correo (7.4).

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **El localhost del PO apunta a producción** (`app/.env`): lo que se hace ahí es real. CIRCULO-1 existe en producción.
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
| 🟡 | **`add-purchase-orders` reservaba `0089`–`0091` y el banco 18**; de la `0089` a la `0092` y los bancos 18–20 son ya de los círculos. Pasa a **`0093`–`0095` y bancos 21–23** en su `design.md`, `tasks.md` y `trazabilidad.csv` | Agente, antes de empezarlo |
| 🟡 | **`F-293`**: la RLS de la `0084` deja leer el sentido de los votos abiertos a las socias activas; la pantalla no lo pide | Agente con Fable (fase 6) |
| 🟡 | **`F-295`**: un timeout del arnés cuenta el tiempo dormido; la corrida no lo detecta. Mitigado el 6-dic con la opción de la app que mantiene el equipo despierto | Agente |
| 🟡 | ADR-003 §13.3 dice que recifra «el siguiente socio que entre»; ADR-005 Q-5, que cada empresa lo suyo. Manda ADR-005 | Agente |
| 🟡 | `F-290`: falta que la 4.3 use los lotes del cliente | Agente |
| 🟡 | Forma jurídica de la spin-off y cesión del código de la base | PO, con asesor legal |
| 🟡 | `F-286` punto 2 sigue abierto | Agente |

## 6 · Lo que este fichero NO sabe

- **Si la CI de `a57b537` (la `0092`) despliega en verde**: estaba en marcha al cerrar; su contenido visible son las
  ayudas «activas y al día» de proponer y expulsar.
- **Si las decisiones de detalle de `0084`–`0092`, la enmienda §14 de ADR-005 y el contrato de la 2.1 aguantan una
  revisión de seguridad**: los escribió Opus. Van a Fable 5.2 (fase 6).
- **Por qué Vercel bloqueó el 4-dic** (`TEAM_ACCESS_REQUIRED`) **y qué lo desbloqueó**: el 6-dic despliega.
- **Si la clave de CIRCULO-1 se genera y reparte bien en producción**: `key_rotation_pending` sigue a `true` y
  ninguna socia ha abierto todavía la tarifa (4.3).
- **Cuánto tarda con TARIFA la búsqueda en modo «contiene» o solo por marca** en producción real (unos 3 s en e2e).
- **Si el puente (ADR-003 D-4) puede cargar tarifas**: ningún ADR dice si recibe la CK del círculo.
- **Si el arnés sabe trabajar con complementos `-C`**, ni si enseñarle el fichero actual al Coder sería mejor que
  escribir lo arreglado en la tarea (`F-296`).
- **Si los trabajos de `pg_cron` de los círculos (vencimientos, rotación, y desde la `0092` el cierre de votaciones
  tras una suspensión) hacen lo que deben** en una base real: el banco llama a las funciones, no espera a la hora.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido.
- **Si con la CSP llega un evento de Realtime de otra empresa y funcionan las descargas por `blob:`**.
- **Si la marca de MGM en la EUIPO impide usar «Ringworld»**, ni si `ringworld.es` está libre de verdad.
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **La velocidad real del arnés en pantallas nuevas**: SOC-01, 3 intentos y 6,7 % tocado a mano; SOC-01-AVISOS,
  1 intento y nada tocado (`harness-review.csv`). Dos puntos no son una serie (`UMBRAL-FABRICA-V1.md`).

---

*Días 12 y 13 de Ringworld · 5 y 6-dic-2026 (`date -u`: Sun Dec 6 12:44 UTC 2026). Comprobado el 6-dic contra el
catálogo y las migraciones de las dos bases, el banco SQL, Vitest, CIRCULO-1 en producción y el bundle de
producción · Dirección Técnica, Nortex Systems*
