-- =============================================================================
-- 36 · La API de credenciales (0112, 0113 · ADR-006 D-2, D-3, D-9, D-10)
-- =============================================================================
-- Cada llamada se hace con la conexión de `ringworld_api`, como la haría el programa que sirve la API.
-- I-P2, I-P3, I-P4, I-P12 (el límite; la carrera la prueba api-server), I-P14 en lo que toca, N-10, N-15, F-257.
-- =============================================================================

grant usage on schema public to ringworld_api;

create function public.t36(p_n int) returns uuid language sql immutable strict as $$
  select format('36000000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
$$;

-- 1 = A, la de la credencial (miembro 11, ADMIN) · 2 = B, mercado (21) · 3 = C, solo socia de A en el círculo 91 (31)
-- 4 = D, se oculta a A con INV-07 (41)
do $$
declare i int;
begin
  insert into public.organizations (id, name, country, continent, status, market_access) values
    (public.t36(1), 'Treintaiseis Alpha', 'ES', 'EU', 'APPROVED', true),
    (public.t36(2), 'Treintaiseis Beta', 'ES', 'EU', 'APPROVED', true),
    (public.t36(3), 'Treintaiseis Gamma', 'FR', 'EU', 'APPROVED', false),
    (public.t36(4), 'Treintaiseis Delta', 'DE', 'EU', 'APPROVED', true);
  update public.organizations set inventory_visibility_mode = 'RESTRINGIDA' where id = public.t36(4);
  insert into public.inventory_exclusions (owner_org_id, excluded_org_id) values (public.t36(4), public.t36(1));

  foreach i in array array[11, 21, 31, 41] loop
    insert into auth.users (id, email) values (public.t36(i), format('m%s@t36.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (public.t36(i), public.t36(i / 10), format('m%s@t36.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex') where id::text like '36000000-%';

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version)
  values (public.t36(91), 'Treintaiseis Norte', 'ACTIVO', public.t36(1), now(), 0);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at, inventory_scope) values
    (public.t36(91), public.t36(1), 'ACTIVA', 'FUNDADORA', now(), 'TODO'),
    (public.t36(91), public.t36(3), 'ACTIVA', 'FUNDADORA', now(), 'TODO');

  insert into public.inventory_lines (id, org_id, part_number, brand, quantity, location_country, product_family, status, partners_only) values
    (public.t36(101), public.t36(2), '6205-2RS', 'SKF', 500, 'ES', 'Bolas', 'PUBLISHED', false),
    (public.t36(102), public.t36(2), '6205-ZZ', 'NSK', 80, 'ES', 'Bolas', 'PUBLISHED', true),
    (public.t36(103), public.t36(2), '6205-C3', 'FAG', 70, 'ES', 'Bolas', 'DRAFT', false),
    (public.t36(104), public.t36(3), '6205-2RS', 'INA', 300, 'FR', 'Bolas', 'PUBLISHED', false),
    (public.t36(105), public.t36(4), '6205-2RS', 'Timken', 900, 'DE', 'Bolas', 'PUBLISHED', false),
    (public.t36(106), public.t36(1), '6205-2RS', 'NTN', 40, 'ES', 'Bolas', 'PUBLISHED', false),
    (public.t36(107), public.t36(2), '6205-RZ', 'KOYO', 25, 'ES', 'Bolas', 'PUBLISHED', false);

  insert into public.technical_principals (id, org_id, kind, name, state, secret_hash, expires_at) values
    (public.t36(201), public.t36(1), 'CREDENCIAL', 'ERP de Alpha', 'ACTIVO', sha256('secreto-alpha'), now() + interval '1 year'),
    (public.t36(202), public.t36(2), 'CREDENCIAL', 'ERP de Beta', 'ACTIVO', sha256('secreto-beta'), now() + interval '1 year'),
    (public.t36(203), public.t36(1), 'CREDENCIAL', 'caducada', 'ACTIVO', sha256('secreto-caducado'), now() - interval '1 second'),
    (public.t36(204), public.t36(1), 'CREDENCIAL', 'retirada', 'REVOCADO', sha256('secreto-retirado'), now() + interval '1 year'),
    (public.t36(205), public.t36(1), 'CREDENCIAL', 'solo lectura', 'ACTIVO', sha256('secreto-lectura'), now() + interval '1 year'),
    (public.t36(206), public.t36(1), 'CREDENCIAL', 'acotada', 'ACTIVO', sha256('secreto-acotado'), now() + interval '1 year'),
    (public.t36(207), public.t36(1), 'CREDENCIAL', 'con cupo', 'ACTIVO', sha256('secreto-cupo'), now() + interval '1 year'),
    (public.t36(208), public.t36(1), 'CREDENCIAL', 'sin mandato', 'ACTIVO', sha256('secreto-sin-mandato'), now() + interval '1 year');

  insert into public.principal_mandates (principal_id, version, actions) values
    (public.t36(201), 1, array['search','read','inquiry.create','inquiry.no_stock','inventory.write','order.number','order.deliver']),
    (public.t36(202), 1, array['search','read','inquiry.create','inquiry.no_stock','inventory.write','order.number','order.deliver']),
    (public.t36(203), 1, array['search','read']),
    (public.t36(204), 1, array['search','read']),
    (public.t36(205), 1, array['search','read']);
  insert into public.principal_mandates (principal_id, version, actions, market, circle_ids, counterparty_ids, max_quantity)
  values (public.t36(206), 1, array['search','read','inquiry.create'], true, '{}', array[public.t36(2)], 100);
  insert into public.principal_mandates (principal_id, version, actions, ops_per_hour, searches_per_day)
  values (public.t36(207), 1, array['search','read'], 4, 2);
end
$$;

-- Una llamada a la API, con la conexión del rol de la API.
create function public.t36_api(p_secreto text, p_op text, p_clave text, p_args jsonb)
returns jsonb language plpgsql as $$
declare r jsonb;
begin
  execute 'set session authorization ringworld_api';
  r := api.call(p_secreto, p_op, p_clave, p_args);
  execute 'reset session authorization';
  return r;
end
$$;

create function public.t36_es(p_que text, p_res jsonb, p_status int, p_code text default null)
returns jsonb language plpgsql as $$
begin
  if (p_res->>'status')::int <> p_status
     or (p_code is not null and coalesce(p_res->'body'->'error'->>'code', '') <> p_code) then
    raise exception '% · esperaba % %, dio %', p_que, p_status, coalesce(p_code, ''), p_res;
  end if;
  raise notice 'OK · %', p_que;
  return p_res;
end
$$;

-- ── I-P2, N-10, N-15 · contra el catálogo ────────────────────────────────────
do $$
declare malos text[];
begin
  select array_agg(n.nspname || '.' || c.relname) into malos
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.relkind in ('r','p','v','m','f') and n.nspname not in ('pg_catalog','information_schema') and n.nspname !~ '^pg_'
     and (has_table_privilege('ringworld_api', c.oid, 'select, insert, update, delete, truncate')
          or has_any_column_privilege('ringworld_api', c.oid, 'select, insert, update'))
     and has_schema_privilege('ringworld_api', n.oid, 'usage');
  assert malos is null, 'I-P2: ringworld_api tiene algún privilegio sobre ' || array_to_string(malos, ', ');

  select array_agg(p.oid::regprocedure::text) into malos
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where p.prosecdef and n.nspname not in ('pg_catalog','information_schema', 'api')
     and has_schema_privilege('ringworld_api', n.oid, 'usage')
     and has_function_privilege('ringworld_api', p.oid, 'execute')
     and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
     and p.proname !~ '^t[0-9]+';   -- las ayudas de las pruebas del banco no son del esquema
  assert malos is null, 'I-P2: ringworld_api ejecuta funciones de dueño fuera de api: ' || array_to_string(malos, ', ');

  -- 0116 añade las cuatro del servidor de autorización del MCP remoto; `38_mcp_remoto.sql` las prueba.
  select array_agg(p.proname) into malos
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'api' and has_function_privilege('ringworld_api', p.oid, 'execute')
     and p.proname not in ('call', 'oauth_register', 'oauth_authorize', 'oauth_token', 'oauth_revoke');
  assert malos is null, 'de api solo se ejecutan call y las oauth_* de 0116, y se ejecuta: ' || array_to_string(malos, ', ');

  assert not exists (select 1 from pg_roles where rolname = 'ringworld_api' and (rolbypassrls or rolsuper or rolcreaterole or rolcanlogin)),
    'ringworld_api nace sin login, sin bypassrls y sin privilegios de rol';
  assert not exists (select 1 from pg_auth_members m join pg_roles r on r.oid = m.member where r.rolname = 'ringworld_api'),
    'ringworld_api no es miembro de ningún otro rol';

  select array_agg(p.oid::regprocedure::text) into malos
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
         unnest(array['anon','authenticated','service_role','ringworld_api']) rol
   where n.nspname = 'app' and p.proname ~ '(_for|_core)$'
     and has_function_privilege(rol, p.oid, 'execute');
  assert malos is null, 'N-10: un núcleo con actor explícito es ejecutable: ' || array_to_string(malos, ', ');

  select array_agg(p.proname) into malos
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'app' and p.proname ~ '(_for|_core)$' and p.prosrc ~* 'auth\.uid|current_org_id';
  assert malos is null, 'D-3: un núcleo con actor explícito mira la sesión: ' || array_to_string(malos, ', ');

  raise notice 'OK · I-P2, N-10: el rol de la API solo alcanza api.call, y los núcleos no los llama nadie de fuera';
end
$$;

-- ── La visibilidad de la API es la de la web ─────────────────────────────────
do $$
declare
  web uuid[]; porapi uuid[]; o int;
begin
  foreach o in array array[1, 2, 3, 4] loop
    perform set_config('request.jwt.claim.sub', public.t36(o * 10 + 1)::text, true);
    execute 'set local role authenticated';
    select coalesce(array_agg(id order by id), '{}') into web
      from public.inventory_lines where id::text like '36000000-%' and org_id <> public.t36(o);
    execute 'reset role';
    select coalesce(array_agg(l.id order by l.id), '{}') into porapi
      from public.inventory_lines l where l.id::text like '36000000-%' and app.line_visible_to_org(l, public.t36(o));
    assert web = porapi, format('empresa %s: la web ve %s y la API %s', o, web, porapi);
  end loop;
  perform set_config('request.jwt.claim.sub', '', true);
  raise notice 'OK · la API ve de otras empresas exactamente las líneas que ve la web';
end
$$;

-- ── Quién entra (I-P4) ───────────────────────────────────────────────────────
do $$
begin
  perform public.t36_es('un secreto que no existe: 401', public.t36_api('no-existe', 'me', null, null), 401, 'unauthorized');
  perform public.t36_es('sin secreto: 401', public.t36_api(null, 'me', null, null), 401, 'unauthorized');
  perform public.t36_es('I-P4: caducada: 401', public.t36_api('secreto-caducado', 'me', null, null), 401, 'unauthorized');
  perform public.t36_es('I-P4: retirada: 401', public.t36_api('secreto-retirado', 'me', null, null), 401, 'unauthorized');
  update public.organizations set status = 'SUSPENDED' where id = public.t36(1);
  perform public.t36_es('I-P4: empresa suspendida: 401', public.t36_api('secreto-alpha', 'me', null, null), 401, 'unauthorized');
  update public.organizations set status = 'APPROVED' where id = public.t36(1);
  assert public.t36_api('secreto-alpha', 'me', null, null)->'body'->'organization'->>'name' = 'Treintaiseis Alpha', 'me no dice de qué empresa es';
  perform public.t36_es('sin mandato no se hace nada: 403', public.t36_api('secreto-sin-mandato', 'orders.list', null, null), 403, 'action_not_allowed');
  perform public.t36_es('solo lectura no consulta: 403', public.t36_api('secreto-lectura', 'inquiries.create', 'k-lectura',
    jsonb_build_object('line_id', public.t36(101))), 403, 'action_not_allowed');
end
$$;

-- ── No hay operación para aceptar ni para nada que sea de una persona (I-P1) ─
do $$
declare op text;
begin
  perform public.t36_es('aceptar una oferta se contesta diciendo que es de una persona',
    public.t36_api('secreto-alpha', 'offers.accept', 'k-offers.accept', '{}'), 403, 'person_required');
  foreach op in array array['offers.reject', 'offers.create', 'orders.cancel', 'orders.return', 'orders.create', 'votes.cast'] loop
    perform public.t36_es(op || ' no existe en la API', public.t36_api('secreto-alpha', op, 'k-' || op, '{}'), 404, 'unknown_operation');
  end loop;
end
$$;

-- ── Buscar ───────────────────────────────────────────────────────────────────
do $$
declare r jsonb; ids text[];
begin
  r := public.t36_es('buscar 6205', public.t36_api('secreto-alpha', 'search', null, '{"ref":"6205"}'), 200);
  select array_agg(x->>'line_id' order by x->>'line_id') into ids from jsonb_array_elements(r->'body'->'items') x where x->>'line_id' like '36000000-%';
  assert ids = array[public.t36(101)::text, public.t36(104)::text, public.t36(107)::text],
    'buscar: se esperaban la de mercado de Beta, la de la socia Gamma y la KOYO de Beta; salió ' || coalesce(ids::text, 'nada');
  assert (select x->'scopes'->'circle_ids' from jsonb_array_elements(r->'body'->'items') x where x->>'line_id' = public.t36(104)::text)
         = jsonb_build_array(public.t36(91)), 'la línea de la socia debe decir por qué círculo se consulta';
  assert r::text !~* 'price|cipher|wrapped', 'I-P3: la búsqueda devuelve algo comercial';
  perform public.t36_es('buscar con dos caracteres: 422', public.t36_api('secreto-alpha', 'search', null, '{"ref":"62"}'), 422, 'invalid_request');
  perform public.t36_es('buscar con comodín no lista el catálogo', public.t36_api('secreto-alpha', 'search', null, '{"ref":"%%%"}'), 422, 'invalid_request');
end
$$;

-- ── Contrapartes, ámbito y cantidad ──────────────────────────────────────────
do $$
declare r jsonb;
begin
  r := public.t36_es('mandato acotado a Beta y sin círculos: la búsqueda solo trae Beta',
                     public.t36_api('secreto-acotado', 'search', null, '{"ref":"6205"}'), 200);
  assert (select coalesce(bool_and(x->'organization'->>'id' = public.t36(2)::text), false) from jsonb_array_elements(r->'body'->'items') x), 'se coló otra empresa';
  perform public.t36_es('consultar a una empresa fuera del mandato: 403', public.t36_api('secreto-acotado', 'inquiries.create', 'a-1',
    jsonb_build_object('line_id', public.t36(104), 'circle_id', public.t36(91), 'quantity', 10)), 403, 'forbidden');
  perform public.t36_es('más unidades de las del mandato: 403', public.t36_api('secreto-acotado', 'inquiries.create', 'a-2',
    jsonb_build_object('line_id', public.t36(101), 'quantity', 101)), 403, 'forbidden');
  perform public.t36_es('sin decir cuántas: 422', public.t36_api('secreto-acotado', 'inquiries.create', 'a-3',
    jsonb_build_object('line_id', public.t36(101))), 422, 'invalid_request');
  perform public.t36_es('una línea «solo socios» que no se ve: 404', public.t36_api('secreto-alpha', 'inquiries.create', 'a-4',
    jsonb_build_object('line_id', public.t36(102), 'quantity', 5)), 404, 'not_found');
  perform public.t36_es('una línea oculta por INV-07: 404', public.t36_api('secreto-alpha', 'inquiries.create', 'a-5',
    jsonb_build_object('line_id', public.t36(105), 'quantity', 5)), 404, 'not_found');
  perform public.t36_es('la de la socia, por el mercado: 404', public.t36_api('secreto-alpha', 'inquiries.create', 'a-6',
    jsonb_build_object('line_id', public.t36(104), 'quantity', 5)), 404, 'not_found');
  perform public.t36_es('con comentario: 422', public.t36_api('secreto-alpha', 'inquiries.create', 'a-7',
    jsonb_build_object('line_id', public.t36(101), 'quantity', 5, 'comment', 'hola')), 422, 'invalid_request');
  perform public.t36_es('un uuid mal escrito: 422 y sin detalles de la base', public.t36_api('secreto-alpha', 'inquiries.create', 'a-8',
    '{"line_id":"esto-no"}'), 422, 'invalid_request');
  assert not exists (select 1 from public.thread_items where sender_principal_id in (public.t36(201), public.t36(206))),
    'un rechazo dejó una consulta escrita';
end
$$;

-- ── Consultar, e idempotencia ────────────────────────────────────────────────
do $$
declare r1 jsonb; r2 jsonb; args jsonb := jsonb_build_object('line_id', public.t36(101), 'quantity', 500);
begin
  perform public.t36_es('sin Idempotency-Key: 400', public.t36_api('secreto-alpha', 'inquiries.create', null, args), 400, 'idempotency_key_required');
  r1 := public.t36_es('consulta sin comentario: 201', public.t36_api('secreto-alpha', 'inquiries.create', 'consulta-1', args), 201);
  assert r1->'body'->>'status' = 'pending' and (r1->'body'->>'has_comment')::boolean = false, 'la consulta no nace pendiente y sin comentario';
  r2 := public.t36_es('la misma clave otra vez: la misma respuesta', public.t36_api('secreto-alpha', 'inquiries.create', 'consulta-1', args), 201);
  assert r2 - 'replayed' = r1 and (r2->>'replayed')::boolean, 'la repetición no devolvió lo guardado';
  assert (select count(*) from public.thread_items where sender_principal_id = public.t36(201)) = 1, 'la repetición escribió otra consulta';
  perform public.t36_es('la misma clave con otro cuerpo: 422', public.t36_api('secreto-alpha', 'inquiries.create', 'consulta-1',
    args || '{"quantity":1}'), 422, 'idempotency_key_reused');
  perform public.t36_es('otra clave con la consulta aún pendiente: 409', public.t36_api('secreto-alpha', 'inquiries.create', 'consulta-2', args), 409, 'conflict');
  -- N-14: lo guardado no se devuelve a una credencial que ya no está activa.
  update public.technical_principals set state = 'REVOCADO' where id = public.t36(206);
  perform public.t36_es('N-14: retirada, ni siquiera la repetición', public.t36_api('secreto-acotado', 'inquiries.create', 'a-2',
    jsonb_build_object('line_id', public.t36(101), 'quantity', 101)), 401, 'unauthorized');
end
$$;

-- ── Contestar «Sin stock» ────────────────────────────────────────────────────
do $$
declare v uuid := (select id from public.thread_items where sender_principal_id = public.t36(201));
begin
  perform public.t36_es('quien la envió no la contesta: 403', public.t36_api('secreto-alpha', 'inquiries.no_stock', 'ns-0', jsonb_build_object('id', v)), 403, 'forbidden');
  perform public.t36_es('quien la recibe contesta Sin stock', public.t36_api('secreto-beta', 'inquiries.no_stock', 'ns-1', jsonb_build_object('id', v)), 200);
  assert (select estado_consulta from public.thread_items where id = v) = 'Sin stock', 'no quedó Sin stock';
  perform public.t36_es('y no se contesta dos veces: 409', public.t36_api('secreto-beta', 'inquiries.no_stock', 'ns-2', jsonb_build_object('id', v)), 409, 'conflict');
end
$$;

-- ── Consulta en un círculo ───────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  r := public.t36_es('consulta a la socia por su círculo: 201', public.t36_api('secreto-alpha', 'inquiries.create', 'circulo-1',
    jsonb_build_object('line_id', public.t36(104), 'circle_id', public.t36(91), 'quantity', 20)), 201);
  assert r->'body'->>'circle_id' = public.t36(91)::text, 'la consulta no quedó en el hilo del círculo';
end
$$;

-- ── Subir stock ──────────────────────────────────────────────────────────────
do $$
declare r jsonb;
begin
  r := public.t36_es('subir dos líneas de stock', public.t36_api('secreto-alpha', 'inventory.upsert', 'stock-1',
    '{"lines":[{"part_number":"6306-2Z","brand":"SKF","quantity":120,"location_country":"ES","product_family":"Bolas"},
               {"part_number":"6205-2RS","brand":"NTN","quantity":55,"location_country":"ES"}]}'), 200);
  assert (select quantity from public.inventory_lines where id = public.t36(106)) = 55, 'no actualizó la línea que ya existía';
  assert exists (select 1 from public.inventory_lines where org_id = public.t36(1) and part_number = '6306-2Z' and status = 'PUBLISHED'), 'no creó la nueva';
  perform public.t36_es('una línea con cantidad negativa: 422', public.t36_api('secreto-alpha', 'inventory.upsert', 'stock-2',
    '{"lines":[{"part_number":"X1","brand":"SKF","quantity":-1,"location_country":"ES"}]}'), 422, 'invalid_request');
  perform public.t36_es('lines que no es una lista: 422', public.t36_api('secreto-alpha', 'inventory.upsert', 'stock-3', '{"lines":"no"}'), 422, 'invalid_request');
end
$$;

-- ── Pedidos: el número y «entregado dos veces cuenta una» ────────────────────
do $$
begin
  alter table public.thread_items disable trigger thread_items_needs_person;
  alter table public.orders disable trigger orders_needs_person;
  insert into public.threads (id, org_low_id, org_high_id, created_by_org_id)
  values (public.t36(301), public.t36(2), public.t36(4), public.t36(2));
  insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand, quantity, estado_oferta, content_ciphertext, content_iv)
  select public.t36(311), h.id, public.t36(2), public.t36(21), 'OFERTA', '6205-2RS', 'SKF', 500, 'Aceptada', '\xc1', decode(repeat('0f', 12), 'hex')
    from public.threads h where h.circle_id is null and h.org_low_id = public.t36(1) and h.org_high_id = public.t36(2);
  insert into public.orders (id, origin, customer_org_id, supplier_org_id, offer_item_id, part_number, brand, quantity, content_ciphertext, content_iv)
  values (public.t36(321), 'OFERTA', public.t36(1), public.t36(2), public.t36(311), '6205-2RS', 'SKF', 500, '\xc1', decode(repeat('0f', 12), 'hex'));
  alter table public.thread_items enable trigger thread_items_needs_person;
  alter table public.orders enable trigger orders_needs_person;
