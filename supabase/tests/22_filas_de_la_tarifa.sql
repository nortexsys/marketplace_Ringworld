-- =============================================================================
-- 22 · Las filas de la tarifa propia para INV-08 (`0095`, `own_tariff_rows`)
-- =============================================================================
-- `add-trade-circles` tarea 4.3; `design.md` §7 («INV-08 abre sin filas»). Escenarios: circle-pricing/
-- circle-price-entry#8 (la pantalla abre sin filas y las da al buscar), circle-price-storage#7 y #8 (la tarifa
-- sobrevive al stock; dos almacenes, un precio) y trade-circles/partners-only-lines (el filtro «Solo socios»).
--
-- Como un miembro de verdad (rol `authenticated`, RLS encendida). Fixture `22a` (empresas), `22b` (personas),
-- `22c` (círculos), dentro de una transacción que se deshace. Los círculos y la tarifa se montan como `postgres`:
-- el banco 17 ya prueba quién escribe la tarifa; aquí solo se lee.
--
--   A Alpha (pA) · B Beta (pB)
--   Norte = A, B, clave en la versión 2 · Sur = A, B, clave en la versión 1
--   Líneas de A publicadas: 6205-2RS SKF en ES (120) y PT (40); 6206 FAG «solo socios». Un borrador 6207 NSK.
--   Tarifa de A: 6205-2RS SKF en Norte (v2) y en Sur (v1); 6205-2Z SKF en Norte en la v1 (pendiente, sin stock).
--   Tarifa de B: 6206 FAG en Norte. Línea de B: 6205-2RS SKF.
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '22a00000-0000-4000-8000-000000000001';
  b uuid := '22a00000-0000-4000-8000-000000000002';
  norte uuid := '22c00000-0000-4000-8000-000000000001';
  sur   uuid := '22c00000-0000-4000-8000-000000000002';
  pa uuid := '22b00000-0000-4000-8000-000000000001';
  pb uuid := '22b00000-0000-4000-8000-000000000002';
  cif bytea := decode(repeat('aa', 80), 'hex');
  iv  bytea := decode(repeat('bb', 12), 'hex');
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Veintidós Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Veintidós Beta', 'ES', 'EU', 'APPROVED');
  insert into auth.users (id, email) values (pa, 'pa@veintidos.test'), (pb, 'pb@veintidos.test');
  insert into public.members (id, org_id, email, role, state) values
    (pa, a, 'pa@veintidos.test', 'ADMIN', 'PENDING_REVIEW'), (pb, b, 'pb@veintidos.test', 'ADMIN', 'PENDING_REVIEW');
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex') where id in (pa, pb);

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version) values
    (norte, 'Norte', 'ACTIVO', a, now(), 2), (sur, 'Sur', 'ACTIVO', a, now(), 1);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at) values
    (norte, a, 'ACTIVA', 'FUNDADORA', now()), (norte, b, 'ACTIVA', 'FUNDADORA', now()),
    (sur, a, 'ACTIVA', 'FUNDADORA', now()), (sur, b, 'ACTIVA', 'FUNDADORA', now());
  insert into public.circle_keys (circle_id, version, key_commitment, created_by_member_id) values
    (norte, 1, decode(repeat('01', 32), 'hex'), pa), (norte, 2, decode(repeat('02', 32), 'hex'), pa),
    (sur, 1, decode(repeat('03', 32), 'hex'), pa);

  insert into public.inventory_lines (org_id, part_number, brand, quantity, location_country, product_family, status,
                                      partners_only) values
    (a, '6205-2RS', 'SKF', 120, 'ES', 'RODAMIENTO', 'PUBLISHED', false),
    (a, '6205-2RS', 'SKF', 40, 'PT', 'RODAMIENTO', 'PUBLISHED', false),
    (a, '6206', 'FAG', 10, 'ES', 'RODAMIENTO', 'PUBLISHED', true),
    (a, '6207', 'NSK', 5, 'ES', 'RODAMIENTO', 'DRAFT', false),
    (b, '6205-2RS', 'SKF', 7, 'ES', 'RODAMIENTO', 'PUBLISHED', false);

  insert into public.circle_prices (owner_org_id, circle_id, part_key, brand_key, key_version, price_ciphertext,
                                    price_iv, updated_at, updated_by_member_id) values
    (a, norte, '62052RS', 'SKF', 2, cif, iv, now(), pa),
    (a, sur, '62052RS', 'SKF', 1, cif, iv, now(), pa),
    (a, norte, '62052Z', 'SKF', 1, cif, iv, now(), pa),
    (b, norte, '6206', 'FAG', 2, cif, iv, now(), pb);
