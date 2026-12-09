-- =============================================================================
-- 0098 · En qué ámbitos se puede consultar una línea (`inquiry_scopes`)
-- =============================================================================
-- Tarea 4.6 de `add-trade-circles` (`circle-thread-scope#3`, ADR-004 D-6): una consulta sobre una línea «solo socios»
-- va a un hilo de un círculo que la pareja comparta, elegido por el usuario si hay varios. La regla ya está en la base
-- (`app.line_visible_in_scope` y `app.thread_scope_writable`, `0086`/`0088`) y la aplican `create_inquiry` y
-- `create_circle_inquiry`. Lo que faltaba es que el cliente pudiera preguntarla: sin esto tendría que reimplementarla
-- (no basta `partners_only`: también cuentan `market_inventory_hidden`, `market_access`, `inventory_scope` y la
-- tarifa del círculo) y acabaría ofreciendo un ámbito que la base rechaza.
--
-- Por cada línea pedida que el que llama ve (RLS de `inventory_lines`), publicada y de otra empresa, una fila por
-- ámbito donde la consulta se aceptaría: `circle_id` nulo para el mercado, primero, y después los círculos por nombre.
-- Es `security invoker`: la RLS decide qué líneas y qué nombres de círculo se ven. Como mucho 200 líneas por llamada
-- (una página de SRCH-01 son 50).
--
-- Banco: `supabase/tests/25_ambitos_de_consulta.sql`. Escrito por Claude Code (Opus 5.5), a mano (`CLAUDE.md` §3).
-- =============================================================================

create or replace function public.inquiry_scopes(p_line_ids uuid[])
returns table (line_id uuid, circle_id uuid, circle_name text)
language sql
stable
security invoker
set search_path = public, pg_temp
as $$
  with yo as (
    select app.current_org_id() as org
  ),
  lineas as (
    select l.id, l.org_id
      from public.inventory_lines l
     where l.id = any ((p_line_ids)[1:200])
       and l.status = 'PUBLISHED'
       and l.org_id <> (select org from yo)
  ),
  ambitos as (
    select null::uuid as id, null::text as nombre
    union all
    select c.id, c.name from public.circles c where c.id = any ((select app.circle_write_ids())::uuid[])
  )
  select li.id, a.id, a.nombre
    from lineas li
    cross join ambitos a
   where app.line_visible_in_scope(li.id, a.id)
     and app.thread_scope_writable(a.id, least(li.org_id, (select org from yo)), greatest(li.org_id, (select org from yo)))
   order by li.id, a.id is not null, a.nombre, a.id;
$$;

revoke execute on function public.inquiry_scopes(uuid[]) from public, anon;
grant execute on function public.inquiry_scopes(uuid[]) to authenticated;
