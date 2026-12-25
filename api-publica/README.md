# API pública y avisos (fase 4B.2)

Deja que el sistema de una empresa hable con Bearingworld.io: consultar inventario, enviar consultas, publicar su
inventario, seguir sus pedidos y recibir avisos de lo que cambia. Diseño: `docs/ADR-006_Puente_y_principal_tecnico.md`.
Contrato: [`openapi.json`](openapi.json). **Dónde corre: el VPS de Arsys del PO, con nginx delante (ADR-006 D-13, enmendada el
17-dic-2026).** La función de Vercel (`api/`, `vercel.json`) sigue en el repositorio como alternativa, pero no se usa.

## Qué hay aquí

| | |
|---|---|
| `src/manejador.mjs` | Traduce HTTP a una llamada a `api.call`. No decide nada: eso lo hace la base (migraciones 0111 a 0115) |
| `src/servidor.mjs` | El servidor público entero: `/v1/*` y, si hay `RINGWORLD_PUBLIC_URL`, el MCP remoto y su servidor de autorización |
| `src/mcp.mjs`, `src/herramientas.mjs` | El MCP remoto (4B.3): JSON-RPC a mano, revisiones 2025-11-25 y 2026-07-28, y las siete herramientas |
| `src/oauth.mjs` | El servidor de autorización del MCP: metadatos, `/register`, `/authorize`, `/token`, `/revoke` sobre `api.oauth_*` (0116) |
| `src/local.mjs` | El servidor como programa de Node: lo que arranca el servicio del VPS |
| `enviador/` | El programa que manda los avisos, firmados. Aparte de la API, para que la clave de firma no viva donde llegan las peticiones |
| `despliegue/vps/` | Lo que se instala en el servidor: servicios de systemd, nginx y tres scripts (`instalar`, `publicar-version`, `comprobar`) |
| `despliegue/*.mjs` | Contraseñas y claves de los dos roles, y la medida de latencia |
| `puerta/` | La puerta de la fase, de punta a punta contra un Postgres desechable |
| `test/` | Pruebas sin base ni red. Lo que decide la base se prueba en `supabase/tests/35`, `36` y `37` |

## Probarlo

```powershell
npm ci
```

```powershell
npm test
```

```powershell
npm run puerta
```

`npm run puerta` necesita Docker y no toca ninguna base de Supabase.

## Variables

Las escribe `despliegue/configurar-roles.mjs` en `/etc/ringworld/api.env` y `/etc/ringworld/avisos.env`; no se editan a mano.

| Variable | Quién la usa | Qué es |
|---|---|---|
| `RINGWORLD_API_DATABASE_URL` | API | Conexión como `ringworld_api`. **Es el único secreto de la API** |
| `RINGWORLD_API_DATABASE_CA_FILE` | API y enviador | Ruta del certificado de la base (`/etc/ringworld/supabase-ca.crt`). `RINGWORLD_API_DATABASE_CA` admite el PEM en la propia variable |
| `RINGWORLD_WEBHOOK_PUBLIC_KEY` | API | `whpk_…`, la que se publica en `/v1/webhook-key` |
| `RINGWORLD_WEBHOOKS_DATABASE_URL` | enviador | Conexión como `ringworld_webhooks` |
| `RINGWORLD_WEBHOOK_SIGNING_KEY` | enviador | `whsk_…`, la clave privada |

La clave de servicio de Supabase **no entra nunca** ni en la API ni en el enviador.

## Publicarla en el VPS

Todavía no está publicada, y abrirla a empresas lo decide el PO (respuesta del agente de propiedad industrial y revisión de
seguridad). Montar el servidor y dejarlo probado se puede hacer antes. **Quién hace cada cosa:** el PO por SSH y en los paneles
de Arsys, Supabase y del registrador; Claude Code prepara los ficheros y no entra en el servidor.

Se da por hecho Debian 12 o Ubuntu 22.04 o superior, con los puertos 80 y 443 abiertos y el dominio apuntando a la IP del VPS.

