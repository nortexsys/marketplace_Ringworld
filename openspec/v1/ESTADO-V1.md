# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 22 de Ringworld · 16-dic-2026.** Fase 4 superada y su cola cerrada: `F-308` y `F-310` arreglados, VERA probada
por el PO en producción y ningún change abierto. **Lo siguiente es la fase 5.** Historia: `diario/rw-dia-16.md`.

---

## 1 · Qué se ha comprobado, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **CI de `6691196`** (último con código) | `gh run` 49768815661 (16-dic) | `success`, despliegues incluidos |
| **CI de `8357af8`** (archivado de changes) | `gh run` 49777384199 (16-dic) | `success` |
| **Producción sirve `6691196`** | El bundle de `ringworld.vercel.app` (16-dic, 10:49 UTC) | Contiene el SHA |
| **Migraciones hasta la `0110` en las dos bases** | `schema_migrations` de producción y e2e (16-dic) | 111 registradas en cada una |
| **Banco SQL hasta el 34** | `supabase/tests/run.sh` en local (16-dic) | «ESQUEMA VERDE» |
| **Specs** | `openspec validate --all --strict` tras archivar (16-dic) | 12 de 12, sin changes abiertos |
| **Matriz central** | `python -m harness.tests.test_checks` tras fundir las cinco matrices (16-dic) | «Todas en verde» |
| **VERA con pedidos y círculos** | El PO, en producción con el modelo real, ocho preguntas (16-dic) | «todo ha ido bien» |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer, VERA (Sonnet 5), banco SQL,
  e2e con tres cuentas (ALPHA, BETA, GAMMA).
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
  **La Edge Function `vera` solo está desplegada en producción**: contra e2e no se puede probar VERA.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov). ADR-003 v2.4, ADR-004 y ADR-005 aceptados;
  modelo de amenazas `MODELO-AMENAZAS-1.5.md` aceptado (en v1 el E2EE no protege frente a un servidor activo, T-02).
- **Fase 3 construida**: círculos de socios y pedidos, con sus pantallas y VERA. De su puerta queda un escenario en
  parcial, `circle-price-reencryption#3` (ver §6).
- **Pedidos desde oferta**: la cliente es quien hizo la consulta inicial, acepte quien acepte; en una oferta directa
  la proveedora es quien hizo la primera oferta (`0110`). El pedido guarda la línea de la consulta (`0109`).
- **Fase 4 superada** (PO, 15-dic): `app/e2e/recorrido-fase4.spec.ts` la ensaya en cada CI.
- **Arnés**: C1 corre el typecheck y solo los unitarios de la tarea (F-298). Nada que compile se edita mientras corre
  (`F-305`).
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`.

## 3 · Qué toca, en este orden

1. **Fase 5, estrés y carga** (`PLAN-LANZAMIENTO-RINGWORLD.md`): empieza por **escribir los umbrales de §5.1 y que el
   PO los apruebe antes de la primera medida**. Contra e2e o un proyecto desechable, nunca producción.
2. Dentro de la fase 5: medir `circle-price-reencryption#3` en navegador real, y decidir con las medidas si se activa
   la RPC `search_catalog` (tarea 3.7).
3. Lo aplazado: Fable 5.2 (API, MCP y puente) y el correo de los avisos (proveedor de correo).

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Commit, push y CI por `git-ops` (Haiku)** (PO, 16-dic): un hook bloquea los tres en el hilo principal. Un autor
  por commit. Con la CI en marcha no se aplica una migración nueva a las bases: rompe su job de paridad.
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **`npm run dev` apunta a producción** (`app/.env`): lo que se hace ahí es real. CIRCULO-1 existe en producción. Para
  probar contra e2e, `npm run dev:e2e-project` (puerto 5180); lo que se deje ahí puede poner la CI en rojo.
  La suite e2e va con `npm run e2e:e2e-project`; `playwright.config.ts` rechaza producción (F-299).
- **e2e es la base de la puerta de Playwright**: nada que tome bloqueos o carga con la CI en marcha (`F-291`). Dos
  corridas e2e a la vez se pisan la demo. En un e2e, `signOut` siempre con `scope: 'local'`.
- **El aviso de stock es solo para el proveedor** y cuenta desde la última carga de la referencia (PO, 15-dic).
- **Vercel se despliega sin `.git`** (`F-307`): no volver a mandar los metadatos.
- **Un adjunto del pedido no se borra: se anula**, solo una vez y por la empresa que lo subió. El de devolución no se
  anula (PO, 13-dic).
