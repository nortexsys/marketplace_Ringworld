# Día 26 · 18 a 20 de diciembre de 2026 · El MCP remoto, de la base a un Claude de verdad

Continuación de `rw-dia-18.md`. Esta jornada fue la 4B.3: de «una API con credenciales» a «tu Claude pregunta por tu inventario». La puerta 6.1 se pasó
el 20-dic con el Claude del PO contra su servidor, su web y producción.

## Qué se decidió

Todas en `DECISIONES-V1.md`, con la pregunta y la respuesta del PO:

- **Autorización: «AGENTE con OAuth ya»** (servidor de autorización propio, el consentimiento de la persona en la web) y **catálogo de solo lectura más
  consulta sin comentario** (siete herramientas; `get_price` no devuelve datos). 18-dic.
- **Caducidades: testigo de 1 hora, concesión de 90 días fija, aviso dentro de la web a 7 días y a 1 día**, también para las credenciales de ERP. 18-dic.
- **Claude Desktop se admite** por el bucle local `127.0.0.1:53280`. 18-dic.
- **Las maquetas de las tres pantallas, aprobadas tal cual** con sus diez propuestas. 19-dic.
- **Opción B para el hueco del consentimiento:** `oauth_consent_rebind` (0118), sin relajar `approve`. 20-dic.

## Qué se construyó

- **`0116`** (agentes y servidor de autorización, 18-dic), **`0117`** (borrar a la persona de un agente y que vea lo que hizo su agente, 19-dic) y
  **`0118`** (`oauth_consent_rebind`, 20-dic). Opus 5.5 `xhigh` las escribió; los bancos `38`, `39` y `40`; mutaciones manuales: 5, 6 y 20 defectos, todos
  cazados. Las apliqué con el MCP a e2e y luego a producción, de una en una, y comprobé la huella `md5(prosrc)` de las funciones contra el fichero.
- **Servidor MCP y OAuth en `api-publica/`** (`c289da0`): `/mcp` en las dos revisiones del protocolo, `/register`, `/authorize`, `/token`, `/revoke`,
  metadatos, siete herramientas, nginx y `activar-mcp.sh`. 84 pruebas y la puerta en verde contra un Postgres desechable.
- **Tres pantallas** (`6c65e29`, sobre las maquetas `b37d3ba`): `/conectar-ia`, la tarjeta «IA conectadas» en «Integraciones» y el aviso de caducidad del
  cascarón. 46 pruebas nuevas; en 0118, `approveConsent` pasó a `withPassword` → `rebind` → `approve`.

## Lo que se probó en real (20-dic, PO)

- `publicar-version.sh`, `activar-mcp.sh` y `comprobar.sh` en el VPS: todo en verde, 13 controles de MCP, solo puertos 22, 80 y 443.
- En claude.ai: conector personalizado `https://api.ringworld.es/mcp`, registro dinámico (DCR), consentimiento en la web, «Conectar». La pantalla de
  «IA conectada» salió unos cinco segundos y devolvió a Claude.
- **Puerta 6.1:** «¿Quién tiene 500 unidades del 6205?» trajo 15 líneas reales de inventario; pedir un precio no dio cifra («va cifrado»).
- **Revisión del protocolo: 2026-07-28** (el registro del servidor, `tools/list`, sin `initialize`). El documento de julio era el vigente para Claude.
- **Desconectar corta al instante:** la pregunta siguiente de Claude dijo que su conexión había sido rechazada.

## Lo que falló por el camino

- **El disco `C:` llegó al 100 %** y el banco SQL murió con un Postgres caído y un contenedor muerto. El PO liberó espacio; repetí el banco con 36 a 39 en
  verde. No se borró nada por mi cuenta.
- **El hueco de la `0116`:** aprobar exigía contraseña reciente y la misma sesión que abrió la pantalla; la comprobación de la contraseña abre otra sesión.
  Con la web abierta de antes no había forma de conectar. Lo encontró Opus al construir las pantallas; se arregló con la `0118` antes de subir la web.
- **Transcribí mal `guard_principal` en e2e** al aplicar la `0117` (me faltó una línea de comentario): la huella no coincidió. Lo vi al comparar, lo rehíce
  y desde entonces aplico el fichero completo, comentarios incluidos.
- **El Playwright de la CI falló a ratos** (`thread-tabs`); repetir lo dejó en verde. Es `F-313`.
- **Dos veces se cortó el subagente de `git-ops` por la red** tras hacer el commit y el push; comprobé en git y lancé otro solo para esperar la CI.
- **Mis instrucciones al PO eran demasiado largas** y el PO se perdió (tecleó un comando en la ventana equivocada, un `sudo` de Windows). Pasé a un paso por mensaje.
  El VPS solo tenía `root` con contraseña; se creó `rwadmin`. Su clave SSH no se aceptó la primera vez (pedía contraseña) y más tarde sí; no se investigó
  la causa.

## El VPS, endurecido (20-dic, por la tarde)

Con el PO, paso a paso: se comprobó que `rwadmin` entra con la clave y tiene `sudo`, `endurecer.sh ssh --ya-he-entrado-con-clave` cerró `root` y las
contraseñas por SSH (el PO comprobó desde otra ventana que sigue entrando y que `root` da «permiso denegado»), `endurecer.sh parches` instaló
`unattended-upgrades` y `fail2ban`, se reinició el servidor, `comprobar.sh` salió en verde y `endurecer.sh vigilancia` dejó la comprobación cada 5
minutos, sin aviso externo todavía (el PO prefirió dejarlo para otro día).

## Lo que queda abierto

Está en `ESTADO-V1.md` §5 y §6. Lo que más pesa: la revisión de Fable 5.2 (sin créditos), cerrar `root` en el VPS, `F-314` (reparto de la clave de la
respuesta de un agente) y las decisiones del PO sobre dos choques de la spec con el protocolo.
