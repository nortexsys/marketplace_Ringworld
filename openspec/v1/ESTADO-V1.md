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

**Día 0 de Ringworld · 21-nov-2026.** Spin-off de Bearingworld.io decidido por el PO el 20-nov-2026:
proyecto independiente que nace de la base en el commit `1752bc1` (942 commits de historia, migración
`0083`). Se ha clonado la base, se ha desconectado su infraestructura y se han dejado el ADR fundacional
y el encargo del PO en el repositorio. **No se ha tocado producto.** Encargo: `instrucciones_iniciales.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| La base se clonó entera y en su punto | `git rev-parse HEAD`, `git ls-files`, `git rev-list --count HEAD` | `1752bc1`, 1.557 ficheros versionados, 942 commits; solo la rama `mvp/bootstrap` |
| Ningún secreto viajó con la copia | `ls` de `.env`, `app/.env`, `app/.env.local` en el destino | No existen. Los `.env` de la base no están versionados (`.gitignore`) |
| Ningún secreto en la historia | `git log --all -G` con patrones de claves de Anthropic, AWS, GitHub, claves privadas y JWT | Cero coincidencias, en `HEAD` y en toda la historia |
| La infraestructura de Bearingworld no se ejecuta desde aquí | `git grep` de sus refs en `.github`, `app/scripts`, `supabase/config.toml`, `.env.example` | Solo quedan en comentarios y en un test con valores fijos; nada ejecutable |
| La CI no corre contra ninguna base | `yaml.safe_load` de `ci.yml` | `migraciones` y `e2e` llevan `vars.RINGWORLD_INFRA == 'lista'`; los despliegues dependen de los dos |
| Los scripts tocados siguen siendo válidos | `node --check` | `paridad-migraciones.mjs` y `set-e2e-operator-password.mjs`, sin errores |
| **La CI de Ringworld** | — | **Sin comprobar**: no hay push todavía |

## 2 · Dónde estamos

- **Base heredada, válida por completo** (relevo de la base del 20-nov): ADR-001 completo en producción,
  ADR-002, hilos con pestañas, etiqueta de referencia y sin leer (`0080`–`0083`), VERA (Sonnet 5, memoria
  de 20 intercambios, cupo de 150 llamadas por usuario y hora), matriz de 210 escenarios con 141 cubiertos
  y 0 sin prueba, banco SQL, e2e con dos cuentas.
- **Infraestructura de Ringworld: NO EXISTE.** Ni Supabase, ni Vercel, ni secretos de GitHub, ni clave de
  modelo, ni correo entrante. Los refs del código son marcadores (`RINGWORLD_REF_PROD_PENDIENTE`,
  `RINGWORLD_REF_E2E_PENDIENTE`, `RINGWORLD_VERCEL_*_PENDIENTE`).
- **CI:** correrán esquema, app y arnés. Paridad de migraciones, e2e y despliegues, bloqueados hasta que la
  variable de repositorio `RINGWORLD_INFRA` valga `lista`.
- **Documento fundacional:** `docs/ADR-003_Capa_de_integracion.md`, v2.1 (pedidos según el encargo del PO,
  adjuntos cifrados, tres decisiones pendientes en su §10.2).
- **Producto nuevo** (encargo §4): pedidos de compra y venta, pantalla Pedidos, bloque del Panel, VERA en
  compras y ventas. **Sin empezar.**

## 3 · Qué toca, en este orden

0. **Push del arranque (PO).** Desde tu equipo, en la carpeta del proyecto:
   `git push -u origin mvp/bootstrap`. Después, en GitHub, poner `mvp/bootstrap` como rama por defecto.
   El entorno de Claude no tiene credenciales para `nortexsys`.
1. **Decisiones del PO (ADR-003 §10.2).** Cerradas el 21-nov: **P-1** (los dos números, en claro) y
   **P-2** (estados En curso, Entregado y Devuelto; sin Anulado). Pendientes:
   - **P-2b** · Devuelto: quién lo marca, si cabe la devolución parcial y qué pasa con el pedido que
     nunca llega a entregarse.
   - **P-3** · ¿El pedido hereda el ámbito de visibilidad de su oferta? Recomendación: sí.
2. **Infraestructura propia (PO crea, agentes preparan).** Lista y coste mensual verificado de: dos
   proyectos de Supabase (producción y e2e, región UE), proyecto de Vercel, secretos de GitHub, clave de
   modelo, correo entrante de `INV-04` (SES + S3). Nombres sin confusión: `ringworld-prod`,
   `ringworld-e2e`, **nunca «rin-world»**, que ya es Bearingworld.
3. **Residencia de datos de VERA en Ringworld:** decisión abierta del PO, no se hereda en silencio.
4. **ADR del paquete criptográfico compartido** (ADR-003 §12.3): mecanismo frente a política, incluido el
   cifrado de ficheros de D-12.
5. **Verificar ADR-003 §6 contra la base hasta `0083`** y reestimar la fundación.
6. **PRD de Ringworld v0.1**: diferencia sobre el PRD de Bearingworld v1.1, con el encargo §4 dentro.
7. **Cuestionario de alta del piloto** (ADR-003 §5) y **comprobación de marca y dominios** «Ringworld».
8. **Lista previa a empujar y reglas de trabajo:** las de la base (`CLAUDE.md` §11), sin cambios.

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **La infraestructura de Bearingworld no se toca desde aquí** (aviso de cabecera de `CLAUDE.md`). Antes de
  cualquier operación contra una base o un despliegue, se comprueba que el destino es de Ringworld.
- **El zero-knowledge es innegociable.** Todo lo que toca un campo comercial ocurre en el navegador o en el
  puente del cliente (ADR-003 §1). Los adjuntos se cifran en el navegador (D-12).
- **VERA en pedidos: solo metadatos**, nunca precio, transporte, plazo ni adjuntos (ADR-003 D-6).
- **Un pedido es un objeto con dos vistas** (Compra y Venta), creado al aceptar la oferta, con tres
  estados: En curso, Entregado y Devuelto. Nº de pedido y Envío número, en claro (ADR-003 D-9, PO 21-nov).
- **Bearingworld no aplica ADR-003** (PO, 20-nov-2026). Toda corrección de seguridad en el cifrado se
  comunica al PO mientras existan dos copias del núcleo (ADR-003 §12.3).
- **Metodología de pruebas y desarrollo: la de la base**, sin cambios (encargo §3.4). Commits por el agente
  `git-ops` (Haiku), nunca por el hilo principal.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🔴 | **Sin infraestructura propia**: no se puede ejecutar nada contra una base, ni e2e, ni desplegar | PO (§3.2) |
| 🟠 | **Push del arranque** pendiente | PO (§3.0) |
| 🟠 | **P-2b y P-3** sin decidir: bloquean el diseño del esquema de pedidos | PO (§3.1) |
| 🟡 | Forma jurídica de la spin-off y cesión del código de la base | PO, con asesor legal |

## 6 · Lo que este fichero NO sabe

- **Si la CI de Ringworld sale verde** en los trabajos que sí corren (esquema, app, arnés): no hay push.
- **Si algún test depende de los refs de Bearingworld** que se cambiaron por marcadores: se verá en la CI.
- **Cómo choca el ADR-003 con lo construido**: su §6 no está verificado contra `0080`–`0083`.
- **Si «Ringworld» está libre como marca** en EUIPO y OEPM (clases 9, 35 y 42) y como dominio.
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **Si las pantallas de la base** (en inglés y español) están listas para un mercado solo español.

---

*Día 0 de Ringworld · 21-nov-2026 · comprobado contra el repositorio clonado el mismo día · Dirección
Técnica, Nortex Systems*
