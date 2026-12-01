# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Días 4 a 7 de Ringworld · 28-nov a 1-dic-2026.** **Fase 1 del plan cerrada:** ADR-004 y ADR-005 aceptados,
medida del recifrado dentro de su umbral, modelo de amenazas aceptado con control para cada alta, CSP en
producción. Infraestructura de Bearingworld en uso y app en `https://ringworld.vercel.app`. Historia:
`diario/rw-dia-04.md`.

---

## 1 · Qué se ha comprobado hoy, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **Producción sirve la CSP de `vercel.json`** | `curl -I https://ringworld.vercel.app` (1-dic) y el paso nuevo de CI | Sí: CSP, `nosniff` y `Referrer-Policy` |
| **CI completa verde en `fbf514a`** | Run 46636458069 de GitHub Actions (1-dic) | Verde: app, paridad, esquema, arnés, Playwright, VERA, Vercel |
| **La CSP no rompe el arranque** | `dist/` servido con las cabeceras de `vercel.json` (`app/scripts/servir-con-cabeceras.mjs`), navegador integrado (1-dic) | Login, fuentes, Argon2 en su worker y Supabase, sin violaciones. Otro host, bloqueado. **Pantallas con sesión y Realtime: sin probar** |
| **ADR-003 §6 y §13.1 frente a lo construido** | Migraciones `0001`–`0083` (82 ficheros; `0065` no existe), 1-dic | Bus, webhooks, principal técnico y suscripción por círculo **no existen o chocan** (`VERIFICACION-ADR003-1.4.md`). **Contra el catálogo, no**: herramientas de Supabase desactivadas |
| **Recifrado de 500.000 precios** | Prototipo `openspec/v1/medidas/recifrado-1.3/` en Chrome 156 (30-nov) | 15 s de navegador. **Red, base y bloqueo de pantalla: sin medir** |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer (`0080`–`0083`), VERA
  (Sonnet 5), banco SQL, e2e con dos cuentas. Es la que corre en `troxminloxkjwihwfevs`.
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
- **Documento rector: «Portal de socios habituales»**. Manda sobre todo lo demás (PO, 24-nov).
- **ADR aceptados**:
  - ADR-003 v2.4 (subordinado al Portal; §6 verificado el 1-dic contra migraciones).
  - ADR-004, hilos por círculo (25-nov).
  - ADR-005, clave por círculo (30-nov; D-3, D-4, D-9 y §8 ampliados el 1-dic con A-1, A-2, A-4).
- **Modelo de amenazas** `MODELO-AMENAZAS-1.5.md`, aceptado el 1-dic: 54 amenazas, 27 altas, todas con control.
  Riesgos aceptados en su §7; el más visible: **en v1 el E2EE no protege frente a un servidor que actúa** (T-02).
- **Pedidos**: especificación funcional cerrada (ADR-003 D-9). **Sin spec OpenSpec, sin esquema, sin código.**
- **Fundación reestimada**: ≈ 10–14 semanas (P-1..P-3, 1-dic).
- **Higiene de OpenSpec heredada:** los 9 changes `add-*` del MVP siguen en `changes/` con `spec.md` viejos;
  `amend-e2ee-key-verifier` sin archivar; `amend-srch01-busqueda-en-dos-fases` en 30/31.

## 3 · Qué toca, en este orden

1. **Fase 2 del plan: changes de OpenSpec**, en el orden del Portal:
   - Primero `add-trade-circles`: círculos, admisión con voto (que es también lo que entrega la CK a la empresa
     nueva, ADR-005 D-3), suspensión en `circle_members`, suscripción por círculo, permiso de mercado,
     `partner_org_ids()`, invitación de terceros, ADR-004 y ADR-005 enteros, pantalla de Socios. Su primera
     migración trae el aserto de `search_path` (T-21).
   - Después `add-purchase-orders`: D-9 con pedido directo y comprobación de frescura, cuatro estados,
     devolución, adjuntos con políticas de Storage (T-41), outbox con autor (P-2, A-4), pantalla Pedidos.
   - Escenarios GIVEN/WHEN/THEN, con los de abuso del modelo 1.5 (tarea 2.3), y filas en `trazabilidad.csv`.
