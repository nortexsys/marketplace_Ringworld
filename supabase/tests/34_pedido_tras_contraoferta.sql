-- =============================================================================
-- 34 · Quién es cliente y quién proveedora en el pedido de una oferta (`0110`, F-310)
-- =============================================================================
-- Change `offer-order-parties` (PO, 16-dic-2026). Si la negociación nace de una consulta, la cliente es quien
-- consultó; si nace de una oferta directa, la proveedora es quien hizo la primera. Acepte quien acepte y con las
-- rondas que haya.
--
--   A Alpha (p1) · B Beta (p2). L1: línea de B, 30 unidades, cargada hace 10 h. L2: línea de A.
--   C1: consulta de A sobre L1. C2: consulta de A sobre L2, que no es de quien queda como proveedora.
--
-- Escrito por Claude Code (Sonnet 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '34a00000-0000-4000-8000-000000000001';
  b uuid := '34a00000-0000-4000-8000-000000000002';
  hilo uuid := '34d00000-0000-4000-8000-000000000001';
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Treinta y cuatro Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Treinta y cuatro Beta', 'ES', 'EU', 'APPROVED');
  for i in 1 .. 2 loop
    insert into auth.users (id, email)
    values (format('34b00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@treintaycuatro.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (format('34b00000-0000-4000-8000-00000000000%s', i)::uuid,
            case when i = 1 then a else b end, format('p%s@treintaycuatro.test', i), 'ADMIN', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '34b00000-%';

  insert into public.inventory_lines (id, org_id, part_number, brand, quantity, status, location_country, last_upload_at) values
    ('34e00000-0000-4000-8000-000000000001', b, '6205-2RS', 'SKF', 30, 'PUBLISHED', 'ES', now() - interval '10 hours'),
    ('34e00000-0000-4000-8000-000000000002', a, '6205-2RS', 'SKF', 30, 'PUBLISHED', 'ES', now() - interval '10 hours');

  insert into public.threads (id, org_low_id, org_high_id, created_by_org_id)
  values (hilo, least(a, b), greatest(a, b), a);

  for i in 1 .. 2 loop
    insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand,
                                     inventory_line_id, estado_consulta, content_ciphertext, content_iv)
    values (format('34c00000-0000-4000-8000-00000000000%s', i)::uuid, hilo, a, '34b00000-0000-4000-8000-000000000001',
            'CONSULTA', '6205-2RS', 'SKF', format('34e00000-0000-4000-8000-00000000000%s', i)::uuid, 'Pendiente',
            '\xc1', decode(repeat('0f', 12), 'hex'));
  end loop;
end
$$;

create function public.t34_id(p_n int) returns uuid language sql as $$
  select format('34f00000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
$$;

-- Una oferta Pendiente de `p_emisor` (1 = A, 2 = B) que responde a `p_consulta` (o a ninguna) y, si `p_supera` no es
-- nulo, deja esa oferta anterior superada por esta, como hace `counter_offer`.
create function public.t34_oferta(p_n int, p_emisor int, p_consulta int, p_qty int, p_supera int default null)
returns void language plpgsql as $$
begin
  insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand,
                                   quantity, estado_oferta, responds_to_item_id, content_ciphertext, content_iv)
  values (public.t34_id(p_n), '34d00000-0000-4000-8000-000000000001',
          format('34a00000-0000-4000-8000-00000000000%s', p_emisor)::uuid,
          format('34b00000-0000-4000-8000-00000000000%s', p_emisor)::uuid,
          'OFERTA', '6205-2RS', 'SKF', p_qty, 'Pendiente',
          case when p_consulta is not null then format('34c00000-0000-4000-8000-00000000000%s', p_consulta)::uuid end,
          '\xc1', decode(repeat('0f', 12), 'hex'));
  if p_supera is not null then
    update public.thread_items
       set estado_oferta = 'Superada por contraoferta', superseded_by_item_id = public.t34_id(p_n)
     where id = public.t34_id(p_supera);
  end if;
end;
$$;

-- La acepta la persona `p_i` por el UPDATE de siempre, y devuelve «proveedora cliente línea» del pedido.
create function public.t34_acepta(p_n int, p_i int) returns text language plpgsql as $$
declare v text;
begin
  perform set_config('request.jwt.claim.sub', format('34b00000-0000-4000-8000-00000000000%s', p_i), true);
  execute 'set local role authenticated';
  update public.thread_items set estado_oferta = 'Aceptada' where id = public.t34_id(p_n);
  execute 'reset role';
  select format('%s %s %s', right(o.supplier_org_id::text, 1), right(o.customer_org_id::text, 1),
                coalesce('L' || right(o.inventory_line_id::text, 1), '-'))
    into v from public.orders o where o.offer_item_id = public.t34_id(p_n);
  return v;
end;
$$;

do $$
declare v text;
begin
  -- Consulta de A, oferta de B, contraoferta de A, acepta B.
  perform public.t34_oferta(1, 2, 1, 25);
  perform public.t34_oferta(2, 1, 1, 25, 1);
  v := public.t34_acepta(2, 2);
  assert v = '2 1 L1', format('F-310: contraoferta de la cliente aceptada por la proveedora: %s', v);
  raise notice 'OK · F-310: la contraoferta de la cliente, aceptada por la proveedora, deja a cada una en su sitio';

  -- Tres rondas: B, A, B, acepta A.
  perform public.t34_oferta(3, 2, 1, 10);
  perform public.t34_oferta(4, 1, 1, 10, 3);
  perform public.t34_oferta(5, 2, 1, 10, 4);
  v := public.t34_acepta(5, 1);
  assert v = '2 1 L1', format('F-310: tres rondas: %s', v);
  raise notice 'OK · F-310: con tres rondas, la cliente sigue siendo quien consultó';

  -- Oferta directa de B, sin consulta, aceptada por A: como siempre.
  perform public.t34_oferta(6, 2, null, 5);
  v := public.t34_acepta(6, 1);
  assert v = '2 1 -', format('F-310: oferta directa: %s', v);
  raise notice 'OK · F-310: la oferta directa aceptada deja de proveedora a quien ofertó';

  -- Oferta directa de B, contraoferta de A, contra-contraoferta de B, contraoferta de A; acepta B.
  perform public.t34_oferta(7, 2, null, 5);
  perform public.t34_oferta(8, 1, null, 5, 7);
  perform public.t34_oferta(9, 2, null, 5, 8);
  perform public.t34_oferta(10, 1, null, 5, 9);
  v := public.t34_acepta(10, 2);
  assert v = '2 1 -', format('F-310: oferta directa contraofertada: %s', v);
  raise notice 'OK · F-310: en una oferta directa contraofertada, la proveedora es quien hizo la primera';

  -- La línea de la consulta no es de la proveedora: no se ata.
  perform public.t34_oferta(11, 2, 2, 5);
  v := public.t34_acepta(11, 1);
  assert v = '2 1 -', format('F-308: línea de otra empresa: %s', v);
  raise notice 'OK · F-308: no se ata una línea que no es de la proveedora';
end
$$;

rollback;

do $$ begin raise notice 'OK · 34_pedido_tras_contraoferta: todo en verde'; end $$;
