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
- **Registro de clientes**: dinámico (RFC 7591), sin secreto, y solo con `redirect_uris` de la lista permitida (tarea 3.1). Un cliente
  registrado no da ningún acceso: solo puede pedir consentimiento.
- **Consentimiento** en la web, con sesión de persona. Muestra empresa, nombre del cliente tal como lo registró (marcado como dato
  ajeno), qué podrá hacer y qué no (**no lee precios, no escribe, no acepta**) y su caducidad. Pide contraseña escrita en los últimos 10
  minutos (`app.password_recent`) y avisa a la empresa (ADR-006 D-5). Se aprueba con un `state` de la propia pantalla enlazado a la
  sesión: sin eso, un enlace ajeno aprobaría un agente de otro.
- **El agente nace con `acts_for_member_id` = quien aprueba** y de una sola empresa. Es un `technical_principals` `kind = 'AGENTE'`
  (`0111`): `secret_hash` y `expires_at` obligatorios. Su mandato lo fija la base: `actions = {search, read, inquiry.create}`, sin
  poder ampliarlo desde fuera.
- **Testigos**: acceso de 1 hora, refresco de 90 días (ADR-006 D-2), rotatorio. Un refresco usado dos veces revoca toda la
  concesión. Se guarda solo el SHA-256. El de acceso no sirve para refrescar ni al revés.
- **Código de autorización**: un solo uso, 60 s, ligado a cliente, `redirect_uri` exacto, PKCE y persona.

## 3 · Lo que ve un agente (I-P11)

`api.call` hoy filtra por empresa. Para un AGENTE añade el ámbito del miembro (ADR-002 D-8): un EDITOR restringido no lee por la IA
las conversaciones de sus compañeros. Si se da de baja a la persona (`members` en cascada) o a la empresa, **todas sus
concesiones caen**. La consulta que lanza el agente queda en el hilo como suya (`sender_principal_id`) y la leen su persona y los
ADMIN (ADR-006 D-6).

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
- Volcado de respuestas (I-P3 e I-P14): ningún campo de precio, divisa, transporte ni texto en ninguna respuesta de agente.
- `api-publica/test`: forma de los metadatos, 401 con `resource_metadata`, cabeceras `Mcp-Method` y `Mcp-Name`, rechazo de versión
  desconocida, y que `get_price` no toca la base.
- `npm run puerta`: de punta a punta contra un Postgres desechable, con un cliente MCP de prueba.
- Puerta del PO: su Claude contesta «quién tiene 500 unidades del 6205» y, al pedirle un precio, dice que no puede verlo.

## 6 · Decisiones abiertas

- **Lista de `redirect_uris`**: sin verificar (propuesta, tarea 3.1).
- **Caducidades**: 1 h y 90 días son del ADR (propuesta, no cerradas por el PO).
- **Dónde vive la pantalla**: la web de Vercel, igual que «Integraciones». El servidor de autorización del VPS solo redirige a ella.
