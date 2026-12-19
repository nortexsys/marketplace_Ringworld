# Diseño: add-remote-mcp

Redactado el 18-dic-2026 (Claude Code, Sonnet 5.5; changes y escenarios, `CLAUDE.md` §3). **Cita, no parafrasea**: lo que viene de
ADR-006 lleva su puntero. La migración y el OAuth los escribe Opus 5.5; este documento es su encargo.

## 1 · Piezas

```
IA del usuario ──HTTPS──► nginx ──► servidor Node (api-publica)
                                     ├─ /mcp, /.well-known/*, /register, /authorize, /token, /revoke
                                     └─ api.* (rol ringworld_api: solo ejecuta funciones, sin tablas)
IA ─► /authorize ─► redirige a la web (/conectar-ia) ─► la persona aprueba ─► app.* (sesión authenticated)
                                                          └─► código de un solo uso ─► redirect_uri de la IA
IA ─► /token (código + PKCE) ─► testigo de acceso (corto) y de refresco (rotatorio)
```

La base decide quién es, qué puede y cuánto (ADR-006 D-3); el servidor solo traduce HTTP y JSON-RPC.

## 2 · Autorización

- Se sigue la revisión **2026-07-28**: 401 con `WWW-Authenticate: Bearer resource_metadata="…"`, metadatos de recurso protegido
  (RFC 9728) con `authorization_servers`, metadatos del servidor (RFC 8414), PKCE S256 obligatorio y testigos ligados al recurso
  (`resource`, RFC 8707). Sin PKCE o con `plain`, rechazo.
- **Registro de clientes**: dinámico (RFC 7591), sin secreto, y solo con `redirect_uris` de la lista permitida (§2.2). Un cliente
  registrado no da ningún acceso: solo puede pedir consentimiento.

### 2.2 · Lo que Claude exige y usa (comprobado el 18-dic-2026)

Leído de `claude.com/docs/connectors/building/authentication` y `…/claude-desktop/mcp-sign-in` (la tercera fuente, un artículo del centro
de ayuda, devolvió 404 y no se leyó). **Es lo que dicen esas páginas, no una prueba contra un cliente real**: lo prueba la puerta (§5).

- **Redirecciones.** claude.ai web, móvil y Desktop hospedado: `https://claude.ai/api/mcp/auth_callback`. Una búsqueda avisa de que podría
  pasar a `claude.com`: se permiten las dos. **Claude Code**: bucle local RFC 8252 en puerto efímero (`http://localhost:<puerto>/callback`
  y `http://127.0.0.1:<puerto>/callback`), así que para esas dos formas **se ignora el puerto** y solo ahí. Claude Desktop con servidores
  gestionados usa `http://127.0.0.1:53280/callback`; la página no aclara si aplica a conectores como el nuestro, pero **el PO admite
  Claude Desktop (18-dic-2026)**. **Nota (0116, 18-dic):** esa dirección no tiene regla propia: entra por la del bucle local (cualquier
  puerto, y al casar la petición con el registro se ignora el puerto), así que la base no distingue Claude Desktop de Claude Code ni de
  cualquier otro cliente en bucle local. Sin cambio de código: el puerto no autentica nada; lo que defiende es PKCE, el consentimiento
  con contraseña reciente y que la redirección se quede en la máquina de quien aprueba.
- **Registro.** Soportan DCR (RFC 7591) y CIMD «por defecto»; usan CIMD solo si los metadatos del servidor anuncian
  `client_id_metadata_document_supported: true` y `none` en `token_endpoint_auth_methods_supported`. **Se implementa DCR; CIMD queda
  fuera** (no anunciarlo hace que Claude caiga a DCR).
- **Metadatos del servidor.** `code_challenge_methods_supported: ["S256"]` y RFC 8414. `/register` en `application/json`; `/token` acepta
  `application/x-www-form-urlencoded`. El `resource` de los metadatos del recurso **coincide exactamente** con la URL del servidor MCP, y
  el `resource` que envía el cliente es esa URL o un camino padre del mismo origen.
- **Scopes.** Claude pide el `scope` del 401 y, si no hay, `scopes_supported`; añade `offline_access` si el servidor lo lista. Se
  listan `mcp:read` y `offline_access`; sin `offline_access` no habría refresco y el acceso de 1 hora obligaría a reconectar cada hora.
