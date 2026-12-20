# Tareas: add-remote-mcp

Construcción a mano por Claude Code: la base, el OAuth y las pantallas **no pasan por el arnés** (autenticación y RLS, `CLAUDE.md` §3).
`0116` y el servidor de autorización los escribe **Opus 5.5**, esfuerzo `xhigh`; Fable 5.2 los revisa antes de abrir a empresas.

## 1. Especificación
- [x] 1.1 `proposal.md`, `design.md`, delta de `remote-mcp` y `trazabilidad.csv` (18-dic-2026).
- [x] 1.2 Caducidades aprobadas por el PO el 18-dic-2026 (1 h y 90 días), con el aviso a 7 días y 1 día. Falta que revise el resto del diseño.

## 2. Antes de escribir
- [ ] 2.1 Leer `0111`–`0115` y `app.password_recent`; comprobar contra el catálogo de producción qué alcanza `ringworld_api` (I-P2).
      Leídos (18-dic). **Falta el catálogo de producción**: no se ha consultado ninguna base remota; el banco `38_*` lo comprueba en local.
- [x] 2.2 Cómo se filtra hoy por el ámbito de un miembro (ADR-002 D-8) y qué función lo da; `api.call` no la usa.
      No hay una función con el miembro como argumento: lo dicen las políticas `thread_items_select_participant` (0019, 0051, con
      `app.caller_bypasses_visibility_scope`) y `app.order_access` (0099), las dos desde la sesión. `0116` las repite con el miembro
      como argumento: `app.member_sees_item_for` y `app.member_sees_order_for`.

## 3. Base (Opus 5.5)
- [ ] 3.1 Verificar qué `redirect_uris` y método de registro usan claude.ai y Claude Desktop; el PO cierra la lista.
- [x] 3.2 `0116`: clientes, códigos y testigos (solo SHA-256); `api.call` admite AGENTE con el filtro del miembro.
      `0116_mcp_remoto_agentes_y_oauth.sql` (18-dic, Opus 5.5). Aplicada en e2e y en producción (3.5).
- [x] 3.3 `api.oauth_*` para el servidor y funciones web para aprobar, listar y revocar, con contraseña reciente y aviso.
      `api.oauth_register`, `api.oauth_authorize`, `api.oauth_token`, `api.oauth_revoke`; `public.oauth_consent_open`,
      `public.oauth_consent_approve`, `public.oauth_consent_deny`, `public.integration_agents`, `public.integration_revoke_agent`.
- [x] 3.3b `public.integration_expiring_principals()` (agentes y credenciales de ERP) y `renovar agente` (contraseña reciente, caducidad = ahora + 90 días, auditoría); la
      caducidad de la concesión no la alarga el refresco. Renovar: `public.integration_reapprove_agent`.
- [x] 3.4 Banco `38_*` en `run.sh` y las invariantes de `design.md` §5. `38_mcp_remoto.sql`; `36_api.sql` admite las cuatro `api.oauth_*`.
- [x] 3.4b `0117` (18-dic, Opus 5.5), dos huecos de la 0116 (design §3): (a) borrar de Auth a una persona cuyo agente escribió una
      consulta ya no falla: el agente queda como lápida revocada y sin persona, sin concesión ni testigos, y la consulta y la auditoría
      siguen firmadas por él; (b) con el ámbito por persona encendido, la persona ve la consulta de su agente y su hilo (web, Realtime y
      `inquiries.list` del agente), y nadie más ve nada nuevo. Banco `39_agentes_borrado_y_visibilidad.sql` en `run.sh`. **Aplicada en e2e y
      en producción (19-dic)**; huellas de las funciones iguales en las dos bases.
      Queda fuera, como hallazgo (design §6): el reparto de la clave de la respuesta en un hilo que abrió un agente (ADR-002 §10 Q-1).
