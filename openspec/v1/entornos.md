# Tres entornos como código (entregable 1 de Fundación V1)

**6-sep-2026.** El plan V1 v2.3 pide "tres entornos como código" en singular, sin decir
qué significa exactamente para un *stack* Vercel+Supabase (ninguno de los dos es nativo
de Terraform/Pulumi; los dos se gestionan por API/dashboard). Esta es la interpretación
que se adoptó, igual de explícita que la del entregable 5 sobre "el índice de búsqueda":
si el PO esperaba literalmente un módulo de Terraform, es una decisión de alcance
distinta, no un error de este documento.

**"Como código" se concreta en dos cosas, no en una herramienta de IaC nueva:**
1. Los *jobs* de `.github/workflows/ci.yml` declaran su `environment:` de GitHub — quién
   despliega dónde deja de vivir solo en la cabeza de quien lo corre a mano.
2. Este documento, versionado, es la fuente de verdad de qué proyecto/rama sirve a cada
   entorno — citado desde `FUNDACION-V1.md`, no un sustituto de él.

## El mapa

| Entorno | Vercel | Supabase | Rama | Estado |
|---|---|---|---|---|
| Producción | Production (`ringworld.vercel.app`, proyecto `ringworld` del equipo `rin-world-io` de nortexsys, desde el 29-nov-2026, `DECISIONES-V1.md`; antes `rin-world-io.vercel.app`, `prj_ybo4kVtQJcL0ZbhrI3qhzIVe5GUP`, ya sin despliegues) | `troxminloxkjwihwfevs` (`MVP_RinWorld.io`, eu-west-1) | `mvp/bootstrap` | ✅ **8-sep-2026, `F-151` cerrado** — cuenta y proyecto nuevos (`bearingworld.vercel.app` y su cuenta quedan inaccesibles, sustituidos). Confirmado en CI real: `gh run` `34219861643`, *job* `deploy` verde, alias `https://rin-world-io.vercel.app` en `HTTP 200` |
| Ensayo/staging | Preview deployments — 🟡 **10-sep-2026, preparado, sin activar** (ver abajo) | `bearingworld-e2e` (`ogdhyzgjjbbikjbkhxmu`, eu-west-1) | PRs contra `mvp/bootstrap` | ✅ **Supabase real desde el 7-sep-2026** — `environment: staging` en el *job* `e2e`, secretos `SUPABASE_E2E_*`. Probado con la suite Playwright completa antes de conectarlo a CI: 53/53. **Vercel: las preview URLs dejaron de existir el 8-sep** al crear el proyecto nuevo sin Git conectado (evitar duplicar el *job* `deploy`, `F-151`) |
| Desarrollo | Local (`vite dev`, `.env`) | Comparte el proyecto de staging (`bearingworld-e2e`) vía `demo:reset:e2e-project`/`e2e:e2e-project` | Cualquiera, sin CI | 🟡 Existe de facto; "como código" es solo `app/.env.example`. ⚠ **21-sep, comprobado (`F-188`): `npm run dev` con el `app/.env` actual apunta a PRODUCCIÓN (`troxminloxkjwihwfevs`), no al staging; solo los scripts `*:e2e-project` apuntan al aislado** |

**Cómo se resolvió "ensayo":** el entregable 3 (aislamiento de demo/e2e) se decidió por
proyecto Supabase separado el 6-sep; `create_project` chocó primero con un límite real de
cuenta (2 proyectos Free activos, uno ajeno a este repo), resuelto por el PO borrando el
ajeno. Con el cupo libre, `bearingworld-e2e` se creó, se le aplicaron las 23 migraciones,
se sembraron cuentas+hilos, y se probó con la suite Playwright real (53/53) ANTES de
conectar CI — no se declaró "listo" con solo las filas insertadas. **No se creó un tercer
proyecto Supabase**: el mismo proyecto del entregable 3 sirve de staging, tal como este
documento proponía — la infraestructura se solapa con el diseño, el criterio que el
propio Plan V1 pide para este hito.

## Vercel Preview deployments (10-sep-2026, activado)

