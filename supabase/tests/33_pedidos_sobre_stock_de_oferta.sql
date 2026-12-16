-- =============================================================================
-- 33 · Los pedidos que nacen de una oferta también cuentan en el aviso de stock (`0109`, F-308)
-- =============================================================================
-- La oferta no lleva línea (check de `0003`); la lleva la consulta a la que responde, y las contraofertas heredan
-- esa consulta. El pedido toma la línea de ahí, solo si es de la empresa que queda como proveedora.
--
--   A Alpha (pide; p1) · B Beta (proveedora; p2 ADMIN)
--   L1: línea de B, 30 unidades, cargada hace 10 h. Consulta C1 de A sobre L1; consulta C2 de A sin línea.
--
-- Escrito por Claude Code (Sonnet 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '33a00000-0000-4000-8000-000000000001';
  b uuid := '33a00000-0000-4000-8000-000000000002';
  hilo uuid := '33d00000-0000-4000-8000-000000000001';
  l1 uuid := '33e00000-0000-4000-8000-000000000001';
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Treinta y tres Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Treinta y tres Beta', 'ES', 'EU', 'APPROVED');
  for i in 1 .. 2 loop
    insert into auth.users (id, email)
    values (format('33b00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@treintaytres.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (format('33b00000-0000-4000-8000-00000000000%s', i)::uuid,
            case when i = 1 then a else b end, format('p%s@treintaytres.test', i), 'ADMIN', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '33b00000-%';

  insert into public.inventory_lines (id, org_id, part_number, brand, quantity, status, location_country, last_upload_at)
  values (l1, b, '6205-2RS', 'SKF', 30, 'PUBLISHED', 'ES', now() - interval '10 hours');

  insert into public.threads (id, org_low_id, org_high_id, created_by_org_id)
  values (hilo, least(a, b), greatest(a, b), a);

  insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand,
                                   inventory_line_id, estado_consulta, content_ciphertext, content_iv) values
    ('33c00000-0000-4000-8000-000000000001', hilo, a, '33b00000-0000-4000-8000-000000000001', 'CONSULTA', '6205-2RS', 'SKF',
     l1, 'Pendiente', '\xc1', decode(repeat('0f', 12), 'hex')),
    ('33c00000-0000-4000-8000-000000000002', hilo, a, '33b00000-0000-4000-8000-000000000001', 'CONSULTA', '6306', 'FAG',
     null, 'Pendiente', '\xc1', decode(repeat('0f', 12), 'hex'));
end
$$;

-- Una oferta Pendiente (de `p_emisor`: 1 = A, 2 = B) que responde a la consulta `p_consulta`, o a ninguna.
create function public.t33_oferta(p_n int, p_emisor int, p_consulta int, p_qty int) returns uuid language sql as $$
  insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand,
                                   quantity, estado_oferta, responds_to_item_id, content_ciphertext, content_iv)
  values (format('33f00000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid,
          '33d00000-0000-4000-8000-000000000001',
          format('33a00000-0000-4000-8000-00000000000%s', p_emisor)::uuid,
          format('33b00000-0000-4000-8000-00000000000%s', p_emisor)::uuid,
          'OFERTA', '6205-2RS', 'SKF', p_qty, 'Pendiente',
          case when p_consulta is not null then format('33c00000-0000-4000-8000-00000000000%s', p_consulta)::uuid end,
          '\xc1', decode(repeat('0f', 12), 'hex'))
  returning id;
$$;

-- La acepta la persona `p_i` por el UPDATE de siempre.
create function public.t33_acepta(p_n int, p_i int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', format('33b00000-0000-4000-8000-00000000000%s', p_i), true);
  execute 'set local role authenticated';
  update public.thread_items set estado_oferta = 'Aceptada'
   where id = format('33f00000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
  execute 'reset role';
end;
$$;

create function public.t33_pedido(p_n int) returns public.orders language sql as $$
  select * from public.orders where offer_item_id = format('33f00000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
$$;

-- -----------------------------------------------------------------------------
-- 1 · La oferta que responde a una consulta sobre L1 deja el pedido atado a L1
-- -----------------------------------------------------------------------------
select public.t33_oferta(1, 2, 1, 25);
select public.t33_acepta(1, 1);
do $$ begin
  assert (public.t33_pedido(1)).id is not null, 'aceptar la oferta no creó el pedido';
  assert (public.t33_pedido(1)).inventory_line_id = '33e00000-0000-4000-8000-000000000001',
    'F-308: el pedido nacido de la oferta no lleva la línea de su consulta';
  raise notice 'OK · F-308: el pedido nacido de una oferta lleva la línea de su consulta';
end $$;

-- -----------------------------------------------------------------------------
-- 2 · Y suma con los demás: 25 por oferta + 10 después, sobre 30 publicadas, avisa
-- -----------------------------------------------------------------------------
select public.t33_oferta(2, 2, 1, 10);
select public.t33_acepta(2, 1);
-- Dentro de una transacción `now()` no avanza, así que los dos llegan a la vez y desempata el id: se marca uno de
-- los dos, con la suma entera. El orden de llegada ya lo prueba el banco 31.
do $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub', '33b00000-0000-4000-8000-000000000002', true);
  execute 'set local role authenticated';
  select string_agg(format('%s:%s', stock, ordered), ' ') into v from public.orders_over_stock();
  execute 'reset role';
  assert v = '30:35', format('F-308: marcados %s', coalesce(v, 'ninguno'));
  raise notice 'OK · F-308: los pedidos de oferta cuentan en el aviso de stock (35 de 30)';
end $$;

-- -----------------------------------------------------------------------------
-- 3 · Sin consulta, o con una consulta sin línea, no se adivina
-- -----------------------------------------------------------------------------
select public.t33_oferta(3, 2, null, 5);
select public.t33_acepta(3, 1);
select public.t33_oferta(4, 2, 2, 5);
select public.t33_acepta(4, 1);
do $$ begin
  assert (public.t33_pedido(3)).id is not null and (public.t33_pedido(3)).inventory_line_id is null, 'oferta directa';
  assert (public.t33_pedido(4)).id is not null and (public.t33_pedido(4)).inventory_line_id is null, 'consulta sin línea';
  raise notice 'OK · F-308: sin consulta o sin línea en la consulta, el pedido queda sin línea';
end $$;

-- -----------------------------------------------------------------------------
-- 4 · Nunca una línea que no sea de la empresa que queda como proveedora
-- -----------------------------------------------------------------------------
select public.t33_oferta(5, 1, 1, 5);
select public.t33_acepta(5, 2);
do $$ begin
  assert (public.t33_pedido(5)).inventory_line_id is null, 'el pedido lleva una línea que no es de su proveedora';
  raise notice 'OK · F-308: no se ata una línea de otra empresa';
end $$;

rollback;

do $$ begin raise notice 'OK · 33_pedidos_sobre_stock_de_oferta: todo en verde'; end $$;
