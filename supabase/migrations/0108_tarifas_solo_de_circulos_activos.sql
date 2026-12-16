-- =============================================================================
-- 0108 · «Precios para socios» solo lista círculos ACTIVO
-- =============================================================================
-- Change `tariffs-active-circles-only` (15-dic-2026). En el recorrido de la fase 4 del PO, ALPHA fue la última en el
-- círculo «PO DEMO»: al salir las otras, el círculo quedó DISUELTO y ALPHA siguió `ACTIVA` en él (así lo deja
-- `leave_circle`). `circle_price_summary` lista los círculos de `app.my_active_circle_ids()`, que mira el estado del
-- miembro y no el del círculo, así que INV-08 le seguía enseñando «PO DEMO» con «está renovando su clave».
--
-- `circle-price-rights` da derecho de precio solo en un círculo ACTIVO, y la entrada a INV-08 ya lo exige
-- (`hasActiveCircle`, `lib/partner-prices.ts`). El resumen se alinea: solo círculos ACTIVO. No se toca
-- `app.my_active_circle_ids()`: la usan también `own_tariff_rows` y cuatro políticas de admisiones y expulsiones, que
-- no miran el estado del círculo (comprobado en el catálogo el 16-dic).
--
-- Mismo cuerpo que 0088 más el filtro. Escrito por Claude Code (Opus 5.5); no pasa por el arnés.
-- =============================================================================

create or replace function public.circle_price_summary()
returns table (circle_id uuid, circle_name text, priced bigint, pending bigint, without_stock bigint,
               last_updated_at timestamptz, last_updated_by uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id, c.name,
         count(cp.part_key),
         count(cp.part_key) filter (where cp.key_version < c.key_version),
         count(cp.part_key) filter (where not exists (
           select 1 from public.inventory_lines l
            where l.org_id = cp.owner_org_id and l.status = 'PUBLISHED'
              and l.part_key = cp.part_key and upper(btrim(l.brand)) = cp.brand_key)),
         max(cp.updated_at),
         (array_agg(cp.updated_by_member_id order by cp.updated_at desc) filter (where cp.part_key is not null))[1]
    from public.circles c
    left join public.circle_prices cp on cp.circle_id = c.id and cp.owner_org_id = app.current_org_id()
   where c.id = any (app.my_active_circle_ids())
     and c.status = 'ACTIVO'
   group by c.id, c.name;
$$;

revoke execute on function public.circle_price_summary() from public, anon;
grant  execute on function public.circle_price_summary() to authenticated;
