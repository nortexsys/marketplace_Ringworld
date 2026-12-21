# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 27 de Ringworld · 21-dic-2026, segunda sesión, cierre 09:25 UTC.** **Deuda pequeña de §5:** etiqueta `agent.connected` puesta, plazo de cuatro pruebas
de Vitest, change de spec de `F-311` escrito y **umbrales de estrés aprobados por el PO** (`UMBRAL-ESTRES-RINGWORLD.md`). Sin migraciones ni operaciones contra las bases.
Lo anterior del día (permisos, `0119`, MCP) sigue igual. Historia: `diario/rw-dia-21.md`.

---

## 1 · Qué se ha comprobado, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **Migraciones hasta la `0119` en las dos bases** | Paridad en la CI de `4ce9e95`; `md5(prosrc)` y `proacl` por el MCP (21-dic) | Fichero, producción y e2e cuadran; `EXECUTE` solo `authenticated` y `service_role` |
| **Permisos de la base (P-b)** | Catálogo de las dos bases y avisos de Supabase, míos (21-dic): `REVISION-PERMISOS-2026-12-21.md` | `anon` sin acceso; todas las tablas de `public` con RLS; `F-315` cerrado, `F-316` abierto. Sin matriz entre inquilinos |
| **CI de `4ce9e95` y `c3783dd`** | Informes de `git-ops` (21-dic) | `success` CI y Seguridad; en `c3783dd`, solo documentación, Playwright y despliegues saltados |
| **Banco SQL hasta el 41** | `bash supabase/tests/run.sh` en local, mío (21-dic) | `EXIT=0`; la prueba 41 falló antes de la `0119` |
| **Servidor MCP en el VPS** | `comprobar.sh` en el servidor, salida pegada por el PO (20-dic) | Todo en verde; 13 controles de «MCP remoto»; solo puertos 22, 80 y 443 |
| **Conexión real de Claude** | El PO en claude.ai, y `journalctl -u ringworld-api` en el servidor (20-dic) | Conector `https://api.ringworld.es/mcp`, DCR, consentimiento en la web, «Conectar»; el registro dice `tools/list con la revisión 2026-07-28` |
| **Puerta 6.1** | El PO, en claude.ai (20-dic) | 500 unidades del 6205: 15 líneas reales de `search_inventory`; el precio no lo dio. **Salida vista por mí en el chat del PO** |
| **Desconectar corta al instante** | El PO, «IA conectadas» y Claude (20-dic) | La tarjeta mostró «Activa», «sin verificar», 90 días; tras «Desconectar», Claude dijo que la conexión fue rechazada |
| **VPS endurecido** | Salida de `endurecer.sh` pegada por el PO, `ssh root@` desde su PC y `comprobar.sh` tras reiniciar (20-dic) | `permitrootlogin no`, `passwordauthentication no`; `root` da «permiso denegado»; `rwadmin` entra con la clave; parches automáticos y `fail2ban`; todo en verde tras el reinicio |
| **Vitest entero tras la deuda pequeña** | `npx vitest run` en `app/`, mío (21-dic) | 263 ficheros pasados y 4 saltados; 4273 pruebas, 143 saltadas |
| **CI y despliegue de `8293b7a`** | `git-ops` y el paquete servido por `ringworld.vercel.app`, mío (21-dic) | Playwright falló una vez (`F-313`) y pasó al relanzar; app y VERA desplegadas; la etiqueta nueva está en la web |
| **Proyecto de estrés** | `psql` contra `fcyseofunexfinarvidi` y `pg_settings` de producción por el MCP (21-dic) | 60 tablas, 291 funciones, 3 tareas de cron; `max_connections`, `shared_buffers` y `work_mem` iguales |
| **VERA con pedidos y círculos** | El PO, en producción con el modelo real (16-dic) | «todo ha ido bien» |

## 2 · Dónde estamos

- **Base heredada, válida por completo**: ADR-001, ADR-002, hilos, etiqueta y sin leer, VERA (Sonnet 5), banco SQL,
  e2e con tres cuentas (ALPHA, BETA, GAMMA).
- **Infraestructura de Bearingworld, reutilizada** (PO, 28-nov): Supabase de producción `troxminloxkjwihwfevs`,
  de e2e `ogdhyzgjjbbikjbkhxmu`; Vercel equipo `rin-world-io`, proyecto `ringworld`. `RINGWORLD_INFRA=lista`.
  **La Edge Function `vera` solo está desplegada en producción**: contra e2e no se puede probar VERA.