- **Refresco.** Rotatorio para clientes públicos, con el testigo nuevo en la misma respuesta. Claude refresca al recibir un 401 y hasta
  5 minutos antes de caducar. **Hace falta un periodo de gracia** tras rotar (si la respuesta se pierde, el cliente repite el refresco
  antiguo); **la base da 60 s** (`0116`, `api.oauth_token`): dentro de la gracia, repetir **no** revoca y devuelve el mismo par; fuera
  de ella, sí (spec `oauth-token-safety#3`). Un refresco inválido da `invalid_grant` (RFC 6749).
- **Límite de ritmo de `/register` y `/authorize`: en nginx** (`api-publica/despliegue/vps/`, tarea 4.4), no en la base. Las filas de
  DCR (`oauth_clients`) y las peticiones (`oauth_requests`) **no tienen tope en la base**: solo se limpian al paso, en cada registro
  (clientes de más de un día sin concesión y peticiones caducadas hace más de un día, de 100 en 100). Sin el límite de nginx, un
  registro en bucle llena esas dos tablas.
- **Plazos.** Descubrimiento, registro y token, 10 s; refresco, 30 s.
- **Versión del protocolo.** Esas páginas enlazan la revisión **2025-11-25**, y el ADR-003 y la spec consultada dicen **2026-07-28**. No
  se sabe cuál habla hoy Claude: **el servidor negocia las dos** (con `initialize` y sesión para la anterior, sin estado para la
  nueva). **Coste pequeño porque el servidor no guarda sesión:** un cliente de la revisión antigua hace `initialize` y sigue sin
  `Mcp-Session-Id` (la sesión es opcional en esa revisión), y un cliente de la nueva manda `MCP-Protocol-Version` y `Mcp-Method` en cada
  petición. Las dos acaban en el mismo `tools/list` y `tools/call`. **2026-07-28 es la revisión más reciente por fecha**; que Claude
  documente la de 2025-11-25 no dice que no hable la nueva, y no hay prueba de que el documento de julio esté desfasado. Cuál habla
  hoy se ve en la puerta, con el cliente real, y se anota.
- **Consentimiento** en la web, con sesión de persona. Muestra empresa, nombre del cliente tal como lo registró (marcado como dato
  ajeno), qué podrá hacer y qué no (**no lee precios, no escribe, no acepta**) y su caducidad. Pide contraseña escrita en los últimos 10
  minutos (`app.password_recent`) y avisa a la empresa (ADR-006 D-5). Se aprueba con un `state` de la propia pantalla enlazado a la
  sesión: sin eso, un enlace ajeno aprobaría un agente de otro.
- **El agente nace con `acts_for_member_id` = quien aprueba** y de una sola empresa. Es un `technical_principals` `kind = 'AGENTE'`
  (`0111`): `secret_hash` y `expires_at` obligatorios. Su mandato lo fija la base: `actions = {search, read, inquiry.create}`, sin
  poder ampliarlo desde fuera.
- **Testigos**: acceso de 1 hora, refresco de 90 días (ADR-006 D-2; **valores aprobados por el PO el 18-dic-2026**), rotatorio.
  Un refresco usado dos veces revoca toda la concesión. Se guarda solo el SHA-256. El de acceso no sirve para refrescar ni al revés.
- **La caducidad es de la concesión, no del testigo.** `technical_principals.expires_at` se fija al aprobar (ahora + 90 días) y **ni
  el uso ni la rotación del refresco la alargan**: los testigos nuevos nunca pasan de ella. Solo la mueve una persona, al renovar
  (§2.1). Sin esto, una IA usada a diario no caducaría nunca y el aviso no tendría fecha que anunciar.

### 2.1 · Aviso de caducidad y renovación (PO, 18-dic-2026)

El PO pidió que la aplicación avise **con una antelación de al menos 7 días y 1 día**.

- **Se calcula al leer, no se programa.** Una función web (`public.integration_expiring_principals()`, en el estilo de
  `integration_notices`, `0115`) devuelve los agentes de la empresa con `expires_at` a 7 días o menos, y los días que quedan. No hay
  `pg_cron` ni tabla de avisos enviados: un trabajo que se pare en silencio dejaría a la persona sin aviso (`F-136`), y una fecha no
  se para. Cubre los dos umbrales por construcción: el aviso existe desde el día 7 y sube de nivel a los 1 día o menos.
- **Qué cubre (PO, 18-dic-2026: «Sí, inclúyelas»):** los AGENTE y también las **CREDENCIAL de ERP** (un año, ADR-006 D-2), con el mismo
  cálculo sobre `technical_principals.expires_at`. La función devuelve la clase para que la pantalla elija qué renovar.