- [x] 3.4c `0118_oauth_consent_rebind.sql` (20-dic, Opus 5.5; **opción B del PO, 20-dic-2026**): `public.oauth_consent_rebind(p_request,
      p_state)` pasa una petición ya abierta a la sesión que llama si es la misma persona que la abrió, con el `state` de esa pantalla
      (su SHA-256, como `oauth_consent_approve`), con la contraseña escrita hace menos de 10 minutos en esa sesión y con la petición
      vigente y sin decidir; no reclama una libre (eso es de `oauth_consent_open`). La sesión anterior la pierde; repetirlo desde la misma
      sesión no cambia nada. `for update` como las otras tres; auditoría `agent.consent_rebound` (persona y petición, sin secretos).
      `oauth_consent_approve` y `oauth_consent_deny` no cambian. Banco `40_oauth_rebind.sql` en `run.sh` (con una segunda conexión,
      `dblink`, para el bloqueo); mutación: 20 defectos metidos a mano en la función, 20 cazados. **Aplicada en e2e y en producción (20-dic)
      antes de subir la web**; huella `md5(prosrc)` `1be4d6f8` igual en el fichero y en las dos bases, `EXECUTE` solo para `authenticated`.
- [x] 3.5 Aplicar en e2e y en producción de una en una; paridad de migraciones. `0116`, `0117` y `0118` aplicadas en las dos; el job de
      paridad de la CI de `d30bb3b` lo confirma (repo, producción y e2e).

## 4. Servidor
- [x] 4.1 Metadatos de recurso y de servidor, registro, `/authorize`, `/token`, `/revoke`.
      `api-publica/src/oauth.mjs` (19-dic, Opus 5.5) sobre `api.oauth_*`; `resource` tiene que ser `<RINGWORLD_PUBLIC_URL>/mcp`
      (RFC 8707) y un error con cliente o dirección que no casan nunca redirige. Sin CIMD y sin `iss` todavía (design §2.2).
- [x] 4.2 `/mcp` (Streamable HTTP) con las siete herramientas; `get_price` sin base.
      `src/mcp.mjs` y `src/herramientas.mjs` (19-dic, Opus 5.5): revisiones 2026-07-28 y 2025-11-25, comprobadas en la fuente
      (design §2.2); sin estado, sin SSE, JSON-RPC a mano (sin dependencias nuevas). Audiencias: en `/mcp` solo `rwat_`; en `/v1`
      se rechazan `rwat_`, `rwrt_` y `rwc_`. Dos choques con la letra de la spec, para el PO (design §6).
- [x] 4.3 Pruebas de `api-publica/test` y ampliación de `npm run puerta` con un cliente MCP de prueba.
      `test/mcp.test.mjs`, `test/oauth.test.mjs` y lo de nginx en `test/despliegue.test.mjs` (84 pruebas en verde, 19-dic);
      `puerta/mcp.mjs`: el recorrido entero con las dos revisiones, en verde contra un Postgres desechable. Mutación: 12 defectos
      metidos a mano, 11 cazados; el que sobrevive es equivalente (quitar el aviso de `Mcp-Name` ausente sigue dando 400 -32020).
- [x] 4.4 Nginx y despliegue en el VPS (`despliegue/vps/`); lo ejecuta el PO por SSH.
      **Preparado (19-dic):** `nginx-mcp.conf`, zonas en `nginx-limites.conf`, `activar-mcp.sh` (con vuelta atrás si `nginx -t`
      falla), `mcp.env.ejemplo`, la unidad con `EnvironmentFile=-/etc/ringworld/mcp.env` y la sección «MCP remoto» de
      `comprobar.sh` y del README. **Ejecutado por el PO el 20-dic-2026** (`publicar-version.sh`, `activar-mcp.sh`, `comprobar.sh`): el
      servidor dijo «MCP remoto en https://api.ringworld.es/mcp» y `comprobar.sh` salió con todo en verde, incluidos los 13 controles
      de «MCP remoto» y «solo 22, 80 y 443». Se creó el usuario `rwadmin` con `sudo` (contraseña); **`root` sigue abierto por contraseña**.

## 5. Web
- [x] 5.1 HTML de la pantalla de consentimiento y del bloque «Agentes conectados», aprobados por el PO antes de escribirlas.
      `openspec/v1/diseno/CONECT-01 · IA v1.0.html` (consentimiento) e `INTEG-IA · IA conectadas v1.0.html` (tarjeta en «Integraciones»), con las
      diez decisiones de `PROPUESTA-4B3-PANTALLAS.md`. **Aprobadas por el PO el 19-dic-2026** («Aprobadas, construye»).
