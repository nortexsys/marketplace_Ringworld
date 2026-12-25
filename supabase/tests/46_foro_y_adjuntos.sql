-- =============================================================================
-- 46 · Límites del foro (0124) y de los adjuntos de pedido (0125)
-- =============================================================================
--   A (personas 1 y 2), clienta · B (persona 3), proveedora · pedidos 201 y 202 entre las dos.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create function public.t46(p_n int) returns uuid language sql immutable as $$
  select format('46000000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
$$;
create function public.t46_error(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'pasó';
exception when others then
  return sqlerrm;
end;
$$;
grant execute on function public.t46(int), public.t46_error(text) to authenticated;

insert into public.organizations (id, name, country, continent, status) values
  (public.t46(101), 'T46 A', 'ES', 'EU', 'APPROVED'), (public.t46(102), 'T46 B', 'DE', 'EU', 'APPROVED');
insert into auth.users (id, email) select public.t46(n), n || '@t46.test' from generate_series(1, 3) n;
insert into public.members (id, org_id, email, state)
select public.t46(n), public.t46(case when n = 3 then 102 else 101 end), n || '@t46.test', 'PENDING_REVIEW' from generate_series(1, 3) n;
update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
 where id in (select public.t46(n) from generate_series(1, 3) n);

-- ── Foro ─────────────────────────────────────────────────────────────────────
select set_config('request.jwt.claim.sub', public.t46(1)::text, true);
set local role authenticated;
do $$
declare
  cat uuid := (select id from public.forum_categories limit 1);
  h uuid := gen_random_uuid();
  e text;
begin
  insert into public.forum_threads (id, category_id, title, created_at, last_post_at)
  values (h, cat, 'Hilo con otra fecha', now() + interval '1 year', now() + interval '1 year');
  assert (select created_at = now() and last_post_at = now() from public.forum_threads where id = h),
    '0124: la hora de un hilo la pone la base';
  for i in 1..10 loop
    insert into public.forum_posts (thread_id, body, created_at) values (h, 'Publicación ' || i, now() - interval '1 day');
  end loop;
  assert not exists (select 1 from public.forum_posts where thread_id = h and created_at <> now()), '0124: y la de una publicación';
  e := public.t46_error(format('insert into public.forum_posts (thread_id, body, created_at) values (%L, %L, now() - interval ''1 day'')', h, 'Una más'));
  assert e like 'RNG-FORO-06%publicaciones%', '0124: el límite por hora cuenta por la hora de la base: ' || e;

  for i in 2..10 loop
    insert into public.forum_threads (category_id, title) values (cat, 'Hilo número ' || i);
  end loop;
  e := public.t46_error(format('insert into public.forum_threads (category_id, title) values (%L, %L)', cat, 'Hilo número 11'));
  assert e like 'RNG-FORO-06%hilos%', '0124: diez hilos nuevos por hora y empresa: ' || e;
end
$$;
reset role;

-- ── Adjuntos ─────────────────────────────────────────────────────────────────
set local session_replication_role = replica;
insert into public.orders (id, offer_item_id, origin, customer_org_id, supplier_org_id, part_number, brand, quantity, status,
                           content_ciphertext, content_iv, created_by_member_id)
select public.t46(n), gen_random_uuid(), 'OFERTA', public.t46(101), public.t46(102), '6205', 'SKF', 1, 'EN_CURSO', '\xc1',
       decode(repeat('0f', 12), 'hex'), public.t46(1)
  from generate_series(201, 210) n;
insert into public.order_keys (order_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
select public.t46(o), public.t46(m), decode(repeat('d2', 48), 'hex'), decode(repeat('e3', 12), 'hex'), decode(repeat('f4', 32), 'hex')
  from generate_series(201, 210) o, generate_series(1, 3) m;
set local session_replication_role = origin;

create function public.t46_sube(p_pedido int) returns text language sql as $$
  select public.t46_error(format('insert into storage.objects (bucket_id, name, metadata) values (%L, %L, ''{"size": 10}'')',
                                 'order-attachments', public.t46(p_pedido) || '/' || gen_random_uuid()));
$$;
create function public.t46_adjunta(p_name text) returns text language sql as $$
  select public.t46_error(format(
    'select public.add_order_attachment(%L, ''ORDEN_COMPRA'', %L, ''c1'', repeat(''0f'', 12), %L::jsonb)',
    public.t46(201), p_name,
    (select jsonb_agg(jsonb_build_object('member_id', public.t46(m), 'wrapped_cek', repeat('d2', 48),
                                         'wrap_iv', repeat('e3', 12), 'ephemeral_pubkey', repeat('f4', 32)))
       from generate_series(1, 3) m)));
$$;
grant execute on function public.t46_sube(int), public.t46_adjunta(text) to authenticated;

set local role authenticated;
do $$
declare mio text; e text;
begin
  assert public.t46_sube(201) = 'pasó', '0125: se sube un fichero';
  select name into mio from storage.objects where name like public.t46(201) || '/%';
  perform set_config('request.jwt.claim.sub', public.t46(2)::text, true);
  e := public.t46_adjunta(mio);
  assert e like 'El fichero no se ha subido%', '0125: no se adjunta lo que subió otra persona: ' || e;
  perform set_config('request.jwt.claim.sub', public.t46(1)::text, true);
  e := public.t46_adjunta(mio);
  assert e = 'pasó', '0125: y sí lo propio: ' || e;

  for i in 2..30 loop
    assert public.t46_sube(201) = 'pasó', '0125: hasta 30 por pedido, falló ' || i;
  end loop;
  assert public.t46_sube(201) like '%row-level security%', '0125: el 31 no entra';
  perform set_config('request.jwt.claim.sub', public.t46(2)::text, true);
  assert public.t46_sube(201) like '%row-level security%', '0125: ni de otra persona de la misma empresa';
  perform set_config('request.jwt.claim.sub', public.t46(3)::text, true);
  assert public.t46_sube(201) = 'pasó', '0125: la otra empresa tiene los suyos';

  perform set_config('request.jwt.claim.sub', public.t46(1)::text, true);
  for i in 31..200 loop
    assert public.t46_sube(202 + (i - 31) / 30) = 'pasó', '0125: hasta 200 al día, falló ' || i;
  end loop;
  assert public.t46_sube(209) like '%row-level security%', '0125: el 201 del día no entra';
  raise notice 'OK · 0124 y 0125: límites del foro y de los adjuntos';
end
$$;
reset role;
rollback;
