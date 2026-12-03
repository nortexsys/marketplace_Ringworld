# Ringworld · día 10 · 3-dic-2026 (tarde)

Arranca la **fase 3**. Primera tarea del relevo: la 1.2 de `add-trade-circles`, la `0084`.

## Lo hecho

1. **Banco `15_circulos.sql` en rojo** sin la `0084`: ciclo de vida, formación, admisión, salida, suscripción,
   permiso de mercado y `inventory_scope`, como `authenticated`.
2. **`0084_circulos_de_comercio.sql`**: `org_kind`, `market_access`, `market_inventory_hidden` (con la guardia de
   columnas de `organizations` ampliada), diez tablas de círculos con RLS solo de lectura, votos inmutables por
   trigger, las funciones embudo (`app.circle_access()`, `partner_org_ids()`, `partner_circle_scopes()`,
   `market_visible_org_ids()`), quince RPC y el trabajo de `pg_cron` de vencimientos. Cinco decisiones de detalle en su
   cabecera.
3. **Verde** con `run.sh` entero (T-21, `0062`, `06_privilegios` incluidos). Tropiezos: `UPDATE … RETURNING` no va en
   un `FROM` (a CTE); la guardia de `0062` no admite funciones de filas en un `FROM` de política (funciones que
   devuelven `uuid[]`, envueltas en `(select …)`).
4. **Aplicación (`F-289`).** Las herramientas SQL del conector de Supabase de claude.ai se activaron, pero el conector
   salió autorizado contra otra organización (`web-julsaindustrial` y tres más). Se paró sin ejecutar nada. La cuenta
   buena solo abre en incógnito y el inicio de sesión de claude.ai no se completa ahí. Con el «si» del PO, token
   personal de la cuenta buena en `app/.env` y Management API, con una ayuda que se niega a cualquier ref que no sea
   `ogdhyzgjjbbikjbkhxmu` o `troxminloxkjwihwfevs`.
5. **Catálogo leído en las dos bases**: 10 tablas con RLS y 10 políticas de lectura, 0 funciones definer sin
   `search_path`, 0 RPC ejecutables por `anon`, empresas heredadas en `DISTRIBUIDOR` con permiso de mercado, trabajo de
   `pg_cron` creado. Paridad: «repo, producción y bearingworld-e2e cuadran».

Commits `71aaa74` y `ba9206d`.

## Cierre

- Próximo paso pedido por el PO: registrar el MCP de Supabase propio de Claude Code con el token, al empezar la
  siguiente sesión. Después, la `0085`.
- Pendiente del PO: desconectar o dejar sin herramientas el conector de Supabase de claude.ai.
