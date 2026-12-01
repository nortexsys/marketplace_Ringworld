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

**Día 3 de Ringworld · 25-nov-2026.** El PO cierra P-2b, P-2c, P-3 y la posición de Pedidos en el menú, y
añade el estado **Cancelado**. **La especificación funcional de Pedidos queda cerrada.** **Sigue sin tocarse producto**: todo el trabajo
desde el arranque es de documentos. Historia: `diario/rw-dia-02.md` y `diario/rw-dia-03.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **La CI de los cinco pushes del 24-nov sale verde** en lo que corre | `gh run list --branch mvp/bootstrap` (25-nov) | Verde de `da3184e` a `02be9be`. El run de `a0c8b60` salió **cancelado**: lo sustituyó el push siguiente |
| **El ámbito de visibilidad por usuario existe en la base** | `0018` (`members.visibility_scope`), `0019` (`organizations.visibility_scope_enabled`), ADR-002 D-7 y D-9 | Sí. Apagado por defecto; lo enciende el administrador; irreversible hacia atrás |
| **Ninguna pantalla permite activarlo** | `grep` de `scope_enabled` en `app/src` y en `openspec/specs` | Solo aparece en un comentario de `app/src/lib/visibility.ts`. Hoy no se puede encender sin SQL |
| No existe nada de Pedidos en el código | Sin cambios de código desde el 24-nov (`git log`) | Sigue igual que en el estudio del 24-nov (`diario/rw-dia-02.md`) |

## 2 · Dónde estamos

- **Base heredada, válida por completo** (relevo de la base del 20-nov): ADR-001 completo, ADR-002, hilos con
  pestañas, etiqueta de referencia y sin leer (`0080`–`0083`), VERA (Sonnet 5), matriz de 210 escenarios
  con 141 cubiertos, banco SQL, e2e con dos cuentas. Es la misma base que corre en
  `troxminloxkjwihwfevs` (PO, 28-nov); desde este repositorio aún no se ha corrido la paridad ni el e2e.
- **Infraestructura: la de Bearingworld, reutilizada** (PO, 28-nov; `DECISIONES-V1.md`). Repositorio de
  Bearingworld congelado en `1752bc1`. Secretos en GitHub y `RINGWORLD_INFRA=lista` desde el 29-nov: **CI completa
  verde** (paridad, e2e, VERA y app). **App en `https://ringworld.vercel.app`** (equipo `rin-world-io` de nortexsys).
- **Documento rector: «Portal de socios habituales»** (`openspec/Portal de socios…md`). **Manda sobre todo lo
  demás** (PO, 24-nov). Los Círculos se construyen aquí, como modo dentro de la única app y base de
  Ringworld, junto al mercado heredado. `add-trade-circles` no existe: se escribe aquí.
- **Arquitectura:** `docs/ADR-003_Capa_de_integracion.md` **v2.4**, ACEPTADA, subordinado al Portal (su §13
  dice qué queda enmendado). **Sin traducir a OpenSpec.** Su §6 sigue **sin verificar contra `0083`**.
- **Pedidos: especificación funcional cerrada** (ADR-003 D-9, §10.2 y §13.1):
  - Origen: oferta aceptada, o **pedido directo** dentro de un círculo al precio del inventario.
  - Estados: **En curso, Entregado, Cancelado y Devuelto**. Cancelado solo desde En curso, lo marca el
    cliente o el proveedor **sin conformidad del otro** (P-2c). Devuelto solo desde Entregado, lo marca el proveedor, devolución total, con número
    y adjunto cifrado.
  - Visibilidad: hereda el ámbito de la oferta (ADR-002).
  - Menú: Panel, Vendiendo, Comprando, Hilos, **Pedidos**, Inventario.
  - **Sin spec OpenSpec, sin diseño de pantalla, sin esquema, sin código.**
- **Una línea, dos audiencias** cerrada (ADR-003 §13.3): precio por círculo, stock solo para socios, sin
  precio no hay pedido directo, recifrado al salir un socio.
- **Higiene de OpenSpec heredada:** los 9 changes `add-*` del MVP siguen en `changes/` y su `spec.md` ya no
  coincide con `specs/` (son copias viejas); `amend-e2ee-key-verifier` aceptado por el PO el 18-oct y sin
  archivar; `amend-srch01-busqueda-en-dos-fases` en 30/31 (falta 6.1, unitarios).

## 3 · Qué toca, en este orden

1. *Cerrado el 25-nov:* P-2b, P-2c, P-3 y menú (ADR-003 D-9 y §10.2). Pedidos ya no bloquea en el PO.
2. **Dos ADR antes de cualquier change**, como pide el Portal. ADR-004 (hilos por círculo): aceptado el 25-nov.
   **ADR-005 (clave por círculo): aceptado el 30-nov**, tras la revisión de seguridad (Opus 5.5; Fable la repite en
   la fase 6). Medida 1.3 (30-nov): 15 s de navegador para 500.000 precios;
   red y base sin medir (~4 min estimados a 5 Mbit/s), van a la fase 3 (`openspec/v1/medidas/MEDIDA-1.3-recifrado.md`).