end
$$;

do $$
declare r jsonb; id jsonb := jsonb_build_object('id', public.t36(321));
begin
  r := public.t36_es('el pedido se lee por la API', public.t36_api('secreto-alpha', 'orders.get', null, id), 200);
  assert r->'body'->>'role' = 'customer' and r->'body'->>'status' = 'in_progress', 'papel o estado mal';
  assert r::text !~* 'price|cipher|wrapped|content', 'I-P3: el pedido sale con algo comercial';
  perform public.t36_es('un pedido de otros: 404', public.t36_api('secreto-alpha', 'orders.get', null, jsonb_build_object('id', public.t36(999))), 404, 'not_found');
  perform public.t36_es('la cliente no escribe el número de envío: 403', public.t36_api('secreto-alpha', 'orders.number', 'n-0',
    id || '{"field":"shipment_number","value":"E-1"}'), 403, 'forbidden');
  perform public.t36_es('la cliente escribe su Nº de pedido', public.t36_api('secreto-alpha', 'orders.number', 'n-1',
    id || '{"field":"customer_order_number","value":"PC-2026-77"}'), 200);
  perform public.t36_es('la cliente no marca entregado: 403', public.t36_api('secreto-alpha', 'orders.deliver', 'd-0', id), 403, 'forbidden');
  perform public.t36_es('entregado sin número de envío: 409', public.t36_api('secreto-beta', 'orders.deliver', 'd-sin', id), 409, 'conflict');
  perform public.t36_es('la proveedora pone el número de envío', public.t36_api('secreto-beta', 'orders.number', 'n-2',
    id || '{"field":"shipment_number","value":"ENV-881"}'), 200);
  r := public.t36_es('la proveedora marca entregado', public.t36_api('secreto-beta', 'orders.deliver', 'd-1', id), 200);
  assert r->'body'->>'status' = 'delivered', 'no quedó entregado';
  r := public.t36_es('PUERTA · entregado otra vez con la misma clave: la misma respuesta', public.t36_api('secreto-beta', 'orders.deliver', 'd-1', id), 200);
  assert (r->>'replayed')::boolean, 'no se marcó como repetición';
  perform public.t36_es('PUERTA · entregado otra vez con otra clave: 409', public.t36_api('secreto-beta', 'orders.deliver', 'd-2', id), 409, 'conflict');
  assert (select count(*) from public.order_events where order_id = public.t36(321) and event = 'order.delivered') = 1,
    'PUERTA: debía contar una entrega';
  assert (select actor_principal_id from public.order_events where order_id = public.t36(321) and event = 'order.delivered') = public.t36(202),
    'el evento no dice qué sistema lo hizo';
  raise notice 'OK · PUERTA: marcado entregado dos veces, cuenta una';