Al crear el proyecto Vercel nuevo el 8-sep sin Git conectado (`F-151`) se perdió el efecto
colateral de que cada PR generaba una URL de vista previa clicable — distinto del *job*
`e2e`, que prueba funcionalidad contra `bearingworld-e2e` pero no deja mirar la pantalla.

`app/vercel.json` lleva `ignoreCommand`, que le dice a Vercel que se salte el *build* en
`mvp/bootstrap` (nuestro *job* `deploy` de CI sigue siendo el único que toca producción,
gateado por los tests) y que SÍ construya para cualquier otra rama — preview automática en
PRs sin duplicar el despliegue de producción, el problema que causó desconectar el Git
integration la primera vez.

**10-sep-2026: el PO reconectó el repo** en Project Settings → Git del proyecto
`rin-world-io`. Primera comprobación en el dashboard: **todos** los pushes a `mvp/bootstrap`
desde la reconexión salían como *deployment* completo "Ready" (10-15s de build), no como
"Ignored" — el `ignoreCommand` no se estaba aplicando. Producción seguía sirviendo bien
(`HTTP 200` verificado), pero el riesgo de que uno de esos *builds* fantasma pisara el
*deploy* bueno era real y creciente con cada push.

**Causa:** `Root Directory` del proyecto estaba en `./` (raíz del repo), no en `app`. El
proyecto se creó con `vercel link` ejecutado dentro de `app/` (ver comentario en `ci.yml`),
lo que nunca fija ese ajuste — solo importa cuando el disparador es Git, no cuando despliega
la CLI. Con `Root Directory` en la raíz, el Git integration nunca llegaba a leer
`app/vercel.json` ni, por tanto, su `ignoreCommand`.

**Corregido por el PO:** `Root Directory` cambiado de `./` a `app` en Settings → General.
Efecto colateral: rompió el propio `deploy` job de CI (la CLI, que ya arranca en `app/` por
el `working-directory` del job, sumaba las dos rutas y buscaba `app/app` -- `gh run`
`34459783951`). Corregido forzando ese paso a la raíz del repo (`d932dcb`).

**Comprobado en el dashboard tras el fix de Root Directory:** los pushes a `mvp/bootstrap`
seguían sin generar ninguna fila nueva de origen GitHub en Deployments -- ni "Ready" ni
"Ignored"/"Canceled", solo las filas de siempre con *Source* = CLI (el `deploy` job de CI,
autor `alvaro-7494`, que no pasa por `ignoreCommand` porque no es un despliegue disparado por
Git). La única fila de *Source* = GitHub visible es una de `main` de cuando se reconectó el
repo -- nada de `mvp/bootstrap` llegó a intentar un build ni cancelarlo.

**Cambio de enfoque:** `ignoreCommand` solo cancela un build ya en marcha (sigue contando
para el cupo de *builds*) y, según la documentación oficial de Vercel, no hay garantía de que
se lea correctamente en todas las combinaciones de `Root Directory`. La propiedad pensada
exactamente para esto es `git.deploymentEnabled` (`vercel.json`, ver
`/docs/project-configuration/git-configuration`): un mapa rama→booleano que impide que el
push dispare *ningún* deployment en absoluto para esa rama, sin gastar cupo. `app/vercel.json`
pasa de `ignoreCommand` a:

```json
"git": { "deploymentEnabled": { "mvp/bootstrap": false } }
```

Cualquier otra rama (PRs incluidas) sigue con el valor por defecto (`true`), así que sí
generará su preview.

**Confirmado en vivo (10-sep-2026), las dos direcciones:**
1. El push del propio fix a `mvp/bootstrap` (`3ca7348`) no generó ninguna fila de *Source* =
   GitHub en Deployments -- el `deploy` job de CI (`gh run` `34462864195`) siguió verde y
   `rin-world-io.vercel.app` en `HTTP 200`, sin ningún build fantasma de por medio.