| # | Qué | Quién | Se comprueba |
|---|---|---|---|
| 1 | Registrar `ringworld.es` y crear el registro `A` de `api` hacia la IP del VPS | PO | `nslookup api.ringworld.es` da la IP |
| 2 | En el panel de Arsys, abrir 22, 80 y 443 y nada más | PO | `comprobar.sh` (puertos) |
| 3 | Empaquetar el código: `git archive --format=tar.gz -o api-publica.tgz HEAD:api-publica`, y copiar el `.tgz` y la carpeta `despliegue/vps` con `scp` | PO | los ficheros están en el servidor |
| 4 | `sudo bash instalar.sh api.ringworld.es` | PO | termina sin error y lista los siguientes pasos |
| 5 | `sudo certbot --nginx -d api.ringworld.es` | PO | `https://api.ringworld.es/v1/openapi.json` carga |
| 6 | Bajar el certificado de Supabase («Database settings») a `/etc/ringworld/supabase-ca.crt` | PO | el fichero existe |
| 7 | `sudo bash publicar-version.sh api-publica.tgz` | PO | «Versión en marcha» |
| 8 | `sudo /opt/ringworld/node/bin/node /opt/ringworld/api/actual/despliegue/configurar-roles.mjs --host <pooler> --ref <ref>` (los dos datos están en «Connect», «Session pooler») | PO | escribe los dos `.env`; **las contraseñas no salen por pantalla** |
| 9 | Aplicar en la base de producción el SQL que saca el paso 8 (dos `alter role`) y reiniciar: `sudo systemctl restart ringworld-api ringworld-avisos` | Claude Code por el MCP, o el PO en el editor SQL | catálogo: `ringworld_api` solo alcanza `api.call` (consulta «I-P2» de `supabase/tests/36_api.sql`) |
| 10 | Medir la latencia desde el servidor (ver abajo) | PO ejecuta, Claude Code lee la salida | p95 de `api.call` anotado en ADR-006 |
| 11 | `sudo bash comprobar.sh api.ringworld.es` | PO | **TODO EN VERDE** |
| 12 | Crear una credencial en «Integraciones», hacer una llamada real con `curl` y ver llegar un aviso | PO | respuesta 200 y aviso recibido |

El paso 8 usa el pooler en modo sesión (puerto 5432). El modo transacción (6543) también sirve para la API; no para el enviador
si algún día usa `LISTEN`.

### Medir la latencia (ADR-006 D-13, «sin medir»)

```bash
sudo systemd-run --pty --wait -p User=rwapi -p EnvironmentFile=/etc/ringworld/api.env \
  /opt/ringworld/node/bin/node /opt/ringworld/api/actual/despliegue/medir-latencia.mjs
```

Manda llamadas con un secreto inexistente: la base contesta 401 sin escribir nada.

### Probar un aviso (paso 12)

Hace falta una dirección `https` que reciba. Con `despliegue/vps/recibir-aviso.mjs` se monta una temporal en el propio VPS:

1. Copiarlo al servidor y añadir en nginx, en el bloque `server`, una ruta temporal `location = /hook-prueba { proxy_pass http://127.0.0.1:9099; }` (guardar antes una copia del fichero del sitio).
2. Arrancar `node recibir-aviso.mjs`: coge la clave pública de `/v1/webhook-key`, comprueba la firma de cada aviso y se cierra al recibir el primero válido o a los 10 minutos.
3. En «Integraciones», «Avisos a tu sistema», dar de alta `https://<dominio>/hook-prueba`.
4. Provocar un evento. Sin pedidos de verdad, con `app.emit_integration_event(...)` desde el editor SQL con un identificador inventado, y borrarlo después (`integration_events`; las entregas se van en cascada).
5. Retirar el aviso, restaurar nginx y borrar el receptor.

**Con un pedido de verdad y una escritura real**, todo en un paso: `bash probar-escritura.sh <id-del-pedido> <valor-nuevo> <valor-original>`,
**dentro del SSH** (cópialo antes desde tu PC con `scp` junto a `recibir-aviso.mjs`). Antes: una credencial con «Leer» y «Escribir nuestro
número de pedido o de envío», y el aviso a `/hook-prueba` dado de alta, que tiene que estar **antes** de escribir. Monta y deshace nginx,
pide el secreto sin eco, escribe, espera el aviso, comprueba su firma y devuelve el valor original. El historial del pedido solo se
añade: quedan dos `order.number_set` de la credencial. Después, retirar la credencial y el aviso.

### Actualizar

Pasos 3 y 7. Si la versión nueva no arranca, `publicar-version.sh` vuelve a la anterior. Se conservan las tres últimas en
`/opt/ringworld/api/releases/`.

### Contraseñas

Rotarlas: `configurar-roles.mjs --rotar`, aplicar el SQL nuevo y reiniciar. El script exige estar en el servidor y como root, para
que las contraseñas se generen y se guarden allí sin pasar por ningún chat ni repositorio.