end
$$;

-- La web ve quién fue y le sale como novedad.
do $$
declare n int; quien text;
begin
  perform set_config('request.jwt.claim.sub', public.t36(11)::text, true);
  execute 'set local role authenticated';
  select public.orders_unseen_count() into n;
  select actor_name into quien from public.order_history(public.t36(321)) where event = 'order.delivered';
  execute 'reset role';
  perform set_config('request.jwt.claim.sub', '', true);
  assert n = 1, 'lo que hizo el sistema de la otra empresa no cuenta como pedido nuevo: ' || n;
  assert quien = 'Sistema · ERP de Beta', 'el historial dice: ' || coalesce(quien, 'nada');
  raise notice 'OK · lo que hace un sistema se ve en la web: historial y aviso';
end
$$;

-- ── Cupos (I-P12) ────────────────────────────────────────────────────────────
do $$
begin
  perform public.t36_es('cupo: 1ª búsqueda', public.t36_api('secreto-cupo', 'search', null, '{"ref":"6205"}'), 200);
  perform public.t36_es('cupo: 2ª búsqueda', public.t36_api('secreto-cupo', 'search', null, '{"ref":"6205"}'), 200);
  perform public.t36_es('I-P12: 3ª búsqueda del día: 429', public.t36_api('secreto-cupo', 'search', null, '{"ref":"6205"}'), 429, 'rate_limited');
  perform public.t36_es('I-P12: aún le queda una operación de la hora', public.t36_api('secreto-cupo', 'orders.list', null, null), 200);
  perform public.t36_es('I-P12: 5ª operación de la hora: 429', public.t36_api('secreto-cupo', 'orders.list', null, null), 429, 'rate_limited');
