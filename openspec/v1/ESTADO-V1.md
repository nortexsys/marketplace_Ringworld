# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 23 de Ringworld · 17-dic-2026, primer cierre.** **4B.2 construida y desplegada en la web y en las dos bases.** La API y el
enviador de webhooks están en el repositorio (`api-publica/`) y **no están publicados**. Falta que el PO pruebe la puerta.
**Fable 5.2, pendiente.** Historia: `diario/rw-dia-17.md`.

---

## 1 · Qué se ha comprobado, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **CI de `d915921`** (último con código) | `gh run` 49935197298 y 49935197338 (17-dic) | CI y Seguridad en verde, despliegues incluidos |
| **Producción sirve la pantalla Integraciones** | El bundle de `ringworld.vercel.app` (17-dic, 00:11 UTC) | Contiene `integration_overview` e `integration_create_credential` |
| **Migraciones hasta la `0115` en las dos bases** | `app/scripts/paridad-migraciones.mjs` (17-dic) | 116 registradas en cada una; repo, producción y e2e cuadran |
| **Banco SQL hasta el 37** | `supabase/tests/run.sh` en local y en la CI (17-dic) | «ESQUEMA VERDE», «CATALOGO VERDE» |
| **El rol de la API no toca ninguna tabla** | Catálogo de producción y de e2e (17-dic) | `ringworld_api` solo ejecuta `api.call`; `ringworld_webhooks`, solo `api_hooks.claim` y `report`. Los dos, `NOLOGIN` |
| **La puerta de 4B.2, en automático** | `npm run puerta` en `api-publica/`, en local y en la CI (17-dic) | Entregado dos veces cuenta una; aceptar con la credencial da 403; el webhook llega firmado |
| **Dar una credencial desde la web funciona con Supabase real** | e2e, sesión de ALPHA contra GoTrue (17-dic) | `amr` trae `password`; crear y retirar, bien |
| **Los flujos de siempre con las migraciones nuevas** | Playwright en la CI de `d915921` (17-dic) | `success` |
| **Sin secretos en el historial** | gitleaks, job de `seguridad.yml` sobre `d915921` (17-dic) | `success` |
| **VERA con pedidos y círculos** | El PO, en producción con el modelo real (16-dic) | «todo ha ido bien» |
| **La marca de MGM no cubre software** | Ficha de la EUIPO 018249606 (16-dic) | Películas, DVD y televisión; registrada el 3-nov-2020 |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer, VERA (Sonnet 5), banco SQL,
  e2e con tres cuentas (ALPHA, BETA, GAMMA).
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
  **La Edge Function `vera` solo está desplegada en producción**: contra e2e no se puede probar VERA.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov). ADR-003 **v2.5** (su §14 manda en la integración),
  ADR-004, ADR-005 y **ADR-006** aceptados.
- **Fases 3 y 4 cerradas**: círculos de socios y pedidos, con sus pantallas y VERA. Queda en parcial
  `circle-price-reencryption#3` (ver §6).
- **4B.1 cerrada** (16-dic). **4B.2 construida** (17-dic): principales técnicos y mandatos (`0111`–`0113`), eventos y webhooks
  (`0114`), funciones de la web (`0115`), pantalla «Integraciones» (pie del menú lateral; la gestiona un ADMIN) y `api-publica/`
  (API, OpenAPI, enviador, puerta). Cómo se publica: `api-publica/README.md`.
- **Aceptar una oferta exige en la base una sesión de persona** (`0111`). Una prueba o una siembra que inserte ofertas ya
  aceptadas, o que acepte sin persona, falla. El banco suplanta `app.person_session()` en `00b_personas_del_banco.sql`.
