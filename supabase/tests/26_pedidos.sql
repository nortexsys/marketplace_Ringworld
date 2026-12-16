-- =============================================================================
-- 26 · Pedidos: origen oferta, estados, números, eventos, visibilidad y reversión (0099)
-- =============================================================================
--
-- `add-purchase-orders` 1.1. Escenarios de `purchase-orders`: order-object#1-2, order-from-offer#1-5,
-- order-numbers#1-3, order-states#1-6 (la carrera, en secuencia: la segunda transición relee el estado real; la
-- concurrencia de verdad la mide E4, tarea 6.1), order-events#1-3, order-visibility#1,2,5,6, dashboard-orders#1,
-- orders-screen#6 (aviso) y order-privileges#1-2; y `messaging-and-negotiation/thread-lifecycle#7` (reversión).
--
--   A Alpha (cliente; ámbito por usuario ENCENDIDO): aA ADMIN, eA EDITOR sin clave
--   B Beta (proveedora; ámbito apagado): aB ADMIN, eB EDITOR · G Gamma: aG
--   Hilo de mercado A–B con dos ofertas de B; hilo del círculo Norte (A, B, G) con una oferta de B.
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '26a00000-0000-4000-8000-000000000001';
  b uuid := '26a00000-0000-4000-8000-000000000002';
  g uuid := '26a00000-0000-4000-8000-000000000003';
  norte uuid := '26c00000-0000-4000-8000-000000000001';
  gente text[][] := array[
    ['26b00000-0000-4000-8000-000000000001', '26a00000-0000-4000-8000-000000000001'],   -- aA
    ['26b00000-0000-4000-8000-000000000002', '26a00000-0000-4000-8000-000000000001'],   -- eA
    ['26b00000-0000-4000-8000-000000000003', '26a00000-0000-4000-8000-000000000002'],   -- aB
    ['26b00000-0000-4000-8000-000000000004', '26a00000-0000-4000-8000-000000000002'],   -- eB
    ['26b00000-0000-4000-8000-000000000005', '26a00000-0000-4000-8000-000000000003']];  -- aG
  i int;
  hm uuid := '26d00000-0000-4000-8000-000000000001';   -- hilo de mercado A–B
  hn uuid := '26d00000-0000-4000-8000-000000000002';   -- hilo de Norte A–B
  low uuid; high uuid;
  o text;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Veintiseis Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Veintiseis Beta', 'ES', 'EU', 'APPROVED'),
    (g, 'Veintiseis Gamma', 'FR', 'EU', 'APPROVED');
  update public.organizations set visibility_scope_enabled = true where id = a;

  for i in 1 .. 5 loop
    insert into auth.users (id, email) values (gente[i][1]::uuid, format('p%s@veintiseis.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (gente[i][1]::uuid, gente[i][2]::uuid, format('p%s@veintiseis.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '26b00000-%';
  update public.members set visibility_scope = case role when 'ADMIN' then 'ORG_METADATA' else 'OWN' end
   where id::text like '26b00000-%';
  assert (select role from public.members where id = '26b00000-0000-4000-8000-000000000001') = 'ADMIN', 'aA es ADMIN';
  assert (select role from public.members where id = '26b00000-0000-4000-8000-000000000002') = 'EDITOR', 'eA es EDITOR';
  assert (select role from public.members where id = '26b00000-0000-4000-8000-000000000003') = 'ADMIN', 'aB es ADMIN';

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version) values
    (norte, 'Norte', 'ACTIVO', a, now(), 0);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at) values
    (norte, a, 'ACTIVA', 'FUNDADORA', now()), (norte, b, 'ACTIVA', 'FUNDADORA', now()),
    (norte, g, 'ACTIVA', 'FUNDADORA', now());

  low := least(a, b); high := greatest(a, b);
  insert into public.threads (id, org_low_id, org_high_id, created_by_org_id) values (hm, low, high, a);
  insert into public.threads (id, org_low_id, org_high_id, created_by_org_id, circle_id) values (hn, low, high, a, norte);

  -- Tres ofertas de B, pendientes: dos en el mercado y una en Norte. Claves para aA, aB y eB (eA no participa).
  foreach o in array array['26e00000-0000-4000-8000-000000000001', '26e00000-0000-4000-8000-000000000002',
                           '26e00000-0000-4000-8000-000000000003'] loop
    insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand,
                                     quantity, estado_oferta, content_ciphertext, content_iv)
    values (o::uuid, case when o like '%3' then hn else hm end, b, '26b00000-0000-4000-8000-000000000003', 'OFERTA',
            '6205-2RS', 'SKF', 40, 'Pendiente', decode(repeat('c1', 64) || right(o, 2), 'hex'),
            decode(repeat('0f', 12), 'hex'));
    insert into public.thread_item_keys (item_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
    select o::uuid, m::uuid, decode(repeat('d2', 48), 'hex'), decode(repeat('e3', 12), 'hex'), decode(repeat('f4', 32), 'hex')
      from unnest(array['26b00000-0000-4000-8000-000000000001', '26b00000-0000-4000-8000-000000000003',
                        '26b00000-0000-4000-8000-000000000004']) m;
  end loop;
end
$$;

create function public.t26_como(p_member text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', format('26b00000-0000-4000-8000-00000000000%s', p_member), true);
  execute 'set local role authenticated';
end;
$$;

create function public.t26_falla(p_sql text, p_que text, p_texto text default null) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if p_texto is not null and position(p_texto in sqlerrm) = 0 then
      raise exception 'Falló, pero por otra cosa: % (esperaba «%», dio «%»)', p_que, p_texto, sqlerrm;
    end if;
    raise notice 'OK · rechazado: % (%)', p_que, sqlerrm;
    return;
  end;
  raise exception 'DEBIA FALLAR y paso: %', p_que;
end;
$$;

-- El pedido de una oferta, visto como postgres.
create function public.t26_pedido(p_oferta text) returns uuid language sql security definer set search_path = public as $$
  select id from public.orders where offer_item_id = format('26e00000-0000-4000-8000-00000000000%s', p_oferta)::uuid;
$$;

grant execute on function public.t26_como(text), public.t26_falla(text, text, text), public.t26_pedido(text)
  to authenticated;

-- ── order-from-offer#1 · aceptar una oferta crea el pedido, por el UPDATE de siempre ─────────────────────────
select public.t26_como('1');  -- aA
update public.thread_items set estado_oferta = 'Aceptada' where id = '26e00000-0000-4000-8000-000000000001';
update public.thread_items set estado_oferta = 'Aceptada' where id = '26e00000-0000-4000-8000-000000000002';
update public.thread_items set estado_oferta = 'Aceptada' where id = '26e00000-0000-4000-8000-000000000003';
reset role;

do $$
declare
  r public.orders%rowtype;
  oferta public.thread_items%rowtype;
begin
  select * into r from public.orders where id = public.t26_pedido('1');
  select * into oferta from public.thread_items where id = '26e00000-0000-4000-8000-000000000001';
  assert r.id is not null, 'aceptar la oferta no creó el pedido';
  assert r.origin = 'OFERTA' and r.status = 'EN_CURSO', format('origen %s y estado %s', r.origin, r.status);
  assert r.customer_org_id = '26a00000-0000-4000-8000-000000000001', 'el cliente es quien acepta (Alpha)';
  assert r.supplier_org_id = '26a00000-0000-4000-8000-000000000002', 'la proveedora es quien ofertó (Beta)';
  assert r.circle_id is null, 'un pedido de mercado no lleva círculo';
  assert (r.part_number, r.brand, r.quantity) = (oferta.part_number, oferta.brand, oferta.quantity),
    'referencia, marca y cantidad no son las de la oferta';
  assert r.content_ciphertext = oferta.content_ciphertext and r.content_iv = oferta.content_iv,
    'el contenido cifrado no es copia byte a byte de la oferta (I-6)';
  assert r.created_by_member_id = '26b00000-0000-4000-8000-000000000001', 'lo creó aA';
  assert (select count(*) from public.order_keys k where k.order_id = r.id) = 3, 'faltan claves';
  assert not exists (
    select k.recipient_member_id, k.wrapped_cek, k.wrap_iv, k.ephemeral_pubkey from public.thread_item_keys k
     where k.item_id = oferta.id
    except
    select k.recipient_member_id, k.wrapped_cek, k.wrap_iv, k.ephemeral_pubkey from public.order_keys k
     where k.order_id = r.id), 'las claves del pedido no son copia de las de la oferta';
  assert (select array_agg(e.event || '/' || e.actor_member_id::text) from public.order_events e where e.order_id = r.id)
         = array['order.created/26b00000-0000-4000-8000-000000000001'], 'falta el evento de creación con su autor';
  raise notice 'OK · order-from-offer#1: el pedido nace con la aceptación, copia exacta de la oferta y sus claves';

  assert (select circle_id from public.orders where id = public.t26_pedido('3')) = '26c00000-0000-4000-8000-000000000001',
    'el pedido de un hilo de círculo no hereda el círculo';
  raise notice 'OK · order-from-offer#4: el pedido hereda el ámbito del hilo';

  assert (select count(*) from public.orders where offer_item_id::text like '26e00000-%') = 3, 'un pedido por oferta';
  assert exists (select 1 from pg_indexes where tablename = 'orders' and indexdef ilike '%unique%(offer_item_id)%'),
    'falta la unicidad por oferta (I-4)';
  raise notice 'OK · order-from-offer#2: un solo pedido por oferta, con índice único';
end
$$;

-- ── order-from-offer#3 · nadie inserta pedidos a mano; order-states#6 · nadie escribe el estado ──────────────
select public.t26_como('1');
select public.t26_falla($q$insert into public.orders (origin, customer_org_id, supplier_org_id, offer_item_id, part_number,
  brand, quantity, content_ciphertext, content_iv) values ('OFERTA', '26a00000-0000-4000-8000-000000000001',
  '26a00000-0000-4000-8000-000000000002', '26e00000-0000-4000-8000-000000000001', 'X', 'Y', 1, '\x00',
  decode(repeat('00', 12), 'hex'))$q$, 'order-from-offer#3: INSERT directo en orders', 'permission denied');
select public.t26_falla($q$update public.orders set status = 'CANCELADO' where id = public.t26_pedido('1')$q$,
  'order-states#6: UPDATE directo del estado', 'permission denied');
select public.t26_falla($q$update public.orders set status_changed_at = now() where id = public.t26_pedido('1')$q$,
  'order-states#6: UPDATE directo de la fecha de transición', 'permission denied');
select public.t26_falla($q$insert into public.order_keys (order_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  values (public.t26_pedido('1'), '26b00000-0000-4000-8000-000000000002', '\x00', decode(repeat('00', 12), 'hex'),
  decode(repeat('00', 32), 'hex'))$q$, 'nadie se envuelve una clave del pedido', 'permission denied');
reset role;

-- ── order-visibility · quién ve qué ──────────────────────────────────────────────────────────────────────────
do $$
declare n int; quien text; esperado int;
begin
  foreach quien in array array['1:3', '2:0', '3:3', '4:3', '5:0'] loop
    perform public.t26_como(split_part(quien, ':', 1));
    select count(*) into n from public.orders where id in (public.t26_pedido('1'), public.t26_pedido('2'), public.t26_pedido('3'));
    esperado := split_part(quien, ':', 2)::int;
    execute 'reset role';
    assert n = esperado, format('el miembro %s ve %s pedidos y debía ver %s', split_part(quien, ':', 1), n, esperado);
  end loop;
  raise notice 'OK · order-visibility#2: con ámbito, ve el ADMIN y quien tiene clave; el editor sin clave, no';
  raise notice 'OK · order-visibility#1: Beta sin ámbito, toda la empresa · #5: Gamma no ve nada';
end
$$;

select public.t26_como('2');  -- eA, sin clave
do $$ begin
  assert (select count(*) from public.order_events where order_id = public.t26_pedido('1')) = 0, 'eA ve eventos';
  assert (select count(*) from public.order_keys) = 0, 'eA ve claves';
end $$;
reset role;
select public.t26_como('1');  -- aA: solo su propia clave
do $$ begin
  assert (select count(*) from public.order_keys where order_id = public.t26_pedido('1')) = 1, 'aA ve claves ajenas';
end $$;
reset role;

-- ── order-numbers ────────────────────────────────────────────────────────────────────────────────────────────
select public.t26_como('1');  -- aA, cliente
select public.set_order_number(public.t26_pedido('1'), 'customer_order_number', 'PO-2026-0412');
select public.t26_falla($q$select public.set_order_number(public.t26_pedido('1'), 'shipment_number', 'ALB-1')$q$,
  'order-numbers#3: el cliente no pone el Envío número', 'Cada parte escribe solo su número');
select public.t26_falla($q$select public.set_order_number(public.t26_pedido('1'), 'return_number', 'DEV-1')$q$,
  'order-numbers#3: el número de devolución no se pone suelto', 'Cada parte escribe solo su número');
reset role;
select public.t26_como('3');  -- aB, proveedora
select public.t26_falla($q$select public.set_order_number(public.t26_pedido('1'), 'customer_order_number', 'X')$q$,
  'order-numbers#3: la proveedora no cambia el Nº de pedido', 'Cada parte escribe solo su número');
select public.t26_falla($q$select public.set_order_number(public.t26_pedido('1'), 'shipment_number', '  ')$q$,
  'order-numbers: un número vacío no vale', '1 a 64');
select public.set_order_number(public.t26_pedido('1'), 'shipment_number', 'ALB-88231');
do $$ begin
  assert (select customer_order_number from public.orders where id = public.t26_pedido('1')) = 'PO-2026-0412',
    'Beta no ve el Nº de pedido de Alpha';
end $$;
reset role;
\echo 'OK · order-numbers#1-3'

-- ── order-states ─────────────────────────────────────────────────────────────────────────────────────────────
select public.t26_como('1');  -- aA, cliente
select public.t26_falla($q$select public.set_order_status(public.t26_pedido('1'), 'ENTREGADO')$q$,
  'order-states#4: el cliente no marca Entregado', 'Solo la empresa proveedora');
reset role;
select public.t26_como('3');  -- aB
select public.t26_falla($q$select public.set_order_status(public.t26_pedido('2'), 'ENTREGADO')$q$,
  'order-states#1: sin Envío número no hay Entregado', 'Envío número');
select public.set_order_status(public.t26_pedido('1'), 'ENTREGADO');
select public.t26_falla($q$select public.set_order_status(public.t26_pedido('1'), 'DEVUELTO', 'DEV-1')$q$,
  'order-states#3: sin documento de devolución no hay Devuelto', 'documento de devolución');
select public.t26_falla($q$select public.set_order_status(public.t26_pedido('1'), 'DEVUELTO')$q$,
  'order-states#3: sin número no hay Devuelto', 'su número');
select public.t26_falla($q$select public.set_order_status(public.t26_pedido('1'), 'CANCELADO')$q$,
  'order-states#4: Entregado no se cancela', 'está ENTREGADO');
select public.t26_falla($q$select public.set_order_status(public.t26_pedido('2'), 'DEVUELTO', 'DEV-1')$q$,
  'order-states#4: En curso no pasa a Devuelto', 'está EN_CURSO');
select public.t26_falla($q$select public.set_order_status(public.t26_pedido('2'), 'PERDIDO')$q$,
  'order-states#4: un estado que no es de los cuatro', 'no válido');
reset role;
select public.t26_como('1');  -- aA cancela el 2, aunque Beta pudiera haberlo enviado
select public.set_order_status(public.t26_pedido('2'), 'CANCELADO');
reset role;
select public.t26_como('4');  -- eB intenta entregar el cancelado: «la carrera» perdida, con el estado real
select public.set_order_number(public.t26_pedido('2'), 'shipment_number', 'ALB-2');
select public.t26_falla($q$select public.set_order_status(public.t26_pedido('2'), 'ENTREGADO')$q$,
  'order-states#5: la segunda transición recibe el estado real', 'está CANCELADO');
reset role;

do $$ begin
  assert (select status from public.orders where id = public.t26_pedido('1')) = 'ENTREGADO', 'el 1 debía estar ENTREGADO';
  assert (select status from public.orders where id = public.t26_pedido('2')) = 'CANCELADO', 'el 2 debía estar CANCELADO';
  assert (select count(*) from public.order_events where order_id = public.t26_pedido('2')
           and event in ('order.delivered','order.cancelled')) = 1, 'debía haber un solo evento de transición';
  assert exists (select 1 from pg_proc p where p.proname = 'set_order_status'
                  and p.prosrc ~* 'for update'), 'set_order_status no bloquea la fila (T-20)';
  raise notice 'OK · order-states#1-6: transiciones, papeles, requisitos y estado real en la segunda transición';
end $$;

-- La fila repite la tabla aunque la toque una función definer o el servicio (design §2).
select public.t26_falla($q$update public.orders set status = 'EN_CURSO' where id = public.t26_pedido('2')$q$,
  'la fila no admite volver de Cancelado', 'no puede pasar');
select public.t26_falla($q$update public.orders set quantity = 1 where id = public.t26_pedido('2')$q$,
  'la fila no admite reescribir la cantidad', 'no se reescribe');

-- ── order-events ─────────────────────────────────────────────────────────────────────────────────────────────
do $$ begin
  assert (select array_agg(e.event order by e.occurred_at, e.event) from public.order_events e
           where e.order_id = public.t26_pedido('1'))
         @> array['order.created','order.number_set','order.delivered'], 'faltan eventos del recorrido';
  assert not exists (select 1 from public.order_events e where e.order_id::text in
           (select id::text from public.orders where offer_item_id::text like '26e00000-%') and e.actor_member_id is null),
    'un evento sin autor';
  raise notice 'OK · order-events#1: un evento por paso, con su autor puesto por la base';
end $$;

select public.t26_como('1');  -- aA, ADMIN
select public.t26_falla($q$update public.order_events set occurred_at = now() where order_id = public.t26_pedido('1')$q$,
  'order-events#2: ni el ADMIN cambia un evento', 'permission denied');
select public.t26_falla($q$delete from public.order_events where order_id = public.t26_pedido('1')$q$,
  'order-events#2: ni el ADMIN borra un evento', 'permission denied');
reset role;
select public.t26_falla($q$update public.order_events set data = '{}' where order_id = public.t26_pedido('1')$q$,
  'order-events#2: tampoco una función con permisos amplios', 'inmutables');
select public.t26_falla($q$insert into public.order_events (order_id, event, data)
  values (public.t26_pedido('1'), 'order.number_set', '{"precio":"4,85"}')$q$,
  'order-events#3: la outbox no admite un campo comercial', 'order_events_data_check');
select public.t26_falla($q$insert into public.order_events (order_id, event, data)
  values (public.t26_pedido('1'), 'order.number_set', '{"value":{"cifrado":"x"}}')$q$,
  'order-events#3: ni valores que no son texto', 'order_events_data_check');
\echo 'OK · order-events#2-3'

-- ── 0104 · order_history: los eventos con su autor, para quien ve el pedido ─────────────────────────────────────
select public.t26_como('3');  -- aB, proveedor
do $$ begin
  assert (select count(*) from public.order_history(public.t26_pedido('1')))
         = (select count(*) from public.order_events where order_id = public.t26_pedido('1')),
    '0104: el historial debía traer todos los eventos del pedido';
  assert not exists (select 1 from public.order_history(public.t26_pedido('1')) h
                      where h.actor_name is null or h.actor_org_name is null),
    '0104: cada evento con su autor y su empresa';
  assert exists (select 1 from public.order_history(public.t26_pedido('1')) h
                  join public.orders o on o.id = public.t26_pedido('1')
                 where h.actor_org_id = o.customer_org_id),
    '0104: aB debía ver el nombre de quien actuó en Alpha';
end $$;
reset role;
select public.t26_como('2');  -- eA, sin clave ni ámbito abierto
do $$ begin
  assert not exists (select 1 from public.order_history(public.t26_pedido('1'))), '0104: eA ve el historial de un pedido que no ve';
  assert not has_function_privilege('anon', 'public.order_history(uuid)', 'EXECUTE'), '0104: anon ejecuta order_history';
end $$;
reset role;
\echo 'OK · 0104: order_history solo para quien ve el pedido'

-- ── thread-lifecycle#7 · un acuerdo con pedido vivo no se revierte; cancelado, sí ─────────────────────────────
select public.t26_como('3');  -- aB
select public.t26_falla($q$update public.threads set state = 'ABIERTO' where id = '26d00000-0000-4000-8000-000000000002'$q$,
  'thread-lifecycle#7: no se revierte con el pedido En curso', 'pedido que no está Cancelado');
select public.set_order_status(public.t26_pedido('3'), 'CANCELADO');
update public.threads set state = 'ABIERTO' where id = '26d00000-0000-4000-8000-000000000002';
reset role;
do $$ begin
  assert (select state from public.threads where id = '26d00000-0000-4000-8000-000000000002') = 'ABIERTO',
    'cancelado el pedido, el acuerdo debía revertirse (§10 Q-6)';
  raise notice 'OK · thread-lifecycle#7 y §10 Q-6';
end $$;

-- ── order-from-offer#5 · los acuerdos anteriores no generan pedido (design Q-7) ──────────────────────────────
-- Estado heredado: un hilo A–G de mercado con una oferta de G ya Aceptada, sin pedido. Se inserta como el servicio
-- (postgres) directamente en `Aceptada`: el disparador de 0099 es AFTER UPDATE, así que no se dispara, igual que
-- no existía cuando se aceptaron de verdad las ofertas anteriores a 0099.
alter table public.thread_items disable trigger thread_items_needs_person;
do $$
declare
  a uuid := '26a00000-0000-4000-8000-000000000001';
  g uuid := '26a00000-0000-4000-8000-000000000003';
  hl uuid := '26d00000-0000-4000-8000-000000000009';
  ol uuid := '26e00000-0000-4000-8000-000000000009';
begin
  insert into public.threads (id, org_low_id, org_high_id, created_by_org_id)
  values (hl, least(a, g), greatest(a, g), a);
  insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand,
                                   quantity, estado_oferta, content_ciphertext, content_iv)
  values (ol, hl, g, '26b00000-0000-4000-8000-000000000005', 'OFERTA', '6205-2RS', 'SKF', 10, 'Aceptada',
          decode(repeat('c1', 64) || '09', 'hex'), decode(repeat('0f', 12), 'hex'));
  assert (select state from public.threads where id = hl) = 'ACUERDO ALCANZADO',
    'order-from-offer#5: el estado heredado debía ser un acuerdo alcanzado';
  assert not exists (select 1 from public.orders where offer_item_id = ol),
    'order-from-offer#5: la oferta heredada no debía tener pedido';
end
$$;

alter table public.thread_items enable trigger thread_items_needs_person;

select public.t26_como('1');  -- aA, la compradora del acuerdo heredado
update public.threads set state = 'ABIERTO' where id = '26d00000-0000-4000-8000-000000000009';
reset role;
do $$ begin
  assert (select state from public.threads where id = '26d00000-0000-4000-8000-000000000009') = 'ABIERTO',
    'order-from-offer#5: el acuerdo heredado debía revertirse como antes, sin cancelar ningún pedido';
  assert (select agreement_reverted_at from public.threads where id = '26d00000-0000-4000-8000-000000000009') is not null,
    'order-from-offer#5: la reversión debía sellar agreement_reverted_at';
  assert not exists (select 1 from public.orders where offer_item_id = '26e00000-0000-4000-8000-000000000009'),
    'order-from-offer#5: la reversión no debía crear un pedido';
  assert not exists (select 1 from public.orders o join public.thread_items i on i.id = o.offer_item_id
                      where i.thread_id = '26d00000-0000-4000-8000-000000000009'),
    'order-from-offer#5: el hilo heredado no debía tener ningún pedido';
  raise notice 'OK · order-from-offer#5: un acuerdo anterior a 0099 no tiene pedido y se revierte como antes';
end $$;

-- ── dashboard-orders#1 y aviso (orders-screen#6) ────────────────────────────────────────────────────────────
select public.t26_como('1');
do $$ begin
  assert (select string_agg(papel || '/' || estado || '=' || n, ',' order by papel, estado) from public.order_counts())
         = 'CLIENTE/CANCELADO=2,CLIENTE/ENTREGADO=1', format('recuentos de aA: %s',
           (select string_agg(papel || '/' || estado || '=' || n, ',') from public.order_counts()));
end $$;
reset role;
select public.t26_como('2');  -- eA no ve ninguno: sus recuentos están vacíos
do $$ begin
  assert not exists (select 1 from public.order_counts()), 'eA cuenta pedidos que no ve';
end $$;
reset role;
select public.t26_como('3');
do $$ begin
  assert (select string_agg(papel || '/' || estado || '=' || n, ',' order by papel, estado) from public.order_counts())
         = 'PROVEEDOR/CANCELADO=2,PROVEEDOR/ENTREGADO=1', 'recuentos de aB';
  assert public.orders_unseen_count() = 3, format('aB debía tener 3 pedidos con cambios de Alpha (%s)', public.orders_unseen_count());
  assert (select count(*) from public.orders_unseen_ids()) = 3, '0103: orders_unseen_ids debía dar los mismos 3 pedidos';
  assert not exists (select 1 from public.orders_unseen_ids() u where not app.order_access(u)), '0103: un id que aB no ve';
end $$;
select public.mark_orders_seen();
do $$ begin
  assert public.orders_unseen_count() = 0, 'tras visitar Pedidos el aviso debía quedar a cero';
  assert not exists (select 1 from public.orders_unseen_ids()), '0103: tras visitar Pedidos no quedan filas nuevas';
end $$;
reset role;
\echo 'OK · dashboard-orders#1 y orders-screen#6 (aviso)'

-- ── order-visibility#6 · salir del círculo no se lleva los pedidos (§10 Q-1) ───────────────────────────────
update public.circle_members set status = 'SALIDA', left_at = now(), exit_reason = 'SALIDA'
 where circle_id = '26c00000-0000-4000-8000-000000000001' and org_id = '26a00000-0000-4000-8000-000000000001';
select public.t26_como('1');
do $$ begin
  assert exists (select 1 from public.orders where id = public.t26_pedido('3')), 'Alpha perdió su pedido de Norte al salir';
end $$;
reset role;
\echo 'OK · order-visibility#6'

-- ── order-privileges ─────────────────────────────────────────────────────────────────────────────────────────
do $$
declare t text; f text;
begin
  foreach t in array array['orders', 'order_keys', 'order_events'] loop
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), format('anon lee %s', t);
    assert not has_table_privilege('authenticated', 'public.' || t, 'INSERT'), format('authenticated inserta en %s', t);
    assert not has_table_privilege('authenticated', 'public.' || t, 'UPDATE'), format('authenticated actualiza %s', t);
    assert not has_table_privilege('authenticated', 'public.' || t, 'DELETE'), format('authenticated borra %s', t);
  end loop;
  foreach f in array array['public.set_order_status(uuid,text,text)', 'public.set_order_number(uuid,text,text)',
                           'public.order_counts()', 'public.orders_unseen_count()', 'public.orders_unseen_ids()', 'public.mark_orders_seen()'] loop
    assert not has_function_privilege('anon', f, 'EXECUTE'), format('anon ejecuta %s', f);
    assert has_function_privilege('authenticated', f, 'EXECUTE'), format('authenticated no ejecuta %s', f);
    assert (select p.prosecdef and exists (select 1 from unnest(p.proconfig) c where c like 'search\_path=%')
              from pg_proc p where p.oid = f::regprocedure), format('%s no es definer con search_path', f);
  end loop;
  raise notice 'OK · order-privileges#1-2';
end
$$;

\echo '26 · PEDIDOS VERDE'
rollback;