- **Documento rector: «Portal de socios habituales»** (PO, 24-nov). ADR-003 **v2.5**, ADR-004, ADR-005 y **ADR-006** aceptados.
- **Fases 3 y 4 cerradas**; **4B.1 y 4B.2 construidas**. API y enviador de avisos en el VPS (`https://api.ringworld.es`, contra producción).
- **4B.3 construida (18 a 20-dic):** `0116` (agentes y servidor de autorización), `0117` (borrar a la persona de un agente; ve lo que hizo su agente),
  `0118` (`oauth_consent_rebind`); `/mcp`, `/register`, `/authorize`, `/token`, `/revoke` en `api-publica/`; pantallas `/conectar-ia`, «IA conectadas» y el
  aviso de caducidad. Cómo se enciende: `api-publica/README.md`, «Encenderlo en el VPS». Change: `openspec/changes/add-remote-mcp/`.
- **Claude habla la revisión 2026-07-28** del protocolo MCP (sin `initialize`); el servidor también atiende la 2025-11-25, sin probar con cliente real.
- **Aceptar una oferta exige en la base una sesión de persona** (`0111`). El banco suplanta `app.person_session()` en `00b_personas_del_banco.sql`.
- **Un agente no acepta, no ve precios ni toca inventario**: `get_price` contesta un texto fijo sin consultar la base. `create_inquiry` va sin comentario.
- **Lo de ADR-006 que solo usa el puente queda para la 4B.4** (lista en `DECISIONES-V1.md`, 17-dic).
- **De la fundación de ADR-003 falta** el paquete criptográfico compartido (§12.3).
- **Arnés**: C1 corre el typecheck y solo los unitarios de la tarea (F-298). Nada que compile se edita mientras corre (`F-305`).
- **HTML de v1 aprobados** (PO, 3-dic) en `openspec/design-gui/ringworld-v1/`. Las pantallas de IA conectadas tienen sus maquetas aprobadas (19-dic)
  en `openspec/v1/diseno/` (`CONECT-01`, `INTEG-IA`, `AVISO-CAD`).

## 3 · Qué toca, en este orden

1. **Auditoría de seguridad, 24-dic** (PO). Material: `REVISION-PERMISOS-2026-12-21.md`, `MODELO-AMENAZAS-1.5.md`, ADR-006 y `add-remote-mcp`
   (`tasks.md` 7.1, revisión pendiente). Falta la matriz de acceso entre inquilinos (plan 6.1).
2. **Estrés** (umbrales aprobados), en `fcyseofunexfinarvidi` (`app/.env.stress`): **E1 empezado** (`ESTRES-E1-RINGWORLD.md`, `supabase/estres/`), 500k líneas.
   **E1 con 500k no pasa:** p95 21,6 s (10,7 s con el arreglo de `F-317`; rechazo > 1 s). El PO decide la `0120`; falta saber qué satura y medir 1M. E2, E4 y P-d sin empezar.
3. **Proteger los entornos de GitHub y activar Dependabot**: el PO lo hace con un agente en otra sesión, con el texto que se le dio el 21-dic.
4. **Abrir la API y el MCP a empresas:** después de la auditoría. Sin probar con datos reales: consulta, inventario y entrega por la API (§6).
5. Después, 4B.4, 4B.5, y al final las fases 5, 6 y 7. `iss` (RFC 9207) y un e2e de Playwright para «Integraciones» y el consentimiento, pendientes.
   Migración opcional propuesta para la 4B.3 (**la siguiente es la `0120`**): `api.agent_whoami`, separar audiencias y limitar `oauth_clients` y `oauth_requests`.

---

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **Integración (PO, 16-dic; ADR-006 §10):** ninguna máquina acepta un pedido sin una persona, **ni compra**; el precio puede pasar por la IA del
  cliente si la empresa lo activa y los socios lo saben; **cada proveedor decide por círculo si los sistemas de sus socios
  leen su tarifa**, apagado por defecto; la API no descarga el catálogo entero; sin conectores de ERP.