- **A quién:** a los ADMIN de la empresa y, si es un agente, a la persona por la que actúa (`acts_for_member_id`). A nadie más.
- **Dónde:** un aviso en el cascarón de la aplicación, visible en cualquier pantalla al abrir la web (no solo en «Integraciones», que
  solo visita un ADMIN), y el detalle en «Agentes conectados». A 1 día o menos pasa a urgente y va por encima de los demás avisos de
  integraciones. Lleva el nombre de la IA (dato del cliente, marcado como ajeno) y los días que quedan.
- **Renovar una credencial de ERP** es lo que ya hace `integration_rotate_credential` (`0115`): secreto nuevo y un año más. El aviso solo
  abre ese diálogo («Renovar secreto»). Los antiguos secretos dejan de valer al rotar, así que el aviso advierte de que el sistema del ERP
  tendrá que usar el nuevo.
- **Renovar un agente** es una función web como la de aprobar: contraseña escrita en los últimos 10 minutos (ampliar la vida de un acceso es
  ampliar un permiso, ADR-006 D-5), caducidad = ahora + 90 días, mismo mandato y misma persona, y una fila en la auditoría. No hace
  falta volver a emparejar la IA: su refresco sigue valiendo hasta la nueva fecha.
- **Caducado** es un 401 como el de un revocado (I-P4); se vuelve a conectar con un consentimiento nuevo.
- **Correo: no hay proveedor** (`ESTADO-V1` §5, antes de la 4B.5). Hoy el aviso es solo dentro de la web, la misma regla que los
  avisos de círculo y los de permisos (`F-223`, decisión del 17-dic). **Límite que se declara:** quien no abra la web en esos 7 días
  no lo ve. Cuando haya correo, la misma función alimenta el envío de los dos umbrales.
- **Código de autorización**: un solo uso, 60 s, ligado a cliente, `redirect_uri` exacto, PKCE y persona.

## 3 · Lo que ve un agente (I-P11)

`api.call` hoy filtra por empresa. Para un AGENTE añade el ámbito del miembro (ADR-002 D-8): un EDITOR restringido no lee por la IA
las conversaciones de sus compañeros. Si se da de baja a la persona (`members` en cascada) o a la empresa, **todas sus
concesiones caen**. La consulta que lanza el agente queda en el hilo como suya (`sender_principal_id`) y la leen su persona y los
ADMIN (ADR-006 D-6).

**0117 (18-dic-2026), dos huecos de la 0116:**

- **La persona ve lo que hizo su agente.** Con el ámbito por persona encendido, un EDITOR no veía la consulta de su agente (no lleva
  contenido ni claves). Ahora ve esa **fila** (metadatos en claro) y su **hilo**: en la web, por las políticas `thread_items_select_participant`
  y `threads_select_participant` (también Realtime, que las reutiliza, `0011`), y por la API de su agente (`app.member_sees_item_for`).
  Condición única: el firmante es un AGENTE con `acts_for_member_id` = quien lee (también los ya revocados). Nadie más ve nada nuevo; el
  ADMIN ya lo veía todo. «Mis agentes» se calcula una vez por consulta (`app.my_agent_ids()`, InitPlan) con índice.
- **Borrar a la persona** (de Auth; `members` en cascada) ya no choca con la consulta de su agente: el agente **no se borra**, queda
  como lápida (`acts_for_member_id` a nulo, REVOCADO), sin concesión ni testigos de OAuth, con `agent.revoked` / `person_deleted` en la
  auditoría. Se descartó `on delete set null` en `thread_items.sender_principal_id`: borrar el principal arrastra su auditoría
  (`integration_audit.principal_id` en cascada, y la auditoría es solo de añadir, D-9) y dejaría la consulta sin firmante (D-1). Quien
  escribió con su mano sigue sin poder borrarse (`sender_member_id`, `restrict`), como antes.
- **Límite que queda (contenido cifrado):** la 0117 solo abre filas y metadatos. Lo que conteste la otra empresa se lee con clave, y el
  reparto no se toca (ADR-002 §10 Q-1). Ver §6: en un hilo que abrió un agente, el reparto actual da la clave de la respuesta a **todos**
  los miembros activos de la empresa del agente.

## 4 · Catálogo

