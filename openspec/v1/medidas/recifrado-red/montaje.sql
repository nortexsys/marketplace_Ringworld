-- Medida de red y base del recifrado (ADR-005 §10, punto 6 de ESTADO-V1 del 3-dic-2026).
-- SOLO en ringworld-e2e (`ogdhyzgjjbbikjbkhxmu`). No es una migración: se monta, se mide y se borra
-- con `limpieza.sql`. Reproduce `circle_prices` de ADR-005 §14 (E-1) y una `reencrypt_circle_prices`
-- mínima: lee por lotes las filas con la versión vieja y escribe la nueva conservando `updated_at`.
-- Las funciones solo las ejecuta `service_role`.

create table public.medida_recifrado_precios (
  owner_org_id     uuid not null,
  circle_id        uuid not null,
  part_key         text not null,
  brand_key        text not null,
  key_version      integer not null,
  price_ciphertext bytea not null,
  price_iv         bytea not null,
  updated_at       timestamptz not null default now(),
  primary key (owner_org_id, circle_id, part_key, brand_key)
);
alter table public.medida_recifrado_precios enable row level security;
revoke all on public.medida_recifrado_precios from public, anon, authenticated;

-- Lectura de un lote: filas de la versión vieja a partir de una clave, en el orden de la clave primaria.
create function public.medida_recifrado_leer(p_owner uuid, p_circle uuid, p_version integer,
                                             p_desde text, p_n integer)
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'part_key', part_key, 'brand_key', brand_key, 'key_version', key_version,
           'price_iv', price_iv, 'price_ciphertext', price_ciphertext,
           'updated_at', updated_at) order by part_key, brand_key), '[]'::jsonb)
  from (select * from public.medida_recifrado_precios
        where owner_org_id = p_owner and circle_id = p_circle and key_version = p_version
          and part_key > coalesce(p_desde, '')
        order by part_key, brand_key
        limit p_n) f;
$$;

-- Escritura de un lote: versión nueva, IV y cifrado nuevos, el mismo `updated_at`. Solo toca filas que
-- siguen en la versión vieja (reanudable, D-6). Devuelve filas escritas y milisegundos dentro de la base.
create function public.medida_recifrado_escribir(p_owner uuid, p_circle uuid, p_version_vieja integer,
                                                 p_rows jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  t0 timestamptz := clock_timestamp();
  n  integer;
begin
  update public.medida_recifrado_precios p
     set key_version = r.key_version,
         price_iv = r.price_iv,
         price_ciphertext = r.price_ciphertext
    from jsonb_to_recordset(p_rows)
         as r(part_key text, brand_key text, key_version integer, price_iv bytea, price_ciphertext bytea)
   where p.owner_org_id = p_owner and p.circle_id = p_circle
     and p.part_key = r.part_key and p.brand_key = r.brand_key
     and p.key_version = p_version_vieja;
  get diagnostics n = row_count;
  return jsonb_build_object('filas', n,
    'ms_base', round(extract(epoch from clock_timestamp() - t0) * 1000));
end;
$$;

revoke all on function public.medida_recifrado_leer(uuid, uuid, integer, text, integer) from public, anon, authenticated;
revoke all on function public.medida_recifrado_escribir(uuid, uuid, integer, jsonb) from public, anon, authenticated;
grant execute on function public.medida_recifrado_leer(uuid, uuid, integer, text, integer) to service_role;
grant execute on function public.medida_recifrado_escribir(uuid, uuid, integer, jsonb) to service_role;

-- Siembra: 500.000 precios de una empresa en un círculo, versión 7. Cifrado de 80 bytes (64 de claro
-- relleno + 16 de etiqueta GCM) e IV de 12, al azar: la base no distingue un cifrado de verdad.
insert into public.medida_recifrado_precios
  (owner_org_id, circle_id, part_key, brand_key, key_version, price_ciphertext, price_iv, updated_at)
select '00000000-0000-4000-8000-0000000000a1', '00000000-0000-4000-8000-0000000000c1',
       'P' || lpad(i::text, 7, '0'), 'SKF', 7,
       extensions.gen_random_bytes(80), extensions.gen_random_bytes(12),
       now() - make_interval(secs => i)
from generate_series(1, 500000) i;

notify pgrst, 'reload schema';
