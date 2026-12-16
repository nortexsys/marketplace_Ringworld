-- =============================================================================
-- 31 · Pedidos que superan el stock publicado, para el proveedor (`0107`)
-- =============================================================================
-- Change `supplier-over-stock-notice` (PO, 15-dic-2026). Escenarios de purchase-orders/supplier-over-stock:
-- #1 (el de la tarde se marca aunque el de la mañana cupiera), #2 (entregados consumen; cancelados y devueltos no),
-- #3 (la carga siguiente vuelve a empezar), #4 (la que pide no ve nada) y #5 (ámbito por usuario: la suma es de toda
-- la empresa, pero cada uno solo ve sus pedidos).
--
-- Como un miembro de verdad (rol `authenticated`). Fixture `31a` (empresas), `31b` (personas), `31e` (líneas),
-- `31f` (pedidos), dentro de una transacción que se deshace. Los pedidos se siembran como `postgres` con su
-- `created_at`, porque el orden de llegada es lo que se prueba.
--
--   A Alpha (pide; p1) · B Beta (proveedor; p2 ADMIN, p3 EDITOR con ámbito OWN)
--   Línea L1 de B: 30 unidades, cargada hace 10 h. Línea L2 de B: 50 unidades, cargada hace 10 h.
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '31a00000-0000-4000-8000-000000000001';
  b uuid := '31a00000-0000-4000-8000-000000000002';
  norte uuid := '31c00000-0000-4000-8000-000000000001';
  l1 uuid := '31e00000-0000-4000-8000-000000000001';
  l2 uuid := '31e00000-0000-4000-8000-000000000002';
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Treinta y uno Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Treinta y uno Beta', 'ES', 'EU', 'APPROVED');
  for i in 1 .. 3 loop
    insert into auth.users (id, email)
    values (format('31b00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@treintayuno.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (format('31b00000-0000-4000-8000-00000000000%s', i)::uuid,
            case when i = 1 then a else b end, format('p%s@treintayuno.test', i),
            case when i = 2 then 'ADMIN' else 'EDITOR' end, 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '31b00000-%';

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version) values
    (norte, 'Norte', 'ACTIVO', a, now(), 1);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at) values
    (norte, a, 'ACTIVA', 'FUNDADORA', now()), (norte, b, 'ACTIVA', 'FUNDADORA', now());

  insert into public.inventory_lines (id, org_id, part_number, brand, quantity, status, location_country, last_upload_at)
  values (l1, b, '6205-2RS', 'SKF', 30, 'PUBLISHED', 'ES', now() - interval '10 hours'),
         (l2, b, '6306', 'FAG', 50, 'PUBLISHED', 'ES', now() - interval '10 hours');
end
$$;

