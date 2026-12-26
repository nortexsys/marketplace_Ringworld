-- =============================================================================
-- 49 · La búsqueda calcula las empresas visibles una sola vez (0128, F-317)
-- =============================================================================
-- Comprueba la forma del filtro. Que las filas sigan siendo las mismas lo prueban `11` y `18`.
--
-- Escrito por Claude Code (Sonnet 5.6); no es contrato del arnés.
-- =============================================================================

do $$
declare
  w text := app.search_where('6205%', null, null, null, null, null, null, null);
begin
  assert strpos(w, 'l.org_id = any ((select array(select app.visible_inventory_owner_ids()))::uuid[])') > 0,
    'F-317: las empresas visibles se calculan en un InitPlan, no por cada línea';
  assert strpos(w, 'l.org_id in (select app.visible_inventory_owner_ids())') = 0,
    'F-317: no queda la forma que se ejecuta por fila';
  raise notice 'OK · 0128 · F-317: la lista de empresas visibles se calcula una vez';
end
$$;