- **Lo de ADR-006 que solo usa el puente queda para la 4B.4** (lista en `DECISIONES-V1.md`, 17-dic).
- **De la fundación de ADR-003 falta** el paquete criptográfico compartido (§12.3).
- **Arnés**: C1 corre el typecheck y solo los unitarios de la tarea (F-298). Nada que compile se edita mientras corre
  (`F-305`).
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`. «Integraciones» se hizo sin HTML aprobado.

## 3 · Qué toca, en este orden

1. **El PO prueba la puerta de la 4B.2** y ve la pantalla «Integraciones» (no tiene C5 todavía).
2. **4B.3, MCP remoto** (talla S), sobre la API ya construida. **Pendiente en paralelo:** la revisión de Fable 5.2, con créditos,
   antes de publicar la API.
3. **Publicar la API en el VPS de Arsys del PO** (decisión del 17-dic, ADR-006 D-13 enmendada): ficheros listos en
   `api-publica/despliegue/vps/`, pasos y quién hace cada uno en `api-publica/README.md`. Falta el dominio, ejecutarlos en el
   servidor y medir la latencia. Abrirla a empresas sigue esperando al agente de PI y a la revisión de Fable 5.2.
4. **En paralelo, sin migraciones nuevas** (P-b a P-d del plan): revisión de permisos contra el catálogo, estrés de lo construido
   (E1, E2, E4; **primero los umbrales, aprobados por el PO**, en un proyecto desechable, `F-291`) y paquete criptográfico.
   **Del PO, como administrador del repositorio:** limitar los entornos `production` y `staging` a `mvp/bootstrap` y activar
   «Dependabot security updates».
5. Después, 4B.4, 4B.5, y al final las fases 5, 6 y 7.

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **Integración (PO, 16-dic; ADR-006 §10):** ninguna máquina acepta un pedido sin una persona, **ni compra**; el precio puede pasar por la IA del
  cliente si la empresa lo activa y los socios lo saben; **cada proveedor decide por círculo si los sistemas de sus socios
  leen su tarifa**, apagado por defecto; la API no descarga el catálogo entero; sin conectores de ERP.
- **Fable 5.2 entra ya, sobre el diseño, y otra vez en la fase 6** (PO, 16-dic).
- **Sociedad nueva** (PO, 16-dic): requisito del primer cliente real, no del desarrollo.
- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Commit, push y CI por `git-ops` (Haiku)** (PO, 16-dic): un hook bloquea los tres en el hilo principal. Un autor
  por commit. Con la CI en marcha no se aplica una migración nueva a las bases: rompe su job de paridad.
- **Las migraciones se aplican por MCP de una en una**: dos `apply_migration` en el mismo segundo chocan en `schema_migrations`.
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **`npm run dev` apunta a producción** (`app/.env`): lo que se hace ahí es real. Para probar contra e2e,
  `npm run dev:e2e-project` (puerto 5180) y `npm run e2e:e2e-project` (usa el 4173, que Windows puede tener reservado).
- **e2e es la base de la puerta de Playwright**: nada que tome bloqueos o carga con la CI en marcha (`F-291`). Dos
  corridas e2e a la vez se pisan la demo. En un e2e, `signOut` siempre con `scope: 'local'`.
- **El aviso de stock es solo para el proveedor** y cuenta desde la última carga de la referencia (PO, 15-dic).
- **Vercel se despliega sin `.git`** (`F-307`): no volver a mandar los metadatos.
- **Un adjunto del pedido no se borra: se anula** (PO, 13-dic). El de devolución no se anula.
- **El zero-knowledge es innegociable** para los campos comerciales (D-12); **en v1 no protege frente a un servidor
  activo** (A-1, 1-dic). **La cantidad no es uno de ellos: el servidor la ve** (ADR-002 D-3, `F-311`).
- **Una aprobación del PO se cita y tiene que nombrar lo aprobado** (`F-287`).
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov). El código del puente que toca claves no
  lo escribe el Coder (ADR-003 §9).
- **Supabase solo por `supabase-e2e` y `supabase-prod` de `.mcp.json`** (`F-289`).

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🔴 | **Créditos de uso para Fable 5.2**: sin ellos no hay revisión de seguridad de ADR-006 ni de la API antes de publicarla | PO |
| 🟡 | **Agente de la propiedad industrial y compra de `ringworld.es`**, antes de publicar la API | PO |
| 🟡 | **Sociedad nueva, cesión del código y quién responde de los datos compartidos con Bearingworld**, antes del primer cliente | PO con asesor |
| 🟡 | **Proveedor de correo**, antes de 4B.5; con él, los avisos de círculo y los de permisos dados a sistemas (hoy solo en la web) | PO |
| 🟡 | **Soporte del puente**: pospuesto (PO, 16-dic), antes del primer cliente | PO |
| 🟡 | **`F-312`**: el operador no puede registrar un pago con fecha de hoy entre las 00:00 y la 01:00 de España | Agente |
| 🟡 | **`F-311`**: la spec de mensajería dice que la cantidad no se puede leer en el servidor; hace falta un change | Agente |
| 🟡 | **`F-257`**: las acciones de VERA siguen sin registro (la API ya tiene el suyo); obligatorio antes de que VERA escriba | Agente |
| 🟡 | **La siembra de cobros de e2e caduca** con el mes (volver a correr `demo_billing.sql`) | Agente |
| 🟡 | **`F-297`**: la C2 del arnés y la CI se pisan en la base de e2e | Agente |
| 🟡 | **`F-293`** (sentido de los votos legible), **`F-295`** (timeout del arnés) y `F-286` punto 2 | Agente |

## 6 · Lo que este fichero NO sabe

- **Si la API funciona desplegada**: se ha probado contra un Postgres desechable. No ha corrido en el VPS ni ha entrado en
  Supabase como `ringworld_api` por el pooler, y **su latencia no está medida** (ADR-006 D-13). Los scripts del servidor se
  probaron en contenedores Linux (nginx -t, systemd-analyze, arranque por enlace), no en el VPS.
- **Si el enviador de webhooks aguanta en marcha continua**: va a correr como servicio de systemd en el VPS; no hay aviso si se para.
- **Cuánto crecen `integration_events`, `integration_audit` y `api_idempotency`**: ninguna tiene purga programada.
- **Si la versión corregida de ADR-006 y lo construido aguantan una revisión**: Fable 5.2 no ha visto ninguna de las dos cosas.
- **Cuánto va a durar lo que queda de la 4B**: lo que más pesa es la 4B.4 (instalador, firma, equipos reales), sin medir.
- **Si hay datos de empresas reales de Bearingworld en la base de producción compartida** y si hay que separarlos.
- **Si «Ringworld» se puede registrar para software**: lo dice el agente, no la ficha de la EUIPO.
- **Qué debe pasar con una oferta directa que abre el comprador** (una puja): hoy quien hace la primera oferta queda
  de proveedora (`F-310`), y ninguna spec distingue ese caso.
- **Si un círculo disuelto asoma en otra pantalla** (`F-309`): admisiones y expulsiones no miran el estado del círculo.
- **Si el recifrado de tarifas cumple el límite de 100 ms por tarea** en un navegador real
  (`circle-price-reencryption#3`, PARCIAL). Lo mide E2.
- **Si los 3 pedidos directos del 16-dic en producción** (Rodamientos Ibéricos a Nordwälz Lager) son pruebas: son
  registro fiscal y no se borran.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido.
- **Si los trabajos de `pg_cron` de los círculos** y `thread_write_states` con una lista llena se portan bien: sin medir.
- **Si VERA sugiere «Pedir» cuando hay precio de socio** y le piden unidades: en la prueba del PO preparó una consulta.
- **Qué empresas harán el piloto ni qué ERP usan**: aún no hay ninguna (PO, 9-dic).

---

*Día 23 de Ringworld · 17-dic-2026, primer cierre (`date -u`: 2026-12-17 00:11 UTC). Comprobado contra la CI de `d915921`, el catálogo
de producción y de e2e, la paridad y el bundle desplegado · Dirección Técnica, Nortex Systems*