| Herramienta | Operación de `api.call` | Notas |
|---|---|---|
| `search_inventory` | `search` | Referencia de 3 caracteres como mínimo, tope de 50 y cupo diario del mandato (B-20) |
| `list_inquiries`, `list_offers` | `inquiries.list`, `offers.list` | Solo metadatos; el estado, nunca precio ni texto |
| `list_orders`, `get_order` | `orders.list`, `orders.get` | Solo metadatos y números de pedido |
| `create_inquiry` | `inquiries.create` | Sin comentario (ADR-006 D-10, Q-1). `Idempotency-Key` la pone el servidor desde el `id` de la petición MCP |
| `get_price` | ninguna | No consulta la base. Devuelve un error de política: el precio solo se ve en la web o con el puente |

Cada resultado marca como dato lo que escribió otra empresa (referencia, marca, nombre) y lo recorta (ADR-006 D-11.2). **Ninguna
herramienta devuelve texto libre ajeno**: ni notas de oferta ni comentario de consulta; dice que existen (I-P14).

`get_price` existe aposta: sin ella, la IA improvisaría o diría «no tengo esa herramienta». Con ella, contesta con una frase fija y
auditable (Riesgo #1, `CLAUDE.md` §7).

## 5 · Qué se prueba

- Banco SQL `38_*`: código de un solo uso, PKCE, `redirect_uri` exacto, refresco rotatorio y reuso, caducidad, revocación, baja de la
  persona, ámbito del miembro (I-P11), cupos, y aceptar una oferta con un AGENTE da 403 (I-P1).
- Banco SQL `39_*` (0117): matriz de quién ve qué consulta de agente y qué hilo (ADMIN, la persona, otra persona con agente, un
  compañero sin agente, las otras dos empresas y una ajena), la misma respuesta por `inquiries.list` del agente, el plan (InitPlan, no
  por fila), y borrar de Auth a la persona: la consulta y el hilo siguen, el agente queda lápida sin OAuth y su auditoría entera.
- Volcado de respuestas (I-P3 e I-P14): ningún campo de precio, divisa, transporte ni texto en ninguna respuesta de agente.
- `api-publica/test`: forma de los metadatos, 401 con `resource_metadata`, cabeceras `Mcp-Method` y `Mcp-Name`, rechazo de versión
  desconocida, y que `get_price` no toca la base.
- `npm run puerta`: de punta a punta contra un Postgres desechable, con un cliente MCP de prueba.
- Banco, caducidad: con `expires_at` a 8, 7, 1 y 0 días la función devuelve lo que toca y a quien toca (la persona y los ADMIN, nadie
  más); renovar mueve la fecha a 90 días y exige contraseña reciente; un testigo nunca pasa de la fecha de la concesión aunque el
  refresco se use cada día.
- Puerta del PO: su Claude contesta «quién tiene 500 unidades del 6205» y, al pedirle un precio, dice que no puede verlo.

## 6 · Decisiones abiertas

- ~~**Lista de `redirect_uris`**: sin verificar~~ **Verificada en la documentación de Claude el 18-dic (§2.2)**; **Claude Desktop admitido por el PO el 18-dic** (`http://127.0.0.1:53280/callback`).
- ~~**Caducidades**: 1 h y 90 días son del ADR (propuesta, no cerradas por el PO).~~ **Aprobadas por el PO el 18-dic-2026**, con la
  exigencia de avisar a 7 días y a 1 día (§2.1).
- ~~**Credenciales de ERP**: ¿entran en el aviso?~~ **Sí, el PO lo decidió el 18-dic-2026** (§2.1).
- **Dónde vive la pantalla**: la web de Vercel, igual que «Integraciones». El servidor de autorización del VPS solo redirige a ella.
- **Reparto de la clave en un hilo que abrió un agente (hallazgo de la 0117, sin resolver; ADR-002 §10 Q-1).** `public.thread_public_keys`
  (`0086`, comprobado en el catálogo de e2e el 18-dic) da la clave a los miembros de la otra empresa que ya participan en el hilo y, si
  no participa ninguno (`not exists participa_otra`), **a todos sus miembros activos**. Una consulta de agente no tiene `sender_member_id`
  ni claves, así que cuando la otra empresa contesta, la clave de la respuesta llega a todos los EDITOR de la empresa del agente, no solo
  a su persona y a los ADMIN: con el ámbito encendido, esos compañeros ven el hilo y la oferta (tienen clave) aunque no vean la consulta.
  Lo que debería pasar —la persona del agente como participante— es reparto de claves y no lo decide la 0117.
- **Lápidas de agente en «Agentes conectados»**: `integration_agents()` las lista al ADMIN con `person` nulo (la persona se borró). La
  pantalla (5.2) tiene que pintarlo («persona eliminada»), no esconderlo.
