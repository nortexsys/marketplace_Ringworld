# ESTADO · Ringworld (base heredada de Bearingworld.io V1)

**Aviso** El trabajo vive en `C:/Users/admin/proyectos/06_01_MarketPlace_RingWorld`, rama
`mvp/bootstrap`, remoto `nortexsys/marketplace_Ringworld`. **No es el repositorio de
Bearingworld** (`C:/Users/admin/proyectos/Bearing.io/BearingWorld.io`, congelado en `1752bc1`): no se escribe ahí.

**Qué es este fichero:** el relevo. Solo estado, **máximo 150 líneas** (un hook de git lo impide). Se
sobrescribe al cierre de cada día con la skill `cierre-relevo`. Decisiones en `DECISIONES-V1.md`, plan en
`PLAN-LANZAMIENTO-RINGWORLD.md`, reglas en `CLAUDE.md` (lee primero su aviso de cabecera).

Empieza por §6 y luego §3.

---

**Día 26 de Ringworld · 20-dic-2026, cierre 18:18 UTC.** **4B.3 (MCP remoto) construida, desplegada y probada con el Claude del PO: la puerta 6.1 está
superada.** El servidor MCP corre en el VPS de Arsys y el PO conectó su Claude en claude.ai. **4B.3 sin cerrar y sin abrir a empresas**: arrastra la
revisión de Fable 5.2 (§5) y dos decisiones del PO sobre la spec. Historia: `diario/rw-dia-20.md`.

---

## 1 · Qué se ha comprobado, y contra qué

| Afirmación | Verificado contra | Resultado |
|---|---|---|
| **CI de `d30bb3b`** (la `0118` y su web) | Informe de `git-ops` sobre las corridas 50614557879 y 50614557827 (20-dic) | `success` los 9 jobs y los 3 de Seguridad, también paridad, Playwright y los dos despliegues. Antes, `6c65e29` y `b37d3ba` en verde |
| **Migraciones hasta la `0119` en las dos bases** (21-dic, `F-315`; revisión de permisos en `REVISION-PERMISOS-2026-12-21.md`) | Job de paridad de esa CI y `md5(prosrc)` de la función, por el MCP (20-dic) | Repo, producción y e2e cuadran; huella `1be4d6f8` igual en el fichero y en las dos; `EXECUTE` solo para `authenticated` |
| **Banco SQL hasta el 40** | `bash supabase/tests/run.sh` en local, mío (20-dic) | `EXIT=0`: 36 a 40, ESQUEMA, CATALOGO y FRESCURA en verde |
| **Servidor MCP en el VPS** | `comprobar.sh` en el servidor, salida pegada por el PO (20-dic) | Todo en verde; 13 controles de «MCP remoto»; solo puertos 22, 80 y 443 |
| **Conexión real de Claude** | El PO en claude.ai, y `journalctl -u ringworld-api` en el servidor (20-dic) | Conector `https://api.ringworld.es/mcp`, DCR, consentimiento en la web, «Conectar»; el registro dice `tools/list con la revisión 2026-07-28` |
| **Puerta 6.1** | El PO, en claude.ai (20-dic) | 500 unidades del 6205: 15 líneas reales de `search_inventory`; el precio no lo dio. **Salida vista por mí en el chat del PO** |
| **Desconectar corta al instante** | El PO, «IA conectadas» y Claude (20-dic) | La tarjeta mostró «Activa», «sin verificar», 90 días; tras «Desconectar», Claude dijo que la conexión fue rechazada |
| **La app con las pantallas y el rebind** | Mi `typecheck`, `check:palette` y `build`; 58 pruebas de los ficheros tocados (20-dic) | En verde. Suite entera: 4262 de 4412; los 7 fallos son tiempos agotados (`F-313`) y los 4 ficheros pasan solos, 61 de 61 |
| **`api-publica` en local** | `npm test` y `npm run puerta` en `api-publica/`, míos (19-dic) | 84 de 84 y «PUERTA EN VERDE», sin contenedor residual |
| **VPS endurecido** | Salida de `endurecer.sh` pegada por el PO, `ssh root@` desde su PC y `comprobar.sh` tras reiniciar (20-dic) | `permitrootlogin no`, `passwordauthentication no`; `root` da «permiso denegado»; `rwadmin` entra con la clave; parches automáticos y `fail2ban`; todo en verde tras el reinicio |
| **Sin secretos en el historial** | gitleaks en la CI de `d30bb3b` (20-dic) | `success` |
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

1. **Cerrar la 4B.3**, cuando el PO lo decida. Falta la revisión de Fable 5.2 (`tasks.md` 7.1) y dos decisiones suyas sobre la letra de la spec frente al
   protocolo (`design.md` §6): `remote-mcp-catalog#3` (herramienta desconocida: -32602 frente a «Method not found») y `#4` (`get_price` con un testigo
   revocado pero bien formado devuelve el texto fijo en vez de 401). Opus propuso una migración opcional, **la siguiente es la `0120`**:
   `api.agent_whoami(p_secret)` (validar el testigo sin gastar cupo ni auditoría), separar las audiencias en la base y limitar `oauth_clients` y `oauth_requests`.
