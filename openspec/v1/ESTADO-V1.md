# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 10 de Ringworld · 3-dic-2026, cerrado el 4-dic.** **Los siete puntos del relevo anterior, hechos**: MCP de
Supabase propio, `0085` (guardias de visibilidad), asertos de T-23 y T-33, pantallas bajo la CSP, catálogo contra las
migraciones (con la `0085b`), recifrado con red y base, y borradores de PRD, cuestionario y marca. Siguiente: la
`0086`. Historia: `diario/rw-dia-07.md` y `diario/rw-dia-08.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **Las dos bases están en la `0085b`** | `app/scripts/paridad-migraciones.mjs` (4-dic) | 86 migraciones en cada base, 85 ficheros; «repo, producción y bearingworld-e2e cuadran» |
| **El catálogo de las dos bases es el de `0001`–`0085`** | Postgres 17 local frente a las dos bases por el MCP, `public` y `app` (3-dic) | Políticas, tablas, permisos y disparadores idénticos; funciones, salvo comentarios |
| **Las pantallas con sesión funcionan bajo la CSP de producción** | Build con `servir-con-cabeceras.mjs` contra prod, sesión del PO (3-dic) | Sin violaciones; VERA, hilos, websocket y fuentes |
| **Recifrar 500.000 precios cabe en 10 min** | `medidas/recifrado-red/medir.mjs` contra e2e (3-dic) | 3,6–4,0 min con lotes de 5.000; montaje retirado (0 objetos) |
| **T-23 y T-33 tienen aserto** | `06_privilegios_asserts.sql` (21 menciones) y `hilos.t33-espia.e2ee.parciales.test.ts` en git (4-dic) | Presentes, `9e194bf` |
| **Producción responde con la app** | `curl https://ringworld.vercel.app` (4-dic) | 200, `<title>Bearingworld.io</title>`; sin código de app nuevo desde el último despliegue |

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
  - `add-trade-circles`: tareas 0.x y 1.1–1.3 hechas (`0084` y `0085` aplicadas en las dos bases); `0086`–`0088`
    pendientes. La `0088` (`reencrypt_circle_prices`) va en lotes de 5.000 filas como máximo (`F-290`).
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

1. **`0086`, ADR-004** (`tasks.md` 1.4): `threads.circle_id`, unicidad, inmutabilidad, los cuatro sitios y las seis
   entradas. Banco en rojo primero; heredados en verde sin cambios. Después `0087` (1.5, invitación de terceros) y
   `0088` (recifrado, lote ≤ 5.000).
   - Antes de aplicar, destino `ogdhyzgjjbbikjbkhxmu` o `troxminloxkjwihwfevs`; después, la paridad y el catálogo.
2. **Corregir ADR-003 §13.3** para que diga lo que manda ADR-005 Q-5: cada empresa recifra lo suyo (§5).
3. **Probar bajo la CSP un evento de Realtime entrante de otra empresa y una descarga por `blob:`**: necesita dos
   sesiones abiertas a la vez; el PO entra con las suyas.
4. **Esperando al PO, no al agente**: aprobar `PRD-RINGWORLD-v0.1.md` y sus métricas de piloto; marca y dominio
   (`MARCA-Y-DOMINIOS.md`: RINGWORLD registrada en la EUIPO por MGM, clases 9 y 41; `ringworld.es` parece libre);
   nombrar el primer círculo piloto para pasarle `CUESTIONARIO-PILOTO.md`.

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
  pero la ventana no estaba a la vista (`MEDIDA-RED-recifrado.md` §2).
- **Si con la CSP llega un evento de Realtime de otra empresa y funcionan las descargas por `blob:`**: VERA,
  hilos y la apertura del websocket ya se probaron (§1).
- **Si el trabajo de `pg_cron` de vencimientos de círculo hace lo que debe** en una base real: el banco lo prueba
  llamando a la función, no esperando a la hora.
- **Cuánto cuesta marcar hilos por círculo** sobre `0080`–`0083`: sin medir.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido: está escrito en
  `order-visibility`, pero no comprobado contra ADR-002 Q-1 en la base.
- **Si la marca de MGM en la EUIPO impide usar «Ringworld»** en las clases 9, 35 y 42 (`MARCA-Y-DOMINIOS.md`), ni
  si `ringworld.es` está libre de verdad: no se ha consultado en `dominios.es`.
- **Si el recifrado sigue en 10 min con una subida peor** que los 7–9 Mbit/s medidos, ni en un portátil de gama baja
  (fase 5, con la RPC real).
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **La velocidad real del arnés en pantallas nuevas** (`UMBRAL-FABRICA-V1.md`).

---

*Día 10 de Ringworld · 3-dic-2026, cerrado el 4-dic (`date -u`: Fri Dec 4 09:58 UTC 2026). Comprobado el 4-dic contra
la paridad de las dos bases, los ficheros de los asertos en git y la URL de producción; el resto, el 3-dic contra lo
que cita cada fila · Dirección Técnica, Nortex Systems*
