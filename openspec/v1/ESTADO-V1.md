# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`): no se lee ni se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con el ritual de `CLAUDE.md` §11, igual que en la base. Decisiones en
`DECISIONES-V1.md`, deuda en `BACKLOG-V1.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

**El relevo de la base**, tal y como quedó al separarse (día 53 de Bearingworld):
`git show 1752bc1:openspec/v1/ESTADO-V1.md`. Todo lo que dice de infraestructura es de Bearingworld.

Empieza por §6 y luego §3.

---

**Día 2 de Ringworld · 24-nov-2026.** Estudio de situación a petición del PO. **No se ha tocado producto
desde el arranque (21-nov).** Lo único posterior: instalar y desinstalar el plugin EGM (23 y 24-nov, sin
usarlo). Historia del estudio: `diario/rw-dia-02.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| El arranque está empujado y `mvp/bootstrap` es la rama por defecto | `gh repo view`, `git branch -vv` | Sí. Local y `origin` en `d24008c`. Repositorio privado |
| **La CI de Ringworld sale verde** en lo que corre | `gh run view 45445936464` (24-nov, 17:12 UTC) | App, esquema, arnés y filtro de documentación: verde. Paridad, e2e y los dos despliegues: `skipped` (falta `RINGWORLD_INFRA`) |
| **No existe nada de Pedidos en el código** | `AppShell.tsx` (menú), `supabase/migrations/` (último `0083`), `grep` de `Pedidos`/`orders` en `app/src` | Menú: Panel, Vendiendo, Comprando, Hilos, Inventario, Empresas, Foros, Contacto. Ninguna tabla, pantalla ni ruta de pedidos |
| **No existe spec de Pedidos ni de ADR-003** | `npx openspec list`, `ls openspec/changes` | Ningún change de Ringworld. Lo que hay es herencia de la base (§2) |
| Lo último de frontend son los **Hilos** con pestañas, y **sí tienen spec** | `openspec/changes/archive/2026-11-20-amend-msg-hilos-pestanas-y-etiqueta`, `openspec/specs/messaging-and-negotiation/spec.md` l. 313 | Archivado en la spec el 20-nov (base, día 53). Es el patrón que copia Pedidos (ADR-003 D-9) |
| El documento «Portal de socios» no está versionado ni registrado | `git status`, `grep` de círculo/socios en `DECISIONES-V1.md` | Estaba así al empezar el día. **Corregido:** versionado y sus decisiones registradas tras declararlo el PO documento rector |

## 2 · Dónde estamos

- **Base heredada, válida por completo** (relevo de la base del 20-nov): ADR-001 completo, ADR-002, hilos con
  pestañas, etiqueta de referencia y sin leer (`0080`–`0083`), VERA (Sonnet 5), matriz de 210 escenarios
  con 141 cubiertos, banco SQL, e2e con dos cuentas. **Nada de eso se ha ejecutado contra una base de
  Ringworld**: no hay base.
- **Infraestructura de Ringworld: NO EXISTE.** Refs del código = marcadores (`RINGWORLD_REF_*_PENDIENTE`).
- **Arquitectura:** `docs/ADR-003_Capa_de_integracion.md` v2.2, ACEPTADA. **Sin traducir a OpenSpec**: ni
  capability, ni change, ni escenarios (su §11.6 lo deja pendiente). Su §6 (esquema) sigue **sin verificar
  contra `0083`**, y es bloqueante antes de la primera migración.
- **Pedidos (encargo §3, ADR-003 D-9):** especificación funcional del PO cerrada salvo P-2b y P-3.
  **Sin spec OpenSpec, sin diseño de pantalla aprobado, sin esquema, sin código.**
- **Documento rector: «Portal de socios habituales»** (`openspec/Portal de socios…md`, 23-nov, versionado
  el 24-nov). **Manda sobre todo lo demás** (PO, 24-nov; `DECISIONES-V1.md`). Sus siete decisiones de
  Círculos del 23-nov son de Ringworld. ADR-003 pasa a v2.3 y su **§13** dice qué queda enmendado: pedido
  directo dentro del círculo (D-9 e I-6), hilos marcados por círculo (rompe «un hilo por par», `0003`),
  objetos de círculo en el esquema y precio del inventario visible en el círculo (clave por círculo, ADR
  propio).
  - **Una contradicción que solo puede cerrar el PO:** el Portal recomienda Círculos como modo dentro de la
    misma app y base que el mercado (opción C) y descarta el fork; el fork es este repositorio (ADR-003 §12.1).
  - **Falta `add-trade-circles`**, que según el Portal detalla el pedido directo: no está en el repositorio.
- **Higiene de OpenSpec heredada:** los 9 changes `add-*` del MVP siguen en `changes/` y su `spec.md` ya no
  coincide con `specs/` (son copias viejas); `amend-e2ee-key-verifier` aceptado por el PO el 18-oct y sin
  archivar; `amend-srch01-busqueda-en-dos-fases` en 30/31 (falta 6.1, unitarios).

## 3 · Qué toca, en este orden

