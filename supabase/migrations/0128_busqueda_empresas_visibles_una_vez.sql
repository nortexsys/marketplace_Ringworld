-- =============================================================================
-- 0128 · La búsqueda calcula las empresas visibles una sola vez (F-317)
-- =============================================================================
-- Con `in (select app.visible_inventory_owner_ids())` la función podía volver a ejecutarse por cada línea
-- candidata (404 veces en una búsqueda con 500.000 líneas). Con `= any ((select array(...)))` es un InitPlan:
-- se evalúa una vez. Cambia solo esa condición de `app.search_where` (la última, de 0089); las filas que salen son las mismas.
--
-- No basta para el umbral de E1 (`openspec/v1/ESTRES-E1-RINGWORLD.md`).
-- =============================================================================

create or replace function app.search_where(
  p_pattern      text,
  p_keys         text[],
  p_brand        text,
  p_min_quantity integer,
  p_include      text,
  p_exclude      text,
  p_zone         text,
  p_country      text
)
returns text
language plpgsql
immutable
as $$
declare
  w       text;
  v_brand text := nullif(btrim(p_brand), '');
  v_inc   text := nullif(app.normalize_ref(p_include), '');
  v_exc   text := nullif(app.normalize_ref(p_exclude), '');
  v_zone  text := nullif(upper(btrim(p_zone)), '');
  v_ctry  text := nullif(upper(btrim(p_country)), '');
begin
  if v_zone is not null and v_ctry is not null then
    raise exception 'Zona y país son excluyentes: se filtra por uno o por otro' using errcode = '22023';
  end if;
  if v_zone is not null and v_zone not in ('AF', 'AN', 'AS', 'EU', 'NA', 'OC', 'SA') then
    raise exception 'Zona desconocida: %', v_zone using errcode = '22023';
  end if;
  if v_ctry is not null and v_ctry !~ '^[A-Z]{2}$' then
    raise exception 'País no es un código ISO-3166-1 alfa-2: %', v_ctry using errcode = '22023';
  end if;

  w := $w$
      from public.inventory_lines l
      join public.organizations o on o.id = l.org_id
     where l.status = 'PUBLISHED'
       and l.org_id <> (select app.current_org_id())
       and (select app.is_active_member())
       and l.org_id = any ((select array(select app.visible_inventory_owner_ids()))::uuid[])$w$;

  if p_pattern is not null then
    w := w || format(' and l.part_key like %L', p_pattern);
    -- Un prefijo sin comodines (`X%`): el mismo filtro como `starts_with`, que llega al índice (decisión 1).
    if p_pattern ~ '^[^%_\\]+%$' then
      w := w || format(' and starts_with(l.part_key, %L)', left(p_pattern, -1));
    end if;
  end if;
  if p_keys is not null then
    w := w || format(' and l.part_key = any (%L::text[])', p_keys);
  end if;
  if v_brand is not null then
    w := w || format(' and l.brand ilike %L',
                     '%' || replace(replace(replace(v_brand, '\', '\\'), '%', '\%'), '_', '\_') || '%');
  end if;
  if p_min_quantity is not null then
    w := w || format(' and l.quantity >= %s', p_min_quantity);
  end if;
  if v_inc is not null then
    w := w || format(' and l.part_key like %L', '%' || v_inc || '%');
  end if;
  if v_exc is not null then
    w := w || format(' and l.part_key not like %L', '%' || v_exc || '%');
  end if;
  if v_zone is not null then
    w := w || format(' and o.continent = %L', v_zone);
  end if;
  if v_ctry is not null then
    w := w || format(' and l.location_country = %L', v_ctry);
  end if;

  return w;
end;
$$;
