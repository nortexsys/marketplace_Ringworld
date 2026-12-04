-- =============================================================================
-- 0089 · Rendimiento de los círculos: la búsqueda con TARIFA y la lista de hilos (F-292)
-- =============================================================================
-- `add-trade-circles` tarea 1.8. La medida (`openspec/v1/medidas/MEDIDA-1.8-circulos.md`) dejó dos umbrales sin
-- cumplir, escritos antes de medir:
--   · B: una socia con ámbito TARIFA de una proveedora con 500.000 líneas no termina una búsqueda en 120 s;
--   · A: la lista de hilos de una empresa en 10 círculos empeora un 38–43 % en p95 (umbral, 10 %).
-- No cambia qué ve nadie: solo cómo lo calcula la base. Los bancos 11, 15, 16 y 17 siguen igual y lo comprueban;
-- `18_rendimiento_circulos.sql` comprueba la forma del plan, que es lo que esta migración cambia.
--
-- 1 · LA REFERENCIA LLEGA AL ÍNDICE. `app.search_where` (0076) filtraba con `part_key like 'X%'`. `textlike` no es
--     LEAKPROOF, y con RLS el planificador no puede evaluar una condición así antes que la política: recorría todas
--     las líneas visibles de cada dueña y aplicaba la política a cada una (el «barrido de lo visible» de los
--     ~300 ms que ya anotaba la 0076). Ahora, si el patrón es un prefijo sin comodines, se añade
--     `starts_with(part_key, 'X')`, que sí es LEAKPROOF y que el planificador convierte en un rango sobre
--     `inventory_lines_part_key_prefix` (`text_pattern_ops`). El `like` se queda: es el que define el resultado.
--     La RLS sigue siendo la única autoridad sobre qué se ve; no se duplica la política en ningún sitio.
--     Lo que no es prefijo (modo «contiene», marca sola) sigue recorriendo: queda anotado en F-292.
-- 2 · TARIFA SIN FUNCIÓN POR FILA. La 0088 llamaba a `app.tariff_line_visible(org_id, part_key, brand)` en cada
--     fila. Es SECURITY DEFINER, así que no se expande, y recalculaba `app.partner_circle_scopes()` en cada llamada.
--     Ahora la rama es un EXISTS sobre `circle_prices` por su clave primaria, con dos listas calculadas una vez por
--     consulta: los círculos donde alguna socia me deja ver por tarifa (para el índice) y los pares
--     «dueña/círculo» (para que la fila sea de la dueña en un círculo donde ELLA está en TARIFA y al día, no en uno
--     donde esté suspendida). Mismo significado que la 0088, decisión 4: existencia de la fila, en cualquier versión.
--     `app.tariff_line_visible` se borra: no la usa nada más.
-- 3 · LA LISTA DE LECTURA DE CÍRCULOS, EN PLPGSQL. Una función `language sql` que no se expande se planifica otra
--     vez en cada consulta que la llama; `circle_read_ids()` pasaba además por `circle_access()`, `current_org_id()`
--     e `is_active_member()`, cada una con su plan. En plpgsql el plan se guarda en la sesión (PostgREST reutiliza
--     conexiones). Mismo resultado: los círculos donde mi empresa está ACTIVA, si soy miembro ACTIVO de una
--     empresa APROBADA (`circle_access().lectura`, 0084).
-- 4 · EL PREDICADO DEL HILO NO ENTRA COMO ÍNDICE. `circle_id is null or circle_id = any (...)` llevaba al
--     planificador a un `BitmapAnd` con `threads_circle_idx` que costaba más que filtrar. Se escribe
--     `case when circle_id is null then true else circle_id = any (...) end`: misma verdad (un hilo de mercado
--     pasa; uno de círculo, si el círculo está en mi lista) y no es indexable. No vale
--     `coalesce(circle_id = any (...), circle_id is null)`: con la lista vacía, `null = any ('{}')` es `false`, no
--     `null`, y escondería los hilos de mercado a quien no está en ningún círculo (lo cazó `01_schema_smoke.sql`).
--
-- Escrita por Claude Code (Opus 5.5).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1 · La búsqueda: el prefijo como `starts_with` (LEAKPROOF)
-- -----------------------------------------------------------------------------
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
       and l.org_id in (select app.visible_inventory_owner_ids())$w$;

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

