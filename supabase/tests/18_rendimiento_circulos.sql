-- =============================================================================
-- 18 · Rendimiento de los círculos (`0089`, F-292)
-- =============================================================================
-- `add-trade-circles` tarea 1.8. La medida está en `openspec/v1/medidas/MEDIDA-1.8-circulos.md`; este banco no
-- mide tiempos (en un contenedor serían ruido), comprueba la FORMA que los hace posibles y que no cambia qué se ve:
--   1. la búsqueda por prefijo llega a `inventory_lines_part_key_prefix` con la RLS puesta, como mercado y como
--      socia en TARIFA (sin la 0089, `like` no es LEAKPROOF y el planificador recorre todo lo visible);
--   2. la política de inventario no llama a ninguna función `app.` con argumentos de la fila;
--   3. la socia en TARIFA ve exactamente las líneas cuya referencia y marca están en la tarifa de ESE círculo,
--      y nada de la tarifa de la proveedora en otro círculo donde está suspendida;
--   4. `app.circle_read_ids()` es plpgsql y da lo mismo que `app.circle_access().lectura`.
--
-- Fixture `18a` (empresas), `18b` (personas), `18c` (círculos), dentro de una transacción que se deshace.
--   P Proveedora, con mercado, 20.000 líneas · M la ve por el mercado · T socia de P en Tarifa (TARIFA), sin mercado
--   Tarifa = P (TARIFA), T · Otro = P (TARIFA, SUSPENDIDA por impago), T: la tarifa de P en Otro no cuenta
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  p uuid := '18a00000-0000-4000-8000-000000000001';
  m uuid := '18a00000-0000-4000-8000-000000000002';
  t uuid := '18a00000-0000-4000-8000-000000000003';
  tarifa uuid := '18c00000-0000-4000-8000-000000000001';
  otro   uuid := '18c00000-0000-4000-8000-000000000002';
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (p, 'Dieciocho Proveedora', 'ES', 'EU', 'APPROVED'), (m, 'Dieciocho Mercado', 'FR', 'EU', 'APPROVED'),
    (t, 'Dieciocho Tarifa', 'PT', 'EU', 'APPROVED');
  update public.organizations set org_kind = 'OTRA', market_access = false where id = t;
  for i in 1 .. 3 loop
    insert into auth.users (id, email) values (format('18b00000-0000-4000-8000-%s', lpad(i::text, 12, '0'))::uuid,
                                               format('p%s@dieciocho.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (format('18b00000-0000-4000-8000-%s', lpad(i::text, 12, '0'))::uuid, (array[p, m, t])[i],
            format('p%s@dieciocho.test', i), 'EDITOR', 'ACTIVE');
  end loop;

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version, key_rotation_pending) values
    (tarifa, 'Tarifa', 'ACTIVO', p, now(), 1, false), (otro, 'Otro', 'ACTIVO', p, now(), 1, false);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at, inventory_scope) values
    (tarifa, p, 'ACTIVA', 'FUNDADORA', now(), 'TARIFA'), (tarifa, t, 'ACTIVA', 'FUNDADORA', now(), 'TODO'),
    (otro, p, 'ACTIVA', 'FUNDADORA', now(), 'TARIFA'), (otro, t, 'ACTIVA', 'FUNDADORA', now(), 'TODO');
  update public.circle_members set suspended_since = now() where circle_id = otro and org_id = p;
  insert into public.circle_keys (circle_id, version, key_commitment, created_by_member_id) values
    (tarifa, 1, decode(repeat('aa', 32), 'hex'), '18b00000-0000-4000-8000-000000000001'),
    (otro, 1, decode(repeat('aa', 32), 'hex'), '18b00000-0000-4000-8000-000000000001');

  -- 20.000 líneas: 5 familias × 1.000 referencias × 4 marcas, una por combinación.
  insert into public.inventory_lines (org_id, part_number, brand, quantity, status, location_country)
  select p, (array['6205', '6306', 'NU2', 'HK', '2220'])[1 + g % 5] || '-' || (g / 20) % 1000,
         (array['SKF', 'FAG', 'NSK', 'TIMKEN'])[1 + (g / 5) % 4], 10, 'PUBLISHED', 'ES'
    from generate_series(0, 19999) g;

  -- Tarifa: la mitad de los pares (referencia, marca). Otro: OTRA mitad, que T no debe ver por ahí.
  insert into public.circle_prices (owner_org_id, circle_id, part_key, brand_key, key_version, price_ciphertext,
                                    price_iv, updated_at, updated_by_member_id)
  select p, case when hashtext(k.part_key || k.brand) % 2 = 0 then tarifa else otro end, k.part_key,
         upper(btrim(k.brand)), 1, decode(repeat('9a', 80), 'hex'), decode(repeat('3c', 12), 'hex'), now(),
         '18b00000-0000-4000-8000-000000000001'
    from (select distinct part_key, brand from public.inventory_lines where org_id = p) k;
end
$$;

analyze public.inventory_lines;
analyze public.circle_prices;

create function public.t18_como(p_member uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_member::text, true);
  execute 'set local role authenticated';
end;
$$;

-- El plan de la búsqueda por prefijo, como lo arma la 0076: ¿pasa por el índice de prefijo?
create function public.t18_plan_usa_prefijo(p_pattern text) returns boolean language plpgsql as $$
declare
  j json;
begin
  execute 'explain (format json) select l.id '
       || app.search_where(p_pattern, null, null, null, null, null, null, null) into j;
  return j::text like '%inventory_lines_part_key_prefix%';
end;
$$;