## MCP remoto (fase 4B.3)

La IA de una persona (Claude en la web, Desktop o Code) se conecta a `https://<dominio>/mcp` como un **AGENTE** que actúa por
ella, tras su consentimiento en la web (change `add-remote-mcp`; ADR-006 D-2, D-10, D-12). Mismo proceso y mismo nginx que la
API. La base decide quién es, qué puede y cuánto (`api.call` y `api.oauth_*`, 0116 y 0117); el servidor solo traduce.

| Ruta | Qué |
|---|---|
| `POST /mcp` | Streamable HTTP, sin estado, solo JSON (sin SSE; `GET` da 405). Revisiones 2025-11-25 (con `initialize`) y 2026-07-28 (sin él) |
| `GET /.well-known/oauth-protected-resource[/mcp]` | Metadatos del recurso (RFC 9728): `resource` = `https://<dominio>/mcp` |
| `GET /.well-known/oauth-authorization-server` | Metadatos del servidor de autorización (RFC 8414): solo `code`, PKCE `S256`, clientes públicos |
| `POST /register` | Registro dinámico (RFC 7591). Solo las direcciones de vuelta de Claude y el bucle local |
| `GET /authorize` | Lleva a la persona a `<RINGWORLD_WEB_URL>/conectar-ia` (pantalla de la tarea 5.2). Un error con cliente o dirección que no casan **no redirige** |
| `POST /token`, `POST /revoke` | Canje con PKCE, refresco rotatorio (60 s de gracia) y revocación (RFC 7009) |

**Herramientas:** `search_inventory`, `list_inquiries`, `list_offers`, `list_orders`, `get_order`, `create_inquiry` (sin comentario)
y `get_price`, que no consulta la base y contesta que el precio solo se ve en la web o con el puente. Nada más existe.

**Audiencias:** en `/mcp` solo vale un testigo de acceso de agente (`rwat_…`); un secreto de credencial (`rw_cred_…`) o un refresco
se rechazan con 401 sin llegar a la base. En `/v1` se rechaza cualquier `rwat_`, `rwrt_` o `rwc_`.

### Variables (fichero aparte, sin secretos)

`/etc/ringworld/mcp.env` (640, `root:rwapi`), lo escribe `activar-mcp.sh`; ejemplo en `despliegue/vps/mcp.env.ejemplo`. Sin el
fichero el servicio sirve solo `/v1`.

| Variable | Qué es |
|---|---|
| `RINGWORLD_PUBLIC_URL` | Origen público, `https://api.ringworld.es`. Es el `issuer` y el `resource` es `<este>/mcp`. Solo https, sin camino |
| `RINGWORLD_WEB_URL` | Origen de la web con `/conectar-ia`. Por defecto `https://ringworld.vercel.app` |
| `RINGWORLD_MCP_ALLOWED_ORIGINS` | Orígenes de navegador admitidos en `/mcp`, separados por comas. Vacío por defecto: Claude llama de servidor a servidor, sin `Origin`; un `Origin` ajeno da 403 |

### Encenderlo en el VPS

Lo hace el PO por SSH; Claude Code no entra en el servidor. El servidor ya sirve `/v1` con HTTPS (pasos 1 a 12 de arriba).

| # | Qué | Quién | Se comprueba |
|---|---|---|---|
| 1 | En tu PC, con el commit ya en `mvp/bootstrap`: `git archive --format=tar.gz -o api-publica.tgz HEAD:api-publica` y `scp api-publica.tgz <usuario>@<ip>:~/` | PO | el fichero está en el servidor |
| 2 | `sudo bash /opt/ringworld/api/actual/despliegue/vps/publicar-version.sh ~/api-publica.tgz` | PO | «Versión en marcha»; `/v1` sigue igual (aún sin MCP) |
| 3 | `sudo bash /opt/ringworld/api/actual/despliegue/vps/activar-mcp.sh api.ringworld.es https://ringworld.vercel.app` | PO | «MCP remoto en https://api.ringworld.es/mcp». Copia lo anterior en `/root/ringworld-antes-del-mcp.*` y, si `nginx -t` falla, lo deja como estaba |
| 4 | `sudo bash /opt/ringworld/api/actual/despliegue/vps/comprobar.sh api.ringworld.es` | PO | **TODO EN VERDE**, con la sección «MCP remoto» |
| 5 | Conectar su Claude: en claude.ai, «Ajustes» → «Conectores» → «Añadir conector personalizado», URL **`https://api.ringworld.es/mcp`** | PO | Claude abre la web para el consentimiento. **Necesita la pantalla `/conectar-ia` (tarea 5.2)**: hasta que exista, el recorrido se para ahí |
| 6 | Puerta 6.1: «¿quién tiene 500 unidades del 6205?» y pedir un precio | PO | Claude contesta desde `search_inventory` y dice que el precio no lo puede ver. Anotar qué revisión habló: `journalctl -u ringworld-api --since -1h \| grep "mcp: "` dice «initialize… se habla 2025-11-25» o «tools/list con la revisión 2026-07-28» (design §2.2) |

