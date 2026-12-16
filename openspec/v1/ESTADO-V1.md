# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 22 de Ringworld · 16-dic-2026, sexto cierre.** **4B.1 a medias:** ADR-006 (PROPUESTO, sus nueve preguntas decididas) y modelo de amenazas 4B, revisados por
otro agente Opus 5.5 y corregidos, y prototipo del puente. **Faltan Fable 5.2, la prueba del PO y su aprobación.** Nada de la 4B está en
producción ni en e2e. Historia: `diario/rw-dia-16.md`.

---

## 1 · Qué se ha comprobado, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **CI de `6691196`** (último con código) | `gh run` 49768815661 (16-dic) | `success`, despliegues incluidos |
| **Producción sirve `6691196`** | El bundle de `ringworld.vercel.app` (16-dic, 10:49 UTC) | Contiene el SHA; desde entonces no hay código nuevo |
| **Migraciones hasta la `0110` en las dos bases** | `schema_migrations` de producción y e2e (16-dic) | 111 registradas en cada una |
| **Banco SQL hasta el 34** | `supabase/tests/run.sh` en local (16-dic) | «ESQUEMA VERDE» |
| **Sin secretos en el historial** | gitleaks sobre 1.118 commits (16-dic) | Nueve avisos, los nueve valores de prueba o plantillas (`.gitleaksignore`) |
| **Dependencias sin vulnerabilidades conocidas** | `npm audit` y `pip-audit` en local (16-dic) | 0, tras subir Vite, Vitest y tres indirectas; ninguna iba al navegador |
| **VERA con pedidos y círculos** | El PO, en producción con el modelo real (16-dic) | «todo ha ido bien» |
| **No hay nada de integración en la base** | Catálogo de producción (16-dic) | Sin tablas de credenciales, idempotencia, webhooks, mandatos ni auditoría; `pgmq` y `pg_net` disponibles, sin instalar |
| **La outbox no se entrega** | `order_events` de producción (16-dic) | 18 eventos, 0 entregados |
| **Cualquier sesión puede aceptar una oferta sin leerla** | `has_column_privilege` en producción y `offers.ts` (16-dic) | `authenticated` actualiza `estado_oferta` |
| **Una consulta no se lanza sin cifrar** | `create_inquiry` (`0086`) | Exige contenido cifrado y claves envueltas |
| **Prototipo del puente: alta, oferta abierta, retirada y siguiente sin abrir** | 15 pruebas de `prototipos/puente` sobre las 111 migraciones en local, y el recorrido en el navegador (16-dic) | Pasan; al quitar cada uno de seis controles, falla alguna |
| **`auth.uid()` no demuestra que haya una persona** | Prototipo: el rol de la API con una identidad puesta a mano (16-dic) | Aceptó y creó un pedido; con `session_user` se rechaza (ADR-006 D-4) |
| **Las guardias de ofertas se saltan sin persona** | `0010:67`, `0055:387`, `0055:435` y el prototipo (16-dic) | Una función de la API no las tendría: ADR-006 D-4 |
| **Toda función de Supabase tiene la clave de servicio** | Documentación de Supabase, «Default secrets» (16-dic) | Por eso ADR-006 D-13 propone Vercel |
| **La marca de MGM no cubre software** | Ficha de la EUIPO 018249606 (16-dic) | Películas, DVD y televisión; registrada el 3-nov-2020 |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer, VERA (Sonnet 5), banco SQL,
  e2e con tres cuentas (ALPHA, BETA, GAMMA).
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
  **La Edge Function `vera` solo está desplegada en producción**: contra e2e no se puede probar VERA.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov). ADR-003 **v2.5** (su §14 manda en la integración),
  ADR-004 y ADR-005 aceptados; `MODELO-AMENAZAS-1.5.md` aceptado, **sin API, MCP ni puente en su alcance**.
- **Fases 3 y 4 cerradas**: círculos de socios y pedidos, con sus pantallas y VERA. Queda en parcial
  `circle-price-reencryption#3` (ver §6). `app/e2e/recorrido-fase4.spec.ts` ensaya el recorrido en cada CI.
- **Pedidos desde oferta**: la cliente es quien hizo la consulta inicial, acepte quien acepte (`0110`).
- **De la fundación de ADR-003 faltan**: el contrato de API con idempotencia general (D-1, a medias), los eventos de consulta y
  oferta (D-2, solo pedidos) y el paquete criptográfico compartido (§12.3). Estado en su §14.4.