create function public.t18_lineas_de_p() returns bigint language sql as $$
  select count(*) from public.inventory_lines where org_id = '18a00000-0000-4000-8000-000000000001';
$$;

grant execute on function public.t18_como(uuid), public.t18_plan_usa_prefijo(text), public.t18_lineas_de_p()
  to authenticated;

-- -----------------------------------------------------------------------------
-- 1 · La referencia llega al índice con la RLS puesta (decisión 1)
-- -----------------------------------------------------------------------------
select public.t18_como('18b00000-0000-4000-8000-000000000002');  -- M, por el mercado
do $$ begin
  assert public.t18_plan_usa_prefijo('62051%'),
    'como mercado, la búsqueda por prefijo no pasa por inventory_lines_part_key_prefix (la RLS la deja en recorrido)';
  assert (select count(*) from public.search_part_keys('6205-1')) > 0, 'M encuentra 6205-1…';
end $$;
reset role;
select public.t18_como('18b00000-0000-4000-8000-000000000003');  -- T, socia en TARIFA
do $$ begin
  assert public.t18_plan_usa_prefijo('62051%'),
    'como socia en TARIFA, la búsqueda por prefijo no pasa por inventory_lines_part_key_prefix';
  assert not public.t18_plan_usa_prefijo('%62051%'), 'el modo «contiene» no es un prefijo';
  raise notice 'OK · la búsqueda por prefijo usa el índice con la RLS, como mercado y como socia en TARIFA';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 2 · La política de inventario no llama a funciones por fila (decisión 2)
-- -----------------------------------------------------------------------------
do $$
declare
  q text := (select pg_get_expr(polqual, polrelid) from pg_policy
              where polname = 'inventory_select_cross_org' and polrelid = 'public.inventory_lines'::regclass);
begin
  assert q !~ 'app\.[a-z_]+\([^)]', 'inventory_select_cross_org llama a una función app. con argumentos: ' || q;
  assert to_regprocedure('app.tariff_line_visible(uuid,text,text)') is null, 'app.tariff_line_visible sigue ahí';
  raise notice 'OK · la política de inventario no evalúa funciones de app. por fila';
end
$$;

-- -----------------------------------------------------------------------------
-- 3 · Qué ve la socia en TARIFA: exactamente la tarifa de Tarifa (0088 decisión 4), nada de la de Otro
-- -----------------------------------------------------------------------------
do $$
declare
  esperado bigint;
begin
  select count(*) into esperado
    from public.inventory_lines l
   where l.org_id = '18a00000-0000-4000-8000-000000000001'
     and exists (select 1 from public.circle_prices cp
                  where cp.owner_org_id = l.org_id and cp.circle_id = '18c00000-0000-4000-8000-000000000001'
                    and cp.part_key = l.part_key and cp.brand_key = upper(btrim(l.brand)));
  perform set_config('t18.esperado', esperado::text, false);
  assert esperado between 5000 and 15000, format('la siembra no parte la tarifa por la mitad: %s', esperado);
end
$$;
select public.t18_como('18b00000-0000-4000-8000-000000000003');  -- T
do $$ begin
  assert public.t18_lineas_de_p() = current_setting('t18.esperado')::bigint,
    format('T ve %s líneas de P; la tarifa de Tarifa tiene %s', public.t18_lineas_de_p(), current_setting('t18.esperado'));
end $$;
reset role;
select public.t18_como('18b00000-0000-4000-8000-000000000002');  -- M
do $$ begin
  assert public.t18_lineas_de_p() = 20000, format('M, por el mercado, ve %s de 20.000', public.t18_lineas_de_p());
end $$;
reset role;
-- Al día también en Otro: entonces T ve las dos mitades.
update public.circle_members set suspended_since = null
 where circle_id = '18c00000-0000-4000-8000-000000000002' and org_id = '18a00000-0000-4000-8000-000000000001';
select public.t18_como('18b00000-0000-4000-8000-000000000003');  -- T
do $$ begin
  assert public.t18_lineas_de_p() = 20000, format('con P al día en Otro, T ve %s de 20.000', public.t18_lineas_de_p());
  raise notice 'OK · TARIFA: la socia ve la tarifa del círculo donde la dueña está al día, y solo esa';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 4 · La lista de lectura de círculos: plpgsql y el mismo resultado (decisión 3)
-- -----------------------------------------------------------------------------
do $$ begin
  assert (select l.lanname from pg_proc p join pg_language l on l.oid = p.prolang
           where p.oid = 'app.circle_read_ids()'::regprocedure) = 'plpgsql',
    'app.circle_read_ids() no es plpgsql: se replanifica en cada consulta (F-292)';
end $$;
select public.t18_como('18b00000-0000-4000-8000-000000000003');  -- T
do $$ begin
  assert (select array(select unnest(app.circle_read_ids()) order by 1))
       = (select array(select unnest(a.lectura) order by 1) from app.circle_access() a),
    'circle_read_ids() no coincide con circle_access().lectura';
  assert cardinality(app.circle_read_ids()) = 2, 'T está en dos círculos';
end $$;
reset role;
update public.members set state = 'SUSPENDED' where id = '18b00000-0000-4000-8000-000000000003';
select public.t18_como('18b00000-0000-4000-8000-000000000003');  -- T, persona suspendida
do $$ begin
  assert app.circle_read_ids() = '{}', 'una persona suspendida no tiene círculos de lectura';
  raise notice 'OK · circle_read_ids(): plpgsql, y la misma lista que circle_access()';
end $$;
reset role;

rollback;

do $$ begin raise notice 'OK · 18_rendimiento_circulos: todo en verde'; end $$;
