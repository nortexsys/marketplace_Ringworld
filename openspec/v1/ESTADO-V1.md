# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 10 de Ringworld · 3-dic-2026.** **Fase 3 abierta y su primera tarea hecha**: la `0084` (círculos de
comercio, tarea 1.2 de `add-trade-circles`) está aplicada en e2e y en producción, con el catálogo leído y la paridad en
verde. Se aplicó con un token personal por la Management API porque el conector de Supabase de claude.ai quedó
autorizado contra otra organización (`F-289`). Historia: `diario/rw-dia-07.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **Banco SQL en verde con la `0084`, y en rojo sin ella** | `supabase/tests/run.sh` en Docker, `0001`–`0084` (3-dic) | `15_circulos.sql`, T-21, `0062` y `06_privilegios` en verde |
| **Las dos bases están en la `0084`** | `app/scripts/paridad-migraciones.mjs` (3-dic) | «repo, producción y bearingworld-e2e cuadran» |
| **Catálogo de la `0084` en las dos bases** | `pg_class`, `pg_policies`, `pg_proc`, privilegios y `cron.job` por la Management API (3-dic) | 10 tablas con RLS y 10 políticas solo de lectura; 0 definer sin `search_path`; 0 RPC para `anon`; trabajo de `pg_cron` creado |
| **Empresas heredadas siguen en el mercado** | `organizations` en las dos bases (3-dic) | Todas `DISTRIBUIDOR` con `market_access` |
| **El token de `app/.env` solo ve la organización de Ringworld** | `GET /v1/projects` (3-dic) | Solo `ujatcozvbspkycepemfq` |
| **Producción responde** | `curl https://ringworld.vercel.app` (3-dic) | 200; hoy no se tocó código de la app |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer (`0080`–`0083`), VERA
  (Sonnet 5), banco SQL, e2e con dos cuentas. Corre en `troxminloxkjwihwfevs`.
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov).
- **ADR aceptados**: ADR-003 v2.4, ADR-004 (hilos por círculo) y ADR-005 (clave por círculo).
  - ADR-005 se **enmendó el 2-dic (§14, E-1..E-7)**: la tarifa `circle_prices` va por empresa, círculo, `part_key` y
    `brand_key`, sin clave foránea a la línea, con AAD v2; la tarifa se descarga desde el navegador.
  - Modelo de amenazas `MODELO-AMENAZAS-1.5.md` aceptado (1-dic); en v1 el E2EE no protege frente a un servidor que
    actúa (T-02).