revoke execute on function app.search_where(text, text[], text, integer, text, text, text, text) from public, anon;
grant  execute on function app.search_where(text, text[], text, integer, text, text, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 2 · TARIFA: las dos listas, una vez por consulta, y la política sin función por fila
-- -----------------------------------------------------------------------------
-- Los círculos en los que alguna socia me deja ver solo su tarifa.
create or replace function app.partner_tariff_circle_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(distinct p.circle_id), '{}')
    from app.partner_circle_scopes() p
   where p.inventory_scope = 'TARIFA';
$$;

-- Los pares «dueña/círculo» de esas socias: la tarifa vale en el círculo donde ELLA está en TARIFA.
create or replace function app.partner_tariff_pairs()
returns text[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(p.org_id::text || '/' || p.circle_id::text), '{}')
    from app.partner_circle_scopes() p
   where p.inventory_scope = 'TARIFA';
$$;

revoke execute on function app.partner_tariff_circle_ids() from public, anon;
revoke execute on function app.partner_tariff_pairs()      from public, anon;
grant  execute on function app.partner_tariff_circle_ids() to authenticated;
grant  execute on function app.partner_tariff_pairs()      to authenticated;

-- La misma política que la 0088 salvo la rama TARIFA. El EXISTS corre con los derechos de quien lee, así que
-- también le aplica `circle_prices_select` (derecho de precio en el círculo): las mismas condiciones que ya exige
-- `partner_circle_scopes()` para mí (ACTIVA, al día, círculo ACTIVO), así que no quita nada que la 0088 diera.
alter policy inventory_select_cross_org on public.inventory_lines
  using (
    status = 'PUBLISHED'
    and org_id <> (select app.current_org_id())
    and (select app.is_active_member())
    and (org_id in (select app.partner_inventory_owner_ids())
         or (not partners_only and org_id in (select app.market_inventory_owner_ids()))
         or (org_id = any ((select app.partner_tariff_owner_ids())::uuid[])
             and exists (
               select 1
                 from public.circle_prices cp
                where cp.owner_org_id = inventory_lines.org_id
                  and cp.circle_id = any ((select app.partner_tariff_circle_ids())::uuid[])
                  and cp.part_key = inventory_lines.part_key
                  and cp.brand_key = upper(btrim(inventory_lines.brand))
                  and cp.owner_org_id::text || '/' || cp.circle_id::text
                      = any ((select app.partner_tariff_pairs())::text[]))))
  );

drop function if exists app.tariff_line_visible(uuid, text, text);

-- -----------------------------------------------------------------------------
-- 3 · La lista de lectura de círculos, en plpgsql (plan guardado en la sesión)
-- -----------------------------------------------------------------------------
create or replace function app.circle_read_ids()
returns uuid[]
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  return (
    select coalesce(array_agg(cm.circle_id), '{}')
      from public.members m
      join public.organizations o   on o.id = m.org_id and o.status = 'APPROVED'
      join public.circle_members cm on cm.org_id = m.org_id and cm.status = 'ACTIVA'
     where m.id = auth.uid()
       and m.state = 'ACTIVE');
end;
$$;

revoke execute on function app.circle_read_ids() from public, anon;
grant  execute on function app.circle_read_ids() to authenticated;

-- -----------------------------------------------------------------------------
-- 4 · El predicado de círculo de los hilos, no indexable (las mismas políticas de la 0086, decisión 4)
-- -----------------------------------------------------------------------------
alter policy threads_select_participant on public.threads
  using (
    (select app.is_active_member())
    and ((select app.current_org_id()) = org_low_id or (select app.current_org_id()) = org_high_id)
    and case when circle_id is null then true
             else circle_id = any ((select app.circle_read_ids())::uuid[]) end
    and (
      (select app.caller_bypasses_visibility_scope())
      or exists (
        select 1
          from public.thread_item_keys tik
          join public.thread_items ti on ti.id = tik.item_id
         where ti.thread_id = threads.id
           and tik.recipient_member_id = (select auth.uid())
      )
    )
  );

alter policy threads_update_participant on public.threads
  using (
    ((select app.current_org_id()) = org_low_id or (select app.current_org_id()) = org_high_id)
    and (select app.is_active_member())
    and case when circle_id is null then true
             else circle_id = any ((select app.circle_read_ids())::uuid[]) end
  )
  with check (
    ((select app.current_org_id()) = org_low_id or (select app.current_org_id()) = org_high_id)
    and app.thread_scope_writable(circle_id, org_low_id, org_high_id)
  );
