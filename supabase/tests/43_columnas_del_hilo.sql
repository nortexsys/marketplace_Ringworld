-- =============================================================================
-- 43 · Lo que nadie reescribe en un hilo (0121)
-- =============================================================================
--   A (persona 1) · B (persona 2). L1 y L2, publicadas, de B; L3, archivada, de B; L4, de A.
-- Cada paso por el camino de verdad: `authenticated`, con la RLS y las RPC. Todo se deshace con `rollback`.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create function public.t43(p_n int) returns uuid language sql immutable as $$
  select format('43000000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
$$;
create function public.t43_como(p_n int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', public.t43(p_n)::text, true);
end;
$$;
create function public.t43_error(p_sql text) returns text language plpgsql as $$
declare n int;
begin
  execute p_sql;
  get diagnostics n = row_count;
  return format('pasó (%s)', n);
exception when others then
  return sqlerrm;
end;
$$;
create function public.t43_claves() returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('member_id', public.t43(m), 'wrapped_cek', repeat('d2', 48), 'wrap_iv', repeat('e3', 12),
                                      'ephemeral_pubkey', repeat('f4', 32)))
    from unnest(array[11, 12]) m;
$$;
grant execute on function public.t43(int), public.t43_como(int), public.t43_error(text), public.t43_claves() to authenticated;

insert into public.organizations (id, name, country, continent, status) values
  (public.t43(1), 'T43 A', 'ES', 'EU', 'APPROVED'), (public.t43(2), 'T43 B', 'DE', 'EU', 'APPROVED');
insert into auth.users (id, email) values (public.t43(11), 'a@t43.test'), (public.t43(12), 'b@t43.test');
insert into public.members (id, org_id, email, state) values
  (public.t43(11), public.t43(1), 'a@t43.test', 'PENDING_REVIEW'), (public.t43(12), public.t43(2), 'b@t43.test', 'PENDING_REVIEW');
update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex') where id in (public.t43(11), public.t43(12));
insert into public.inventory_lines (id, org_id, part_number, brand, quantity, location_country, status) values
  (public.t43(21), public.t43(2), '6205-2RS', 'SKF', 30, 'DE', 'PUBLISHED'),
  (public.t43(22), public.t43(2), '6306',     'FAG', 30, 'DE', 'PUBLISHED'),
  (public.t43(23), public.t43(2), '6307',     'FAG', 30, 'DE', 'ARCHIVED'),
  (public.t43(24), public.t43(1), '6308',     'FAG', 30, 'ES', 'PUBLISHED');
insert into public.threads (id, org_low_id, org_high_id, created_by_org_id)
values (public.t43(31), public.t43(1), public.t43(2), public.t43(1));

-- ── La cadena de contraofertas ───────────────────────────────────────────────
-- O1, oferta directa de A; O2, contraoferta de B; O3, contraoferta de A. Otra oferta directa de B (O9), aparte.
set local role authenticated;
select public.t43_como(11);
insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand, quantity,
                                 estado_oferta, content_ciphertext, content_iv, created_at)
values (public.t43(41), public.t43(31), public.t43(1), public.t43(11), 'OFERTA', '6205-2RS', 'SKF', 5, 'Pendiente',
        '\xc1', decode(repeat('0f', 12), 'hex'), now() - interval '1 hour');
select public.t43_como(12);
insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand, quantity,
                                 estado_oferta, content_ciphertext, content_iv, created_at)
values (public.t43(49), public.t43(31), public.t43(2), public.t43(12), 'OFERTA', '6205-2RS', 'SKF', 5, 'Pendiente',
        '\xc1', decode(repeat('0f', 12), 'hex'), now() - interval '30 minutes');

