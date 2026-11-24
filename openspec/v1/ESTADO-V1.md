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
| El documento «Portal de socios» no está versionado ni registrado | `git status`, `grep` de círculo/socios en `DECISIONES-V1.md` | Sin seguimiento en git. Ninguna de sus decisiones del 23-nov está en `DECISIONES-V1.md` |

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
- **Hay dos líneas de arquitectura que no se han cruzado** (el punto que más confunde hoy):
  - **Ringworld = spin-off** (ADR-003, 20–21-nov): repositorio y base propios.
  - **«Portal de socios habituales sobre BearingWorld»** (`openspec/Portal de socios…md`, sin versionar,
    23-nov, también en un artifact de claude.ai): recomienda lo contrario, **Círculos como modo dentro de
    Bearingworld**, misma app y misma base, y descarta el fork. Lo escribió leyendo el repo de Bearingworld y
    dice expresamente que no cruzó ADR-003. Trae cuatro decisiones «del 23-nov» que **enmiendan ADR-003 D-9**
    (pedido directo sin consulta ni oferta) y dos que chocan con lo construido: hilo por par de empresas
    (`0003`) y precio del inventario visible para el círculo (cifrado E2EE, pide ADR propio). Cita una
    propuesta `add-trade-circles` que no está en este repositorio.
  - **Hueco que ese documento destapa en ADR-003:** Ringworld se define como «círculos privados de dos o más
    empresas», pero el §6 de ADR-003 no tiene objeto círculo ni relación. No está escrito si un despliegue de
    Ringworld es un círculo o aloja varios.
- **Higiene de OpenSpec heredada:** los 9 changes `add-*` del MVP siguen en `changes/` y su `spec.md` ya no
  coincide con `specs/` (son copias viejas); `amend-e2ee-key-verifier` aceptado por el PO el 18-oct y sin
  archivar; `amend-srch01-busqueda-en-dos-fases` en 30/31 (falta 6.1, unitarios).

## 3 · Qué toca, en este orden

1. **Decisión de rumbo del PO: Círculos y Ringworld.** Una de tres, por escrito en `DECISIONES-V1.md`:
   (a) el modelo de Círculos pasa a Ringworld y sus decisiones del 23-nov se registran como de Ringworld;
   (b) Círculos es de Bearingworld y Ringworld sigue solo con ADR-003; (c) se aparca. Sin esto, la spec de
   Pedidos no sabe si existe el pedido directo ni qué empresas se ven entre sí.
2. **Decisiones pendientes de ADR-003 §10.2:** **P-2b** (Devuelto: quién lo marca, parcial o no, y el pedido
   que nunca se entrega) y **P-3** (ámbito: recomendación, heredar el de la oferta). Y la posición en el menú:
   el encargo dice «entre Vendiendo e Inventario», y entre ellos están Comprando y Hilos.
3. **Verificar ADR-003 §6 contra la base hasta `0083`** (se hace sin EGM, PO 24-nov). Añadir el objeto
   círculo si la decisión 1 lo trae.
4. **Change de OpenSpec `add-purchase-orders`** (proposal, design, tasks y capability nueva con escenarios
   GIVEN/WHEN/THEN): creación al aceptar, un objeto con dos vistas, estados, números en claro, adjuntos
   cifrados (D-12), pantalla Pedidos, bloque del Panel y VERA solo con metadatos. Más filas en
   `trazabilidad.csv`. Después, diseño HTML de la pantalla para el arnés.
5. **Infraestructura propia** (PO crea, agentes preparan): `ringworld-prod` y `ringworld-e2e` en Supabase
   (UE), Vercel, secretos, clave de modelo, correo de `INV-04`. **Nunca «rin-world»**. Sin esto no corre
   ninguna migración, ni e2e, ni despliegue.
6. **ADR del paquete criptográfico compartido** (ADR-003 §12.3), con el cifrado de ficheros de D-12.
7. **PRD de Ringworld v0.1**, plan con la fundación reestimada, residencia de datos de VERA, cuestionario
   del piloto y comprobación de marca y dominios.
8. **Higiene de OpenSpec** (§2): retirar los `add-*` del MVP, archivar `amend-e2ee-key-verifier`, cerrar o
   pasar a backlog la 6.1 de `amend-srch01`. Con visto bueno del PO, porque archivar toca `specs/`.

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **La infraestructura de Bearingworld no se toca desde aquí** (aviso de cabecera de `CLAUDE.md`).
- **El zero-knowledge es innegociable.** Todo lo que toca un campo comercial ocurre en el navegador o en el
  puente del cliente (ADR-003 §1). Los adjuntos se cifran en el navegador (D-12).
- **VERA en pedidos: solo metadatos**, nunca precio, transporte, plazo ni adjuntos (ADR-003 D-6).
- **Un pedido es un objeto con dos vistas** (Compra y Venta), creado al aceptar la oferta, con tres
  estados: En curso, Entregado y Devuelto. Nº de pedido y Envío número, en claro (ADR-003 D-9, PO 21-nov).
- **Bearingworld no aplica ADR-003** (PO, 20-nov-2026).
- **EGM desinstalado** (PO, 24-nov). La metodología es la de la base, sin cambios. Commits por `git-ops`.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🔴 | **Rumbo Círculos / Ringworld sin decidir**: dos documentos dicen cosas opuestas sobre lo mismo | PO (§3.1) |
| 🔴 | **Sin infraestructura propia**: no se puede ejecutar nada contra una base, ni e2e, ni desplegar | PO (§3.5) |
| 🟠 | **P-2b y P-3** sin decidir: bloquean el esquema y la spec de pedidos | PO (§3.2) |
| 🟠 | **ADR-003 §6 sin verificar** contra `0083`: bloquea la primera migración | Agente (§3.3) |
| 🟡 | Documento «Portal de socios» sin versionar en la raíz de `openspec/` | PO: versionarlo o retirarlo según §3.1 |
| 🟡 | Higiene de OpenSpec heredada (§2) | Agente, con visto bueno del PO |
| 🟡 | Forma jurídica de la spin-off y cesión del código de la base | PO, con asesor legal |

## 6 · Lo que este fichero NO sabe

- **Si las decisiones del 23-nov del «Portal de socios» son de Ringworld o de Bearingworld.** El documento
  dice «sobre BearingWorld»; el modelo de círculos encaja con lo que Ringworld quiere ser.
- **Qué contiene `add-trade-circles`**: el documento la cita y no está en este repositorio.
- **Si algún test depende de los refs de Bearingworld** cambiados por marcadores: solo se verá con el e2e.
- **Cómo choca ADR-003 §6 con lo construido** hasta `0083`.
- **Si «Ringworld» está libre como marca** (EUIPO, OEPM, clases 9, 35 y 42) y como dominio.
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **Si las pantallas de la base** (en inglés y español) están listas para un mercado solo español.

---

*Día 2 de Ringworld · 24-nov-2026 · comprobado contra el repositorio, `openspec list` y la CI de GitHub
el mismo día · Dirección Técnica, Nortex Systems*
