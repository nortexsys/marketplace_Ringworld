# Infraestructura heredada de Bearingworld (antes CLAUDE.md §10)

> Movido desde `CLAUDE.md` el 25-nov-2026 para no cargarlo en cada sesión. **Desde el 28-nov-2026 es la
> infraestructura de Ringworld** (PO: se usa la de Bearingworld sin duplicarla; `DECISIONES-V1.md`). Las
> citas `CLAUDE.md §10.x` de otros documentos apuntan aquí.

## 10. Supabase — dónde está todo, antes de tocar nada

> **Esta sección existe porque el mismo problema se repitió ~30 veces:** cada sesión nueva
> se ponía a buscar credenciales, a adivinar nombres de columna o a intentarlo por la CLI,
> y el PO tenía que decir otra vez dónde estaba cada cosa. **Nada de lo de aquí se
> deduce del código en un vistazo, así que se lee antes de la primera consulta, no
> después del primer error.**
>
> Se añade como §10 y **no se renumera nada**: media docena de documentos citan
> `CLAUDE.md §1.6`, `§3`, `§4`, `§5` y `§7`, y renumerar rompería esos punteros.

### 10.1 Las credenciales — `app/.env`

**`C:\Users\admin\proyectos\Bearing.io\BearingWorld.io\app\.env`.** Ignorado por git
(`app/.gitignore`), nunca versionado, y **es la fuente de verdad** de:

| Variable | Para qué |
|---|---|
| `VITE_SUPABASE_URL` | El proyecto. De aquí sale el `project_ref` |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Clave publicable del cliente. **46 caracteres exactos** (F-050: un `;` de más costó dos días) |
| `E2E_ALPHA_EMAIL` / `_PASSWORD` / `_ORG` | Cuenta de pruebas compradora |
| `E2E_BETA_EMAIL` / `_PASSWORD` / `_ORG` | Cuenta de pruebas vendedora |
| `E2E_EDITOR_EMAIL` / `_PASSWORD` / `_ORG` | Añadida 5-sep-2026. EDITOR (no ADMIN) en `Nordwälz Lager`, para probar D-7/D-8 y la rama de `caller_bypasses_visibility_scope()` que ningún ADMIN ejercita (`F-149`) |
| `E2E_GAMMA_EMAIL` / `_PASSWORD` / `_ORG` | Añadida 4-dic-2026, **solo en bearingworld-e2e**. ADMIN de `Kullager Gamma AB` (org `c7000000-0000-4000-8000-000000000007`, miembro `…-00000000000c`), la tercera empresa de los círculos (`add-trade-circles` 3.1). Creada por la API de Auth, no por SQL (`F-013`). En GitHub solo el secreto `E2E_GAMMA_PASSWORD`; correo y empresa, literales en `ci.yml` (`F-071`). `demo-reset.mjs` no la toca |
| `E2E_OPERATOR_EMAIL` / `_PASSWORD` | Añadida 11-sep-2026. **Operador de Plataforma** (`0028`): sin organización a propósito, por eso no hay `_ORG`. Es la cuenta con la que se puede probar ADMIN-01 de extremo a extremo. **La cuenta se crea en el panel, no por SQL** (`F-013`), y después hay que darla de alta en `platform_operators`. **En los secretos de GitHub va SOLO `E2E_OPERATOR_PASSWORD`** (puesto el 11-sep-2026): el correo no es un secreto, está en claro en `.env.example`, y va literal en `ci.yml` (los e2e de ADMIN-01 y ADMIN-02 ya existen: `admin-requests.spec.ts`, `admin-billing.spec.ts`) — mismo criterio que `VERCEL_ORG_ID`/`VERCEL_PROJECT_ID`, §10.2. Un secreto de más es un sitio de más donde puede faltar sin que nadie se entere (`F-071`) |
| `VITE_DEMO_KEY_SEED` | Deriva las claves E2EE de demo (D-08-01, F-067) |
| `ANTHROPIC_API_KEY` | Solo local; en producción vive en el entorno de la Edge Function |

**`SUPABASE_SERVICE_KEY` NO está en `app/.env`**: vive en el entorno de usuario, y es la
única que salta RLS. `app/.env.example` lleva la lista con marcadores, sin valores.

> **Cómo se usan sin exponerlos:** se leen y se pasan por tubería o por variable de
> entorno. **Nunca se imprimen en pantalla, nunca se pegan en un fichero, nunca se pasan
> como argumento de línea de comandos.** Si hace falta comprobar uno, se comprueba su
> **longitud o su efecto**, no su valor (F-038: un "ya está cambiado" no es una
> verificación; la longitud sí).

### 10.2 El proyecto, y por qué el SQL va por el MCP

- **Un solo proyecto: `troxminloxkjwihwfevs`** (eu-west-1). Cualquier otro ref que
  aparezca es de otro cliente.