3. **ADR-003 §6 + §13.1: verificado contra las migraciones** (1-dic, `VERIFICACION-ADR003-1.4.md`): fundación
   ≈ 10–14 semanas con P-1..P-3 aceptadas (1-dic). Falta el catálogo: herramientas de Supabase desactivadas.
   **Modelo de amenazas (1.5): aceptado** (1-dic, `MODELO-AMENAZAS-1.5.md` §8): A-1 opción 2 (T-02 declarado,
   T-03 cerrado con el voto), A-2..A-5 sí. Toda alta con control. **CSP (1.6) hecha: puerta de la fase 1 cumplida.**
4. **Changes de OpenSpec**, en el orden del Portal: primero `add-trade-circles` (círculos, admisión,
   guardias en los seis puntos, pantalla de socios), después `add-purchase-orders` (D-9 con pedido directo,
   cuatro estados, devolución, adjuntos D-12, pantalla Pedidos, Panel, VERA solo con metadatos).
   Escenarios GIVEN/WHEN/THEN y filas en `trazabilidad.csv`. Después, diseño HTML para el arnés.
5. **Infraestructura: hecha** (29-nov). Site URL de Supabase Auth: hoy no se usa (la app solo llama a
   `signInWithPassword` y `updateUser({password})`, comprobado en `app/src` el 29-nov); se revisa al añadir
   invitación o recuperar contraseña por correo.
6. **PRD de Ringworld v0.1**, plan con la fundación reestimada, residencia de datos de VERA, cuestionario
   del piloto y comprobación de marca y dominios.
7. **Higiene de OpenSpec** (§2): retirar los `add-*` del MVP, archivar `amend-e2ee-key-verifier`, cerrar o
   pasar a backlog la 6.1 de `amend-srch01`. Con visto bueno del PO, porque archivar toca `specs/`.

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov). ADR-003 vale donde el Portal no
  dice otra cosa; su §13 hace el cruce.
- **La infraestructura de Bearingworld no se toca desde aquí** (aviso de cabecera de `CLAUDE.md`).
- **El zero-knowledge es innegociable.** Todo lo que toca un campo comercial ocurre en el navegador o en el
  puente del cliente (ADR-003 §1). Los adjuntos se cifran en el navegador (D-12).
- **VERA en pedidos: solo metadatos**, nunca precio, transporte, plazo ni adjuntos (ADR-003 D-6).
- **Un pedido es un objeto con dos vistas** (Compra y Venta), creado al aceptar la oferta o, dentro de un
  círculo, como pedido directo. **Cuatro estados: En curso, Entregado, Cancelado y Devuelto** (PO, 21 y
  25-nov). Los números de pedido, de envío y de devolución van en claro (ADR-003 D-9).
- **Bearingworld no aplica ADR-003** (PO, 20-nov-2026).
- **EGM desinstalado** (PO, 24-nov). La metodología es la de la base, sin cambios. Commits por `git-ops`.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🟠 | **Dos ADR pendientes** (hilos por círculo, clave por círculo) y §6 + §13.1 sin verificar | Agente (§3.2, §3.3) |
| 🟡 | **El ámbito por usuario no tiene pantalla** (`0019` sin interfaz): P-3 depende de él para las empresas que lo quieran | PO decide si entra en Ringworld v1 |
| 🟡 | Higiene de OpenSpec heredada (§2) | Agente, con visto bueno del PO |
| 🟡 | Forma jurídica de la spin-off y cesión del código de la base | PO, con asesor legal |

## 6 · Lo que este fichero NO sabe

- **Cuánto cuesta recifrar** los precios de un círculo al salir un socio con inventarios grandes (el límite de
  la base es de 500.000 líneas por empresa, `0002`): sin medir.
- **Cuánto cuesta marcar hilos por círculo** sobre `0080`–`0083` (etiqueta, sin leer): sin medir.
- **A quién se envuelve la clave de un pedido directo** en un proveedor con el ámbito por usuario encendido:
  ADR-002 Q-1 lo resolvió para la consulta entrante; falta comprobar que vale para el pedido.
- **Si algún test depende de los refs de Bearingworld** cambiados por marcadores: solo se verá con el e2e.
- **Cómo choca ADR-003 §6 con lo construido** hasta `0083`.
- **Si «Ringworld» está libre como marca** (EUIPO, OEPM, clases 9, 35 y 42) y como dominio.
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **Si las pantallas de la base** (en inglés y español) están listas para un mercado solo español.

---

*Día 3 de Ringworld · 25-nov-2026 · comprobado contra el repositorio, las migraciones `0018`–`0019` y la CI
de GitHub el mismo día · Dirección Técnica, Nortex Systems*