- **Changes abiertos** (`openspec/changes/`):
  - `add-trade-circles`: tareas 0.x, 1.1 y 1.2 hechas (`0084` aplicada); `0085`–`0088` pendientes. La `0084` ya
    tiene `inventory_scope` y `market_inventory_hidden`, pero nadie los lee todavía: las guardias llegan con la `0085`.
  - `add-purchase-orders`: migraciones previstas `0089`–`0091`; banco `18_pedidos.sql`, `19_pedido_directo.sql`,
    `20_adjuntos_pedido.sql`. El pedido directo copia la fila de `circle_prices`.
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`. Son contrato: no se editan sin un OK
  del PO. Hay dos clases:
  - **pantallas nuevas**: SOC-01, INV-08, PED-01, PED-02;
  - **complementos `-C`**: INV-01-C, MSG-01-C, MSG-02-C, SRCH-01-C, PANEL-01-C.

  La tarea del arnés de un complemento recibe el HTML aprobado de la base y el complemento. **Ningún HTML nuevo
  reutiliza un identificador del MVP**: el arnés mide por identificador (`README.md` de la carpeta). Se
  regeneran con `_generar.py`, nunca a mano.
- **Fundación reestimada**: ≈ 10–14 semanas (P-1..P-3, 1-dic).

## 3 · Qué toca, en este orden

1. ~~**MCP de Supabase propio de Claude Code**~~ **Hecho (3-dic).** Una sesión nueva de la app carga
   `supabase-e2e` y `supabase-prod` desde `.mcp.json`, sin tocar `~/.claude.json`. `get_project_url` devuelve
   `ogdhyzgjjbbikjbkhxmu` y `troxminloxkjwihwfevs`, y `list_migrations` responde en las dos bases, que terminan
   en `0085`. `list_projects` no existe en servidores limitados a un proyecto (`F-289`).
2. **`0085`, guardias de visibilidad** (`tasks.md` 1.3): inventario y `can_view_inventory_of`, `partners_only`,
   `market_inventory_hidden`, rama `TODO`; Directorio, claves públicas, favoritos, watchers. Banco `15_circulos.sql`
   ampliado y los heredados en verde sin cambios. Después `0086`–`0088`.
   - Antes de aplicar, destino `ogdhyzgjjbbikjbkhxmu` o `troxminloxkjwihwfevs`; después, la paridad y el catálogo.
3. **Asertos que faltan en lo construido**: T-23 (rol y ámbito no se cambian desde el cliente) y T-33 (espía
   de llamadas a Supabase para hilos), según `MODELO-AMENAZAS-1.5.md` §6.
4. ~~**Probar las pantallas con sesión bajo la CSP**~~ **Hecho (3-dic)**, con la build servida por
   `servir-con-cabeceras.mjs` contra la base de prod; su CSP es idéntica, byte a byte, a la de
   `ringworld.vercel.app`. VERA responde, los hilos se descifran, el websocket de Realtime abre y las fuentes
   cargan, sin violaciones de la CSP. No se probó la llegada de un evento de Realtime ni las descargas por `blob:`.
5. ~~**Catálogo contra las migraciones**~~ **Hecho (3-dic), `0001`–`0085`.** Postgres 17 local con las migraciones
   frente a las dos bases, por el MCP, en `public` y `app`: políticas, tablas (RLS y permisos), permisos de
   columna y disparadores, idénticos. Las funciones solo difieren en comentarios; los dos mensajes de prod sin
   tildes se corrigieron con la `0085b`, aplicada en las dos bases con la paridad en verde. Fuera del cruce:
   extensiones y `pg_default_acl` de la plataforma, y los trabajos de `pg_cron`.
6. ~~**Red y base del recifrado**~~ **Hecho (3-dic)** (`medidas/MEDIDA-RED-recifrado.md`). 500.000 precios en
   3,6–4,0 min contra e2e, por debajo del umbral de 10 min de ADR-005 §10. Hilo principal: hueco máximo de 6 ms.
   **Lote ≤ 5.000 filas**: con 20.000, el límite de 8 s por sentencia corta la llamada. Va a la `0088`.
7. ~~**PRD, cuestionario y marca**~~ **Hecho en borrador (3-dic), pendiente del PO**: `PRD-RINGWORLD-v0.1.md`,
   `CUESTIONARIO-PILOTO.md` y `MARCA-Y-DOMINIOS.md`. **RINGWORLD está registrada en la EUIPO por MGM (clases 9 y
   41)**; `ringworld.es` parece libre. Decide el PO, con un agente de la propiedad industrial.

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **El zero-knowledge es innegociable** para los campos comerciales (D-12); **pero en v1 no protege frente a un
  servidor activo** (A-1, 1-dic).
- **Un stock y una tarifa por círculo** (PO, 2-dic):
  - el stock no lleva precio por ningún canal;
  - la tarifa va por referencia y marca;
  - cada círculo ve «todo» o «solo su tarifa»;
  - quien comparte varios círculos con el proveedor ve un precio por círculo y pide en uno (opción a).
- **INV-08**: sin «copiar de otro círculo», con «descargar tarifa»; abre con un resumen y la tabla vacía (PO, 2-dic).
- **La orden de compra se adjunta en la ficha del pedido**, no en «Pedir» (PO, 3-dic, «No, déjalo así»).
- **INV-07 no se aplica entre socias** (Q-2 de `add-trade-circles`, opción A, 1-dic).
- **El pedido es registro fiscal**: quien sale del círculo conserva sus pedidos; un acuerdo con pedido no se
  revierte hasta que el pedido se cancela (`add-purchase-orders` Q-1, Q-6; P-3).
- **La pantalla del ámbito por usuario no entra en v1** (2.6, 1-dic).
- **Una aprobación del PO se cita y tiene que nombrar lo aprobado** (`F-287`).
- **Ciberseguridad con Fable 5.2**; ADR-005 (con su §14) y el modelo de amenazas los repite en la fase 6.
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov).
- **Commits por `git-ops`**; un hook bloquea commit y push en el hilo principal.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🔴 | **El conector de Supabase de claude.ai está autorizado contra otra organización** (`mjxnlvvrnjuuawlxkmte`) con las herramientas SQL activas: da escritura sobre proyectos de otro cliente (`F-289`) | PO: desconectarlo o desactivarle las herramientas |
| 🟡 | **Fable 5.2 sin créditos**: la fase 6 lo necesita, y ahora también para ADR-005 §14 (`F-288`) | PO |
| 🟡 | T-23 y T-33 sin aserto (§3.2) | Agente, fase 3 |
| 🟡 | ADR-003 §13.3 dice que recifra «el siguiente socio que entre»; ADR-005 Q-5, posterior, que cada empresa lo suyo. Manda ADR-005; falta corregir §13.3 | Agente |
| 🟡 | Forma jurídica de la spin-off y cesión del código de la base | PO, con asesor legal |
| 🟡 | `F-286` punto 2 sigue abierto | Agente |

## 6 · Lo que este fichero NO sabe

- **Si la enmienda §14 de ADR-005 aguanta una revisión de seguridad**: la escribió Opus en el hilo principal, sin
  revisión aparte. Va a Fable 5.2 (fase 6).
- **Cuánto cuesta la visibilidad con `inventory_scope = TARIFA`** sobre 500.000 líneas: sin medir (tarea 1.8).
- **Si el puente (ADR-003 D-4) puede cargar tarifas**: ningún ADR dice si recibe la CK del círculo.
- **Si el arnés sabe trabajar con complementos `-C`**: recibir dos HTML (base y complemento) solo tiene el
  precedente de `MSG-HILO-PESTANAS` y `MSG-03-FORM`. Con las pantallas de v1 no se ha probado.
- **Cuánto cuesta pintar mientras se recifra con la ventana en pantalla**: el hilo principal está libre (6 ms),
  pero la ventana no estaba a la vista (§3.6).
- **Si con la CSP llega un evento de Realtime de otra empresa y funcionan las descargas por `blob:`**: VERA,
  hilos y la apertura del websocket ya se probaron (§3.4).
- **Si el trabajo de `pg_cron` de vencimientos de círculo hace lo que debe** en una base real: el banco lo prueba
  llamando a la función, no esperando a la hora.
- **Cuánto cuesta marcar hilos por círculo** sobre `0080`–`0083`: sin medir.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido: está escrito en
  `order-visibility`, pero no comprobado contra ADR-002 Q-1 en la base.
- **Si la marca de MGM en la EUIPO impide usar «Ringworld»** en las clases 9, 35 y 42 (`MARCA-Y-DOMINIOS.md`).
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **La velocidad real del arnés en pantallas nuevas** (`UMBRAL-FABRICA-V1.md`).

---

*Día 10 de Ringworld · 3-dic-2026 (`date -u`: Thu Dec 3 16:03 UTC 2026). Comprobado el mismo día contra el banco SQL
en Docker, el catálogo y la paridad de las dos bases y la URL de producción · Dirección Técnica, Nortex Systems*
