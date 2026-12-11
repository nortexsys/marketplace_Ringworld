-- =============================================================================
-- 27 · Pedido directo (0100)
-- =============================================================================
--
-- `add-purchase-orders` 1.2. Escenarios: `purchase-orders/direct-order#1-8` (T-11, T-35, I-K6, I-K11, I-4),
-- `order-visibility#3-4` (destinatarios del pedido directo) y la parte de `order-privileges` de la función.
--
--   A Alpha (cliente; ámbito por usuario ENCENDIDO): aA ADMIN, eA y fA EDITOR
--   B Beta (proveedora; ámbito apagado): aB ADMIN, eB EDITOR · G Gamma: aG
--   Norte = A, B, G (clave v1) · Sur = A, B (clave v1)
--   Línea L1 de B (6205-2RS SKF) con precio en Norte y en Sur; línea L2 de B sin precio; línea L3 de A con precio.
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '27a00000-0000-4000-8000-000000000001';
  b uuid := '27a00000-0000-4000-8000-000000000002';
  g uuid := '27a00000-0000-4000-8000-000000000003';
  norte uuid := '27c00000-0000-4000-8000-000000000001';
  sur   uuid := '27c00000-0000-4000-8000-000000000002';
  gente text[][] := array[
    ['27b00000-0000-4000-8000-000000000001', '27a00000-0000-4000-8000-000000000001'],   -- 1 aA
    ['27b00000-0000-4000-8000-000000000002', '27a00000-0000-4000-8000-000000000001'],   -- 2 eA
    ['27b00000-0000-4000-8000-000000000006', '27a00000-0000-4000-8000-000000000001'],   -- 6 fA
    ['27b00000-0000-4000-8000-000000000003', '27a00000-0000-4000-8000-000000000002'],   -- 3 aB
    ['27b00000-0000-4000-8000-000000000004', '27a00000-0000-4000-8000-000000000002'],   -- 4 eB
    ['27b00000-0000-4000-8000-000000000005', '27a00000-0000-4000-8000-000000000003']];  -- 5 aG
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Veintisiete Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Veintisiete Beta', 'ES', 'EU', 'APPROVED'),
    (g, 'Veintisiete Gamma', 'FR', 'EU', 'APPROVED');
  update public.organizations set visibility_scope_enabled = true where id = a;

  for i in 1 .. 6 loop
    insert into auth.users (id, email) values (gente[i][1]::uuid, format('p%s@veintisiete.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (gente[i][1]::uuid, gente[i][2]::uuid, format('p%s@veintisiete.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '27b00000-%';
  update public.members set visibility_scope = case role when 'ADMIN' then 'ORG_METADATA' else 'OWN' end
   where id::text like '27b00000-%';
  assert (select role from public.members where id = '27b00000-0000-4000-8000-000000000001') = 'ADMIN', 'aA es ADMIN';
  assert (select role from public.members where id = '27b00000-0000-4000-8000-000000000003') = 'ADMIN', 'aB es ADMIN';

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version) values
    (norte, 'Norte', 'ACTIVO', a, now(), 1), (sur, 'Sur', 'ACTIVO', a, now(), 1);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at) values
    (norte, a, 'ACTIVA', 'FUNDADORA', now()), (norte, b, 'ACTIVA', 'FUNDADORA', now()),
    (norte, g, 'ACTIVA', 'FUNDADORA', now()),
    (sur, a, 'ACTIVA', 'FUNDADORA', now()), (sur, b, 'ACTIVA', 'FUNDADORA', now());
  insert into public.circle_keys (circle_id, version, key_commitment, created_by_member_id) values
    (norte, 1, decode(repeat('11', 32), 'hex'), '27b00000-0000-4000-8000-000000000001'),
    (sur, 1, decode(repeat('22', 32), 'hex'), '27b00000-0000-4000-8000-000000000001');

  insert into public.inventory_lines (id, org_id, part_number, brand, quantity, status, location_country) values
    ('27e00000-0000-4000-8000-000000000001', b, '6205-2RS', 'SKF', 100, 'PUBLISHED', 'ES'),
    ('27e00000-0000-4000-8000-000000000002', b, '6306', 'FAG', 30, 'PUBLISHED', 'ES'),
    ('27e00000-0000-4000-8000-000000000003', a, '6205-2RS', 'SKF', 10, 'PUBLISHED', 'ES');

  insert into public.circle_prices (owner_org_id, circle_id, part_key, brand_key, key_version, price_ciphertext,
                                    price_iv, updated_at, updated_by_member_id) values
    (b, norte, '62052RS', 'SKF', 1, decode(repeat('aa', 80), 'hex'), decode(repeat('a1', 12), 'hex'),
     '2026-12-10 10:00:00.123456+00', '27b00000-0000-4000-8000-000000000003'),
    (b, sur, '62052RS', 'SKF', 1, decode(repeat('bb', 80), 'hex'), decode(repeat('b1', 12), 'hex'),
     '2026-12-10 10:00:00.123456+00', '27b00000-0000-4000-8000-000000000003'),
    (a, norte, '62052RS', 'SKF', 1, decode(repeat('cc', 80), 'hex'), decode(repeat('c1', 12), 'hex'),
     '2026-12-10 10:00:00.123456+00', '27b00000-0000-4000-8000-000000000001');
