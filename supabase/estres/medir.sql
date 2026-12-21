-- E1, medida en la base (sin red ni PostgREST): tiempos de las dos fases y plan. Orientativa; la que cuenta
-- contra el umbral es la de k6. Escrito por Claude Code (Sonnet 5.5).
\set ON_ERROR_STOP on
\pset pager off

-- usuario 1: mercado y 2 círculos · 8: sin mercado, solo socias · 22: con tarifas de círculo
create temp table medidas (usuario int, caso text, fase text, ms numeric, filas bigint);
grant all on medidas to authenticated;

create or replace function pg_temp.medir(p_usuario int, p_caso text, p_ref text, p_contains boolean) returns void
language plpgsql as $$
declare t timestamptz; claves text[]; n bigint;
begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', md5('estres-user-' || p_usuario)::uuid, 'role', 'authenticated')::text, true);
  t := clock_timestamp();
  select array_agg(part_key), count(*) into claves, n from public.search_part_keys(p_ref, p_contains);
  insert into medidas values (p_usuario, p_caso, 'A claves', extract(epoch from clock_timestamp() - t) * 1000, n);
  if claves is null then return; end if;
  t := clock_timestamp();
  select count(*) into n from public.search_offers(p_keys => claves);
  insert into medidas values (p_usuario, p_caso, 'B ofertas', extract(epoch from clock_timestamp() - t) * 1000, n);
end $$;

begin;
set local role authenticated;
select pg_temp.medir(u, c.caso, c.ref, c.contiene)
  from unnest(array[1, 8, 22]) u,
       (values ('prefijo popular', '6000', false), ('prefijo corto', '62', false), ('exacta', '6205-2RS', false),
               ('contiene', '2RS', true), ('sin resultados', 'ZZZZ9', false)) c(caso, ref, contiene),
       generate_series(1, 5);
reset role;

select usuario, caso, fase, round(percentile_cont(0.5) within group (order by ms)::numeric, 1) as mediana_ms,
       round(max(ms), 1) as max_ms, max(filas) as filas
  from medidas group by 1, 2, 3 order by 1, 2, 3;
rollback;

-- Plan de la consulta de la fase B para el usuario 1.
begin;
select set_config('request.jwt.claims', json_build_object('sub', md5('estres-user-1')::uuid, 'role', 'authenticated')::text, true) \g /dev/null
set local role authenticated;
select 'explain (analyze, buffers, costs off) select l.id, count(*) over ()'
       || app.search_where('6205%', null, null, null, null, null, null, null)
       || ' order by l.last_upload_at desc, l.id limit 50'
\gexec
rollback;
