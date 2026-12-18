# Change: add-remote-mcp

**Estado:** propuesto el 18-dic-2026 (Claude Code, Sonnet 5.5), sin archivar. Fase 4B.3 de `PLAN-LANZAMIENTO-RINGWORLD.md`. El PO
eligió el 18-dic **AGENTE con OAuth ya** y **catálogo de solo lectura más consulta sin comentario** (sesión del 18-dic).
`openspec/specs/` no se edita (`CLAUDE.md` §1.3): este change lleva el delta, en una capability nueva, `remote-mcp`.

## Por qué

La puerta de la 4B.3 es que la IA del usuario conteste «¿quién tiene 500 unidades del 6205?» y, al pedirle un precio, diga que no
puede verlo. ADR-006 D-2 dejó la autorización del MCP remoto para este bloque y D-12 fija el modelo: un **AGENTE** que actúa por una
persona, con un testigo opaco emitido tras su consentimiento en la web. Hoy `api.call` solo admite `CREDENCIAL` (`0113`, línea 487)
y no hay flujo de consentimiento, así que ninguna IA puede conectarse sin reutilizar una credencial de ERP.

## Qué cambia

- **Base (`0116`, la escribe Opus 5.5: autenticación y RLS, `CLAUDE.md` §3):**
  - Clientes OAuth, códigos de autorización de un solo uso (PKCE S256) y testigos de acceso y de refresco. En la base solo se guarda su
    SHA-256 (ADR-006 D-2).
  - `api.call` admite `kind = 'AGENTE'`, con el mandato que fija el servidor y no el usuario, y **filtra por el ámbito de su
    persona** (ADR-006 D-12, I-P11), no solo por la empresa.
  - Funciones `api.oauth_*` para el servidor de autorización (rol `ringworld_api`, sin tablas) y funciones web para aprobar, listar y
    revocar agentes. Aprobar pide contraseña escrita en los últimos 10 minutos y avisa a la empresa (ADR-006 D-5, `app.password_recent`).
- **Servidor (`api-publica/`)**: `/mcp` (Streamable HTTP, revisión 2026-07-28), metadatos de recurso protegido y de servidor de
  autorización, registro de clientes, `/authorize` (redirige a la web), `/token` y `/revoke`. Un solo proceso con la API, detrás del
  mismo nginx.
- **Web**: pantalla de consentimiento (`/conectar-ia`) y bloque «Agentes conectados» en «Integraciones», con revocación y renovación.
- **Aviso de caducidad (PO, 18-dic-2026)**: la caducidad de la concesión es fija (90 días desde la aprobación; el testigo de acceso,
  1 hora). La web avisa a la persona del agente y a los ADMIN **a 7 días y a 1 día como mínimo**, y lo mismo para las credenciales de ERP (un año; PO, 18-dic), calculado al leer, con botón
  «Renovar». Sin correo hasta que haya proveedor.
- **Catálogo de herramientas** (columna «AGENTE por MCP remoto» de ADR-006 D-10): `search_inventory`, `list_inquiries`,
  `list_offers`, `list_orders`, `get_order`, `create_inquiry` (sin comentario) y `get_price`, que **no devuelve datos**: contesta que el
  precio solo se ve en la web o con el puente.

## Qué no cambia

- Ningún AGENTE remoto sube stock, escribe números de pedido, marca entregado, contesta «sin stock», lee precios ni ofrece (D-10).
- Aceptar, rechazar, cancelar, votar y dar permisos siguen siendo de una persona; `offers.accept` sigue contestando 403 (D-4).
- Las credenciales de ERP y su API siguen igual. El servidor de autorización es propio: **no se usa el de Supabase** (ADR-006 D-2).
- El MCP local y el puente son de la 4B.4 y la 4B.5.

## Riesgos y lo que queda fuera

- Un MCP remoto con OAuth es **superficie nueva de ataque** (redirecciones, códigos, testigos). Por eso la 4B.3 no se abre a empresas
  hasta que Fable 5.2 lo revise, como ya pasa con la API (`ESTADO-V1` §5, 🔴).
- **Sin comprobar:** qué URIs de redirección y qué método de registro usan hoy claude.ai y Claude Desktop. Se verifica antes de fijar
  la lista (tarea 3.1) y el PO la cierra.
- La revisión del protocolo es la de 2026-07-28 (Context7, 18-dic). Si un cliente no la habla, se anota; no se baja de versión sin
  decidirlo.

## Impacto

- Specs: `remote-mcp` (capability nueva).
- Base: `supabase/migrations/0116_*.sql`; banco SQL nuevo (`38_*`); invariantes I-P3, I-P11, I-P14 y las de este change.
- Servidor: `api-publica/src/` y `api-publica/openapi.json` sin cambios (el MCP no es la API REST).
- Web: `app/src/` (consentimiento e «Integraciones»), con HTML aprobado por el PO antes (`CLAUDE.md` §1.3).