- **La marca de tiempo del precio de socio la da la base** antes de cifrar y vale 15 minutos (PO, 13-dic; `0088`).
- **Fable 5.2 entra cuando existan la API, el MCP y el puente** (PO, 9-dic).
- **El piloto, la marca, el dominio y el precio de Círculos son del PO y no paran el desarrollo** (PO, 9-dic).
- **Sin foro de círculo: el foro solo existe en el MERCADO** (PO, 9-dic).
- **El zero-knowledge es innegociable** para los campos comerciales (D-12); **pero en v1 no protege frente a un
  servidor activo** (A-1, 1-dic).
- **Una aprobación del PO se cita y tiene que nombrar lo aprobado** (`F-287`).
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov).
- **Supabase solo por `supabase-e2e` y `supabase-prod` de `.mcp.json`** (`F-289`).

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🟡 | **Proveedor de correo**, y con él el correo de los avisos de círculo | PO |
| 🟡 | **Fable 5.2** sobre círculos y pedidos (adjuntos, pedido directo, `0105`–`0110`) | PO, cuando existan API, MCP y puente |
| 🟡 | **Piloto, marca, dominio y precio de Círculos**: del PO, sin bloquear el desarrollo | PO |
| 🟡 | **La siembra de cobros de e2e caduca** con el mes (el 11-dic hubo que volver a correr `demo_billing.sql`) | Agente |
| 🟡 | **`F-297`**: la C2 del arnés y la CI se pisan en la base de e2e | Agente |
| 🟡 | **`F-293`**: las socias activas leen el sentido de los votos (impacto menor) | Agente |
| 🟡 | **`F-295`**: un timeout del arnés cuenta el tiempo dormido | Agente |
| 🟡 | `F-286` punto 2 sigue abierto | Agente |
| 🟡 | **`F-257`**: registro de auditoría de VERA, obligatorio antes de su primera herramienta que escriba | Agente |

## 6 · Lo que este fichero NO sabe

- **Si VERA sugiere «Pedir» cuando hay precio de socio** y le piden unidades: en la prueba del PO preparó una consulta.
- **Qué debe pasar con una oferta directa que abre el comprador** (una puja): hoy quien hace la primera oferta queda
  de proveedora (`F-310`), y ninguna spec distingue ese caso.
- **Si un círculo disuelto asoma en otra pantalla**: `own_tariff_rows` y las políticas de admisiones y expulsiones no
  miran el estado del círculo (`F-309`).
- **Qué arregló `F-307`**: el PO reconectó la cuenta en Vercel el mismo día que se quitó `.git`.
- **Si el recifrado de tarifas cumple el límite de 100 ms por tarea** en un navegador real: medido a mano una vez
  (`circle-price-reencryption#3`, PARCIAL).
- **Si quedan en producción pedidos o adjuntos de la prueba del PO del 13-dic** que convenga distinguir de los reales:
  son registro fiscal y no se borran. El 16-dic había 3 pedidos directos de Rodamientos Ibéricos a Nordwälz Lager.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido.
- **Si los trabajos de `pg_cron` de los círculos hacen lo que deben** en una base real.
- **Si el puente (ADR-003 D-4) puede cargar tarifas**: ningún ADR dice si recibe la CK del círculo.
- **Si `thread_write_states` aguanta una lista llena** sin empeorar la lista de hilos: no se ha medido.
- **Si enseñarle el fichero actual al Coder sería mejor que escribir lo arreglado en la tarea** (`F-296`).
- **Qué empresas harán el piloto ni qué ERP usan**: aún no hay ninguna (PO, 9-dic).
- **La velocidad real del arnés en pantallas nuevas**: trece pantallas desde SOC-01 (`harness-review.csv` y
  `metricas-por-pantalla.md` de cada change archivado). Sigue sin ser una serie con la que reescribir el umbral.

---

*Día 22 de Ringworld · 16-dic-2026 (`date -u`: Wed Dec 16 10:49 UTC 2026). Comprobado contra la CI de `6691196` y
`8357af8`, el bundle de Vercel, `schema_migrations` de las dos bases, `openspec validate` y el check C-1 · Dirección
Técnica, Nortex Systems*