2. **Aviso externo de la vigilancia del VPS** (§5): crear la comprobación en healthchecks.io y pegar su URL en `/etc/ringworld/vigilancia.env`.
   Lo demás del endurecimiento ya está hecho (20-dic, §1).
3. **Abrir la API y el MCP a empresas.** Faltan la revisión de Fable 5.2 y la respuesta del agente de PI (§5). Sin probar con datos reales: consulta, inventario
   y entrega por la API (§6).
4. **En paralelo, sin migraciones nuevas** (P-b a P-d del plan): revisión de permisos contra el catálogo, estrés (E1, E2, E4; **primero los umbrales,
   aprobados por el PO**, en un proyecto desechable, `F-291`) y paquete criptográfico. **Del PO, como administrador del repositorio:** limitar los
   entornos `production` y `staging` a `mvp/bootstrap` y activar «Dependabot security updates».
5. Después, 4B.4, 4B.5, y al final las fases 5, 6 y 7. `iss` (RFC 9207) y un e2e de Playwright para «Integraciones» y el consentimiento, pendientes.

## 4 · Decisiones vivas

Todas en `DECISIONES-V1.md`. Las que más muerden al trabajar:

- **Integración (PO, 16-dic; ADR-006 §10):** ninguna máquina acepta un pedido sin una persona, **ni compra**; el precio puede pasar por la IA del
  cliente si la empresa lo activa y los socios lo saben; **cada proveedor decide por círculo si los sistemas de sus socios
  leen su tarifa**, apagado por defecto; la API no descarga el catálogo entero; sin conectores de ERP.
- **El MCP remoto es de solo lectura más consulta sin comentario; autoriza una persona en la web, 90 días fijos, aviso a 7 y a 1 día** (PO, 18-dic).
- **Fable 5.2 entra ya, sobre el diseño, y otra vez en la fase 6** (PO, 16-dic).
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
| 🔴 | **Créditos de uso para Fable 5.2**: sin ellos no hay revisión de ADR-006, de la API ni del MCP (`0116` a `0118`, OAuth, `/mcp`) antes de abrirlos a empresas | PO |
| 🟡 | **El VPS no avisa de que cae**: la vigilancia cada 5 minutos solo escribe en `journalctl -t ringworld-vigilar`. Falta la URL de healthchecks.io (la cuenta la crea el PO; la URL es un secreto). Si el enviador se para, tampoco hay aviso propio | PO |
| 🟡 | **Agente de la propiedad industrial**, antes de abrir la API (`ringworld.es` ya está registrado, 17-dic) | PO |
| 🟡 | **Sociedad nueva, cesión del código y quién responde de los datos compartidos con Bearingworld**, antes del primer cliente | PO con asesor |
| 🟡 | **Proveedor de correo**, antes de 4B.5; con él, los avisos de caducidad de IA y de círculo (hoy solo en la web) | PO |
| 🟡 | **Soporte del puente**: pospuesto (PO, 16-dic), antes del primer cliente | PO |
| 🟡 | **`F-314`**: la clave de la respuesta de un hilo abierto por un agente se reparte a toda la empresa del agente | PO decide, Agente |
| 🟡 | **`F-313`**: el Playwright de la CI y cuatro ficheros de Vitest fallan a ratos sin tocar código | Agente |
| 🟡 | **`F-312`**: el operador no puede registrar un pago con fecha de hoy entre las 00:00 y la 01:00 de España | Agente |
| 🟡 | **`F-311`**: la spec de mensajería dice que la cantidad no se puede leer en el servidor; hace falta un change | Agente |
| 🟡 | **`F-257`**: las acciones de VERA siguen sin registro; obligatorio antes de que VERA escriba | Agente |
| 🟡 | **`agent.connected` sale en crudo** en el registro de «Integraciones» (sin etiqueta) | Agente |
| 🟡 | **La siembra de cobros de e2e caduca** con el mes (volver a correr `demo_billing.sql`); **`F-297`**: la C2 y la CI se pisan en e2e | Agente |
| 🟡 | **`F-293`**, **`F-295`** y `F-286` punto 2 | Agente |

## 6 · Lo que este fichero NO sabe

- **Qué pasa cuando caduca el testigo de 1 hora**: la prueba real duró menos y no se usó el refresco rotatorio con Claude. Su ruta está cubierta por
  las pruebas y la puerta, no por un cliente real.
- **Si Claude Desktop conecta** por el bucle local `127.0.0.1:53280`, y **si la revisión 2025-11-25** responde con un cliente de verdad.
- **Cómo se portan los límites por IP de nginx** con las pocas IP de Anthropic compartidas por todos sus usuarios.
- **Si el reparto de la clave en hilos de agentes se puede arreglar sin un change grande** (`F-314`).
- **Por qué `rwadmin` pidió contraseña la primera vez y luego entró con la clave** (20-dic): sin investigar; pudo ser una ventana distinta del PO.
- **Qué cambió `prototipos/puente/base.mjs`** (un `docker rm -f -v`): está modificado sin commitear y no lo hizo ninguna de estas sesiones.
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

*Día 26 de Ringworld · 20-dic-2026 (`date -u`: 2026-12-20 18:18 UTC). Comprobado contra la CI de `d30bb3b`, el catálogo de las dos bases, `comprobar.sh`
del VPS y la conexión real de Claude del PO · Dirección Técnica, Nortex Systems*