-- Un pedido directo de A a B sobre una línea, con su `created_at`. Lo ven p1 (A) y p2 (ADMIN de B); p3 solo si se
-- le da copia de la clave.
create function public.t31_pedido(p_n int, p_line uuid, p_qty int, p_hace interval, p_status text default 'EN_CURSO')
returns uuid language plpgsql as $$
declare
  v_id uuid := format('31f00000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
begin
  insert into public.orders (id, origin, customer_org_id, supplier_org_id, circle_id, inventory_line_id, part_number,
                             brand, quantity, status, shipment_number, return_number, content_ciphertext, content_iv,
                             client_request_id, price_row_ciphertext, price_row_iv, price_row_key_version,
                             price_row_updated_at, created_at)
  select v_id, 'DIRECTO', '31a00000-0000-4000-8000-000000000001', '31a00000-0000-4000-8000-000000000002',
         '31c00000-0000-4000-8000-000000000001', l.id, l.part_number, l.brand, p_qty, p_status,
         case when p_status in ('ENTREGADO', 'DEVUELTO') then 'ENV-' || p_n end,
         case when p_status = 'DEVUELTO' then 'DEV-' || p_n end,
         decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex'), gen_random_uuid(),
         decode(repeat('c2', 64), 'hex'), decode(repeat('0f', 12), 'hex'), 1, now() - interval '1 day',
         now() - p_hace
    from public.inventory_lines l where l.id = p_line;
  return v_id;
end;
$$;

-- Los pedidos de esta prueba se montan a mano, con su estado y su fecha: sin el disparador de 0111.
alter table public.orders disable trigger orders_needs_person;

create function public.t31_como(p_i int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', format('31b00000-0000-4000-8000-00000000000%s', p_i), true);
  execute 'set local role authenticated';
end;
$$;

-- Los pedidos marcados que ve quien llama, como texto ordenado: «n:stock:pedido» por pedido.
create function public.t31_marcados() returns text language sql as $$
  select coalesce(string_agg(format('%s:%s:%s', right(order_id::text, 2)::int, stock, ordered), ' '
                             order by order_id), '')
    from public.orders_over_stock();
$$;
grant execute on function public.t31_marcados() to authenticated;

-- -----------------------------------------------------------------------------
-- #1 · El de la tarde se marca aunque el de la mañana cupiera
-- -----------------------------------------------------------------------------
select public.t31_pedido(1, '31e00000-0000-4000-8000-000000000001', 25, interval '8 hours');  -- mañana: cabe
select public.t31_pedido(2, '31e00000-0000-4000-8000-000000000001', 10, interval '2 hours');  -- tarde: 35 > 30
select public.t31_pedido(3, '31e00000-0000-4000-8000-000000000002', 50, interval '3 hours');  -- L2: justo 50, cabe

select public.t31_como(2);
do $$ begin
  assert public.t31_marcados() = '2:30:35', format('ADMIN de B: %s', public.t31_marcados());
  raise notice 'OK · supplier-over-stock#1: el pedido de la tarde supera (35 de 30); el de la mañana y el justo no';
end $$;
reset role;

-- Un pedido anterior a la carga no cuenta: la carga ya lo refleja.
select public.t31_pedido(4, '31e00000-0000-4000-8000-000000000002', 40, interval '12 hours');
select public.t31_como(2);
do $$ begin
  assert public.t31_marcados() = '2:30:35', format('con un pedido anterior a la carga: %s', public.t31_marcados());
  raise notice 'OK · supplier-over-stock#1: un pedido anterior a la última carga no suma';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- #2 · Los entregados consumen; los cancelados y devueltos no
-- -----------------------------------------------------------------------------
select public.t31_pedido(5, '31e00000-0000-4000-8000-000000000002', 30, interval '1 hour', 'CANCELADO');
select public.t31_pedido(6, '31e00000-0000-4000-8000-000000000002', 30, interval '50 minutes', 'DEVUELTO');
select public.t31_como(2);
do $$ begin
  assert public.t31_marcados() = '2:30:35', format('cancelado y devuelto no consumen: %s', public.t31_marcados());
  raise notice 'OK · supplier-over-stock#2: cancelados y devueltos no consumen stock';
end $$;
reset role;

-- El 3 (50 de L2, en curso) pasa a entregado y llega otro de 1: 51 > 50, se marca el nuevo y no el entregado.
update public.orders set status = 'ENTREGADO', shipment_number = 'ENV-3'
 where id = '31f00000-0000-4000-8000-000000000003';
select public.t31_pedido(7, '31e00000-0000-4000-8000-000000000002', 1, interval '30 minutes');
select public.t31_como(2);
do $$ begin
  assert public.t31_marcados() = '2:30:35 7:50:51', format('entregado consume: %s', public.t31_marcados());
  raise notice 'OK · supplier-over-stock#2: un entregado consume stock y no se marca él';
end $$;
reset role;

-- Una línea que la carga quitó publica 0: su pedido en curso, posterior a su última carga, la supera.
update public.inventory_lines set status = 'DELETED' where id = '31e00000-0000-4000-8000-000000000002';
select public.t31_como(2);
do $$ begin
  assert public.t31_marcados() = '2:30:35 7:0:51', format('línea quitada: %s', public.t31_marcados());
  raise notice 'OK · supplier-over-stock#2: una línea que ya no se publica cuenta con stock 0';
end $$;
reset role;
update public.inventory_lines set status = 'PUBLISHED' where id = '31e00000-0000-4000-8000-000000000002';

-- -----------------------------------------------------------------------------
-- #3 · La carga siguiente vuelve a empezar
-- -----------------------------------------------------------------------------
update public.inventory_lines set last_upload_at = now() - interval '1 hour', quantity = 30
 where id = '31e00000-0000-4000-8000-000000000001';
select public.t31_como(2);
do $$ begin
  assert public.t31_marcados() = '7:50:51', format('tras recargar L1: %s', public.t31_marcados());
  raise notice 'OK · supplier-over-stock#3: tras la carga de L1 su cuenta empieza de cero';
end $$;
reset role;

-- Y vuelve a contar lo que llega después: 31 > 30.
select public.t31_pedido(8, '31e00000-0000-4000-8000-000000000001', 31, interval '5 minutes');
select public.t31_como(2);
do $$ begin
  assert public.t31_marcados() = '7:50:51 8:30:31', format('pedido tras la carga: %s', public.t31_marcados());
  raise notice 'OK · supplier-over-stock#3: un pedido posterior a la carga vuelve a contar';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- #4 · La empresa que pide no ve nada
-- -----------------------------------------------------------------------------
select public.t31_como(1);
do $$ begin
  assert public.t31_marcados() = '', format('A, que pide: %s', public.t31_marcados());
  raise notice 'OK · supplier-over-stock#4: la empresa que pide no recibe ningún pedido marcado';
end $$;
reset role;

-- Ni nadie sin sesión: anon no puede llamarla.
set local role anon;
do $$ begin
  begin
    perform public.orders_over_stock();
    raise exception 'anon pudo llamar a orders_over_stock';
  exception when insufficient_privilege then
    raise notice 'OK · supplier-over-stock#4: anon no puede llamar a orders_over_stock';
  end;
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- #5 · Ámbito por usuario: la suma es de toda la empresa, cada uno ve solo sus pedidos
-- -----------------------------------------------------------------------------
update public.organizations set visibility_scope_enabled = true where id = '31a00000-0000-4000-8000-000000000002';
update public.members set visibility_scope = 'OWN' where id = '31b00000-0000-4000-8000-000000000003';
-- p3 tiene copia de la clave del 8, no la del 7.
insert into public.order_keys (order_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
values ('31f00000-0000-4000-8000-000000000008', '31b00000-0000-4000-8000-000000000003',
        decode(repeat('d2', 48), 'hex'), decode(repeat('e3', 12), 'hex'), decode(repeat('f4', 32), 'hex'));
select public.t31_como(3);
do $$ begin
  assert public.t31_marcados() = '8:30:31', format('EDITOR con ámbito OWN: %s', public.t31_marcados());
  raise notice 'OK · supplier-over-stock#5: con ámbito por usuario solo ve el pedido que le llegó';
end $$;
reset role;
select public.t31_como(2);
do $$ begin
  assert public.t31_marcados() = '7:50:51 8:30:31', format('ADMIN con ámbito: %s', public.t31_marcados());
  raise notice 'OK · supplier-over-stock#5: el ADMIN sigue viéndolos todos';
end $$;
reset role;

-- La función no escribe: el stock no se ha tocado.
do $$ begin
  assert (select quantity from public.inventory_lines where id = '31e00000-0000-4000-8000-000000000002') = 50,
    'el stock de L2 ha cambiado';
  raise notice 'OK · supplier-over-stock: avisar no descuenta stock';
end $$;

rollback;

do $$ begin raise notice 'OK · 31_pedidos_sobre_stock: todo en verde'; end $$;

alter table public.orders enable trigger orders_needs_person;