- **El MCP remoto es de solo lectura más consulta sin comentario; autoriza una persona en la web, 90 días fijos, aviso a 7 y a 1 día** (PO, 18-dic).
- **Fable 5.2 entra ya, sobre el diseño, y otra vez en la fase 6** (PO, 16-dic). **Hasta el 24-dic se sigue sin revisiones** (PO, 21-dic).
- **El MCP se queda como está** frente a la letra de la spec: -32602 y texto fijo de `get_price` (PO, 21-dic).
- **Sociedad nueva** (PO, 16-dic): requisito del primer cliente real, no del desarrollo.
- **El «Portal de socios habituales» manda sobre el resto** (PO, 24-nov).
- **Commit, push y CI por `git-ops` (Haiku)** (PO, 16-dic): un hook bloquea los tres en el hilo principal. Un autor
  por commit. Con la CI en marcha no se aplica una migración nueva a las bases: rompe su job de paridad. **Una migración nueva se aplica a las dos
  bases antes del push**, o ese job se pone en rojo. Si `git-ops` se corta por la red, comprobar en git que el commit se hizo antes de relanzarlo.
- **Las migraciones se aplican por MCP de una en una**, con el fichero entero, comentarios incluidos: la huella de la función lo delata si no.
- **Infraestructura de Bearingworld en uso; su repositorio, congelado** (PO, 28-nov). Antes de operar contra una base o un despliegue, comprobar
  que es uno de los tres destinos de `CLAUDE.md`. **El VPS lo toca el PO por SSH; Claude Code no entra.** Con el PO, instrucciones **de un paso en un paso**.
- **`npm run dev` apunta a producción** (`app/.env`). Para probar contra e2e, `npm run dev:e2e-project` (puerto 5180) y `npm run e2e:e2e-project`.
- **e2e es la base de la puerta de Playwright**: nada que tome bloqueos o carga con la CI en marcha (`F-291`). En un e2e, `signOut` siempre con `scope: 'local'`.
- **El aviso de stock es solo para el proveedor** y cuenta desde la última carga de la referencia (PO, 15-dic).
- **Vercel se despliega sin `.git`** (`F-307`): no volver a mandar los metadatos. **Un adjunto del pedido no se borra: se anula** (PO, 13-dic).
- **El zero-knowledge es innegociable** para los campos comerciales (D-12); **en v1 no protege frente a un servidor
  activo** (A-1, 1-dic). **La cantidad no es uno de ellos: el servidor la ve** (ADR-002 D-3, `F-311`).
- **Una aprobación del PO se cita y tiene que nombrar lo aprobado** (`F-287`).
- **Coder DeepSeek-V4.1-Flash; tests que lo evalúan, Sonnet 5.5** (PO, 25-nov). El código del puente que toca claves no lo escribe el Coder (ADR-003 §9).
- **Supabase solo por `supabase-e2e` y `supabase-prod` de `.mcp.json`** (`F-289`).

## 5 · Bloqueos y deuda abierta

| | Qué | Quién lo quita |
|---|---|---|
| 🟡 | **Sin revisiones de seguridad hasta la auditoría del 24-dic** (PO, 21-dic; hay un proyecto complementario en marcha). ADR-006, la API y el MCP (`0116` a `0118`, OAuth, `/mcp`) siguen sin revisar | PO |
| 🟡 | **Agente de la propiedad industrial**: respuesta en camino. El PO lo ha revisado, no ve problema para software y se sigue sin esperar (21-dic) | PO |
| 🟡 | **Sociedad nueva, cesión del código y quién responde de los datos compartidos con Bearingworld**, antes del primer cliente | PO con asesor |
| 🟡 | **Proveedor de correo**, antes de 4B.5; con él, los avisos de caducidad de IA y de círculo (hoy solo en la web) | PO |
| 🟡 | **Soporte del puente**: pospuesto (PO, 16-dic), antes del primer cliente | PO |
| 🟡 | **`F-314`**: la clave de la respuesta de un hilo abierto por un agente se reparte a toda la empresa del agente | PO decide, Agente |
| 🟡 | **Entornos de GitHub** (21-dic, comprobado en la web): `production` limitado a `mvp/bootstrap`; `staging` sin restricción por decisión del PO, porque sus secretos están a nivel de repositorio y el entorno no los protege. Riesgo abierto: una PR de una rama del repo puede ejecutar `e2e` con esos secretos. Dependabot alerts y security updates, activados. Revisar si `e2e` debe correr solo en push | PO |
| 🟡 | **Dependabot: 12 alertas** (21-dic): 11 en `openspec/mvp/spikes/SP-1/` (desarrollo, no se despliega; una crítica de vite) y una media de `langgraph` en `harness/`. Ninguna en `app/` ni `api-publica/`. Sin tocar | Agente |
| 🔴 | **E1 no pasa** (500k, 50 usuarios: p95 21,6 s, 4,6 % de errores). `F-317` explica parte; arreglo probado en estrés, falta la migración `0120` | PO y Agente |
| 🟡 | **`F-316`**: nueve funciones sin comentarios en producción; la paridad solo compara nombres | Agente |
| 🟡 | **`F-313`**: el Playwright de la CI falla a ratos; volvió a pasar en `8293b7a` (tres pruebas); a las cuatro de Vitest se les subió el plazo a 20 s | Agente |
| 🟡 | **`F-312`**: el operador no puede registrar un pago con fecha de hoy entre las 00:00 y la 01:00 de España. Se arregla en la base, con la siguiente migración | Agente |
| 🟡 | **`F-311`**: change `amend-msg-cantidad-en-claro` escrito y validado, **sin archivar: falta el OK del PO** | PO |
| 🟡 | **`F-257`**: las acciones de VERA siguen sin registro; obligatorio antes de que VERA escriba | Agente |
| 🟡 | **La siembra de cobros de e2e caduca** con el mes (volver a correr `demo_billing.sql`); **`F-297`**: la C2 y la CI se pisan en e2e | Agente |
| 🟡 | **`F-293`**, **`F-295`** y `F-286` punto 2 | Agente |

