-- =============================================================================
-- 28 · Adjuntos del pedido (0101)
-- =============================================================================
--
-- `add-purchase-orders` 1.3. Escenarios: `purchase-orders/order-attachments#1-4` (T-41, ADR-003 I-8: lo que ve
-- la base es el sobre, no el documento), `order-states#3` (la devolución con su documento) y la parte de
-- `order-privileges` del almacenamiento. El almacenamiento es el stub de `00_auth_stub.sql`, con la forma de
-- Supabase y privilegios abiertos: lo que se mide son las POLÍTICAS.
--
--   A Alpha (cliente): aA ADMIN, eA EDITOR · B Beta (proveedora): aB ADMIN · G Gamma: aG
--   P1: pedido de A a B con claves para aA, eA y aB. P2: pedido de A a G (aB no lo ve).
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '28a00000-0000-4000-8000-000000000001';
  b uuid := '28a00000-0000-4000-8000-000000000002';
  g uuid := '28a00000-0000-4000-8000-000000000003';
  gente text[][] := array[
    ['28b00000-0000-4000-8000-000000000001', '28a00000-0000-4000-8000-000000000001'],   -- 1 aA
    ['28b00000-0000-4000-8000-000000000002', '28a00000-0000-4000-8000-000000000001'],   -- 2 eA
    ['28b00000-0000-4000-8000-000000000003', '28a00000-0000-4000-8000-000000000002'],   -- 3 aB
    ['28b00000-0000-4000-8000-000000000005', '28a00000-0000-4000-8000-000000000003']];  -- 5 aG
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Veintiocho Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Veintiocho Beta', 'ES', 'EU', 'APPROVED'),
    (g, 'Veintiocho Gamma', 'FR', 'EU', 'APPROVED');
  for i in 1 .. 4 loop
    insert into auth.users (id, email) values (gente[i][1]::uuid, format('p%s@veintiocho.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (gente[i][1]::uuid, gente[i][2]::uuid, format('p%s@veintiocho.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '28b00000-%';

  -- Los pedidos, como los dejaría el trigger de origen (aquí con permisos de servicio).
  insert into public.threads (id, org_low_id, org_high_id, created_by_org_id) values
    ('28d00000-0000-4000-8000-000000000001', least(a, b), greatest(a, b), a),
    ('28d00000-0000-4000-8000-000000000002', least(a, g), greatest(a, g), a);
  -- Estado de partida montado a mano: desde 0111 ni una oferta nace aceptada ni un pedido sin una persona.
  alter table public.thread_items disable trigger thread_items_needs_person;
  alter table public.orders disable trigger orders_needs_person;
  insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand,
                                   quantity, estado_oferta, content_ciphertext, content_iv) values
    ('28e00000-0000-4000-8000-000000000001', '28d00000-0000-4000-8000-000000000001', b,
     '28b00000-0000-4000-8000-000000000003', 'OFERTA', '6205-2RS', 'SKF', 40, 'Aceptada',
     decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex')),
    ('28e00000-0000-4000-8000-000000000002', '28d00000-0000-4000-8000-000000000002', g,
     '28b00000-0000-4000-8000-000000000005', 'OFERTA', '6306', 'FAG', 5, 'Aceptada',
     decode(repeat('c2', 64), 'hex'), decode(repeat('0f', 12), 'hex'));
  insert into public.orders (id, origin, customer_org_id, supplier_org_id, offer_item_id, part_number, brand, quantity,
                             content_ciphertext, content_iv) values
    ('28f00000-0000-4000-8000-000000000001', 'OFERTA', a, b, '28e00000-0000-4000-8000-000000000001', '6205-2RS', 'SKF', 40,
     decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex')),
    ('28f00000-0000-4000-8000-000000000002', 'OFERTA', a, g, '28e00000-0000-4000-8000-000000000002', '6306', 'FAG', 5,
     decode(repeat('c2', 64), 'hex'), decode(repeat('0f', 12), 'hex'));
  alter table public.thread_items enable trigger thread_items_needs_person;
  alter table public.orders enable trigger orders_needs_person;
  insert into public.order_keys (order_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select '28f00000-0000-4000-8000-000000000001', m::uuid, decode(repeat('d2', 48), 'hex'), decode(repeat('e3', 12), 'hex'),
         decode(repeat('f4', 32), 'hex')
    from unnest(array['28b00000-0000-4000-8000-000000000001', '28b00000-0000-4000-8000-000000000002',
                      '28b00000-0000-4000-8000-000000000003']) m;
end
$$;

create function public.t28_como(p_member text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', format('28b00000-0000-4000-8000-00000000000%s', p_member), true);
  execute 'set local role authenticated';
end;
$$;

create function public.t28_error(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return null;
exception when others then
  return sqlerrm;
end;
$$;

create function public.t28_claves(p_quien text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('member_id', format('28b00000-0000-4000-8000-00000000000%s', q),
                                      'wrapped_cek', repeat('d2', 48), 'wrap_iv', repeat('e3', 12),
                                      'ephemeral_pubkey', repeat('f4', 32)))
    from unnest(string_to_array(p_quien, ',')) q;
$$;

create function public.t28_ruta(p_pedido text, p_fichero text) returns text language sql as $$
  select format('28f00000-0000-4000-8000-00000000000%s/28a1d000-0000-4000-8000-%s', p_pedido, lpad(p_fichero, 12, '0'));
$$;

grant execute on function public.t28_como(text), public.t28_error(text), public.t28_claves(text), public.t28_ruta(text, text)
  to authenticated, anon;

-- ── el bucket ────────────────────────────────────────────────────────────────────────────────────────────────
do $$ begin
  assert (select not public and file_size_limit between 10485760 and 10485760 + 4096
            from storage.buckets where id = 'order-attachments'),
    'el bucket debía ser privado y con límite de 10 MB más el sobre (T-41, §10 Q-3)';
  assert not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects'
                      and cmd in ('UPDATE','DELETE','ALL')),
    'hay una política de UPDATE o DELETE sobre storage.objects: los adjuntos no se sustituyen ni se borran';
  raise notice 'OK · order-attachments#6 (límite del bucket) y #4 (sin políticas de cambio ni borrado)';
end $$;

-- ── order-attachments#3 · subir y leer: solo en un pedido que el miembro ve ───────────────────────────────────
select public.t28_como('3');  -- aB, proveedora de P1
insert into storage.objects (bucket_id, name, metadata)
values ('order-attachments', public.t28_ruta('1', '1'), '{"size": 2048}'),
       ('order-attachments', public.t28_ruta('1', '2'), '{"size": 1024}');
do $$ begin
  assert public.t28_error($q$insert into storage.objects (bucket_id, name) values ('order-attachments', public.t28_ruta('2', '9'))$q$)
         like '%row-level security%', 'aB sube a un pedido que no ve';
  assert public.t28_error($q$insert into storage.objects (bucket_id, name) values ('order-attachments', 'albaran.pdf')$q$)
         like '%row-level security%', 'una ruta que no es {pedido}/{uuid}';
  assert public.t28_error($q$insert into storage.objects (bucket_id, name) values ('order-attachments',
           '28f00000-0000-4000-8000-000000000001/albaran.pdf')$q$) like '%row-level security%',
    'el nombre del fichero no va en la ruta (I-8)';
  assert public.t28_error($q$insert into storage.objects (bucket_id, name) values ('otro', public.t28_ruta('1', '3'))$q$)
         is not null, 'otro bucket';
end $$;
reset role;

select public.t28_como('1');  -- aA, cliente de P1: sube su orden de compra
insert into storage.objects (bucket_id, name, metadata) values ('order-attachments', public.t28_ruta('1', '4'), '{"size": 512}');
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'order-attachments') = 3, 'aA debía ver los tres objetos de P1';
end $$;
reset role;

select public.t28_como('5');  -- aG: conoce la ruta, no ve el pedido
do $$ begin
  assert (select count(*) from storage.objects where name = public.t28_ruta('1', '1')) = 0, 'Gamma lee un adjunto ajeno';
  assert public.t28_error($q$insert into storage.objects (bucket_id, name) values ('order-attachments', public.t28_ruta('1', '5'))$q$)
         like '%row-level security%', 'Gamma sube a un pedido ajeno';
end $$;
reset role;

set local role anon;
do $$ begin
  assert (select count(*) from storage.objects where bucket_id = 'order-attachments') = 0, 'anon lee el bucket';
end $$;
reset role;

-- ── order-attachments#4 · ni se borran ni se sustituyen ─────────────────────────────────────────────────────
select public.t28_como('3');
update storage.objects set metadata = '{"size": 1}' where name = public.t28_ruta('1', '1');
delete from storage.objects where name = public.t28_ruta('1', '1');
reset role;
do $$ begin
  assert (select metadata->>'size' from storage.objects where name = public.t28_ruta('1', '1')) = '2048',
    'el objeto se sustituyó';
  raise notice 'OK · order-attachments#3-4: el bucket se abre solo por el pedido, y nada se borra ni se sustituye';
end $$;

-- ── order-attachments#2 · cada parte adjunta lo suyo; el registro cifrado ────────────────────────────────────
select public.t28_como('3');  -- aB
do $$
declare caso text[]; id1 uuid;
begin
  id1 := public.add_order_attachment('28f00000-0000-4000-8000-000000000001', 'ALBARAN_FACTURA', public.t28_ruta('1', '1'),
                                     repeat('5e', 40), repeat('6f', 12), public.t28_claves('1,2,3'));
  assert (select byte_size from public.order_attachments where id = id1) = 2048, 'el tamaño sale del objeto';
  foreach caso slice 1 in array array[
    ['la proveedora no adjunta una orden de compra', public.t28_error($q$select public.add_order_attachment(
       '28f00000-0000-4000-8000-000000000001', 'ORDEN_COMPRA', public.t28_ruta('1', '2'), repeat('5e', 40), repeat('6f', 12),
       public.t28_claves('1,2,3'))$q$), 'Cada parte adjunta lo suyo'],
    ['un objeto que no existe', public.t28_error($q$select public.add_order_attachment(
       '28f00000-0000-4000-8000-000000000001', 'ALBARAN_FACTURA', public.t28_ruta('1', '7'), repeat('5e', 40), repeat('6f', 12),
       public.t28_claves('1,2,3'))$q$), 'no se ha subido'],
    ['el mismo objeto dos veces', public.t28_error($q$select public.add_order_attachment(
       '28f00000-0000-4000-8000-000000000001', 'ALBARAN_FACTURA', public.t28_ruta('1', '1'), repeat('5e', 40), repeat('6f', 12),
       public.t28_claves('1,2,3'))$q$), 'duplicate key'],
    ['la clave sin eA', public.t28_error($q$select public.add_order_attachment(
       '28f00000-0000-4000-8000-000000000001', 'ALBARAN_FACTURA', public.t28_ruta('1', '2'), repeat('5e', 40), repeat('6f', 12),
       public.t28_claves('1,3'))$q$), 'ni más ni menos'],
    ['la clave para Gamma', public.t28_error($q$select public.add_order_attachment(
       '28f00000-0000-4000-8000-000000000001', 'ALBARAN_FACTURA', public.t28_ruta('1', '2'), repeat('5e', 40), repeat('6f', 12),
       public.t28_claves('1,2,3,5'))$q$), 'ni más ni menos'],
    ['un pedido que no ve', public.t28_error($q$select public.add_order_attachment(
       '28f00000-0000-4000-8000-000000000002', 'ALBARAN_FACTURA', public.t28_ruta('2', '1'), repeat('5e', 40), repeat('6f', 12),
       public.t28_claves('3'))$q$), 'Pedido no encontrado']] loop
    assert caso[2] like '%' || caso[3] || '%', format('%s: dio «%s»', caso[1], coalesce(caso[2], 'nada, pasó'));
    raise notice 'OK · rechazado: % (%)', caso[1], caso[2];
  end loop;
end
$$;
reset role;

select public.t28_como('1');  -- aA
do $$ begin
  assert public.t28_error($q$select public.add_order_attachment('28f00000-0000-4000-8000-000000000001', 'ALBARAN_FACTURA',
           public.t28_ruta('1', '4'), repeat('5e', 40), repeat('6f', 12), public.t28_claves('1,2,3'))$q$)
         like '%Cada parte adjunta lo suyo%', 'el cliente no adjunta un albarán';
  perform public.add_order_attachment('28f00000-0000-4000-8000-000000000001', 'ORDEN_COMPRA', public.t28_ruta('1', '4'),
                                      repeat('5e', 40), repeat('6f', 12), public.t28_claves('1,2,3'));
  assert public.t28_error($q$insert into public.order_attachments (order_id, kind, storage_path, meta_ciphertext, meta_iv)
           values ('28f00000-0000-4000-8000-000000000001', 'ORDEN_COMPRA', 'x', '\x00', decode(repeat('00', 12), 'hex'))$q$)
         like '%permission denied%', 'insert directo en order_attachments';
  assert (select count(*) from public.order_attachments where order_id = '28f00000-0000-4000-8000-000000000001') = 2,
    'aA debía ver los dos adjuntos de P1';
  assert (select count(*) from public.order_attachment_keys) = 2, 'aA debía ver solo sus dos claves';
end $$;
reset role;
\echo 'OK · order-attachments#2: el cliente la orden de compra y la proveedora el albarán; nada más'

-- ── order-states#3 · la devolución, con número y documento ──────────────────────────────────────────────────
select public.t28_como('3');
select public.set_order_number('28f00000-0000-4000-8000-000000000001', 'shipment_number', 'ALB-1');
select public.set_order_status('28f00000-0000-4000-8000-000000000001', 'ENTREGADO');
do $$ begin
  assert public.t28_error($q$select public.set_order_status('28f00000-0000-4000-8000-000000000001', 'DEVUELTO', 'DEV-1')$q$)
         like '%documento de devolución%', 'sin documento de devolución no hay Devuelto';
  perform public.add_order_attachment('28f00000-0000-4000-8000-000000000001', 'DEVOLUCION', public.t28_ruta('1', '2'),
                                      repeat('5e', 40), repeat('6f', 12), public.t28_claves('1,2,3'));
  perform public.set_order_status('28f00000-0000-4000-8000-000000000001', 'DEVUELTO', 'DEV-1');
end $$;
reset role;
do $$ begin
  assert (select status = 'DEVUELTO' and return_number = 'DEV-1' from public.orders
           where id = '28f00000-0000-4000-8000-000000000001'), 'debía quedar DEVUELTO con DEV-1';
  assert (select array_agg(data->>'kind' order by occurred_at, data->>'kind') from public.order_events
           where order_id = '28f00000-0000-4000-8000-000000000001' and event = 'order.attachment_added')
         @> array['ALBARAN_FACTURA','DEVOLUCION','ORDEN_COMPRA'], 'faltan eventos de adjunto';
  assert not exists (select 1 from public.order_events e, jsonb_each_text(e.data) d
                      where e.order_id = '28f00000-0000-4000-8000-000000000001' and d.value ~ '/|\.pdf'),
    'un evento lleva la ruta o el nombre del fichero';
  raise notice 'OK · order-states#3: la devolución exige número y documento; los eventos solo dicen el tipo (I-1)';
end $$;

-- ── 0102 · order_recipients: quién recibe la clave de un adjunto ──────────────────────────────────────────────
select public.t28_como('3');
do $$ begin
  assert (select array_agg(member_id::text order by member_id) from public.order_recipients('28f00000-0000-4000-8000-000000000001'))
         = array['28b00000-0000-4000-8000-000000000001','28b00000-0000-4000-8000-000000000002','28b00000-0000-4000-8000-000000000003'],
    'order_recipients debía dar los tres destinatarios de P1';
  assert not exists (select 1 from public.order_recipients('28f00000-0000-4000-8000-000000000002')),
    'order_recipients de un pedido que aB no ve debía salir vacío';
end $$;
reset role;
select public.t28_como('5');
do $$ begin
  assert not exists (select 1 from public.order_recipients('28f00000-0000-4000-8000-000000000001')),
    'Gamma ve los destinatarios de un pedido ajeno';
  assert not has_function_privilege('anon', 'public.order_recipients(uuid)', 'EXECUTE'), 'anon ejecuta order_recipients';
  raise notice 'OK · 0102: order_recipients solo para quien ve el pedido';
end $$;
reset role;

-- ── order-privileges ─────────────────────────────────────────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['order_attachments', 'order_attachment_keys'] loop
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), format('anon lee %s', t);
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), format('authenticated inserta en %s', t);
    assert not has_table_privilege('authenticated', 'public.' || t, 'UPDATE'), format('authenticated actualiza %s', t);
    assert not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), format('authenticated borra %s', t);
  end loop;
  assert not has_function_privilege('anon', 'public.add_order_attachment(uuid,text,text,text,text,jsonb)', 'EXECUTE'),
    'anon ejecuta add_order_attachment';
  raise notice 'OK · order-privileges: adjuntos';
end $$;

\echo '28 · ADJUNTOS DEL PEDIDO VERDE'
rollback;
