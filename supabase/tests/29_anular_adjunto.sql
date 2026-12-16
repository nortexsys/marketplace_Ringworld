-- =============================================================================
-- 29 · Anular un adjunto del pedido (0105)
-- =============================================================================
--
-- C5 del PO de PED-02 (13-dic-2026): un adjunto no se borra, se anula. Escenarios de la enmienda de
-- `purchase-orders/order-attachments`: anula la empresa que lo subió, una vez; la devolución no se anula; el
-- fichero, su clave y su evento de alta se quedan; el evento de anulación no lleva nada del fichero.
--
--   A Alpha (cliente): aA · B Beta (proveedora): aB · G Gamma: aG
--   P1: pedido de A a B con claves para aA y aB.
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '29a00000-0000-4000-8000-000000000001';
  b uuid := '29a00000-0000-4000-8000-000000000002';
  g uuid := '29a00000-0000-4000-8000-000000000003';
  gente text[][] := array[
    ['29b00000-0000-4000-8000-000000000001', '29a00000-0000-4000-8000-000000000001'],   -- 1 aA
    ['29b00000-0000-4000-8000-000000000003', '29a00000-0000-4000-8000-000000000002'],   -- 3 aB
    ['29b00000-0000-4000-8000-000000000005', '29a00000-0000-4000-8000-000000000003']];  -- 5 aG
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Veintinueve Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Veintinueve Beta', 'ES', 'EU', 'APPROVED'),
    (g, 'Veintinueve Gamma', 'FR', 'EU', 'APPROVED');
  for i in 1 .. 3 loop
    insert into auth.users (id, email) values (gente[i][1]::uuid, format('q%s@veintinueve.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (gente[i][1]::uuid, gente[i][2]::uuid, format('q%s@veintinueve.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '29b00000-%';

  insert into public.threads (id, org_low_id, org_high_id, created_by_org_id) values
    ('29d00000-0000-4000-8000-000000000001', least(a, b), greatest(a, b), a);
  -- Estado de partida montado a mano: desde 0111 ni una oferta nace aceptada ni un pedido sin una persona.
  alter table public.thread_items disable trigger thread_items_needs_person;
  alter table public.orders disable trigger orders_needs_person;
  insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand,
                                   quantity, estado_oferta, content_ciphertext, content_iv) values
    ('29e00000-0000-4000-8000-000000000001', '29d00000-0000-4000-8000-000000000001', b,
     '29b00000-0000-4000-8000-000000000003', 'OFERTA', '6205-2RS', 'SKF', 40, 'Aceptada',
     decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex'));
  insert into public.orders (id, origin, customer_org_id, supplier_org_id, offer_item_id, part_number, brand, quantity,
                             content_ciphertext, content_iv) values
    ('29f00000-0000-4000-8000-000000000001', 'OFERTA', a, b, '29e00000-0000-4000-8000-000000000001', '6205-2RS', 'SKF', 40,
     decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex'));
  alter table public.thread_items enable trigger thread_items_needs_person;
  alter table public.orders enable trigger orders_needs_person;
  insert into public.order_keys (order_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select '29f00000-0000-4000-8000-000000000001', m::uuid, decode(repeat('d2', 48), 'hex'), decode(repeat('e3', 12), 'hex'),
         decode(repeat('f4', 32), 'hex')
    from unnest(array['29b00000-0000-4000-8000-000000000001', '29b00000-0000-4000-8000-000000000003']) m;

  -- Tres adjuntos, como los dejaría add_order_attachment (aquí con permisos de servicio).
  insert into public.order_attachments (id, order_id, kind, storage_path, byte_size, meta_ciphertext, meta_iv,
                                        uploaded_by_member_id) values
    ('29c00000-0000-4000-8000-000000000001', '29f00000-0000-4000-8000-000000000001', 'ORDEN_COMPRA',
     '29f00000-0000-4000-8000-000000000001/29c1d000-0000-4000-8000-000000000001', 100,
     decode(repeat('5e', 40), 'hex'), decode(repeat('6f', 12), 'hex'), '29b00000-0000-4000-8000-000000000001'),
    ('29c00000-0000-4000-8000-000000000002', '29f00000-0000-4000-8000-000000000001', 'ALBARAN_FACTURA',
     '29f00000-0000-4000-8000-000000000001/29c1d000-0000-4000-8000-000000000002', 100,
     decode(repeat('5e', 40), 'hex'), decode(repeat('6f', 12), 'hex'), '29b00000-0000-4000-8000-000000000003'),
    ('29c00000-0000-4000-8000-000000000003', '29f00000-0000-4000-8000-000000000001', 'DEVOLUCION',
     '29f00000-0000-4000-8000-000000000001/29c1d000-0000-4000-8000-000000000003', 100,
     decode(repeat('5e', 40), 'hex'), decode(repeat('6f', 12), 'hex'), '29b00000-0000-4000-8000-000000000003');
  insert into public.order_attachment_keys (attachment_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select at::uuid, m::uuid, decode(repeat('d2', 48), 'hex'), decode(repeat('e3', 12), 'hex'), decode(repeat('f4', 32), 'hex')
    from unnest(array['29c00000-0000-4000-8000-000000000001', '29c00000-0000-4000-8000-000000000002',
                      '29c00000-0000-4000-8000-000000000003']) at,
         unnest(array['29b00000-0000-4000-8000-000000000001', '29b00000-0000-4000-8000-000000000003']) m;
end
$$;

create function public.t29_como(p_member text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', format('29b00000-0000-4000-8000-00000000000%s', p_member), true);
  execute 'set local role authenticated';
end;
$$;

create function public.t29_error(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end;
$$;

grant execute on function public.t29_como(text), public.t29_error(text) to authenticated, anon;

-- ── quién puede anular ───────────────────────────────────────────────────────────────────────────────────────
select public.t29_como('3');  -- aB, proveedora
do $$
declare caso text[];
begin
  foreach caso slice 1 in array array[
    ['la proveedora no anula la orden de compra del cliente',
     public.t29_error($q$select public.void_order_attachment('29c00000-0000-4000-8000-000000000001')$q$),
     'la empresa que lo subió'],
    ['el documento de devolución no se anula',
     public.t29_error($q$select public.void_order_attachment('29c00000-0000-4000-8000-000000000003')$q$),
     'no se anula'],
    ['un adjunto que no existe',
     public.t29_error($q$select public.void_order_attachment('29c00000-0000-4000-8000-0000000000ff')$q$),
     'no encontrado'],
    ['UPDATE directo sobre order_attachments',
     public.t29_error($q$update public.order_attachments set voided_at = now()
                          where id = '29c00000-0000-4000-8000-000000000002'$q$),
     'permission denied']] loop
    assert caso[2] like '%' || caso[3] || '%', format('%s: dio «%s»', caso[1], coalesce(caso[2], 'nada, pasó'));
    raise notice 'OK · rechazado: % (%)', caso[1], caso[2];
  end loop;

  perform public.void_order_attachment('29c00000-0000-4000-8000-000000000002');
  assert public.t29_error($q$select public.void_order_attachment('29c00000-0000-4000-8000-000000000002')$q$)
         like '%ya está anulado%', 'anular dos veces';
end $$;
reset role;

select public.t29_como('5');  -- aG, de fuera
do $$ begin
  assert public.t29_error($q$select public.void_order_attachment('29c00000-0000-4000-8000-000000000001')$q$)
         like '%no encontrado%', 'Gamma anula un adjunto de un pedido ajeno';
end $$;
reset role;

select public.t29_como('1');  -- aA, cliente
do $$ begin
  assert public.t29_error($q$select public.void_order_attachment('29c00000-0000-4000-8000-000000000002')$q$)
         like '%la empresa que lo subió%', 'el cliente anula el albarán de la proveedora';
  perform public.void_order_attachment('29c00000-0000-4000-8000-000000000001');
  -- El cliente ve los dos anulados, con quién los anuló, y sigue viendo sus claves.
  assert (select count(*) from public.order_attachments where voided_at is not null) = 2,
    'aA debía ver los dos adjuntos anulados';
  assert (select voided_by_member_id from public.order_attachments where id = '29c00000-0000-4000-8000-000000000002')
         = '29b00000-0000-4000-8000-000000000003', 'el albarán debía quedar anulado por aB';
  assert (select count(*) from public.order_attachment_keys) = 3, 'aA debía seguir viendo sus tres claves';
end $$;
reset role;
\echo 'OK · anular: la empresa que lo subió, una vez; ni la otra parte, ni la devolución, ni nadie de fuera'

-- ── lo que queda ──────────────────────────────────────────────────────────────────────────────────────────────
do $$ begin
  assert (select count(*) from public.order_attachments where order_id = '29f00000-0000-4000-8000-000000000001') = 3,
    'anular no debía borrar ningún adjunto';
  assert (select count(*) from public.order_attachment_keys k join public.order_attachments a on a.id = k.attachment_id
           where a.order_id = '29f00000-0000-4000-8000-000000000001') = 6, 'anular no debía borrar claves';
  assert (select array_agg(data->>'kind' order by data->>'kind') from public.order_events
           where order_id = '29f00000-0000-4000-8000-000000000001' and event = 'order.attachment_voided')
         = array['ALBARAN_FACTURA','ORDEN_COMPRA'], 'faltan los dos eventos de anulación';
  assert (select bool_and(data->>'value' in ('29c00000-0000-4000-8000-000000000001', '29c00000-0000-4000-8000-000000000002')
                          and actor_member_id is not null)
            from public.order_events where event = 'order.attachment_voided'),
    'el evento debía llevar el id del adjunto y su autor';
  assert not exists (select 1 from public.order_events e, jsonb_each_text(e.data) d
                      where e.event = 'order.attachment_voided' and d.value ~ '/|\.pdf'),
    'un evento de anulación lleva la ruta o el nombre del fichero (I-1)';
  assert not has_function_privilege('anon', 'public.void_order_attachment(uuid)', 'EXECUTE'),
    'anon ejecuta void_order_attachment';
  assert (select 'search_path=public, pg_temp' = any(proconfig) from pg_proc
           where oid = 'public.void_order_attachment(uuid)'::regprocedure), 'search_path sin fijar (T-21)';
  raise notice 'OK · anular no borra fichero, claves ni eventos; el evento solo dice el tipo y el id (I-1)';
end $$;

rollback;

\echo '29 · ANULAR ADJUNTO VERDE'