end
$$;

-- ── F-257 · auditoría ────────────────────────────────────────────────────────
do $$
begin
  assert exists (select 1 from public.integration_audit where principal_id = public.t36(202) and action = 'orders.deliver' and code = 'ok' and object_id = public.t36(321) and mandate_version = 1),
    'F-257: falta la fila de la entrega, con su objeto y la versión del mandato';
  assert exists (select 1 from public.integration_audit where principal_id = public.t36(202) and action = 'orders.deliver' and code = 'replayed'),
    'F-257: falta la fila de la repetición';
  assert exists (select 1 from public.integration_audit where principal_id = public.t36(201) and action = 'offers.accept' and code = 'person_required'),
    'F-257: falta el intento de aceptar';
  assert exists (select 1 from public.integration_audit where principal_id = public.t36(205) and code = 'action_not_allowed'),
    'F-257: falta un rechazo por mandato';
  assert exists (select 1 from public.integration_audit where principal_id = public.t36(204) and code = 'unauthorized'),
    'F-257: falta el intento con la credencial retirada';
  assert exists (select 1 from public.integration_audit where principal_id = public.t36(207) and code = 'rate_limited'),
    'F-257: falta el rechazo por cupo';
  perform public.expect_fail($q$update public.integration_audit set code = 'ok' where code = 'unauthorized'$q$,
    'F-257: la auditoría no se reescribe');
  raise notice 'OK · F-257: todo queda auditado, también lo rechazado, y no se reescribe';
end
$$;

do $$ begin raise notice '36 · API VERDE'; end $$;