do $$
declare o2 uuid; o3 uuid; e text;
begin
  e := public.t43_error($q$update public.thread_items set estado_oferta = 'Superada por contraoferta',
        superseded_by_item_id = public.t43(49) where id = public.t43(41)$q$);
  assert e like 'Una oferta la supera su contraoferta%', '0121: superar con una oferta que ya existía: ' || e;

  o2 := public.counter_offer(public.t43(41), 'c1', repeat('0f', 12), public.t43_claves(), 4);
  assert (select superseded_by_item_id from public.thread_items where id = public.t43(41)) = o2,
    '0121: counter_offer sigue enlazando la oferta con su contraoferta';
  perform public.t43_como(11);
  o3 := public.counter_offer(o2, 'c1', repeat('0f', 12), public.t43_claves(), 4);

  perform public.t43_como(12);
  e := public.t43_error(format('update public.thread_items set superseded_by_item_id = %L where id = %L', o3, public.t43(41)));
  assert e like 'Una oferta la supera su contraoferta%', '0121: el enlace de una oferta ya superada no cambia: ' || e;
  e := public.t43_error(format('update public.thread_items set superseded_by_item_id = %L where id = %L', public.t43(41), o2));
  assert e like 'Una oferta la supera su contraoferta%', '0121: ni el de la segunda: ' || e;

  update public.thread_items set estado_oferta = 'Aceptada' where id = o3;
  assert (select supplier_org_id = public.t43(1) and customer_org_id = public.t43(2)
            from public.orders where offer_item_id = o3),
    '0121: la proveedora sigue siendo quien hizo la primera oferta';
  raise notice 'OK · 0121: la cadena de contraofertas la escribe counter_offer y no cambia';
end
$$;

-- ── La línea de una consulta ─────────────────────────────────────────────────
select public.t43_como(11);
do $$
declare c uuid; e text;
begin
  select item_id into c from public.create_inquiry(public.t43(21), 'c1', repeat('0f', 12), public.t43_claves(), 3);
  e := public.t43_error(format('update public.thread_items set inventory_line_id = %L where id = %L', public.t43(22), c));
  assert e like 'La linea de inventario de una consulta no se cambia%', '0121: la consulta cambia de línea: ' || e;
  e := public.t43_error(format('update public.thread_items set inventory_line_id = null where id = %L', c));
  assert e like 'La linea de inventario de una consulta no se cambia%', '0121: la consulta suelta su línea: ' || e;

  e := public.t43_error($q$insert into public.thread_items (thread_id, sender_org_id, sender_member_id, item_type, part_number,
          brand, inventory_line_id, estado_consulta, content_ciphertext, content_iv)
        values (public.t43(31), public.t43(1), public.t43(11), 'CONSULTA', '6307', 'FAG', public.t43(23), 'Pendiente', '\xc1',
                decode(repeat('0f', 12), 'hex'))$q$);
  assert e like 'Esta línea de inventario ya no está publicada%', '0121: consulta sobre una línea sin publicar: ' || e;
  e := public.t43_error($q$insert into public.thread_items (thread_id, sender_org_id, sender_member_id, item_type, part_number,
          brand, inventory_line_id, estado_consulta, content_ciphertext, content_iv)
        values (public.t43(31), public.t43(1), public.t43(11), 'CONSULTA', '6308', 'FAG', public.t43(24), 'Pendiente', '\xc1',
                decode(repeat('0f', 12), 'hex'))$q$);
  assert e like 'Esta línea de inventario ya no está publicada%', '0121: consulta sobre una línea propia: ' || e;

  -- Borrar la línea sigue vaciando la columna.
  perform public.t43_como(12);
  delete from public.inventory_lines where id = public.t43(21);
  assert (select inventory_line_id is null from public.thread_items where id = c), '0121: al borrar la línea, la consulta la suelta';
  raise notice 'OK · 0121: la línea de una consulta es la que era al nacer';

  e := public.t43_error($q$update public.threads set created_by_org_id = public.t43(2) where id = public.t43(31)$q$);
  assert e like 'La empresa que abrió un hilo no cambia nunca%', '0121: cambia quién abrió el hilo: ' || e;
  raise notice 'OK · 0121: quién abrió el hilo no cambia';
end
$$;
reset role;

rollback;
