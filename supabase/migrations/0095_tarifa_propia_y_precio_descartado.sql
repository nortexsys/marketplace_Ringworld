-- =============================================================================
-- 0095 · Las filas de la tarifa propia para INV-08 (`own_tariff_rows`) y el precio descartado del correo
-- =============================================================================
-- `add-trade-circles` tarea 4.3. Diseño: `design.md` §7 («INV-08 abre sin filas»); spec `circle-pricing`
-- (circle-price-entry#8) y `trade-circles` (partners-only-lines). Banco: `supabase/tests/22_filas_de_la_tarifa.sql`.
--
-- INV-08 abre con el resumen (`circle_price_summary`, 0088) y la tabla vacía. Las filas salen al buscar por
-- referencia o marca o al pulsar un filtro de trabajo, paginadas. Esta función da esas filas: las líneas
-- PUBLICADAS de mi empresa y, como «Sin stock», las referencias de mi tarifa que no tienen ninguna. No devuelve
-- precios: el navegador lee las filas cifradas de `circle_prices` de las referencias de la página y las descifra
-- él (I-K1). Cruzar todo el stock con la tarifa («Sin precio en algún círculo») no se puede hacer en el cliente
-- por páginas, y por eso va en la base.
--
-- Decisiones de esta migración que el diseño no fijaba a este nivel (se citan en el banco):
--   1. Solo líneas PUBLISHED: son las que ven las socias, y es la misma regla que da «en tarifa, sin stock» en
--      `circle_price_summary`. Un borrador no tiene precio que enseñar todavía.
--   2. Sin búsqueda ni filtro, la función lo rechaza: la pantalla abre vacía por diseño y nadie descifra la
--      tarifa entera por accidente.
--   3. «Sin precio en algún círculo» mira los círculos en los que tengo derecho de precio (`circle_price_ids`):
--      en los demás no puedo escribir, así que no es trabajo pendiente. «Pendientes» y «Sin stock» miran mis
--      círculos ACTIVA (los del resumen), y las filas de tarifa sin stock salen al buscar y en esos dos filtros.
--   4. La referencia y la marca de una fila sin stock son las normalizadas (`part_key`, `brand_key`): la tarifa
--      no guarda cómo se escribieron.
--   5. Busca por fragmento en la referencia normalizada y en la marca (`like '%…%'`), como el buscador de
--      Inventario; el índice trigram de `part_key` (0075) sirve para las líneas.
--
-- Y una columna en el historial del correo (`ingest_events`, 0057): el adjunto de stock no lleva precio; si trae
-- columnas de precio, se descartan como siempre y el historial de INV-04 las nombra (circle-price-entry#3, T-44).
--
-- Escrito por Claude Code (Opus 5.5), a mano (`CLAUDE.md` §3).
-- =============================================================================

alter table public.ingest_events add column if not exists price_columns_discarded text[];
comment on column public.ingest_events.price_columns_discarded is
  'add-trade-circles 4.3 (0095): cabeceras de precio del adjunto que la ingestión descartó (el stock no lleva precio). Solo la escribe ingest-email.';

create or replace function public.own_tariff_rows(
  p_query  text    default null,
  p_filter text    default null,
  p_limit  integer default 50,
  p_offset integer default 0
)
returns table (
  line_id          uuid,
  part_number      text,
  brand            text,
  part_key         text,
  brand_key        text,
  quantity         integer,
  location_country text,
  partners_only    boolean,
  total_count      bigint
)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_org     uuid := app.current_org_id();
  v_q       text := nullif(btrim(coalesce(p_query, '')), '');
  v_pk      text;
  v_bk      text;
  v_precio  uuid[] := coalesce(app.circle_price_ids(), '{}');
  v_activos uuid[] := coalesce(app.my_active_circle_ids(), '{}');
begin
  if v_org is null or not app.is_active_member() then
    raise exception 'Solo un miembro activo ve la tarifa de su empresa' using errcode = '42501';
  end if;
  if p_filter is not null and p_filter not in ('SIN_PRECIO', 'PENDIENTES', 'SIN_STOCK', 'SOLO_SOCIOS') then
    raise exception 'Filtro no válido: %', p_filter;
  end if;
  if v_q is null and p_filter is null then
    raise exception 'Busca una referencia o una marca, o elige un filtro';
  end if;
  if p_limit is null or p_limit not between 1 and 200 or p_offset is null or p_offset < 0 then
    raise exception 'Página no válida: entre 1 y 200 filas y desplazamiento no negativo';
  end if;
  if v_q is not null and char_length(v_q) > 100 then
    raise exception 'La búsqueda admite hasta 100 caracteres';
  end if;
  v_pk := nullif(app.part_key_of(coalesce(v_q, '')), '');
  v_bk := upper(v_q);

  return query
  with lineas as (
    select l.id, l.part_number, l.brand, l.part_key, upper(btrim(l.brand)) as brand_key,
           l.quantity, l.location_country, l.partners_only
      from public.inventory_lines l
     where l.org_id = v_org
       and l.status = 'PUBLISHED'
       and (v_q is null
            or (v_pk is not null and l.part_key like '%' || v_pk || '%')
            or upper(btrim(l.brand)) like '%' || v_bk || '%')
  ),
  tarifa as (
    select distinct cp.part_key, cp.brand_key
      from public.circle_prices cp
     where cp.owner_org_id = v_org
       and cp.circle_id = any (v_activos)
       and (v_q is null
            or (v_pk is not null and cp.part_key like '%' || v_pk || '%')
            or cp.brand_key like '%' || v_bk || '%')
  ),
  sin_stock as (
    select t.part_key, t.brand_key
      from tarifa t
     where not exists (select 1 from public.inventory_lines l
                        where l.org_id = v_org and l.status = 'PUBLISHED'
                          and l.part_key = t.part_key and upper(btrim(l.brand)) = t.brand_key)
  ),
  pendiente as (
    select distinct cp.part_key, cp.brand_key
      from public.circle_prices cp
      join public.circles c on c.id = cp.circle_id
     where cp.owner_org_id = v_org
       and cp.circle_id = any (v_activos)
       and cp.key_version < c.key_version
  ),
  filas as (
    select l.id, l.part_number, l.brand, l.part_key, l.brand_key, l.quantity, l.location_country, l.partners_only
      from lineas l
     where p_filter is null
        or (p_filter = 'SOLO_SOCIOS' and l.partners_only)
        or (p_filter = 'SIN_PRECIO' and exists (
              select 1 from unnest(v_precio) m(circle_id)
               where not exists (select 1 from public.circle_prices cp
                                  where cp.owner_org_id = v_org and cp.circle_id = m.circle_id
                                    and cp.part_key = l.part_key and cp.brand_key = l.brand_key)))
        or (p_filter = 'PENDIENTES' and exists (
              select 1 from pendiente p where p.part_key = l.part_key and p.brand_key = l.brand_key))
    union all
    select null::uuid, s.part_key, s.brand_key, s.part_key, s.brand_key, null::integer, null::text, null::boolean
      from sin_stock s
     where p_filter is null
        or p_filter = 'SIN_STOCK'
        or (p_filter = 'PENDIENTES' and exists (
              select 1 from pendiente p where p.part_key = s.part_key and p.brand_key = s.brand_key))
  )
  select f.id, f.part_number, f.brand, f.part_key, f.brand_key, f.quantity, f.location_country, f.partners_only,
         count(*) over ()
    from filas f
   order by f.part_key, f.brand_key, f.id is null, f.location_country, f.id
   limit p_limit offset p_offset;
end;
$$;

revoke execute on function public.own_tariff_rows(text, text, integer, integer) from public, anon;
grant  execute on function public.own_tariff_rows(text, text, integer, integer) to authenticated;

comment on function public.own_tariff_rows(text, text, integer, integer) is
  'add-trade-circles 4.3 (0095): filas de INV-08 de la propia empresa, sin precios (los descifra el navegador). Exige búsqueda o filtro; 1-200 por página.';