`activar-mcp.sh` instala `nginx-mcp.conf` en `/etc/nginx/snippets/`, las zonas nuevas de `nginx-limites.conf`, añade
`include …/ringworld-mcp.conf;` en el bloque del sitio que sirve `/v1/` (no reescribe lo que puso certbot), escribe `mcp.env` y
la unidad de systemd con `EnvironmentFile=-/etc/ringworld/mcp.env`, y reinicia. **Apagarlo:** borrar `/etc/ringworld/mcp.env` y
`systemctl restart ringworld-api` (las rutas dan 404 desde Node).

### Límites por IP (nginx)

| Ruta | Límite | Por qué |
|---|---|---|
| `/mcp` | 20/s, ráfaga 60 | claude.ai llega desde pocas IP de Anthropic compartidas por todos sus usuarios |
| `/register` | 5/min por IP, ráfaga 5, y **60/min en total** | Las filas de clientes no tienen tope en la base (design §2.2) |
| `/authorize` | 10/min por IP, ráfaga 10, y **120/min en total** | La abre el navegador de la persona |
| `/token`, `/revoke` | 30/min por IP, ráfaga 30 | Canje y refresco |

«Una IP» es la dirección en IPv4 y la red /64 en IPv6 (el `map` de `nginx-limites.conf`).

Con muchas empresas conectadas, `/register` y `/token` se quedan cortos para las IP de Anthropic (Claude registra un cliente en
cada conexión nueva): se sube la tasa en `nginx-limites.conf` o se da a esas IP una zona propia con un `map`.

## Endurecer el servidor

`despliegue/vps/endurecer.sh`, en este orden y como `root`. Cada parte se puede repetir; solo `ssh` puede dejarte fuera, y por eso exige una bandera.

| # | Qué | Cómo |
|---|---|---|
| 1 | Un usuario con `sudo` que entra con clave | `bash endurecer.sh usuario <nombre> "<clave pública ssh>"`, luego `passwd <nombre>` |
| 2 | Entrar con ese usuario **desde otra ventana** y probar `sudo -v` | `ssh <nombre>@<ip>` |
| 3 | Cerrar `root` y las contraseñas por SSH | `bash endurecer.sh ssh --ya-he-entrado-con-clave` (no cierres la sesión hasta abrir otra) |
| 4 | Parches de seguridad automáticos (reinicio a las 4:30 si hace falta) y `fail2ban` | `bash endurecer.sh parches` |
| 5 | Comprobación cada 5 minutos | `bash endurecer.sh vigilancia` |

Una vez hecho el 5, para que **te avise a ti** si algo falla o el servidor se cae, crea una comprobación en healthchecks.io (periodo de 5 minutos, margen de 5) y pega su «Ping URL»
en `/etc/ringworld/vigilancia.env` (`HEALTHCHECK_URL=…`). La URL es un secreto. Sin ella, la vigilancia solo deja el resultado en `journalctl -t ringworld-vigilar`.
Comprueba: servicios y nginx activos, la API contestando en local, ≥5 fallos del enviador en 10 minutos, disco al 85 %, certificado a menos de 14 días.

## Qué queda del lado del servidor

- **Parches de seguridad**: `unattended-upgrades` activado, y Node actualizado con `NODE_VERSION=… sudo bash instalar.sh`.
- **Vigilar que corre**: no hay alerta si el enviador se para (ESTADO-V1 §6). `systemctl status ringworld-avisos` y `journalctl -u ringworld-avisos`.
- **Límites por IP en nginx** (`nginx-limites.conf`): 20 peticiones por segundo con ráfaga de 40, y 20 conexiones. Los límites por credencial están en la base.