end
$$;

create function public.t27_como(p_member text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', format('27b00000-0000-4000-8000-00000000000%s', p_member), true);
  execute 'set local role authenticated';
end;
$$;

-- Claves para estos miembros (por número), en el formato de p_keys.
create function public.t27_claves(p_quien text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('member_id', format('27b00000-0000-4000-8000-00000000000%s', q),
                                      'wrapped_cek', repeat('d2', 48), 'wrap_iv', repeat('e3', 12),
                                      'ephemeral_pubkey', repeat('f4', 32)))
    from unnest(string_to_array(p_quien, ',')) q;
$$;

-- Llama a create_direct_order con la fila de L1 en Norte salvo lo que se cambie; devuelve el id o el error.
create function public.t27_pedir(
  p_peticion text, p_linea text default '1', p_circulo text default 'norte', p_cifrado text default repeat('aa', 80),
  p_version integer default 1, p_updated_at timestamptz default '2026-12-10 10:00:00.123456+00',
  p_quien text default '1,2,3,4', p_cantidad integer default 25, p_iv text default repeat('a1', 12))
returns text language plpgsql as $$
begin
  return public.create_direct_order(
    format('27e00000-0000-4000-8000-00000000000%s', p_linea)::uuid,
    case p_circulo when 'norte' then '27c00000-0000-4000-8000-000000000001'::uuid
                   when 'sur' then '27c00000-0000-4000-8000-000000000002'::uuid end,
    p_cantidad, format('27f00000-0000-4000-8000-%s', lpad(p_peticion, 12, '0'))::uuid,
    p_cifrado, p_iv, p_version, p_updated_at, repeat('9a', 64), repeat('0b', 12),
    public.t27_claves(p_quien))::text;
exception when others then
  return 'ERROR: ' || sqlerrm;
end;
$$;

grant execute on function public.t27_como(text), public.t27_claves(text),
  public.t27_pedir(text, text, text, text, integer, timestamptz, text, integer, text) to authenticated;

-- ── direct-order#1 · el pedido directo ───────────────────────────────────────────────────────────────────────
select public.t27_como('2');  -- eA, editor de Alpha con ámbito
do $$
declare id1 text := public.t27_pedir('1'); id2 text; r public.orders%rowtype;
begin
  assert id1 not like 'ERROR%', format('el pedido directo debía crearse: %s', id1);
  select * into r from public.orders where id = id1::uuid;
  assert r.origin = 'DIRECTO' and r.status = 'EN_CURSO' and r.quantity = 25, 'origen, estado o cantidad';
  assert r.circle_id = '27c00000-0000-4000-8000-000000000001', 'el ámbito es Norte';
  assert r.customer_org_id = '27a00000-0000-4000-8000-000000000001' and r.supplier_org_id = '27a00000-0000-4000-8000-000000000002',
    'cliente Alpha, proveedora Beta';
  assert (r.part_number, r.brand) = ('6205-2RS', 'SKF'), 'referencia y marca de la línea';
  assert r.price_row_ciphertext = decode(repeat('aa', 80), 'hex') and r.price_row_iv = decode(repeat('a1', 12), 'hex')
     and r.price_row_key_version = 1 and r.price_row_updated_at = '2026-12-10 10:00:00.123456+00',
    'la copia de la fila no es la de Norte';
  assert r.content_ciphertext = decode(repeat('9a', 64), 'hex'), 'el precio propio del pedido';
  raise notice 'OK · direct-order#1: nace En curso, ámbito Norte, con la copia exacta de la fila y su propio contenido';

  id2 := public.t27_pedir('1');
  assert id2 = id1, format('el reintento devolvió %s en vez de %s', id2, id1);
  raise notice 'OK · direct-order#6: un reintento con el mismo identificador no duplica (I-4)';
end
$$;
reset role;
do $$ begin
  assert (select count(*) from public.orders where client_request_id::text like '27f00000-%') = 1, 'un solo pedido';
  assert (select count(*) from public.order_keys k join public.orders o on o.id = k.order_id
           where o.client_request_id::text like '27f00000-%') = 4, 'cuatro claves: eA, aA, aB, eB';
end $$;

-- ── direct-order#2-5 y #8 · los rechazos, todos con el mismo error (T-35) ────────────────────────────────────
select public.t27_como('2');
do $$
declare
  esperado constant text := 'ERROR: Esa línea no tiene precio de socio en este círculo.';
  caso text[]; dio text;
begin
  foreach caso slice 1 in array array[
    ['#2 cifrado inventado',              public.t27_pedir('2', p_cifrado => repeat('ee', 80))],
    ['#2 iv distinto',                    public.t27_pedir('3', p_iv => repeat('ee', 12))],
    ['#2 fila de otro momento (T-13)',    public.t27_pedir('4', p_updated_at => '2026-12-10 09:00:00+00')],
    ['#8 la fila de Sur con Norte',       public.t27_pedir('5', p_cifrado => repeat('bb', 80))],
    ['#3 línea sin precio',               public.t27_pedir('6', p_linea => '2')],
    ['#4 versión de clave anterior',      public.t27_pedir('7', p_version => 0)],
    ['#5 línea de la propia Alpha',       public.t27_pedir('8', p_linea => '3', p_cifrado => repeat('cc', 80), p_iv => repeat('c1', 12))],
    ['#5 círculo que no existe',          public.t27_pedir('9', p_circulo => 'otro')]] loop
    assert caso[2] = esperado, format('%s: dio «%s»', caso[1], caso[2]);
    raise notice 'OK · direct-order%: rechazado con el error de siempre', caso[1];
  end loop;
end
$$;
reset role;

-- Con la rotación pendiente (I-K11), Alpha suspendida, el círculo suspendido o Gamma fuera de Sur: el mismo error.
update public.circles set key_rotation_pending = true where id = '27c00000-0000-4000-8000-000000000001';
select public.t27_como('2');
do $$ begin
  assert public.t27_pedir('10') = 'ERROR: Esa línea no tiene precio de socio en este círculo.', 'direct-order#4: rotación pendiente';
end $$;
reset role;
update public.circles set key_rotation_pending = false where id = '27c00000-0000-4000-8000-000000000001';

update public.circle_members set suspended_since = now()
 where circle_id = '27c00000-0000-4000-8000-000000000001' and org_id = '27a00000-0000-4000-8000-000000000001';
select public.t27_como('2');
do $$ begin
  assert public.t27_pedir('11') = 'ERROR: Esa línea no tiene precio de socio en este círculo.', 'direct-order#5: Alpha suspendida';
end $$;
reset role;
update public.circle_members set suspended_since = null
 where circle_id = '27c00000-0000-4000-8000-000000000001' and org_id = '27a00000-0000-4000-8000-000000000001';

update public.circle_members set suspended_since = now()
 where circle_id = '27c00000-0000-4000-8000-000000000001' and org_id = '27a00000-0000-4000-8000-000000000002';
select public.t27_como('2');
do $$ begin
  assert public.t27_pedir('12') = 'ERROR: Esa línea no tiene precio de socio en este círculo.',
    'direct-order#5: la proveedora suspendida (sin derecho de precio)';
end $$;
reset role;
update public.circle_members set suspended_since = null
 where circle_id = '27c00000-0000-4000-8000-000000000001' and org_id = '27a00000-0000-4000-8000-000000000002';

update public.circles set status = 'SUSPENDIDO' where id = '27c00000-0000-4000-8000-000000000001';
select public.t27_como('2');
do $$ begin
  assert public.t27_pedir('13') = 'ERROR: Esa línea no tiene precio de socio en este círculo.', 'direct-order#5: Norte SUSPENDIDO';
end $$;
reset role;
update public.circles set status = 'ACTIVO' where id = '27c00000-0000-4000-8000-000000000001';

select public.t27_como('5');  -- aG: no está en Sur
do $$ begin
  assert public.t27_pedir('14', p_circulo => 'sur', p_cifrado => repeat('bb', 80), p_iv => repeat('b1', 12), p_quien => '5,1,3,4')
         = 'ERROR: Esa línea no tiene precio de socio en este círculo.', 'direct-order#5: Gamma fuera de Sur';
end $$;
reset role;
\echo 'OK · direct-order#4-5: rotación, suspensión, círculo suspendido y fuera del círculo, con el mismo error'

-- ── direct-order#8 · en Sur, al precio de Sur ────────────────────────────────────────────────────────────────
select public.t27_como('1');  -- aA
do $$
declare id_sur text := public.t27_pedir('15', p_circulo => 'sur', p_cifrado => repeat('bb', 80), p_iv => repeat('b1', 12),
                                       p_quien => '1,3,4');
begin
  assert id_sur not like 'ERROR%', format('el pedido en Sur debía crearse: %s', id_sur);
  assert (select price_row_ciphertext from public.orders where id = id_sur::uuid) = decode(repeat('bb', 80), 'hex'),
    'el pedido de Sur no copia la fila de Sur';
  raise notice 'OK · direct-order#8: socia en dos círculos, pide en uno al precio de ese';
end $$;
reset role;

-- ── order-visibility#4 · la base comprueba los destinatarios ────────────────────────────────────────────────
select public.t27_como('2');
do $$
declare caso text[];
begin
  foreach caso slice 1 in array array[
    ['falta eB, de la proveedora',       public.t27_pedir('20', p_quien => '2,1,3')],
    ['falta el ADMIN de Beta',           public.t27_pedir('21', p_quien => '2,1,4')],
    ['falta el ADMIN de Alpha',          public.t27_pedir('22', p_quien => '2,3,4')],
    ['falta quien pide',                 public.t27_pedir('23', p_quien => '1,3,4')],
    ['un compañero que no participa',    public.t27_pedir('24', p_quien => '2,1,3,4,6')],
    ['alguien de Gamma',                 public.t27_pedir('25', p_quien => '2,1,3,4,5')]] loop
    assert caso[2] like 'ERROR%', format('%s: debía rechazarse y dio %s', caso[1], caso[2]);
    raise notice 'OK · order-visibility#4: % (%)', caso[1], caso[2];
  end loop;
  assert public.t27_pedir('26', p_cantidad => 0) like 'ERROR%cantidad%', 'cantidad cero';
end
$$;
reset role;

-- ── order-visibility#3 · quién ve el pedido directo ─────────────────────────────────────────────────────────
do $$
declare quien text; n int;
begin
  foreach quien in array array['1:2', '2:1', '6:0', '3:2', '4:2', '5:0'] loop
    perform public.t27_como(split_part(quien, ':', 1));
    select count(*) into n from public.orders where client_request_id::text like '27f00000-%';
    execute 'reset role';
    assert n = split_part(quien, ':', 2)::int,
      format('el miembro %s ve %s pedidos directos y debía ver %s', split_part(quien, ':', 1), n, split_part(quien, ':', 2));
  end loop;
  raise notice 'OK · order-visibility#3: en Alpha quien pide y el ADMIN; en Beta toda la empresa; nadie de fuera';
end
$$;

-- ── direct-order#7 · el pedido no cambia con el inventario ───────────────────────────────────────────────────
update public.circle_prices set price_ciphertext = decode(repeat('ab', 80), 'hex'), updated_at = now()
 where circle_id = '27c00000-0000-4000-8000-000000000001' and owner_org_id = '27a00000-0000-4000-8000-000000000002';
update public.inventory_lines set status = 'DELETED' where id = '27e00000-0000-4000-8000-000000000001';
do $$ begin
  assert (select price_row_ciphertext from public.orders where client_request_id = '27f00000-0000-4000-8000-000000000001')
         = decode(repeat('aa', 80), 'hex'), 'el pedido cambió con la tarifa';
  raise notice 'OK · direct-order#7: el pedido conserva su copia aunque cambien la tarifa o la línea';
end $$;

-- ── order-privileges · la función ────────────────────────────────────────────────────────────────────────────
do $$
declare f text := 'public.create_direct_order(uuid,uuid,integer,uuid,text,text,integer,timestamp with time zone,text,text,jsonb,text)';
begin
  assert not has_function_privilege('anon', f, 'EXECUTE'), 'anon ejecuta create_direct_order';
  assert has_function_privilege('authenticated', f, 'EXECUTE'), 'authenticated no ejecuta create_direct_order';
  assert (select p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search\_path=%')
            from pg_proc p where p.oid = f::regprocedure), 'create_direct_order no es definer con search_path';
  raise notice 'OK · order-privileges: create_direct_order';
end $$;

\echo '27 · PEDIDO DIRECTO VERDE'
rollback;