- **El SQL y las migraciones van por el MCP de Supabase** (`execute_sql`,
  `apply_migration`), **no por `npx supabase`**. Motivo, y no es preferencia: **la CLI
  está logueada en la cuenta equivocada** —`web-julsaindustrial`, org
  `mjxnlvvrnjuuawlxkmte`— mientras el MVP vive en la org `ujatcozvbspkycepemfq`
  (**F-073**). Hasta que eso se arregle, un `supabase db push` va al proyecto de otro.
  > ⚠ **Corregido el 30-ago:** esta línea decía *«el MVP vive en
  > `ujatcozvbspkycepemfq`»* a secas, y eso contradecía el punto de arriba. Los dos son
  > ciertos y hablan de cosas distintas: `ujatcozvbspkycepemfq` es la **organización** y
  > `troxminloxkjwihwfevs` es el **proyecto** dentro de ella. Comprobado con
  > `list_projects` por el MCP —`MVP_RinWorld.io`, `eu-west-1`, `ACTIVE_HEALTHY`, org
  > `ujatcozvbspkycepemfq`— y contra `VITE_SUPABASE_URL` de `app/.env`. Un ref de
  > organización usado como ref de proyecto en la sección que se lee **antes de la primera
  > consulta** es exactamente el error que esta §10 existe para evitar.
- **Corregido el 6-sep-2026 (entregable 2 de Fundación V1):** el *job* `deploy` de
  `.github/workflows/ci.yml` despliega la app a Vercel y la función `vera` a Supabase
  automáticamente tras el verde de `schema`+`app`+`e2e`+`arnes`, en cada push a
  `mvp/bootstrap` — **F-091 y F-072 quedan cerrados de raíz**, ya no de proceso: un
  "cerrado" en el relevo ahora sí implica que llegó a la URL real, sin que nadie tenga
  que acordarse de correr `vercel --prod` a mano. Usa dos secretos de GitHub, con los
  nombres reales con los que se crearon (GitHub no deja renombrar): `SUPABASE_TOKEN`
  (scopeado a la org `ujatcozvbspkycepemfq`, **no** el login de la CLI de F-073 — es un
  token aparte, solo para CI) y, **desde el 8-sep-2026 (F-151), `VERCEL_NEWACCOUNT_TOKEN`**
  — cuenta y proyecto nuevos (`alvaro-7494` / `rin-world-io`), el `orgId`/`projectId`
  van literales como `VERCEL_ORG_ID`/`VERCEL_PROJECT_ID` en el propio `ci.yml`, no por
  `.vercel/project.json` (no se comitea). **Las migraciones siguen sin tocarse aquí, a
  propósito:** este *job* no corre `supabase db push`; el esquema sigue yendo por el
  MCP, revisado migración a migración.

### 10.3 El esquema — para no adivinar nombres de columna

**Fuente de verdad: `supabase/migrations/*.sql`, en orden.** Este resumen es un atajo para
no equivocarse en la primera consulta, no un sustituto.

- **Las tablas están en `public`, no en `app`.** `app` es el esquema de *funciones*
  (`app.current_org_id()`, `app.is_active_member()`, `app.guard_offer_decider`).
- `inventory_lines` → `location_country` (**no** `country_code`), `last_upload_at`,
  `product_family`, `lead_time_days`, `status` ∈ `DRAFT` `PUBLISHED` `ARCHIVED` `DELETED`,
  `unit_price_ciphertext`/`_iv` (E2EE, siempre NULL en la siembra).
- `threads` → `org_low_id` / `org_high_id` (**no** `org_a`/`org_b`; van en orden canónico
  `low < high`), `created_by_org_id`, `state` (**no** `status` ni `estado_hilo`) ∈
  `ABIERTO` · `CON CONSULTA PENDIENTE` · `CON OFERTA PENDIENTE` · `ACUERDO ALCANZADO` ·
  `CERRADO SIN ACUERDO`.
- `thread_items` → `sender_org_id`, `item_type`, `estado_consulta`, `estado_oferta`
  (capitalizados: `Pendiente` `Aceptada` `Rechazada` `Superada por contraoferta`),
  `responds_to_item_id`, `superseded_by_item_id`, `content_ciphertext`/`content_iv`.
- `thread_item_keys` → `item_id` (**no** `thread_item_id`), `recipient_member_id`,
  `wrapped_cek`, `wrap_iv`, `ephemeral_pubkey`.
- `members` → `public_key`, `role`, `state`. `organizations` → `name`, `country`,
  `continent`, `status`.

### 10.4 Dos cosas que la base hace y que sorprenden

1. **Un estado de la base que se afirme se consulta con SQL en el momento de afirmarlo.**
   Tres veces se ha escrito en un documento un estado que la base no tenía (**F-012**,
   **F-089**, **F-095**). No es un fallo de memoria: es que reconstruirlo entre sesiones
   no funciona.
2. **El estado de demo es efímero.** `app/e2e/fixture.setup.ts` borra y repone los cinco
   `HILO_IDS` al empezar **cada** corrida de Playwright, y `create_inquiry` es
   encontrar-o-crear, así que lo que se haga a mano dentro de esos hilos dura **hasta la
   siguiente suite e2e** (**F-095**). Y el catálogo envejece con el calendario: hay que
   correr `supabase/seed/reanchor_freshness.sql` antes de cada ensayo (**F-094**,
   `guion-demo-y-siembra.md` §6).