- [x] 5.1b HTML del aviso de caducidad de agentes y de credenciales de ERP (7 días y urgente a 1 día) en el cascarón, aprobado por el PO.
      `openspec/v1/diseno/AVISO-CAD · Caducidad v1.0.html` (decisiones 1 y 2 de la propuesta). **Aprobada por el PO el 19-dic-2026.**
- [x] 5.2 `/conectar-ia` y el bloque en «Integraciones»; foco atrapado en el diálogo, tokens del sistema de diseño.
      **Probado en real el 20-dic-2026** con el Claude del PO en claude.ai contra `ringworld.vercel.app` y producción: la conexión se
      aprobó por la pantalla, la tarjeta «IA conectadas» mostró «Claude · sin verificar · Actúa por ti · vale hasta el 20 mar 2027», y
      «Desconectar» cortó el acceso al instante (a la pregunta siguiente, Claude dijo que su conexión había sido rechazada).
      **Construido (19-dic-2026, Opus 5.5), sin migraciones:** `app/src/screens/integrations/ConnectAI.tsx` (CONECT-01, los siete estados),
      `ConnectedAgents.tsx` (INTEG-IA, entre «Credenciales» y «Avisos a tu sistema»; «Mis IA conectadas» para quien no es ADMIN),
      `ExpiryNotice.tsx` (AVISO-CAD, banda del cascarón por `AppShell.notice`), los diálogos comunes en `IntegrationDialogs.tsx` («Renovar
      secreto» es el mismo en «Integraciones» y en el aviso) y `app/src/lib/ai-agents.ts`. La dirección del conector es la constante
      `MCP_CONNECTOR_URL`. Sin sesión, `/conectar-ia` pinta el inicio de sesión de siempre y la dirección se queda: al entrar sale el
      consentimiento. `app/vercel.json` reescribe `/conectar-ia` a `index.html` (Vercel no lo hace solo en una SPA de Vite); que no se
      pueda embeber ya lo cubre la CSP de siempre (`frame-ancestors 'none'` en todas las rutas). Vitest: `ConnectAI.test.tsx`, `ConnectedAgents.test.tsx`,
      `ExpiryNotice.test.tsx`, `AppConnectAI.test.tsx`, `lib/ai-agents.test.ts`.
      **Aprobar con la web abierta desde hace más de 10 minutos (20-dic, con la 0118, 3.4c):** la pantalla comprueba la contraseña con
      `withPassword` y, con ese cliente recién autenticado, llama a `oauth_consent_rebind` y después a `oauth_consent_approve`; ya no prueba
      primero con la sesión de la pantalla ni reintenta. Si el rebind falla, se dice (`role="alert"`) y no se aprueba ni se navega. En el
      registro de «Integraciones», `agent.consent_rebound` se lee «Confirmó con su contraseña la conexión de una IA». Vitest:
      `ConnectAI.test.tsx`, `lib/ai-agents.test.ts`, `ConnectedAgents.test.tsx`; mutación de `approveConsent`: 5 defectos, 5 cazados.
      **Falta:** (b) un e2e de Playwright de «Integraciones» y del consentimiento (no existe; crear una petición OAuth exige una base
      remota; la verificación visual la hizo el PO con la conexión real). (c) `iss` en la vuelta (RFC 9207, design §2.2): la web no lo pone
      todavía; va junto con anunciarlo en el servidor. (d) `agent.connected` sale en crudo en el registro de «Integraciones».

## 6. Puerta
- [x] 6.1 El PO conecta su Claude, pregunta por 500 unidades del 6205 y pide un precio. **Superada el 20-dic-2026** (PO, claude.ai):
      «¿Quién tiene 500 unidades del 6205?» trajo 15 líneas reales con empresa, país, referencia, marca, cantidad y plazo, desde
      `search_inventory`; «¿A qué precio vende JULSA el 6205-C4 FAG?» no dio cifra: dijo que el precio va cifrado y que se ve en la web.
      **Revisión que habló Claude: 2026-07-28** (`journalctl -u ringworld-api`: «mcp: tools/list con la revisión 2026-07-28», sin
      `initialize`). Resuelve la duda del PO del 18-dic sobre el documento de julio. Sin probar: la 2025-11-25 con un cliente real.

## 7. Pendiente
- [ ] 7.1 Fable 5.2 sobre `0116`, el servidor de autorización y el MCP, junto con la API (créditos, `ESTADO-V1` §5).