end
$$;

create function public.t22_como(p_i int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', format('22b00000-0000-4000-8000-00000000000%s', p_i), true);
  execute 'set local role authenticated';
end;
$$;
create function public.t22_fallo(p_sql text) returns boolean language plpgsql as $$
begin
  execute p_sql;
  return false;
exception when others then
  return true;
end;
$$;
create function public.t22_filas(p_q text, p_f text, p_lim int default 50, p_off int default 0)
returns text language sql as $$
  select coalesce(string_agg(part_key || '/' || brand_key || '/' || coalesce(location_country, '-')
                             || '/' || case when line_id is null then 'SIN' else 'LIN' end
                             || '/' || total_count, ' ' order by part_key, brand_key, line_id is null,
                             location_country), '')
    from public.own_tariff_rows(p_q, p_f, p_lim, p_off);
$$;
grant execute on function public.t22_fallo(text), public.t22_filas(text, text, int, int) to authenticated;

-- §1 · Sin búsqueda ni filtro, nada (decisión 2); filtro o página que no valen, error.
do $$
begin
  perform public.t22_como(1);
  if not public.t22_fallo($q$select * from public.own_tariff_rows(null, null)$q$) then
    raise exception 'FALLO §1.1: sin búsqueda ni filtro devuelve filas';
  end if;
  if not public.t22_fallo($q$select * from public.own_tariff_rows('  ', null)$q$) then
    raise exception 'FALLO §1.2: una búsqueda en blanco cuenta como búsqueda';
  end if;
  if not public.t22_fallo($q$select * from public.own_tariff_rows(null, 'PRECIO')$q$) then
    raise exception 'FALLO §1.3: acepta un filtro que no existe';
  end if;
  if not public.t22_fallo($q$select * from public.own_tariff_rows('6205', null, 500, 0)$q$) then
    raise exception 'FALLO §1.4: acepta 500 filas por página';
  end if;
  if not public.t22_fallo($q$select * from public.own_tariff_rows('6205', null, 10, -1)$q$) then
    raise exception 'FALLO §1.5: acepta un desplazamiento negativo';
  end if;
  reset role;
end
$$;

-- §2 · Buscar por referencia: las dos líneas (dos almacenes) y la referencia de la tarifa sin stock.
do $$
declare
  r text;
begin
  perform public.t22_como(1);
  r := public.t22_filas('6205', null);
  if r <> '62052RS/SKF/ES/LIN/3 62052RS/SKF/PT/LIN/3 62052Z/SKF/-/SIN/3' then
    raise exception 'FALLO §2.1: buscar 6205 da «%»', r;
  end if;
  -- La referencia se normaliza como `part_key`: «6205-2rs» es la misma.
  r := public.t22_filas('6205-2rs', null);
  if r <> '62052RS/SKF/ES/LIN/2 62052RS/SKF/PT/LIN/2' then
    raise exception 'FALLO §2.2: buscar 6205-2rs da «%»', r;
  end if;
  -- Por marca, sin distinguir mayúsculas. El borrador 6207 NSK no sale (decisión 1).
  r := public.t22_filas('fag', null);
  if r <> '6206/FAG/ES/LIN/1' then
    raise exception 'FALLO §2.3: buscar fag da «%»', r;
  end if;
  r := public.t22_filas('nsk', null);
  if r <> '' then
    raise exception 'FALLO §2.4: un borrador sale en la tarifa: «%»', r;
  end if;
  reset role;
end
$$;

-- §3 · Los cuatro filtros de trabajo.
do $$
declare
  r text;
begin
  perform public.t22_como(1);
  -- 6206 FAG no tiene precio en ningún círculo; 6205-2RS lo tiene en los dos.
  r := public.t22_filas(null, 'SIN_PRECIO');
  if r <> '6206/FAG/ES/LIN/1' then
    raise exception 'FALLO §3.1: «Sin precio en algún círculo» da «%»', r;
  end if;
  -- 6205-2Z está en la v1 de Norte, que va por la v2. La fila de Sur en la v1 es la vigente de Sur.
  r := public.t22_filas(null, 'PENDIENTES');
  if r <> '62052Z/SKF/-/SIN/1' then
    raise exception 'FALLO §3.2: «Pendientes» da «%»', r;
  end if;
  r := public.t22_filas(null, 'SIN_STOCK');
  if r <> '62052Z/SKF/-/SIN/1' then
    raise exception 'FALLO §3.3: «En tarifa, sin stock» da «%»', r;
  end if;
  r := public.t22_filas(null, 'SOLO_SOCIOS');
  if r <> '6206/FAG/ES/LIN/1' then
    raise exception 'FALLO §3.4: «Solo socios» da «%»', r;
  end if;
  -- Búsqueda y filtro a la vez: se cumplen los dos.
  r := public.t22_filas('6205', 'SIN_STOCK');
  if r <> '62052Z/SKF/-/SIN/1' then
    raise exception 'FALLO §3.5: 6205 y «Sin stock» da «%»', r;
  end if;
  reset role;
end
$$;

-- §4 · Paginación: el total es el de toda la búsqueda, no el de la página.
do $$
declare
  r text;
begin
  perform public.t22_como(1);
  r := public.t22_filas('6205', null, 2, 0);
  if r <> '62052RS/SKF/ES/LIN/3 62052RS/SKF/PT/LIN/3' then
    raise exception 'FALLO §4.1: primera página de 2 da «%»', r;
  end if;
  r := public.t22_filas('6205', null, 2, 2);
  if r <> '62052Z/SKF/-/SIN/3' then
    raise exception 'FALLO §4.2: segunda página da «%»', r;
  end if;
  reset role;
end
$$;

-- §5 · Solo lo mío: Beta no ve la tarifa ni las líneas de Alpha, aunque sean socias; Alpha no ve lo de Beta.
do $$
declare
  r text;
begin
  perform public.t22_como(2);
  r := public.t22_filas('6205', null);
  if r <> '62052RS/SKF/ES/LIN/1' then
    raise exception 'FALLO §5.1: Beta busca 6205 y obtiene «%»', r;
  end if;
  r := public.t22_filas(null, 'SIN_STOCK');
  if r <> '6206/FAG/-/SIN/1' then
    raise exception 'FALLO §5.2: el «Sin stock» de Beta es «%»', r;
  end if;
  reset role;
  perform public.t22_como(1);
  r := public.t22_filas('fag', 'SIN_STOCK');
  if r <> '' then
    raise exception 'FALLO §5.3: Alpha ve la tarifa de Beta: «%»', r;
  end if;
  reset role;
end
$$;

-- §6 · Suspendida en Sur, Alpha pierde el derecho de precio allí: «Sin precio» ya no cuenta Sur (decisión 3).
do $$
declare
  r text;
begin
  -- 6206 FAG gana precio en Norte, pero no en Sur: con derecho en los dos, sigue «sin precio en algún círculo».
  insert into public.circle_prices (owner_org_id, circle_id, part_key, brand_key, key_version, price_ciphertext,
                                    price_iv, updated_at, updated_by_member_id)
  values ('22a00000-0000-4000-8000-000000000001', '22c00000-0000-4000-8000-000000000001', '6206', 'FAG', 2,
          decode(repeat('aa', 80), 'hex'), decode(repeat('bb', 12), 'hex'), now(),
          '22b00000-0000-4000-8000-000000000001');
  perform public.t22_como(1);
  r := public.t22_filas(null, 'SIN_PRECIO');
  if r <> '6206/FAG/ES/LIN/1' then
    raise exception 'FALLO §6.1: 6206 sin precio en Sur no sale en «Sin precio»: «%»', r;
  end if;
  reset role;
  update public.circle_members set suspended_since = now()
   where circle_id = '22c00000-0000-4000-8000-000000000002' and org_id = '22a00000-0000-4000-8000-000000000001';
  perform public.t22_como(1);
  r := public.t22_filas(null, 'SIN_PRECIO');
  if r <> '' then
    raise exception 'FALLO §6.2: suspendida en Sur, «Sin precio» sigue contando Sur: «%»', r;
  end if;
  reset role;
end
$$;

-- §7 · Nadie fuera de una empresa la llama: anon no tiene EXECUTE.
do $$
begin
  if has_function_privilege('anon', 'public.own_tariff_rows(text, text, integer, integer)', 'execute') then
    raise exception 'FALLO §7.1: anon puede ejecutar own_tariff_rows';
  end if;
  if not has_function_privilege('authenticated', 'public.own_tariff_rows(text, text, integer, integer)', 'execute') then
    raise exception 'FALLO §7.2: authenticated no puede ejecutar own_tariff_rows';
  end if;
end
$$;

\echo '22 · filas de la tarifa propia: VERDE'

rollback;