- **Arnés**: C1 corre el typecheck y solo los unitarios de la tarea (F-298). Nada que compile se edita mientras corre
  (`F-305`).
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`. La 4B traerá pantallas sin HTML todavía
  (alta del puente, credenciales, permiso de tarifa, visto bueno).

## 3 · Qué toca, en este orden

1. **Cerrar 4B.1**: (a) revisión de Fable 5.2 sobre `docs/ADR-006_Puente_y_principal_tecnico.md` y `MODELO-AMENAZAS-4B.md`, en
   cuanto haya créditos; (b) incorporar sus hallazgos; (c) prueba del PO (`prototipos/puente/README.md`); (d) aprobación
   del ADR por el PO (Q-1..Q-9 ya decididas); (e) reestimar la 4B. **Sin (d) no se construye la 4B.2.**
2. **En paralelo, sin migraciones nuevas** (P-b a P-d del plan; P-a construida, `seguridad.yml`): revisión de permisos contra el catálogo,
   estrés de lo construido (E1, E2, E4) y paquete criptográfico. El estrés empieza por **escribir los umbrales y que el PO
   los apruebe**, y va en un proyecto desechable: en e2e choca con la CI (`F-291`).
   **Del PO, como administrador del repositorio:** limitar los entornos `production` y `staging` a `mvp/bootstrap` (hoy no
   tienen ninguna regla) y activar «Dependabot security updates».
   **La CI está parada desde `4f18e67`** (16-dic): GitHub no arranca los trabajos por un pago fallido o el límite de gasto de la
   cuenta. Lo arregla el PO en «Billing & plans». `seguridad.yml` y las dependencias nuevas no han corrido nunca en la CI.
3. Después, 4B.2 a 4B.5, y al final las fases 5, 6 y 7.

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
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra
  una base o un despliegue, comprobar que es uno de los tres destinos de `CLAUDE.md`.
- **`npm run dev` apunta a producción** (`app/.env`): lo que se hace ahí es real. Para probar contra e2e,
  `npm run dev:e2e-project` (puerto 5180) y `npm run e2e:e2e-project`; lo que se deje ahí puede poner la CI en rojo.
- **e2e es la base de la puerta de Playwright**: nada que tome bloqueos o carga con la CI en marcha (`F-291`). Dos
  corridas e2e a la vez se pisan la demo. En un e2e, `signOut` siempre con `scope: 'local'`.
- **El aviso de stock es solo para el proveedor** y cuenta desde la última carga de la referencia (PO, 15-dic).
- **Vercel se despliega sin `.git`** (`F-307`): no volver a mandar los metadatos.
- **Un adjunto del pedido no se borra: se anula** (PO, 13-dic). El de devolución no se anula.
- **La marca de tiempo del precio de socio la da la base** antes de cifrar y vale 15 minutos (PO, 13-dic; `0088`).
- **El piloto y el precio de Círculos son del PO y no paran el desarrollo** (PO, 9-dic).
- **El zero-knowledge es innegociable** para los campos comerciales (D-12); **en v1 no protege frente a un servidor
  activo** (A-1, 1-dic). **La cantidad no es uno de ellos: el servidor la ve** (ADR-002 D-3, `F-311`).
- **Una aprobación del PO se cita y tiene que nombrar lo aprobado** (`F-287`).
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov). El código del puente que toca claves no
  lo escribe el Coder (ADR-003 §9).
- **Supabase solo por `supabase-e2e` y `supabase-prod` de `.mcp.json`** (`F-289`).

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🔴 | **Créditos de uso para Fable 5.2**: sin ellos no hay revisión del diseño (HTTP 429 el 16-dic) | PO |
| 🟡 | **Agente de la propiedad industrial y compra de `ringworld.es`**, antes de publicar la API (4B.2). Marca y dominio decididos el 4-dic | PO |
| 🟡 | **Sociedad nueva, cesión del código y quién responde de los datos compartidos con Bearingworld**, antes del primer cliente | PO con asesor |
| 🟡 | **Proveedor de correo**, antes de 4B.5; con él, los avisos de círculo | PO |
| 🟡 | **Soporte del puente**: pospuesto (PO, 16-dic), antes del primer cliente | PO |
| 🟡 | **`F-311`**: la spec de mensajería dice que la cantidad no se puede leer en el servidor; hace falta un change | Agente |
| 🟡 | **`F-257`**: registro de auditoría, obligatorio antes de que una herramienta o un agente escriba (entra en 4B.2) | Agente |
| 🟡 | **La siembra de cobros de e2e caduca** con el mes (volver a correr `demo_billing.sql`) | Agente |
| 🟡 | **`F-297`**: la C2 del arnés y la CI se pisan en la base de e2e | Agente |
| 🟡 | **`F-293`** (sentido de los votos legible), **`F-295`** (timeout del arnés) y `F-286` punto 2 | Agente |

## 6 · Lo que este fichero NO sabe

- **Si la versión corregida de ADR-006 aguanta**: la primera tuvo 7 hallazgos altos de otro agente Opus 5.5; la corregida no se ha
  vuelto a revisar, y Fable 5.2 no la ha visto.
- **La latencia de una función de Vercel hasta la base** (ADR-006 D-13): se mide al empezar la 4B.2.
- **Cuántas pruebas del banco aceptan ofertas sin persona** y hay que adaptar en la 4B.2: se sabe que se para en la primera.
- **Cuánto va a durar la 4B**: las cinco semanas del plan salen de un solo dato. Se reestima al cerrar 4B.1.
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
- **Qué arregló `F-307`**: el PO reconectó la cuenta en Vercel el mismo día que se quitó `.git`.
- **La velocidad real del arnés en pantallas nuevas** (trece desde SOC-01, sin ser una serie) y si enseñarle el fichero
  actual al Coder sería mejor que escribir lo arreglado en la tarea (`F-296`).
- **Qué empresas harán el piloto ni qué ERP usan**: aún no hay ninguna (PO, 9-dic).

---

*Día 22 de Ringworld · 16-dic-2026, sexto cierre (`date -u`: Wed Dec 16 13:02:12 UTC 2026). Desde `6691196`, solo cambian herramientas de desarrollo de la app; el
prototipo no se despliega. Comprobado contra el catálogo de producción, el código y el prototipo · Dirección Técnica, Nortex Systems*