1. **PO: dónde se construye** (ADR-003 §13.2). ¿Ringworld es el producto «mercado más Círculos» en una sola
   base, o el trabajo vuelve a Bearingworld? Hasta que lo diga, nada se migra.
2. **PO: recuperar `add-trade-circles`** y traerla al repositorio, o dar por bueno que se escriba de nuevo
   (qué se pacta, quién lo firma, cuándo caduca).
3. **PO: P-2b y P-3** de ADR-003 §10.2, y la posición de Pedidos en el menú (el encargo dice «entre
   Vendiendo e Inventario», y entre ellos están Comprando y Hilos).
4. **Dos ADR antes de cualquier change**, como pide el Portal: hilos y elementos marcados por círculo, y
   clave por círculo para el precio del inventario (criptografía; cabe en el ADR del paquete compartido).
5. **Verificar ADR-003 §6 + §13.1 contra la base hasta `0083`** (sin EGM, PO 24-nov) y reestimar.
6. **Changes de OpenSpec**, en el orden del Portal: primero `add-trade-circles` (círculos, admisión,
   guardias en los seis puntos, pantalla de socios), después `add-purchase-orders` (D-9 con el pedido
   directo, adjuntos D-12, pantalla Pedidos, Panel, VERA solo con metadatos). Escenarios GIVEN/WHEN/THEN y
   filas en `trazabilidad.csv`. Después, diseño HTML de las pantallas para el arnés.
7. **Infraestructura propia** (PO crea, agentes preparan; depende del punto 1): `ringworld-prod` y `ringworld-e2e` en Supabase
   (UE), Vercel, secretos, clave de modelo, correo de `INV-04`. **Nunca «rin-world»**. Sin esto no corre
   ninguna migración, ni e2e, ni despliegue.
8. **PRD de Ringworld v0.1**, plan con la fundación reestimada, residencia de datos de VERA, cuestionario
   del piloto y comprobación de marca y dominios.
9. **Higiene de OpenSpec** (§2): retirar los `add-*` del MVP, archivar `amend-e2ee-key-verifier`, cerrar o
   pasar a backlog la 6.1 de `amend-srch01`. Con visto bueno del PO, porque archivar toca `specs/`.

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov). ADR-003 vale donde el Portal no
  dice otra cosa; su §13 hace el cruce.
- **La infraestructura de Bearingworld no se toca desde aquí** (aviso de cabecera de `CLAUDE.md`).
- **El zero-knowledge es innegociable.** Todo lo que toca un campo comercial ocurre en el navegador o en el
  puente del cliente (ADR-003 §1). Los adjuntos se cifran en el navegador (D-12).
- **VERA en pedidos: solo metadatos**, nunca precio, transporte, plazo ni adjuntos (ADR-003 D-6).
- **Un pedido es un objeto con dos vistas** (Compra y Venta), creado al aceptar la oferta **o, dentro de un
  círculo, como pedido directo** (Portal, 23-nov; ADR-003 §13.1), con tres
  estados: En curso, Entregado y Devuelto. Nº de pedido y Envío número, en claro (ADR-003 D-9, PO 21-nov).
- **Bearingworld no aplica ADR-003** (PO, 20-nov-2026).
- **EGM desinstalado** (PO, 24-nov). La metodología es la de la base, sin cambios. Commits por `git-ops`.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🔴 | **Dónde se construye** (Ringworld o Bearingworld): el Portal descarta el fork que ya existe | PO (§3.1) |
| 🔴 | **Sin infraestructura propia**: no se puede ejecutar nada contra una base, ni e2e, ni desplegar | PO (§3.7) |
| 🟠 | **`add-trade-circles` no está**: sin ella no hay definición del pedido directo | PO (§3.2) |
| 🟠 | **P-2b y P-3** sin decidir: bloquean el esquema y la spec de pedidos | PO (§3.3) |
| 🟠 | **Dos ADR pendientes** (hilos por círculo, clave por círculo) y §6 + §13.1 sin verificar | Agente (§3.4, §3.5) |
| 🟡 | Higiene de OpenSpec heredada (§2) | Agente, con visto bueno del PO |
| 🟡 | Forma jurídica de la spin-off y cesión del código de la base | PO, con asesor legal |

## 6 · Lo que este fichero NO sabe

- **Si Ringworld se queda como repositorio propio** o el Portal, que manda, lo devuelve a Bearingworld.
- **Qué contiene `add-trade-circles`**: el Portal la cita y no está en este repositorio.
- **Cuánto cuesta marcar hilos por círculo** sobre `0080`–`0083` (etiqueta, sin leer): sin medir.
- **Si algún test depende de los refs de Bearingworld** cambiados por marcadores: solo se verá con el e2e.
- **Cómo choca ADR-003 §6 con lo construido** hasta `0083`.
- **Si «Ringworld» está libre como marca** (EUIPO, OEPM, clases 9, 35 y 42) y como dominio.
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **Si las pantallas de la base** (en inglés y español) están listas para un mercado solo español.

---

*Día 2 de Ringworld · 24-nov-2026 · comprobado contra el repositorio, `openspec list` y la CI de GitHub
el mismo día · Dirección Técnica, Nortex Systems*
