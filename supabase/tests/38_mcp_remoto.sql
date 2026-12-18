-- =============================================================================
-- 38 · El MCP remoto: OAuth, consentimiento, el AGENTE en la API y el aviso de caducidad (0116)
-- =============================================================================
-- change `add-remote-mcp`, capability `remote-mcp`. I-P2, I-P3, I-P4, I-P11, I-P14 y las de design §5. Cada llamada del
-- servidor de autorización y de la API se hace con la conexión de `ringworld_api`; cada persona, como `authenticated`
-- con su `sub`, su sesión (`session_id`) y, si se pide, su contraseña reciente (`amr`).
--
-- Va después de 37, que quita a `ringworld_api` el uso de `public`, y no usa su siembra. Cada bloque es su transacción.
--
--   1 = Alpha (ámbito por usuario ENCENDIDO): 11 ADMIN · 12 EDITOR (la persona del agente) · 13 EDITOR (compañero)
--       · 14 EDITOR (la que se da de baja)
--   2 = Beta: 21 ADMIN, con 800 unidades del 6205 solo para socios en el círculo 91, común con Alpha
--   3 = Gamma (ámbito apagado): 31 ADMIN
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

grant usage on schema public to ringworld_api;

create function public.t38(p_n int) returns uuid language sql immutable strict as $$
  select format('38000000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
$$;

-- Lo que el banco necesita recordar entre bloques, y todo valor secreto que haya visto pasar (para comprobar que la
-- base no lo guarda). Son del banco, no del esquema: se borran al final.
create table public.t38_estado (k text primary key, v text not null);
create table public.t38_secretos (v text not null);
create table public.t38_respuestas (id serial primary key, op text, res jsonb);

create function public.t38_pon(p_k text, p_v text) returns void language sql as $$
  insert into public.t38_estado (k, v) values (p_k, p_v) on conflict (k) do update set v = excluded.v;
$$;
create function public.t38_de(p_k text) returns text language sql stable as $$
  select v from public.t38_estado where k = p_k;
$$;
create function public.t38_secreto(p_v text) returns text language sql as $$
  insert into public.t38_secretos (v) select p_v where p_v is not null returning v;
$$;

-- El servidor de autorización: `api.<fn>(jsonb)` con la conexión de la API.
create function public.t38_srv(p_fn text, p_args jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  execute 'set session authorization ringworld_api';
  execute format('select api.%I($1)', p_fn) into r using p_args;
  execute 'reset session authorization';
  return r;
end
$$;

-- La API con el testigo de un agente. Toda respuesta queda para el volcado de I-P3 e I-P14.
create function public.t38_api(p_testigo text, p_op text, p_clave text, p_args jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  execute 'set session authorization ringworld_api';
  r := api.call(p_testigo, p_op, p_clave, p_args);
  execute 'reset session authorization';
  insert into public.t38_respuestas (op, res) values (p_op, r);
  return r;
end
$$;

-- Una persona en la web: `sub`, sesión y, si se pide, la contraseña escrita hace `p_password_hace` segundos.
create function public.t38_como(p_miembro int, p_password_hace int default null, p_sesion text default 's1') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', public.t38(p_miembro)::text, true);
  perform set_config('request.jwt.claims', json_build_object(
    'session_id', p_sesion || '-' || p_miembro,
    'amr', case when p_password_hace is null then '[]'::json
                else json_build_array(json_build_object('method', 'password',
                                                        'timestamp', floor(extract(epoch from now())) - p_password_hace)) end)::text,
    true);
  execute 'set local role authenticated';
end
$$;

create function public.t38_es(p_que text, p_res jsonb, p_status int, p_code text default null) returns jsonb language plpgsql as $$
begin
  if (p_res->>'status')::int is distinct from p_status
     or (p_code is not null and coalesce(p_res->'body'->'error'->>'code', p_res->'body'->>'error', '') <> p_code) then
    raise exception '% · esperaba % %, dio %', p_que, p_status, coalesce(p_code, ''), p_res;
  end if;
  raise notice 'OK · %', p_que;
  return p_res;
end
$$;

create function public.t38_falla(p_sql text, p_que text, p_texto text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_texto in sqlerrm) = 0 then
      raise exception 'Falló, pero por otra cosa: % (esperaba «%», dio «%»)', p_que, p_texto, sqlerrm;
    end if;
    raise notice 'OK · rechazado: %', p_que;
    return;
  end;
  raise exception 'DEBIA FALLAR y paso: %', p_que;
end
$$;

-- El flujo entero, como lo hará la IA con la persona: registro, /authorize, pantalla, aprobación y canje.
create function public.t38_conecta(p_miembro int, p_nombre text, p_scope text default 'mcp:read offline_access',
                                   p_uri text default 'https://claude.ai/api/mcp/auth_callback') returns jsonb
language plpgsql as $$
declare
  ver  text := 'verificador-' || p_nombre || '-' || repeat('x', 40);
  cli  jsonb; req jsonb; pant jsonb; apr jsonb; tok jsonb;
begin
  cli := public.t38_srv('oauth_register', jsonb_build_object('client_name', p_nombre, 'redirect_uris', jsonb_build_array(p_uri)));
  req := public.t38_srv('oauth_authorize', jsonb_build_object(
    'client_id', cli->'body'->>'client_id', 'redirect_uri', p_uri, 'response_type', 'code',
    'code_challenge', app.oauth_s256(ver), 'code_challenge_method', 'S256', 'scope', p_scope,
    'state', 'estado-del-cliente-' || p_nombre, 'resource', 'https://mcp.ringworld.test/mcp'));
  perform public.t38_como(p_miembro, 30);
  pant := public.oauth_consent_open((req->'body'->>'request_id')::uuid);
  apr := public.oauth_consent_approve((req->'body'->>'request_id')::uuid, pant->>'state');
  execute 'reset role';
  tok := public.t38_srv('oauth_token', jsonb_build_object(
    'grant_type', 'authorization_code', 'code', apr->>'code', 'code_verifier', ver, 'redirect_uri', p_uri,
    'client_id', cli->'body'->>'client_id', 'resource', 'https://mcp.ringworld.test/mcp'));
  if (tok->>'status')::int <> 200 then
    raise exception 'no se pudo conectar %: %', p_nombre, tok;
  end if;
  perform public.t38_secreto(apr->>'code');
  perform public.t38_secreto(pant->>'state');
  perform public.t38_secreto(tok->'body'->>'access_token');
  perform public.t38_secreto(tok->'body'->>'refresh_token');
  return jsonb_build_object(
    'client_id', cli->'body'->>'client_id', 'principal', (select principal_id from public.oauth_requests where id = (req->'body'->>'request_id')::uuid),
    'access', tok->'body'->>'access_token', 'refresh', tok->'body'->>'refresh_token', 'token', tok->'body', 'approval', apr);
end
$$;

grant execute on function public.t38(int), public.t38_falla(text, text, text) to authenticated;

-- ── Siembra ──────────────────────────────────────────────────────────────────
do $$
declare i int;
begin
  insert into public.organizations (id, name, country, continent, status, market_access) values
    (public.t38(1), 'Treintayocho Alpha', 'ES', 'EU', 'APPROVED', true),
    (public.t38(2), 'Treintayocho Beta', 'ES', 'EU', 'APPROVED', true),
    (public.t38(3), 'Treintayocho Gamma', 'FR', 'EU', 'APPROVED', true);
  update public.organizations set visibility_scope_enabled = true where id = public.t38(1);

  foreach i in array array[11, 12, 13, 14, 21, 31] loop
    insert into auth.users (id, email) values (public.t38(i), format('m%s@t38.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (public.t38(i), public.t38(i / 10), format('m%s@t38.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex') where id::text like '38000000-%';
  update public.members set full_name = 'Persona Doce' where id = public.t38(12);
  assert (select role || '/' || visibility_scope from public.members where id = public.t38(11)) = 'ADMIN/ORG_METADATA', '11 es ADMIN';
  assert (select role || '/' || visibility_scope from public.members where id = public.t38(12)) = 'EDITOR/OWN', '12 es EDITOR restringido';

  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version)
  values (public.t38(91), 'Treintayocho Norte', 'ACTIVO', public.t38(1), now(), 0);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at, inventory_scope) values
    (public.t38(91), public.t38(1), 'ACTIVA', 'FUNDADORA', now(), 'TODO'),
    (public.t38(91), public.t38(2), 'ACTIVA', 'FUNDADORA', now(), 'TODO');

  insert into public.inventory_lines (id, org_id, part_number, brand, quantity, lead_time_days, location_country, product_family, status, partners_only) values
    (public.t38(101), public.t38(2), '6205-2RS', 'SKF', 800, 5, 'ES', 'Bolas', 'PUBLISHED', true),
    (public.t38(102), public.t38(3), '6205-2RS', 'FAG', 300, 9, 'FR', 'Bolas', 'PUBLISHED', false),
    (public.t38(103), public.t38(2), '6205-ZZ', 'NSK', 120, 3, 'ES', 'Bolas', 'PUBLISHED', false);

  -- Dos hilos de Alpha con Beta (mercado y Norte) y uno con Gamma. En el de mercado escribe 12; en el de Norte, su
  -- compañero 13. Las claves envueltas son las que reparte Q-1: quien escribe, los ADMIN y la otra empresa.
  alter table public.thread_items disable trigger thread_items_needs_person;
  alter table public.orders disable trigger orders_needs_person;
  insert into public.threads (id, org_low_id, org_high_id, created_by_org_id, circle_id) values
    (public.t38(301), public.t38(1), public.t38(2), public.t38(1), null),
    (public.t38(302), public.t38(1), public.t38(2), public.t38(1), public.t38(91)),
    (public.t38(303), public.t38(1), public.t38(3), public.t38(1), null);
  insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand, quantity,
                                   estado_consulta, estado_oferta, responds_to_item_id, content_ciphertext, content_iv) values
    (public.t38(401), public.t38(301), public.t38(1), public.t38(12), 'CONSULTA', '6205-ZZ', 'NSK', 10, 'Pendiente', null, null,
     decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex')),
    (public.t38(402), public.t38(301), public.t38(2), public.t38(21), 'OFERTA', '6205-ZZ', 'NSK', 10, null, 'Aceptada', public.t38(401),
     decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex')),
    (public.t38(403), public.t38(302), public.t38(1), public.t38(13), 'CONSULTA', '6205-2RS', 'SKF', 20, 'Pendiente', null, null,
     decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex')),
    (public.t38(404), public.t38(302), public.t38(2), public.t38(21), 'OFERTA', '6205-2RS', 'SKF', 20, null, 'Aceptada', public.t38(403),
     decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex')),
    (public.t38(405), public.t38(303), public.t38(3), public.t38(31), 'OFERTA', '6205-2RS', 'FAG', 30, null, 'Pendiente', null,
     decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex'));
  insert into public.thread_item_keys (item_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select public.t38(x.item), public.t38(x.m), decode(repeat('d2', 48), 'hex'), decode(repeat('e3', 12), 'hex'), decode(repeat('f4', 32), 'hex')
    from (values (401, 12), (401, 11), (401, 21), (402, 21), (402, 12), (402, 11),
                 (403, 13), (403, 11), (403, 21), (404, 21), (404, 13), (404, 11),
                 (405, 31), (405, 12), (405, 11)) x(item, m);
  insert into public.orders (id, origin, customer_org_id, supplier_org_id, circle_id, offer_item_id, part_number, brand, quantity, content_ciphertext, content_iv) values
    (public.t38(501), 'OFERTA', public.t38(1), public.t38(2), null, public.t38(402), '6205-ZZ', 'NSK', 10, '\xc1c1c1', decode(repeat('0f', 12), 'hex')),
    (public.t38(502), 'OFERTA', public.t38(1), public.t38(2), public.t38(91), public.t38(404), '6205-2RS', 'SKF', 20, '\xc1c1c1', decode(repeat('0f', 12), 'hex'));
  insert into public.order_keys (order_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select public.t38(x.o), public.t38(x.m), decode(repeat('d2', 48), 'hex'), decode(repeat('e3', 12), 'hex'), decode(repeat('f4', 32), 'hex')
    from (values (501, 12), (501, 11), (501, 21), (502, 13), (502, 11), (502, 21)) x(o, m);
  alter table public.thread_items enable trigger thread_items_needs_person;
  alter table public.orders enable trigger orders_needs_person;
end
$$;

-- ── I-P2 y privilegios, contra el catálogo ───────────────────────────────────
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

  select array_agg(p.proname::text order by p.proname) into malos
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'api' and has_function_privilege('ringworld_api', p.oid, 'execute');
  assert malos = array['call', 'oauth_authorize', 'oauth_register', 'oauth_revoke', 'oauth_token'],
    'I-P2: de api, ringworld_api ejecuta ' || coalesce(malos::text, 'nada');

  select array_agg(p.oid::regprocedure::text) into malos
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where p.prosecdef and n.nspname not in ('pg_catalog','information_schema', 'api')
     and has_schema_privilege('ringworld_api', n.oid, 'usage')
     and has_function_privilege('ringworld_api', p.oid, 'execute')
     and p.prorettype not in ('trigger'::regtype, 'event_trigger'::regtype)
     and p.proname !~ '^t[0-9]+';
  assert malos is null, 'I-P2: ringworld_api ejecuta funciones de dueño fuera de api: ' || array_to_string(malos, ', ');

  select array_agg(r || ' ' || p.oid::regprocedure::text) into malos
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
         unnest(array['anon', 'authenticated', 'service_role']) r
   where n.nspname = 'api' and has_function_privilege(r, p.oid, 'execute');
  assert malos is null, 'nadie más que ringworld_api ejecuta api: ' || array_to_string(malos, ', ');

  select array_agg(r || ' ' || p.oid::regprocedure::text) into malos
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
         unnest(array['anon', 'authenticated', 'service_role', 'ringworld_api']) r
   where n.nspname = 'app'
     and p.proname in ('agent_actions', 'oauth_redirect_allowed', 'oauth_redirect_uris_ok', 'oauth_loopback_key',
                       'oauth_redirect_matches', 'oauth_s256', 'oauth_random', 'try_uuid', 'jwt_session_id', 'agent_usable',
                       'agent_revoke', 'guard_agent_mandate', 'agents_fall_with_person', 'member_sees_item_for',
                       'member_sees_order_for', 'oauth_issue', 'oauth_error')
     and has_function_privilege(r, p.oid, 'execute');
  assert malos is null, 'las internas de 0116 son ejecutables desde fuera: ' || array_to_string(malos, ', ');

  select array_agg(p.proname) into malos
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname in ('oauth_consent_open', 'oauth_consent_approve', 'oauth_consent_deny', 'integration_agents',
                       'integration_revoke_agent', 'integration_reapprove_agent', 'integration_expiring_principals')
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('service_role', p.oid, 'execute')
          or not has_function_privilege('authenticated', p.oid, 'execute'));
  assert malos is null, 'las funciones de la web de 0116 tienen otros privilegios: ' || array_to_string(malos, ', ');

  assert (select count(*) from pg_class c join pg_namespace n on n.oid = c.relnamespace
           where n.nspname = 'public' and c.relname in ('oauth_clients', 'oauth_requests', 'oauth_grants', 'oauth_tokens')
             and c.relrowsecurity
             and not has_table_privilege('anon', c.oid, 'select, insert, update, delete')
             and not has_table_privilege('authenticated', c.oid, 'select, insert, update, delete')) = 4,
    'las cuatro tablas de OAuth: con RLS y sin privilegios para anon ni authenticated';

  -- RFC 7636, apéndice B: el vector de prueba de S256.
  assert app.oauth_s256('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk') = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
    'S256 no da el vector de RFC 7636';
  raise notice 'OK · I-P2: ringworld_api sigue sin tablas y solo ejecuta api.call y las cuatro api.oauth_*';
end
$$;

-- ── Registro de clientes (design §2.2) ───────────────────────────────────────
do $$
declare r jsonb;
begin
  r := public.t38_es('registro: Claude en la web', public.t38_srv('oauth_register',
    '{"client_name":"Claude","redirect_uris":["https://claude.ai/api/mcp/auth_callback"]}'), 201);
  assert r->'body'->>'token_endpoint_auth_method' = 'none' and app.try_uuid(r->'body'->>'client_id') is not null, 'registro sin forma: ' || r::text;
  perform public.t38_pon('cliente_web', r->'body'->>'client_id');
  r := public.t38_es('registro: bucle local de Claude Code', public.t38_srv('oauth_register',
    '{"client_name":"Claude Code","redirect_uris":["http://127.0.0.1:33418/callback"]}'), 201);
  perform public.t38_pon('cliente_local', r->'body'->>'client_id');
  r := public.t38_es('registro: el nombre pierde los caracteres de control', public.t38_srv('oauth_register',
    jsonb_build_object('client_name', E'Mi\nIA\t', 'redirect_uris', jsonb_build_array('https://claude.com/api/mcp/auth_callback'))), 201);
  assert r->'body'->>'client_name' = 'MiIA', 'el nombre registrado lleva caracteres de control: ' || (r->'body'->>'client_name');

  perform public.t38_es('registro: una dirección ajena', public.t38_srv('oauth_register',
    '{"redirect_uris":["https://evil.example/callback"]}'), 400, 'invalid_redirect_uri');
  perform public.t38_es('registro: la de Claude con consulta', public.t38_srv('oauth_register',
    '{"redirect_uris":["https://claude.ai/api/mcp/auth_callback?x=1"]}'), 400, 'invalid_redirect_uri');
  perform public.t38_es('registro: la de Claude con fragmento', public.t38_srv('oauth_register',
    '{"redirect_uris":["https://claude.ai/api/mcp/auth_callback#x"]}'), 400, 'invalid_redirect_uri');
  perform public.t38_es('registro: bucle local con otro camino', public.t38_srv('oauth_register',
    '{"redirect_uris":["http://localhost:8080/otro"]}'), 400, 'invalid_redirect_uri');
  perform public.t38_es('registro: un anfitrión que empieza por localhost', public.t38_srv('oauth_register',
    '{"redirect_uris":["http://localhost.evil.example/callback"]}'), 400, 'invalid_redirect_uri');
  perform public.t38_es('registro: puerto 0', public.t38_srv('oauth_register',
    '{"redirect_uris":["http://127.0.0.1:0/callback"]}'), 400, 'invalid_redirect_uri');
  perform public.t38_es('registro: bucle local por https', public.t38_srv('oauth_register',
    '{"redirect_uris":["https://localhost/callback"]}'), 400, 'invalid_redirect_uri');
  perform public.t38_es('registro: sin direcciones', public.t38_srv('oauth_register', '{"client_name":"x"}'), 400, 'invalid_redirect_uri');
  perform public.t38_es('registro: un cliente con secreto', public.t38_srv('oauth_register',
    '{"redirect_uris":["https://claude.ai/api/mcp/auth_callback"],"token_endpoint_auth_method":"client_secret_basic"}'), 400, 'invalid_client_metadata');
  perform public.t38_es('registro: otro tipo de concesión', public.t38_srv('oauth_register',
    '{"redirect_uris":["https://claude.ai/api/mcp/auth_callback"],"grant_types":["client_credentials"]}'), 400, 'invalid_client_metadata');
end
$$;

-- ── /authorize: cliente, dirección exacta, PKCE S256 y alcances ──────────────
do $$
declare
  web text := public.t38_de('cliente_web');
  loc text := public.t38_de('cliente_local');
  ok  jsonb := jsonb_build_object('response_type', 'code', 'code_challenge', app.oauth_s256('verificador-autorizacion-' || repeat('y', 40)),
                                  'code_challenge_method', 'S256', 'scope', 'mcp:read offline_access', 'state', 'e1',
                                  'resource', 'https://mcp.ringworld.test/mcp');
  antes bigint := (select count(*) from public.oauth_requests);
  r jsonb;
begin
  r := public.t38_es('authorize: cliente desconocido', public.t38_srv('oauth_authorize',
    ok || jsonb_build_object('client_id', gen_random_uuid(), 'redirect_uri', 'https://claude.ai/api/mcp/auth_callback')), 400, 'invalid_client');
  assert not (r->>'redirect')::boolean, 'con un cliente desconocido no se vuelve a ninguna dirección';
  r := public.t38_es('oauth-token-safety#2: una dirección que el cliente no registró', public.t38_srv('oauth_authorize',
    ok || jsonb_build_object('client_id', web, 'redirect_uri', 'https://claude.com/api/mcp/auth_callback')), 400, 'invalid_request');
  assert not (r->>'redirect')::boolean, 'con una dirección que no casa no se vuelve a ella';
  perform public.t38_es('authorize: bucle local en otro puerto (RFC 8252)', public.t38_srv('oauth_authorize',
    ok || jsonb_build_object('client_id', loc, 'redirect_uri', 'http://127.0.0.1:51000/callback')), 200);
  perform public.t38_es('authorize: bucle local con otro anfitrión', public.t38_srv('oauth_authorize',
    ok || jsonb_build_object('client_id', loc, 'redirect_uri', 'http://localhost:51000/callback')), 400, 'invalid_request');
  perform public.t38_es('authorize: bucle local con otro camino', public.t38_srv('oauth_authorize',
    ok || jsonb_build_object('client_id', loc, 'redirect_uri', 'http://127.0.0.1:51000/otro')), 400, 'invalid_request');

  r := public.t38_es('oauth-token-safety#2: sin PKCE', public.t38_srv('oauth_authorize',
    (ok - 'code_challenge' - 'code_challenge_method') || jsonb_build_object('client_id', web, 'redirect_uri', 'https://claude.ai/api/mcp/auth_callback')),
    400, 'invalid_request');
  assert (r->>'redirect')::boolean, 'sin PKCE el error vuelve al cliente';
  perform public.t38_es('oauth-token-safety#2: PKCE plain', public.t38_srv('oauth_authorize',
    ok || jsonb_build_object('client_id', web, 'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'code_challenge_method', 'plain')),
    400, 'invalid_request');
  perform public.t38_es('authorize: otro response_type', public.t38_srv('oauth_authorize',
    ok || jsonb_build_object('client_id', web, 'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'response_type', 'token')),
    400, 'unsupported_response_type');
  perform public.t38_es('authorize: un alcance que no existe', public.t38_srv('oauth_authorize',
    ok || jsonb_build_object('client_id', web, 'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'scope', 'mcp:read mcp:write')),
    400, 'invalid_scope');
  assert (select count(*) from public.oauth_requests) = antes + 1, 'un /authorize rechazado dejó una petición';

  r := public.t38_es('authorize: Claude en la web', public.t38_srv('oauth_authorize',
    ok || jsonb_build_object('client_id', web, 'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'state', 'estado-de-claude')), 200);
  assert (select scope from public.oauth_requests where id = (r->'body'->>'request_id')::uuid) = array['mcp:read', 'offline_access'],
    'no guardó el alcance pedido';
  perform public.t38_pon('peticion', r->'body'->>'request_id');
end
$$;

-- ── agent-consent: contraseña reciente, sesión y pantalla ────────────────────
do $$
declare
  req uuid := public.t38_de('peticion')::uuid;
  pant jsonb;
begin
  perform public.t38_como(12);
  pant := public.oauth_consent_open(req);
  assert pant->'client'->>'name' = 'Claude' and pant->'actions' = '["inquiry.create", "read", "search"]'::jsonb,
    'la pantalla no dice quién pide ni qué podrá hacer: ' || pant::text;
  execute 'reset role';
  perform public.t38_pon('pantalla', pant->>'state');
  perform public.t38_secreto(pant->>'state');
end
$$;

do $$
declare
  req uuid := public.t38_de('peticion')::uuid;
  st  text := public.t38_de('pantalla');
  aprueba text := format('select public.oauth_consent_approve(%L, %L)', req, st);
begin
  perform public.t38_como(12);
  perform public.t38_falla(aprueba, 'agent-consent#2: sin contraseña', 'Escribe tu contraseña');
  perform public.t38_como(12, 601);
  perform public.t38_falla(aprueba, 'agent-consent#2: con la contraseña de hace más de 10 minutos', 'Escribe tu contraseña');

  perform public.t38_como(13, 30);
  perform public.t38_falla(format('select public.oauth_consent_open(%L)', req),
    'agent-consent#3: otra persona abre el enlace que ya abrió la primera', 'otra persona u otra sesión');
  perform public.t38_falla(aprueba, 'agent-consent#3: otra persona aprueba con el state de la primera', 'no viene de la pantalla de tu sesión');
  perform public.t38_como(12, 30, 's2');
  perform public.t38_falla(format('select public.oauth_consent_open(%L)', req),
    'agent-consent#3: la misma persona desde otra sesión', 'otra persona u otra sesión');
  perform public.t38_falla(aprueba, 'agent-consent#3: aprobar desde otra sesión', 'no viene de la pantalla de tu sesión');
  perform public.t38_como(12, 30);
  perform public.t38_falla(format('select public.oauth_consent_approve(%L, %L)', req, 'un-state-inventado'),
    'agent-consent#3: un state que no es el de la pantalla', 'no viene de la pantalla de tu sesión');
  execute 'reset role';

  assert not exists (select 1 from public.technical_principals where kind = 'AGENTE' and org_id = public.t38(1)),
    'agent-consent#2/#3: un rechazo dejó un agente';
  assert (select decided_at is null and principal_id is null from public.oauth_requests where id = req), 'un rechazo decidió la petición';
  raise notice 'OK · agent-consent#2: sin contraseña reciente no nace ningún agente ni código';
  raise notice 'OK · agent-consent#3: un enlace abierto por otra persona u otra sesión, o con otro state, no aprueba';
end
$$;

do $$
declare
  req uuid := public.t38_de('peticion')::uuid;
  st  text := public.t38_de('pantalla');
  apr jsonb;
  ag  public.technical_principals%rowtype;
begin
  perform public.t38_como(12, 30);
  apr := public.oauth_consent_approve(req, st);
  perform public.t38_falla(format('select public.oauth_consent_approve(%L, %L)', req, st),
    'una petición no se aprueba dos veces', 'ya no vale');
  execute 'reset role';
  assert apr->>'redirect_uri' = 'https://claude.ai/api/mcp/auth_callback' and apr->>'state' = 'estado-de-claude'
         and apr->>'code' ~ '^rwc_[0-9a-f]{64}$', 'la aprobación no devuelve a dónde volver: ' || apr::text;
  perform public.t38_pon('codigo', apr->>'code');
  perform public.t38_secreto(apr->>'code');

  select tp.* into ag from public.technical_principals tp
    join public.oauth_requests r on r.principal_id = tp.id where r.id = req;
  assert ag.kind = 'AGENTE' and ag.org_id = public.t38(1) and ag.acts_for_member_id = public.t38(12) and ag.state = 'PENDIENTE'
         and ag.expires_at between now() + interval '89 days 23 hours' and now() + interval '90 days 1 minute',
    'agent-consent#1: el agente no nace de Alpha, por 12 y a 90 días';
  assert (select array_agg(version) from public.principal_mandates where principal_id = ag.id) = array[1]
         and (select actions from public.principal_mandates where principal_id = ag.id) = array['inquiry.create', 'read', 'search'],
    'agent-consent#1: el mandato no es {search, read, inquiry.create}';
  assert exists (select 1 from public.integration_audit where principal_id = ag.id and action = 'agent.approved' and member_id = public.t38(12)),
    'agent-consent#1: la aprobación no quedó en la auditoría';
  perform public.t38_pon('agente_codigo', ag.id::text);

  perform public.t38_como(13);
  assert exists (select 1 from public.integration_notices() where action = 'agent.approved' and credential = 'Claude'),
    'agent-consent#1: un compañero no recibe el aviso de que se ha conectado una IA';
  execute 'reset role';
  raise notice 'OK · agent-consent#1: aprobar hace nacer un AGENTE de Alpha que actúa por 12, con el mandato fijo, y avisa a la empresa';
end
$$;

-- Negar devuelve access_denied con el state del cliente, y la petición ya no se aprueba.
do $$
declare req jsonb; pant jsonb; r jsonb;
begin
  req := public.t38_srv('oauth_authorize', jsonb_build_object('client_id', public.t38_de('cliente_web'),
    'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'response_type', 'code',
    'code_challenge', app.oauth_s256('verificador-negar-' || repeat('n', 40)), 'code_challenge_method', 'S256', 'state', 'negado'));
  perform public.t38_como(13, 30);
  pant := public.oauth_consent_open((req->'body'->>'request_id')::uuid);
  r := public.oauth_consent_deny((req->'body'->>'request_id')::uuid, pant->>'state');
  perform public.t38_falla(format('select public.oauth_consent_approve(%L, %L)', req->'body'->>'request_id', pant->>'state'),
    'negada, ya no se aprueba', 'ya no vale');
  execute 'reset role';
  assert r->>'error' = 'access_denied' and r->>'state' = 'negado', 'negar no devuelve access_denied: ' || r::text;
  raise notice 'OK · negar devuelve access_denied y cierra la petición';
end
$$;

-- ── oauth-token-safety: el canje ─────────────────────────────────────────────
do $$
declare
  ver  text := 'verificador-autorizacion-' || repeat('y', 40);
  base jsonb := jsonb_build_object('grant_type', 'authorization_code', 'code', public.t38_de('codigo'), 'code_verifier', ver,
                                   'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'client_id', public.t38_de('cliente_web'));
  ag   uuid := public.t38_de('agente_codigo')::uuid;
  r    jsonb;
begin
  perform public.t38_es('oauth-token-safety#2: otro code_verifier', public.t38_srv('oauth_token',
    base || jsonb_build_object('code_verifier', 'verificador-que-no-es-' || repeat('z', 40))), 400, 'invalid_grant');
  perform public.t38_es('oauth-token-safety#2: otra redirect_uri', public.t38_srv('oauth_token',
    base || '{"redirect_uri":"https://claude.com/api/mcp/auth_callback"}'), 400, 'invalid_grant');
  perform public.t38_es('oauth-token-safety#2: otro cliente', public.t38_srv('oauth_token',
    base || jsonb_build_object('client_id', public.t38_de('cliente_local'))), 400, 'invalid_grant');
  perform public.t38_es('canje: otro resource', public.t38_srv('oauth_token',
    base || '{"resource":"https://otro.example/mcp"}'), 400, 'invalid_target');
  perform public.t38_es('canje: un código inventado', public.t38_srv('oauth_token',
    base || '{"code":"rwc_inventado"}'), 400, 'invalid_grant');
  perform public.t38_es('canje: otro grant_type', public.t38_srv('oauth_token', base || '{"grant_type":"password"}'), 400, 'unsupported_grant_type');
  assert not exists (select 1 from public.oauth_tokens where principal_id = ag), 'oauth-token-safety#2: un canje rechazado emitió algo';
  assert (select state from public.technical_principals where id = ag) = 'PENDIENTE'
         and (select code_used_at is null from public.oauth_grants where principal_id = ag), 'un canje rechazado gastó el código';
  raise notice 'OK · oauth-token-safety#2: con otro verificador, otra dirección u otro cliente no se emite nada';

  r := public.t38_es('canje: el bueno', public.t38_srv('oauth_token', base), 200);
  assert r->'body'->>'token_type' = 'Bearer' and r->'body'->>'access_token' ~ '^rwat_[0-9a-f]{64}$'
         and r->'body'->>'refresh_token' ~ '^rwrt_[0-9a-f]{64}$' and (r->'body'->>'expires_in')::int between 3590 and 3600
         and r->'body'->>'scope' = 'mcp:read offline_access', 'el canje no tiene la forma esperada: ' || r::text;
  assert (select state from public.technical_principals where id = ag) = 'ACTIVO', 'el canje no activa el agente';
  perform public.t38_secreto(r->'body'->>'access_token');
  perform public.t38_secreto(r->'body'->>'refresh_token');
  perform public.t38_pon('acceso_codigo', r->'body'->>'access_token');
  perform public.t38_es('el testigo recién emitido entra', public.t38_api(r->'body'->>'access_token', 'me', null, null), 200);
end
$$;

do $$
declare
  base jsonb := jsonb_build_object('grant_type', 'authorization_code', 'code', public.t38_de('codigo'),
                                   'code_verifier', 'verificador-autorizacion-' || repeat('y', 40),
                                   'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'client_id', public.t38_de('cliente_web'));
  ag   uuid := public.t38_de('agente_codigo')::uuid;
begin
  perform public.t38_es('oauth-token-safety#1: el mismo código otra vez', public.t38_srv('oauth_token', base), 400, 'invalid_grant');
  assert (select state from public.technical_principals where id = ag) = 'REVOCADO', 'oauth-token-safety#1: el reuso no revocó';
  perform public.t38_es('oauth-token-safety#1: lo emitido con ese código deja de valer',
    public.t38_api(public.t38_de('acceso_codigo'), 'me', null, null), 401, 'unauthorized');
  assert exists (select 1 from public.integration_audit where principal_id = ag and action = 'agent.revoked' and code = 'code_reused'),
    'el reuso del código no quedó en la auditoría';
  raise notice 'OK · oauth-token-safety#1: el código vale una vez; el segundo canje se rechaza y revoca lo emitido';
end
$$;

-- Un código caducado no se canjea; sin offline_access no hay refresco.
do $$
declare cli jsonb; req jsonb; pant jsonb; apr jsonb; ver text := 'verificador-caducado-' || repeat('c', 40); r jsonb;
begin
  cli := public.t38_srv('oauth_register', '{"client_name":"Caducado","redirect_uris":["https://claude.ai/api/mcp/auth_callback"]}');
  req := public.t38_srv('oauth_authorize', jsonb_build_object('client_id', cli->'body'->>'client_id',
    'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'response_type', 'code',
    'code_challenge', app.oauth_s256(ver), 'code_challenge_method', 'S256'));
  perform public.t38_como(13, 30);
  pant := public.oauth_consent_open((req->'body'->>'request_id')::uuid);
  apr := public.oauth_consent_approve((req->'body'->>'request_id')::uuid, pant->>'state');
  execute 'reset role';
  perform public.t38_secreto(apr->>'code');
  update public.oauth_grants set code_expires_at = now() - interval '1 second' where code_hash = sha256(convert_to(apr->>'code', 'UTF8'));
  perform public.t38_es('canje: un código de más de 60 segundos', public.t38_srv('oauth_token', jsonb_build_object(
    'grant_type', 'authorization_code', 'code', apr->>'code', 'code_verifier', ver,
    'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'client_id', cli->'body'->>'client_id')), 400, 'invalid_grant');

  r := public.t38_conecta(13, 'Sin-refresco', 'mcp:read');
  assert not (r->'token' ? 'refresh_token') and r->'token'->>'scope' = 'mcp:read', 'sin offline_access salió un refresco: ' || (r->'token');
  raise notice 'OK · un código caducado no se canjea y sin offline_access no hay refresco';
end
$$;

-- ── El agente de 12 y lo que puede hacer ─────────────────────────────────────
do $$
declare a jsonb;
begin
  a := public.t38_conecta(12, 'Claude-de-Doce');
  perform public.t38_pon('a12', a->>'access');
  perform public.t38_pon('a12_principal', a->>'principal');
  a := public.t38_conecta(11, 'Claude-de-Once');
  perform public.t38_pon('a11', a->>'access');
  a := public.t38_conecta(13, 'Claude-de-Trece');
  perform public.t38_pon('a13', a->>'access');
  a := public.t38_conecta(31, 'Claude-de-Gamma');
  perform public.t38_pon('a31', a->>'access');
  perform public.t38_pon('a31_principal', a->>'principal');
end
$$;

-- remote-mcp-catalog#1 · quién tiene 500 unidades del 6205
do $$
declare r jsonb; x jsonb; n int;
begin
  r := public.t38_es('buscar 6205 con 500 como mínimo', public.t38_api(public.t38_de('a12'), 'search', null,
    '{"ref":"6205","min_quantity":500}'), 200);
  -- La base del banco tiene líneas de otras pruebas: se mira lo de esta siembra (Beta y Gamma).
  select count(*), min(i::text)::jsonb into n, x from jsonb_array_elements(r->'body'->'items') i
   where i->'organization'->>'id' in (public.t38(2)::text, public.t38(3)::text);
  assert n = 1, 'se esperaba solo la línea de Beta (la de Gamma tiene 300): ' || r::text;
  assert x->>'line_id' = public.t38(101)::text and x->'organization'->>'name' = 'Treintayocho Beta'
         and (x->>'quantity')::int = 800 and (x->>'lead_time_days')::int = 5 and x->>'location_country' = 'ES'
         and x->'scopes'->'circle_ids' = jsonb_build_array(public.t38(91)), 'la línea de Beta no sale como debe: ' || x::text;
  raise notice 'OK · remote-mcp-catalog#1: el agente de Alpha ve a Beta con 800, su plazo y su país, por el círculo común, sin precio';
end
$$;

-- agent-never-commits#1 · aceptar con un agente
do $$
begin
  perform public.t38_es('agent-never-commits#1: aceptar una oferta con un agente', public.t38_api(public.t38_de('a12'), 'offers.accept', 'k-acepta',
    jsonb_build_object('id', public.t38(405))), 403, 'person_required');
  assert (select estado_oferta from public.thread_items where id = public.t38(405)) = 'Pendiente', 'la oferta cambió';
  assert not exists (select 1 from public.orders where offer_item_id = public.t38(405)), 'nació un pedido';
  raise notice 'OK · agent-never-commits#1: aceptar con un agente da 403 person_required, la oferta no cambia ni nace pedido';
end
$$;

-- agent-never-commits#2 · lo que el mandato no tiene, y el mandato no se amplía
do $$
declare
  a text := public.t38_de('a12');
  ag uuid := public.t38_de('a12_principal')::uuid;
  antes bigint := (select count(*) from public.inventory_lines where org_id = public.t38(1));
begin
  perform public.t38_es('agent-never-commits#2: subir stock', public.t38_api(a, 'inventory.upsert', 'k-stock',
    '{"lines":[{"part_number":"X-1","brand":"SKF","quantity":5,"location_country":"ES"}]}'), 403, 'action_not_allowed');
  perform public.t38_es('agent-never-commits#2: subir stock sin Idempotency-Key', public.t38_api(a, 'inventory.upsert', null,
    '{"lines":[{"part_number":"X-1","brand":"SKF","quantity":5,"location_country":"ES"}]}'), 403, 'action_not_allowed');
  perform public.t38_es('agent-never-commits#2: escribir el Nº de pedido', public.t38_api(a, 'orders.number', 'k-num',
    jsonb_build_object('id', public.t38(501), 'field', 'customer_order_number', 'value', 'PC-1')), 403, 'action_not_allowed');
  perform public.t38_es('agent-never-commits#2: marcar entregado', public.t38_api(a, 'orders.deliver', 'k-ent',
    jsonb_build_object('id', public.t38(501))), 403, 'action_not_allowed');
  perform public.t38_es('agent-never-commits#2: contestar «sin stock»', public.t38_api(a, 'inquiries.no_stock', 'k-ns',
    jsonb_build_object('id', public.t38(401))), 403, 'action_not_allowed');
  perform public.t38_es('un agente no lee los eventos de toda la empresa', public.t38_api(a, 'events.list', null, null), 403, 'action_not_allowed');
  perform public.t38_es('ni operaciones que no existen', public.t38_api(a, 'orders.cancel', 'k-c', '{}'), 404, 'unknown_operation');
  assert (select count(*) from public.inventory_lines where org_id = public.t38(1)) = antes, 'se escribió stock';
  assert (select customer_order_number is null from public.orders where id = public.t38(501)), 'se escribió el número';
  assert (select count(*) from public.integration_audit
           where principal_id = ag and code = 'action_not_allowed' and member_id = public.t38(12)) = 6,
    'agent-never-commits#2: los rechazos no quedaron en la auditoría con su persona';

  -- Ni un ADMIN con contraseña reciente lo amplía, ni por la tabla.
  perform public.t38_como(11, 30);
  perform public.t38_falla(format($q$select public.integration_set_mandate(%L, '{"actions":["read","search","inquiry.create","inventory.write"]}')$q$, ag),
    'un ADMIN amplía el mandato de un agente', 'lo fija la base');
  perform public.t38_falla(format($q$select public.integration_set_mandate(%L, '{"actions":["read"]}')$q$, ag),
    'ni lo reduce: el mandato de un agente es fijo', 'lo fija la base');
  execute 'reset role';
  perform public.t38_falla(format($q$insert into public.principal_mandates (principal_id, version, actions) values (%L, 2, array['read','search','inquiry.create'])$q$, ag),
    'una versión nueva del mandato de un agente, por la tabla', 'lo fija la base');
  perform public.t38_falla(format($q$update public.principal_mandates set actions = array['read','search','inquiry.create','order.deliver'] where principal_id = %L$q$, ag),
    'reescribir el mandato de un agente, por la tabla', 'lo fija la base');
  raise notice 'OK · agent-never-commits#2: stock, Nº de pedido, entregado y «sin stock» dan 403 action_not_allowed y quedan auditados';
  raise notice 'OK · agent-consent#1: el mandato fijo no lo amplía ninguna petición, ni de un ADMIN';
end
$$;

-- agent-never-commits#3 · la consulta del agente, sin comentario y suya
do $$
declare r jsonb; v uuid; n jsonb; ag uuid := public.t38_de('a31_principal')::uuid;
begin
  perform public.t38_es('consultar con comentario: 422', public.t38_api(public.t38_de('a31'), 'inquiries.create', 'k-com',
    jsonb_build_object('line_id', public.t38(103), 'quantity', 4, 'comment', 'el precio que te dio X')), 422, 'invalid_request');
  r := public.t38_es('consultar sin comentario: 201', public.t38_api(public.t38_de('a31'), 'inquiries.create', 'k-sin',
    jsonb_build_object('line_id', public.t38(103), 'quantity', 4)), 201);
  v := (r->'body'->>'id')::uuid;
  assert (r->'body'->>'has_comment')::boolean = false, 'la consulta del agente dice que lleva comentario';
  assert (select sender_principal_id = ag and sender_member_id is null
                 and content_ciphertext is null and content_iv is null
            from public.thread_items where id = v), 'agent-never-commits#3: la consulta no es del agente o lleva contenido';
  perform public.t38_como(31);
  select to_jsonb(x) into n from public.integration_principal_names(array[ag]) x;
  execute 'reset role';
  assert n->>'name' = 'Claude-de-Gamma' and n->>'org_name' = 'Treintayocho Gamma', 'el hilo no puede decir de qué agente es: ' || coalesce(n::text, 'nada');
  raise notice 'OK · agent-never-commits#3: la consulta del agente va sin comentario y queda firmada por él';
end
$$;

-- ── agent-scope#1 · I-P11: lo que ve el agente es lo que ve su persona ───────
do $$
declare
  per int; agente text; web uuid[]; porapi uuid[]; webp uuid[]; apip uuid[]; r jsonb;
  hilos uuid[] := array[public.t38(301), public.t38(302), public.t38(303)];
begin
  foreach per in array array[11, 12, 13] loop
    agente := public.t38_de('a' || per);
    perform public.t38_como(per);
    select coalesce(array_agg(id order by id), '{}') into web from public.thread_items where thread_id = any (hilos);
    select coalesce(array_agg(id order by id), '{}') into webp from public.orders where id in (public.t38(501), public.t38(502));
    execute 'reset role';

    select coalesce(array_agg(x order by x), '{}') into porapi from (
      select (i->>'id')::uuid x from jsonb_array_elements(public.t38_api(agente, 'inquiries.list', null, null)->'body'->'items') i
      union all
      select (i->>'id')::uuid from jsonb_array_elements(public.t38_api(agente, 'offers.list', null, null)->'body'->'items') i) s
     where (select thread_id from public.thread_items where id = s.x) = any (hilos);
    select coalesce(array_agg((i->>'id')::uuid order by (i->>'id')::uuid), '{}') into apip
      from jsonb_array_elements(public.t38_api(agente, 'orders.list', null, null)->'body'->'items') i
     where (i->>'id')::uuid in (public.t38(501), public.t38(502));
    assert web = porapi, format('I-P11: %s ve en la web %s y su agente %s', per, web, porapi);
    assert webp = apip, format('I-P11: %s ve los pedidos %s y su agente %s', per, webp, apip);
  end loop;

  -- Y, en concreto, lo que no debe salir: el hilo del compañero no aparece para el agente de 12.
  perform public.t38_como(12);
  select coalesce(array_agg(id order by id), '{}') into web from public.thread_items where thread_id = any (hilos);
  execute 'reset role';
  assert web = array[public.t38(401), public.t38(402), public.t38(405)], '12 debía ver solo lo suyo: ' || web::text;
  perform public.t38_es('agent-scope#1: el pedido del compañero no existe para el agente de 12',
    public.t38_api(public.t38_de('a12'), 'orders.get', null, jsonb_build_object('id', public.t38(502))), 404, 'not_found');
  perform public.t38_es('el agente de 12 sí lee su pedido',
    public.t38_api(public.t38_de('a12'), 'orders.get', null, jsonb_build_object('id', public.t38(501))), 200);
  r := public.t38_api(public.t38_de('a11'), 'orders.get', null, jsonb_build_object('id', public.t38(502)));
  assert (r->>'status')::int = 200, 'el agente del ADMIN debía leer todo: ' || r::text;
  raise notice 'OK · agent-scope#1: el agente de un EDITOR restringido no ve nada del hilo ni del pedido de su compañero';
  raise notice 'OK · I-P11: para 11, 12 y 13, el agente ve exactamente las consultas, ofertas y pedidos que su persona ve en la web';
end
$$;

-- ── oauth-token-safety#3 · el refresco rotatorio, la gracia y la copia ───────
do $$
declare a jsonb; r1 jsonb; r2 jsonb; ag uuid; cad timestamptz;
begin
  a := public.t38_conecta(12, 'Refresco');
  ag := (a->>'principal')::uuid;
  cad := (select expires_at from public.technical_principals where id = ag);
  r1 := public.t38_es('refrescar', public.t38_srv('oauth_token', jsonb_build_object('grant_type', 'refresh_token',
    'refresh_token', a->>'refresh', 'client_id', a->>'client_id')), 200);
  assert r1->'body'->>'refresh_token' <> a->>'refresh' and r1->'body'->>'access_token' <> a->>'access', 'el refresco no rota';
  perform public.t38_secreto(r1->'body'->>'access_token');
  perform public.t38_secreto(r1->'body'->>'refresh_token');
  perform public.t38_es('el acceso nuevo entra', public.t38_api(r1->'body'->>'access_token', 'me', null, null), 200);
  r2 := public.t38_es('dentro de la gracia, el refresco antiguo otra vez', public.t38_srv('oauth_token', jsonb_build_object(
    'grant_type', 'refresh_token', 'refresh_token', a->>'refresh', 'client_id', a->>'client_id')), 200);
  assert r2->'body'->>'access_token' = r1->'body'->>'access_token' and r2->'body'->>'refresh_token' = r1->'body'->>'refresh_token',
    'dentro de la gracia debía salir el mismo par';
  assert (select state from public.technical_principals where id = ag) = 'ACTIVO', 'dentro de la gracia no se revoca';
  assert (select expires_at from public.technical_principals where id = ag) = cad, 'refrescar alargó la concesión';
  perform public.t38_es('el de acceso no sirve para refrescar', public.t38_srv('oauth_token', jsonb_build_object(
    'grant_type', 'refresh_token', 'refresh_token', r1->'body'->>'access_token', 'client_id', a->>'client_id')), 400, 'invalid_grant');
  perform public.t38_es('ni el de refresco para entrar', public.t38_api(r1->'body'->>'refresh_token', 'me', null, null), 401, 'unauthorized');
  perform public.t38_es('ni el refresco de otro cliente', public.t38_srv('oauth_token', jsonb_build_object(
    'grant_type', 'refresh_token', 'refresh_token', r1->'body'->>'refresh_token', 'client_id', public.t38_de('cliente_web'))), 400, 'invalid_grant');
  perform public.t38_pon('rot_ag', ag::text);
  perform public.t38_pon('rot_cli', a->>'client_id');
  perform public.t38_pon('rot_r1', a->>'refresh');
  perform public.t38_pon('rot_a2', r1->'body'->>'access_token');
  perform public.t38_pon('rot_r2', r1->'body'->>'refresh_token');
  raise notice 'OK · el refresco rota, y dentro de la gracia de 60 s repetir el antiguo devuelve el mismo par sin revocar';
end
$$;

do $$
declare ag uuid := public.t38_de('rot_ag')::uuid;
begin
  -- Fuera de la gracia.
  update public.oauth_tokens set used_at = now() - interval '2 minutes'
   where token_hash = sha256(convert_to(public.t38_de('rot_r1'), 'UTF8'));
  perform public.t38_es('oauth-token-safety#3: el refresco antiguo fuera de la gracia', public.t38_srv('oauth_token', jsonb_build_object(
    'grant_type', 'refresh_token', 'refresh_token', public.t38_de('rot_r1'), 'client_id', public.t38_de('rot_cli'))), 400, 'invalid_grant');
  assert (select state from public.technical_principals where id = ag) = 'REVOCADO', 'oauth-token-safety#3: el reuso no revocó la concesión';
  perform public.t38_es('oauth-token-safety#3: tampoco sirve el acceso nuevo', public.t38_api(public.t38_de('rot_a2'), 'me', null, null), 401, 'unauthorized');
  perform public.t38_es('oauth-token-safety#3: ni el refresco nuevo', public.t38_srv('oauth_token', jsonb_build_object(
    'grant_type', 'refresh_token', 'refresh_token', public.t38_de('rot_r2'), 'client_id', public.t38_de('rot_cli'))), 400, 'invalid_grant');
  assert exists (select 1 from public.integration_audit where principal_id = ag and action = 'agent.revoked' and code = 'refresh_reused'),
    'el reuso del refresco no quedó en la auditoría';
  raise notice 'OK · oauth-token-safety#3: el refresco usado otra vez fuera de la gracia revoca el agente y no sirve el testigo nuevo';
end
$$;

-- ── La caducidad es de la concesión ──────────────────────────────────────────
do $$
declare a jsonb; ag uuid; r jsonb; ref text; cad timestamptz; i int;
begin
  a := public.t38_conecta(12, 'Caduca-pronto');
  ag := (a->>'principal')::uuid;
  update public.technical_principals set expires_at = now() + interval '30 minutes' where id = ag;
  cad := now() + interval '30 minutes';
  ref := a->>'refresh';
  for i in 1 .. 3 loop
    r := public.t38_es('refrescar a 30 minutos de caducar, vez ' || i, public.t38_srv('oauth_token', jsonb_build_object(
      'grant_type', 'refresh_token', 'refresh_token', ref, 'client_id', a->>'client_id')), 200);
    assert (r->'body'->>'expires_in')::int <= 1800, 'el acceso pasa de la concesión: ' || r::text;
    assert (select expires_at from public.oauth_tokens where token_hash = sha256(convert_to(r->'body'->>'access_token', 'UTF8'))) <= cad,
      'un testigo guardado pasa de la caducidad de la concesión';
    perform public.t38_secreto(r->'body'->>'access_token');
    perform public.t38_secreto(r->'body'->>'refresh_token');
    ref := r->'body'->>'refresh_token';
  end loop;
  assert (select expires_at from public.technical_principals where id = ag) = cad, 'refrescar tres veces movió la caducidad';
  perform public.t38_pon('cad_ag', ag::text);
  perform public.t38_pon('cad_cli', a->>'client_id');
  perform public.t38_pon('cad_ref', ref);
  perform public.t38_pon('cad_acc', r->'body'->>'access_token');
  raise notice 'OK · un testigo nunca pasa de la fecha de la concesión aunque el refresco se use una y otra vez';
end
$$;

-- agent-expiry-notice#5 · caducado, deja de valer y no se renueva
do $$
declare ag uuid := public.t38_de('cad_ag')::uuid;
begin
  update public.technical_principals set expires_at = now() - interval '1 second' where id = ag;
  perform public.t38_es('agent-expiry-notice#5: caducado, su acceso da 401', public.t38_api(public.t38_de('cad_acc'), 'me', null, null), 401, 'unauthorized');
  perform public.t38_es('agent-expiry-notice#5: caducado, su refresco no vale', public.t38_srv('oauth_token', jsonb_build_object(
    'grant_type', 'refresh_token', 'refresh_token', public.t38_de('cad_ref'), 'client_id', public.t38_de('cad_cli'))), 400, 'invalid_grant');
  perform public.t38_como(12, 30);
  perform public.t38_falla(format('select public.integration_reapprove_agent(%L)', ag), 'agent-expiry-notice#5: renovar un caducado', 'ya no vale');
  execute 'reset role';
  raise notice 'OK · agent-expiry-notice#5: caducado da 401 y solo vuelve con un consentimiento nuevo';
end
$$;

-- Un testigo de acceso caducado tampoco entra, aunque la concesión siga viva.
do $$
begin
  update public.oauth_tokens set expires_at = now() - interval '1 second'
   where token_hash = sha256(convert_to(public.t38_de('a13'), 'UTF8'));
  perform public.t38_es('un acceso de más de una hora da 401', public.t38_api(public.t38_de('a13'), 'me', null, null), 401, 'unauthorized');
end
$$;

-- ── agent-scope#2 · baja la persona, o se suspende la empresa ────────────────
do $$
declare a1 jsonb; a2 jsonb;
begin
  a1 := public.t38_conecta(14, 'Catorce-uno');
  a2 := public.t38_conecta(14, 'Catorce-dos');
  perform public.t38_pon('b1', a1::text);
  perform public.t38_pon('b2', a2::text);
  perform public.t38_es('antes de la baja, entra', public.t38_api(a1->>'access', 'me', null, null), 200);
end
$$;

do $$
declare a1 jsonb := public.t38_de('b1')::jsonb; a2 jsonb := public.t38_de('b2')::jsonb;
begin
  perform public.t38_como(11);
  perform public.remove_member(public.t38(14));
  execute 'reset role';
  perform public.t38_es('agent-scope#2: dada de baja, su primer agente da 401', public.t38_api(a1->>'access', 'me', null, null), 401, 'unauthorized');
  perform public.t38_es('agent-scope#2: y el segundo', public.t38_api(a2->>'access', 'me', null, null), 401, 'unauthorized');
  perform public.t38_es('agent-scope#2: su refresco tampoco vale', public.t38_srv('oauth_token', jsonb_build_object(
    'grant_type', 'refresh_token', 'refresh_token', a1->>'refresh', 'client_id', a1->>'client_id')), 400, 'invalid_grant');
  assert (select count(*) from public.integration_audit a join public.technical_principals tp on tp.id = a.principal_id
           where tp.acts_for_member_id = public.t38(14) and a.code = 'person_inactive' and tp.state = 'REVOCADO') = 2,
    'agent-scope#2: los dos agentes no cayeron con su persona';
  update public.members set state = 'ACTIVE' where id = public.t38(14);
  perform public.t38_es('reactivada la persona, sus agentes siguen caídos', public.t38_api(a1->>'access', 'me', null, null), 401, 'unauthorized');
end
$$;

do $$
begin
  update public.organizations set status = 'SUSPENDED' where id = public.t38(3);
  perform public.t38_es('agent-scope#2: empresa suspendida, 401', public.t38_api(public.t38_de('a31'), 'me', null, null), 401, 'unauthorized');
  update public.organizations set status = 'APPROVED' where id = public.t38(3);
  raise notice 'OK · agent-scope#2: la baja de la persona revoca sus agentes y la empresa suspendida recibe 401';
end
$$;

-- ── agent-scope#3 · un ADMIN revoca; la persona también; el cliente también ──
do $$
declare a jsonb; b jsonb; c jsonb;
begin
  a := public.t38_conecta(12, 'Revocable');
  b := public.t38_conecta(12, 'Revocable-por-ella');
  c := public.t38_conecta(12, 'Revocable-por-el-cliente');

  perform public.t38_como(13, 30);
  perform public.t38_falla(format('select public.integration_revoke_agent(%L)', a->>'principal'),
    'un compañero no desconecta el agente de otro', 'no existe o no es tuyo');
  assert not exists (select 1 from jsonb_array_elements(public.integration_agents()) x where x->>'id' = a->>'principal'),
    'un compañero ve los agentes de otro';
  perform public.t38_como(21, 30);
  perform public.t38_falla(format('select public.integration_revoke_agent(%L)', a->>'principal'),
    'el ADMIN de otra empresa tampoco', 'no existe o no es tuyo');
  perform public.t38_como(11);
  assert exists (select 1 from jsonb_array_elements(public.integration_agents()) x
                  where x->>'id' = a->>'principal' and x->'person'->>'name' = 'Persona Doce' and x->>'state' = 'ACTIVO'),
    'el ADMIN no ve el agente de 12 en «Integraciones»';
  perform public.integration_revoke_agent((a->>'principal')::uuid);
  perform public.t38_como(12);
  perform public.integration_revoke_agent((b->>'principal')::uuid);
  execute 'reset role';

  perform public.t38_es('agent-scope#3: revocado por el ADMIN, su acceso da 401', public.t38_api(a->>'access', 'me', null, null), 401, 'unauthorized');
  perform public.t38_es('agent-scope#3: y su refresco no vale', public.t38_srv('oauth_token', jsonb_build_object(
    'grant_type', 'refresh_token', 'refresh_token', a->>'refresh', 'client_id', a->>'client_id')), 400, 'invalid_grant');
  assert exists (select 1 from public.integration_audit where principal_id = (a->>'principal')::uuid and action = 'agent.revoked'
                  and member_id = public.t38(11) and code = 'ok'), 'agent-scope#3: la revocación no quedó en la auditoría';
  perform public.t38_es('la persona desconecta el suyo', public.t38_api(b->>'access', 'me', null, null), 401, 'unauthorized');

  perform public.t38_srv('oauth_revoke', jsonb_build_object('token', c->>'refresh', 'client_id', public.t38_de('cliente_web')));
  perform public.t38_es('/revoke de otro cliente no hace nada', public.t38_api(c->>'access', 'me', null, null), 200);
  perform public.t38_es('/revoke contesta 200 a un testigo inventado', public.t38_srv('oauth_revoke', '{"token":"rwrt_no"}'), 200);
  perform public.t38_srv('oauth_revoke', jsonb_build_object('token', c->>'refresh', 'client_id', c->>'client_id'));
  perform public.t38_es('/revoke de su cliente la corta', public.t38_api(c->>'access', 'me', null, null), 401, 'unauthorized');
  raise notice 'OK · agent-scope#3: un ADMIN revoca desde «Integraciones», los testigos dejan de valer y queda en la auditoría';
end
$$;

-- ── agent-expiry-notice · a 8, 7, 1 y 0 días, y a quién ──────────────────────
do $$
declare d text; a jsonb;
begin
  foreach d in array array['8', '7', '1', '0h', '0'] loop
    a := public.t38_conecta(12, 'Aviso-' || d);
    perform public.t38_pon('n' || d, a->>'principal');
    update public.technical_principals
       set expires_at = case d when '8' then now() + interval '8 days' when '7' then now() + interval '7 days'
                               when '1' then now() + interval '1 day' when '0h' then now() + interval '1 hour'
                               else now() - interval '1 minute' end
     where id = (a->>'principal')::uuid;
  end loop;
  insert into public.technical_principals (id, org_id, kind, name, state, secret_hash, expires_at) values
    (public.t38(207), public.t38(1), 'CREDENCIAL', 'ERP a 7 días', 'ACTIVO', sha256('t38-k7'), now() + interval '7 days'),
    (public.t38(208), public.t38(1), 'CREDENCIAL', 'ERP a 8 días', 'ACTIVO', sha256('t38-k8'), now() + interval '8 days');
end
$$;

create function public.t38_avisos(p_miembro int) returns setof jsonb language plpgsql as $$
begin
  perform public.t38_como(p_miembro);
  return query select to_jsonb(x) from public.integration_expiring_principals() x;
  execute 'reset role';
end
$$;

do $$
declare
  n7 text := public.t38_de('n7'); n1 text := public.t38_de('n1'); n0h text := public.t38_de('n0h');
  ids text[];
  x jsonb;
begin
  select array_agg(v->>'id' order by v->>'expires_at') into ids from public.t38_avisos(12) v;
  assert ids = array[n0h, n1, n7], 'agent-expiry-notice#1: la persona debía ver sus agentes a 1 h, 1 y 7 días, y ve ' || coalesce(ids::text, 'nada');
  select v into x from public.t38_avisos(12) v where v->>'id' = n7;
  assert (x->>'days_left')::int = 7 and not (x->>'urgent')::boolean and x->>'kind' = 'AGENTE' and x->>'name' = 'Aviso-7',
    'a 7 días: ' || x::text;
  select v into x from public.t38_avisos(12) v where v->>'id' = n1;
  assert (x->>'days_left')::int = 1 and (x->>'urgent')::boolean, 'agent-expiry-notice#2: a 1 día debía ser urgente: ' || x::text;
  select v into x from public.t38_avisos(12) v where v->>'id' = n0h;
  assert (x->>'days_left')::int = 1 and (x->>'urgent')::boolean, 'a una hora debía ser urgente: ' || x::text;

  select array_agg(v->>'id' order by v->>'expires_at', v->>'id') into ids from public.t38_avisos(11) v;
  assert ids @> array[n0h, n1, n7, public.t38(207)::text] and not ids && array[public.t38_de('n8'), public.t38_de('n0'), public.t38(208)::text],
    'agent-expiry-notice#1/#6: el ADMIN debía ver los agentes y la credencial a 7 días o menos, y ve ' || coalesce(ids::text, 'nada');
  select v into x from public.t38_avisos(11) v where v->>'id' = public.t38(207)::text;
  assert x->>'kind' = 'CREDENCIAL' and (x->>'days_left')::int = 7 and x->>'person' is null, 'la credencial a 7 días: ' || x::text;
  select v into x from public.t38_avisos(11) v where v->>'id' = n1;
  assert x->>'person' = 'Persona Doce', 'el ADMIN no ve por quién actúa el agente: ' || x::text;

  assert not exists (select 1 from public.t38_avisos(13) v where v->>'id' in (n7, n1, n0h, public.t38(207)::text)),
    'agent-expiry-notice#1/#6: un compañero que no es ni la persona ni ADMIN ve el aviso';
  assert not exists (select 1 from public.t38_avisos(21)), 'el ADMIN de otra empresa ve avisos de Alpha';
  raise notice 'OK · agent-expiry-notice#1: a 7 días o menos el aviso sale a la persona y a los ADMIN con nombre y días; a 8 no; a nadie más';
  raise notice 'OK · agent-expiry-notice#6: la credencial de ERP a 7 días avisa a los ADMIN y a nadie más';
  raise notice 'OK · agent-expiry-notice#2: a 1 día o menos el aviso es urgente';
end
$$;

-- agent-expiry-notice#3 · se calcula al leer
do $$
declare n8 text := public.t38_de('n8');
begin
  assert not exists (select 1 from public.t38_avisos(12) v where v->>'id' = n8), 'a 8 días no hay aviso';
  update public.technical_principals set expires_at = now() + interval '6 days' where id = n8::uuid;
  assert exists (select 1 from public.t38_avisos(12) v where v->>'id' = n8 and (v->>'days_left')::int = 6),
    'agent-expiry-notice#3: con 6 días el aviso no aparece al leer';
  assert (select prosrc !~* 'cron' from pg_proc where proname = 'integration_expiring_principals'),
    'el aviso depende de un trabajo programado';
  raise notice 'OK · agent-expiry-notice#3: el aviso aparece al leer, sin ningún trabajo programado';
end
$$;

-- agent-expiry-notice#4 · renovar
do $$
declare n7 uuid := public.t38_de('n7')::uuid; nueva timestamptz; n1 uuid := public.t38_de('n1')::uuid;
begin
  perform public.t38_como(12);
  perform public.t38_falla(format('select public.integration_reapprove_agent(%L)', n7), 'renovar sin contraseña', 'Escribe tu contraseña');
  perform public.t38_como(13, 30);
  perform public.t38_falla(format('select public.integration_reapprove_agent(%L)', n7), 'un compañero no renueva el de otro', 'no existe o no es tuyo');
  perform public.t38_como(12, 30);
  nueva := public.integration_reapprove_agent(n7);
  perform public.t38_como(11, 30);
  perform public.integration_reapprove_agent(n1);
  execute 'reset role';
  assert nueva between now() + interval '89 days 23 hours' and now() + interval '90 days 1 minute', 'renovar no da 90 días: ' || nueva;
  assert not exists (select 1 from public.t38_avisos(12) v where v->>'id' in (n7::text, n1::text)), 'renovado, sigue el aviso';
  assert (select array_agg(version) from public.principal_mandates where principal_id = n7) = array[1]
         and (select actions from public.principal_mandates where principal_id = n7) = app.agent_actions()
         and (select acts_for_member_id from public.technical_principals where id = n7) = public.t38(12),
    'renovar cambió el mandato o la persona';
  assert exists (select 1 from public.integration_audit where principal_id = n7 and action = 'agent.renewed' and member_id = public.t38(12)),
    'la renovación no quedó en la auditoría';
  perform public.t38_como(13);
  assert exists (select 1 from public.integration_notices() where action = 'agent.renewed' and credential = 'Aviso-7'),
    'la empresa no recibe el aviso de la renovación';
  execute 'reset role';
  raise notice 'OK · agent-expiry-notice#4: renovar pide contraseña reciente, da 90 días desde ahora, quita el aviso, no toca el mandato y queda auditado';
end
$$;

-- La credencial de ERP se renueva rotando su secreto (0115), y su aviso desaparece.
do $$
begin
  perform public.t38_como(11, 30);
  perform public.integration_rotate_credential(public.t38(207), encode(sha256('t38-k7-nuevo'), 'hex'));
  execute 'reset role';
  assert not exists (select 1 from public.t38_avisos(11) v where v->>'id' = public.t38(207)::text), 'rotada, la credencial sigue avisando';
  raise notice 'OK · agent-expiry-notice#6: rotar el secreto renueva la credencial un año y quita el aviso';
end
$$;

-- ── oauth-token-safety#4 · la base no guarda testigos ────────────────────────
do $$
declare volcado text; s text; n int := 0;
begin
  select string_agg(j::text, ' ') into volcado from (
    select to_jsonb(x) j from public.oauth_clients x
    union all select to_jsonb(x) from public.oauth_requests x
    union all select to_jsonb(x) from public.oauth_grants x
    union all select to_jsonb(x) from public.oauth_tokens x
    union all select to_jsonb(x) from public.technical_principals x where kind = 'AGENTE'
    union all select to_jsonb(x) from public.integration_audit x) t;
  for s in select v from public.t38_secretos loop
    assert position(s in volcado) = 0, 'oauth-token-safety#4: un secreto en claro en la base: ' || left(s, 8);
    assert position(encode(convert_to(s, 'UTF8'), 'hex') in volcado) = 0, 'oauth-token-safety#4: un secreto en hexadecimal: ' || left(s, 8);
    if s ~ '^rw(at|rt)_' then
      assert exists (select 1 from public.oauth_tokens where token_hash = sha256(convert_to(s, 'UTF8'))), 'un testigo emitido no tiene su resumen';
    elsif s ~ '^rwc_' then
      assert exists (select 1 from public.oauth_grants where code_hash = sha256(convert_to(s, 'UTF8'))), 'un código emitido no tiene su resumen';
    else
      assert exists (select 1 from public.oauth_requests where screen_state_hash = sha256(convert_to(s, 'UTF8'))), 'un state de pantalla no tiene su resumen';
    end if;
    n := n + 1;
  end loop;
  assert n >= 60, 'el volcado comprobó pocos secretos: ' || n;
  raise notice 'OK · oauth-token-safety#4: ningún valor de las tablas de OAuth es un testigo, un código ni un state en claro';
  raise notice '   (% secretos comprobados, cada uno con su resumen en la base)', n;
end
$$;

-- ── I-P3 e I-P14 · ninguna respuesta de agente lleva precio, divisa, transporte ni texto libre ajeno ─────────────
do $$
declare malas text[]; n int; ops text[];
begin
  with recursive nodo(j, clave) as (
    select r.res->'body', null::text from public.t38_respuestas r where (r.res->>'status')::int < 300
    union all
    select e.value, coalesce(e.key, nodo.clave)
      from nodo,
           lateral (select k.key, k.value
                      from jsonb_each(case when jsonb_typeof(nodo.j) = 'object' then nodo.j else '{}'::jsonb end) k
                    union all
                    select null::text, a.value
                      from jsonb_array_elements(case when jsonb_typeof(nodo.j) = 'array' then nodo.j else '[]'::jsonb end) a) e
  )
  select array_agg(distinct clave) into malas from nodo
   where clave ~* '(price|precio|currency|divisa|transport|incoterm|cipher|wrapped|cek|content|note|nota|message|text|comment|(^|_)iv$)'
     and clave <> 'has_comment';
  assert malas is null, 'I-P3/I-P14: una respuesta de agente lleva ' || array_to_string(malas, ', ');
  assert not exists (select 1 from public.t38_respuestas where res::text ~* 'c1c1c1|d2d2d2'), 'I-P3: una respuesta lleva bytes cifrados';

  select count(*), array_agg(distinct op order by op) into n, ops from public.t38_respuestas where (res->>'status')::int < 300;
  -- Que no pase en vacío: lo que cuenta es que estén todas las operaciones que devuelven datos.
  assert n >= 10 and ops @> array['inquiries.create', 'inquiries.list', 'me', 'offers.list', 'orders.get', 'orders.list', 'search'],
    'el volcado mira pocas respuestas: ' || n || ' ' || coalesce(ops::text, '');
  assert exists (select 1 from public.t38_respuestas r, jsonb_array_elements(r.res->'body'->'items') i
                  where r.op = 'inquiries.list' and (i->>'has_comment')::boolean),
    'I-P14: el agente no sabe que una consulta lleva comentario (debe decir que existe, sin darlo)';
  raise notice 'OK · I-P3/I-P14: ninguna respuesta de agente lleva precio, divisa, transporte, cifrado ni texto libre; del comentario solo dicen que existe';
  raise notice '   (% respuestas volcadas)', n;
end
$$;

drop function public.t38_avisos(int);
drop function public.t38_conecta(int, text, text, text);
drop table public.t38_respuestas, public.t38_secretos, public.t38_estado;
revoke usage on schema public from ringworld_api;

do $$ begin raise notice '38 · MCP REMOTO VERDE'; end $$;