2. **Probar en producción las pantallas con sesión bajo la CSP** (VERA, hilos, Realtime). Un error saldría en
   la consola del navegador.
3. **Catálogo** (`pg_policies`, `pg_proc`, `pg_extension`): que el PO reactive las herramientas de Supabase, o
   un paso de CI de solo lectura con el `SUPABASE_TOKEN` de la paridad.
4. **Fase 3**: medir la red y la base del recifrado sobre `ogdhyzgjjbbikjbkhxmu`, y repetir la medida 1.3 con
   el panel visible para el bloqueo de pantalla.
5. **PRD de Ringworld v0.1**, cuestionario del piloto y comprobación de marca y dominios.
6. **Higiene de OpenSpec** (§2), con visto bueno del PO porque archivar toca `specs/`.

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **El zero-knowledge es innegociable** para los campos comerciales; adjuntos cifrados en el navegador (D-12).
  **Pero en v1 no protege frente a un servidor activo** que cambie una pública (A-1, 1-dic): no se puede
  prometer al socio que «ni el operador ve sus precios».
- **Ciberseguridad con Fable 5.2**; por falta de créditos, la revisión del ADR-005 y el modelo de amenazas los
  hizo Opus 5.5 y **Fable los repite en la fase 6** (PO, 30-nov y 1-dic).
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov).
- **VERA en pedidos: solo metadatos** (ADR-003 D-6).
- **Commits por `git-ops`**; un hook bloquea commit y push en el hilo principal.

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🟠 | **Herramientas de Supabase desactivadas** en los conectores: sin lectura de catálogo (`F-146`, `CLAUDE.md` §11.2.2) | PO, o paso de CI |
| 🟡 | **Fable 5.2 sin créditos**: la fase 6 lo necesita para repetir ADR-005 y el modelo de amenazas | PO |
| 🟡 | **El ámbito por usuario no tiene pantalla** (`0019`) | PO decide si entra en v1 |
| 🟡 | Higiene de OpenSpec heredada (§2) | Agente, con visto bueno del PO |
| 🟡 | Forma jurídica de la spin-off y cesión del código de la base | PO, con asesor legal |
| 🟡 | `F-286` punto 2 sigue abierto | Agente |

## 6 · Lo que este fichero NO sabe

- **Cuánto tarda el recifrado en red y base** (unos 146 MB de subida para 500.000 precios; ~4 min estimados
  a 5 Mbit/s), ni si bloquea la pantalla con la página visible.
- **Si la CSP rompe algo con sesión iniciada** (VERA, Realtime, descargas por `blob:`).
- **Si las políticas, funciones y extensiones aplicadas** coinciden con lo que dicen las migraciones: solo hay
  paridad por nombre de migración, no lectura del catálogo.
- **Cuánto cuesta marcar hilos por círculo** sobre `0080`–`0083`: sin medir (fase 3).
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido: falta comprobar que
  la regla de ADR-002 Q-1 vale para el pedido.
- **Si «Ringworld» está libre como marca** (EUIPO, OEPM, clases 9, 35 y 42) y como dominio.
- **Qué ERP usan las empresas del primer círculo piloto**, ni cuál es ese círculo.
- **La velocidad real del arnés en pantallas nuevas** (`UMBRAL-FABRICA-V1.md`): la reestimación de la
  fundación no es una medida.

---

*Días 4 a 7 de Ringworld · 1-dic-2026 (`date -u`: Tue Dec 1 12:23 UTC 2026) · comprobado contra el repositorio,
las migraciones `0001`–`0083`, la CI de GitHub y la cabecera servida en producción el mismo día · Dirección
Técnica, Nortex Systems*
