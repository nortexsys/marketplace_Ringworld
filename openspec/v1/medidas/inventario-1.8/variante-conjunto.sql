-- Variante de la medida 1.8 B (candidata para una migración posterior a la 0088; no aplicada). Va dentro del bloque
-- de `medir.sql` y se deshace con él. La rama TARIFA de la política deja de llamar a `tariff_line_visible` por fila
-- (que recalcula `partner_circle_scopes()` en cada línea, porque una función SECURITY DEFINER no se expande) y
-- compara contra el conjunto de (dueña, referencia, marca) en tarifa, calculado una vez por consulta.
-- Escrito por Claude Code (Opus 5.5).
  execute $v$
    create or replace function app.partner_tariff_lines()
    returns table (owner_org_id uuid, part_key text, brand_key text)
    language sql stable security definer set search_path = public, pg_temp
    as $f$
      select cp.owner_org_id, cp.part_key, cp.brand_key
        from app.partner_circle_scopes() p
        join public.circle_prices cp on cp.owner_org_id = p.org_id and cp.circle_id = p.circle_id
       where p.inventory_scope = 'TARIFA'
    $f$ $v$;
  execute 'grant execute on function app.partner_tariff_lines() to authenticated';
  execute $v$
    alter policy inventory_select_cross_org on public.inventory_lines
      using (
        status = 'PUBLISHED'
        and org_id <> (select app.current_org_id())
        and (select app.is_active_member())
        and (org_id in (select app.partner_inventory_owner_ids())
             or (not partners_only and org_id in (select app.market_inventory_owner_ids()))
             or (org_id = any ((select app.partner_tariff_owner_ids())::uuid[])
                 and (org_id, part_key, upper(btrim(brand)))
                     in (select t.owner_org_id, t.part_key, t.brand_key from app.partner_tariff_lines() t))))
  $v$;