## 6 · Lo que este fichero NO sabe

- **Qué pasa cuando caduca el testigo de 1 hora**: la prueba real duró menos y no se usó el refresco rotatorio con Claude. Su ruta está cubierta por
  las pruebas y la puerta, no por un cliente real.
- **Si Claude Desktop conecta** por el bucle local `127.0.0.1:53280`, y **si la revisión 2025-11-25** responde con un cliente de verdad.
- **Cómo se portan los límites por IP de nginx** con las pocas IP de Anthropic compartidas por todos sus usuarios.
- **Si el reparto de la clave en hilos de agentes se puede arreglar sin un change grande** (`F-314`).
- **Por qué `rwadmin` pidió contraseña la primera vez y luego entró con la clave** (20-dic): sin investigar; pudo ser una ventana distinta del PO.
- **Quién cambió `prototipos/puente/base.mjs` y `openspec/v1/MARCA-Y-DOMINIOS.md`** (ficha de la EUIPO): siguen sin commitear; no son de esta sesión.
- **Si las funciones que comprueban al llamante comprueban lo correcto**: la revisión del 21-dic leyó una muestra y no cruzó inquilinos.
- **Si el aviso de caída del VPS salta de verdad**: el PO dice que ya se reciben avisos; no lo he comprobado.
- **Si funcionan con datos reales las demás escrituras de la API** (consulta, inventario, Nº de envío, entrega): solo se probó el Nº de pedido del cliente.
  Queda en producción una entrega sin enviar (evento 4); el enviador ya no la toma.
- **Si el enviador aguanta en marcha continua**: corre como servicio de systemd; no hay aviso si se para.
- **Cuánto crecen `integration_events`, `integration_audit`, `api_idempotency`, `oauth_clients` y `oauth_requests`**: ninguna tiene purga programada.
- **Si la versión corregida de ADR-006 y lo construido aguantan una revisión**: Fable 5.2 no ha visto ni ADR-006 ni nada de la 4B.3.
- **Cuánto va a durar lo que queda de la 4B**: lo que más pesa es la 4B.4 (instalador, firma, equipos reales), sin medir.
- **Si hay datos de empresas reales de Bearingworld en la base de producción compartida** y si hay que separarlos.
- **Si «Ringworld» se puede registrar para software**: lo dice el agente, no la ficha de la EUIPO.
- **Qué debe pasar con una oferta directa que abre el comprador** (`F-310`) y **si un círculo disuelto asoma en otra pantalla** (`F-309`).
- **Si el recifrado de tarifas cumple el límite de 100 ms por tarea** en un navegador real (`circle-price-reencryption#3`, PARCIAL). Lo mide E2.
- **Si los 3 pedidos directos del 16-dic en producción** (Rodamientos Ibéricos a Nordwälz Lager) son pruebas: son registro fiscal y no se borran.
- **A quién se envuelve la clave de un pedido directo** con el ámbito por usuario encendido.
- **Si los trabajos de `pg_cron` de los círculos** y `thread_write_states` con una lista llena se portan bien: sin medir.
- **Qué empresas harán el piloto ni qué ERP usan**: aún no hay ninguna (PO, 9-dic).

---

*Día 27 de Ringworld · 21-dic-2026 (`date -u`: 2026-12-21 09:25 UTC). Comprobado con Vitest entero en local; lo de las bases y la CI de §1 es de la primera sesión · Dirección Técnica, Nortex Systems*
