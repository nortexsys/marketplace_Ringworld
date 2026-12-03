# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 9 de Ringworld · 2 y 3-dic-2026.** **Fase 2 del plan cerrada**: el PO aprueba los nueve HTML de v1 el
3-dic («todos los html aprobados. Ahora si, indicalo en estado»). Antes de aprobarlos cambió el diseño de los precios
de círculo: un solo stock y una tarifa por círculo (ADR-005 §14, `F-288`), e INV-08 sin copia entre círculos, con
descarga y abriendo sin filas. La aprobación del 2-dic se dio por error y se revocó (`F-287`). Historia:
`diario/rw-dia-06.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **Specs y changes válidos** | `openspec validate --all --strict` y `validate <change> --strict` de los dos (3-dic) | 11/11 specs; los dos changes, válidos |
| **Cada escenario con fila de trazabilidad** | `trazabilidad.problemas()` sobre las specs y el CSV de cada change (3-dic) | 0 problemas. 112 filas en `add-trade-circles`, 77 en `add-purchase-orders` |
| **T-21 tiene aserto y está en verde** | `supabase/tests/run.sh` en Docker con `0001`–`0083`, y en rojo en un Postgres aparte (2-dic) | 83 funciones `security definer` con `search_path`; detecta la que no lo fija y la que pone `pg_temp` delante |
| **INV-08 e INV-01-C sin errores ni desbordes** | Subagente con el navegador integrado, 1440×900 (2-dic); el JS de la última versión de INV-08, con `node --check` | Sin errores ni desbordes; búsqueda, filtros y diálogos funcionan. Las otras siete no cambian desde el 1-dic |
| **Producción sirve la CSP** | `curl -I https://ringworld.vercel.app` (3-dic) | Sí |
| **Última migración en el repositorio** | `ls supabase/migrations` (3-dic) | `0083`. Hoy no se tocó código de la app ni migraciones |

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
- **Changes abiertos, especificados y sin construir** (`openspec/changes/`):
  - `add-trade-circles`: migraciones previstas `0084`–`0088`; tareas 0.x y 1.1 hechas, 1.2 en adelante pendientes.
    Incluye `inventory_scope` por círculo (`TODO`/`TARIFA`) y `market_inventory_hidden` (Q-7, 2-dic).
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

1. **Fase 3, base de datos de `add-trade-circles`** (`tasks.md` §1):
   - 1.2: banco `15_circulos.sql` en rojo y después la `0084` (círculos, `circle_members` con `inventory_scope`,
     `market_access`, `market_inventory_hidden`, `app.partner_circle_scopes()`).
   - Después la `0085` (guardias de visibilidad, rama `TODO`) y las siguientes. La rama `TARIFA` llega con la `0088`,
     junto con `circle_prices`.
   - Antes de aplicar, comprobar que el destino es `ogdhyzgjjbbikjbkhxmu` o `troxminloxkjwihwfevs`; después,
     `app/scripts/paridad-migraciones.mjs`.
   - Tests que evalúan al Coder: Sonnet 5.5. Esquema, RLS y criptografía: Opus 5.5 (`CLAUDE.md` §3).
2. **Asertos que faltan en lo construido**: T-23 (rol y ámbito no se cambian desde el cliente) y T-33 (espía
   de llamadas a Supabase para hilos), según `MODELO-AMENAZAS-1.5.md` §6.
3. **Probar en producción las pantallas con sesión bajo la CSP** (VERA, hilos, Realtime).
4. **Catálogo** (`pg_policies`, `pg_proc`, `pg_extension`): que el PO reactive las herramientas de Supabase, o
   un paso de CI de solo lectura con el `SUPABASE_TOKEN` de la paridad.
5. **Medir la red y la base del recifrado** sobre `ogdhyzgjjbbikjbkhxmu`, y repetir la medida 1.3 con el panel
   visible.
6. **PRD de Ringworld v0.1**, cuestionario del piloto y comprobación de marca y dominios.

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
| 🟠 | **Herramientas de Supabase desactivadas** en los conectores: sin lectura de catálogo (`F-146`, `CLAUDE.md` §11.2.2) | PO, o paso de CI |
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
- **Cuánto tarda el recifrado en red y base** (unos 146 MB de subida para 500.000 precios), ni si bloquea la
  pantalla con la página visible.
- **Si la CSP rompe algo con sesión iniciada** (VERA, Realtime, descargas por `blob:`).
- **Si las políticas, funciones y extensiones aplicadas** coinciden con las migraciones: solo hay paridad por
  nombre, no lectura del catálogo.
- **Cuánto cuesta marcar hilos por círculo** sobre `0080`–`0083`: sin medir.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido: está escrito en
  `order-visibility`, pero no comprobado contra ADR-002 Q-1 en la base.
- **Si «Ringworld» está libre como marca** (EUIPO, OEPM, clases 9, 35 y 42) y como dominio.
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **La velocidad real del arnés en pantallas nuevas** (`UMBRAL-FABRICA-V1.md`).

---

*Día 9 de Ringworld · 3-dic-2026 (`date -u`: Thu Dec 3 12:24 UTC 2026). Comprobado el mismo día contra el
repositorio, `openspec validate`, la trazabilidad de los dos changes y la cabecera servida en producción; el banco SQL
y el navegador, el 2-dic · Dirección Técnica, Nortex Systems*