2. PR de prueba (#1, `test/vercel-preview-check`) contra `mvp/bootstrap`: sí generó una
   Preview deployment real (`rin-world-9ojsucf75-ring-world.vercel.app`, `HTTP 302` a
   `vercel.com/sso-api` -- la protección SSO por defecto de Vercel en previews, no un error).
   PR cerrada y rama borrada tras confirmar.

Con esto, `F-151`/entregable 1 quedan completos: producción por CI, preview por Git
integration, sin duplicar el despliegue de producción.

## Paridad de migraciones entre producción y ensayo (21-oct-2026, `F-277`)

Las dos bases se migran **a mano, por el MCP** (`apply_migration`), migración a migración: la CI no
corre `supabase db push` a propósito (CLAUDE.md §10.2). Eso dejó a `bearingworld-e2e` sin `0061`–`0064`
ni `0068` durante días, con la CI en verde contra un esquema que no era el de producción.

**El mecanismo:** el *job* `migraciones` de `ci.yml` corre en cada push y PR, y `e2e`, `deploy` y
`deploy-app` dependen de él. Ejecuta `app/scripts/paridad-migraciones.mjs`, que compara:

1. los ficheros de `supabase/migrations/`,
2. `supabase_migrations.schema_migrations` de producción (`troxminloxkjwihwfevs`),
3. la misma tabla de `bearingworld-e2e` (`ogdhyzgjjbbikjbkhxmu`),

leídas por la Management API con el secreto `SUPABASE_TOKEN` (el mismo de la CD). **Solo compara, no
aplica nada.** Falla con una línea por diferencia que dice la migración y la base (`FALTA en e2e …`,
`SIN FICHERO en produccion …`).

**Qué hacer cuando falla:** aplicar la migración que falta en la base que se nombra, por el MCP y con el SQL
del fichero; o, si la diferencia es histórica y está comprobada, añadirla a `supabase/paridad-migraciones.json`
con su motivo. Una excepción que deja de darse también hace fallar el *job*: se quita.

**Orden al añadir una migración:** aplicarla a las dos bases **antes** de empujar su fichero. Si se empuja
antes, el *job* sale rojo con `FALTA en …` y no se despliega nada, que es lo que tiene que pasar.

**Sin token** (en local), la misma comparación sobre listas sacadas por el MCP:
`node app/scripts/paridad-migraciones.mjs --de-fichero registradas.json`, con
`{ "produccion": [{version,name}…], "e2e": […] }`.

## Un push de solo documentación no corre el e2e ni despliega (21-oct-2026, `F-278`)

`bearingworld-e2e` es una instancia Free (Nano) que se para hasta 56 s por el entorno compartido, no por
nuestra carga (Disk IO balance 99 % en el panel). El 20-oct eso tumbó tres commits de solo docs. Decisión
del PO: esos pushes no tocan la instancia.

**El mecanismo:** el *job* `cambios` de `ci.yml` saca la lista de ficheros desde el **último run verde** de
`mvp/bootstrap` hasta el commit del push. Si todos están en `openspec/`, en `docs/` o son un `.md` de la raíz,
`e2e` se salta, y con él `deploy` y `deploy-app`, que dependen de él. Esquema, app, migraciones y arnés corren
siempre. El run queda en verde.

Por qué el último verde y no el commit anterior: si un push de código se cancela (`cancel-in-progress`) o sale
rojo y detrás viene uno de docs, el diff incluye el código y se corre todo. Así, un run verde siempre deja
desplegado lo que hay en su commit. Ante cualquier duda (sin run verde, historia reescrita, error de la API)
se corre todo. En PRs y en otras ramas, todo.

## Scripts nuevos (7-sep-2026)

- `app/scripts/demo-reset-e2e-project.mjs` — resiembra los cinco hilos congelados del
  proyecto aislado (equivalente a `npm run demo:reset`, pero apuntado a
  `SUPABASE_E2E_*` en vez de a las variables de producción).
- `app/scripts/run-e2e-against-e2e-project.mjs` — corre `npm run e2e` con el entorno
  sobreescrito para apuntar al proyecto aislado, sin tocar `app/.env` ni el proyecto
  compartido. Accesibles como `npm run demo:reset:e2e-project` / `npm run e2e:e2e-project`.

## Lo que este documento NO decide

Si "desarrollo" necesita alguna vez el *stack* local de Supabase (`supabase start`) en
vez de compartir el proyecto de staging — hoy nadie lo usa (`supabase/config.toml` lo dice
explícito) y no hay señal de que haga falta. Se revisita si aparece la necesidad, no antes.
