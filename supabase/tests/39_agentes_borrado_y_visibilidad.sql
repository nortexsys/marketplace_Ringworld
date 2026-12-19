-- =============================================================================
-- 39 · Agentes de IA: borrar a su persona y lo que ella ve de ellos (0117)
-- =============================================================================
-- change `add-remote-mcp`, capability `remote-mcp`: agent-scope#4 y agent-scope#5. ADR-006 D-1, D-6, D-9, D-12.
--
--   (a) Borrar de Auth a una persona cuyo agente escribió una consulta: se borra; el hilo y la consulta siguen, firmados
--       por el agente, que queda revocado, sin persona y sin concesión de OAuth; su auditoría sigue entera.
--   (b) Con el ámbito por persona encendido, cada persona ve la consulta de SU agente y su hilo, en la web y por la API
--       de su agente; nadie más ve nada que no viera; el ADMIN, todo. La política calcula «mis agentes» una vez.
--
-- Va después de 38 y no usa su siembra. Cada bloque es su transacción. Personas como en 38: `authenticated` con su
-- `sub`, su sesión y, si se pide, su contraseña reciente; el servidor y la API, con la conexión de `ringworld_api`.
--
--   1 = Alpha (ámbito por usuario ENCENDIDO): 11 ADMIN · 12, 13 EDITOR con agente · 14 EDITOR sin agente
--       · 15 EDITOR con agente, se borra de Auth · 16 EDITOR con agente, de baja y después borrada
--   2 = Beta: 21 ADMIN, con dos líneas · 3 = Gamma: 31 ADMIN, con tres líneas · 4 = Delta: 41 ADMIN, ajena a todo
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

grant usage on schema public to ringworld_api;

create function public.t39(p_n int) returns uuid language sql immutable strict as $$
  select format('39000000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
$$;

create table public.t39_estado (k text primary key, v text not null);

create function public.t39_pon(p_k text, p_v text) returns void language sql as $$
  insert into public.t39_estado (k, v) values (p_k, p_v) on conflict (k) do update set v = excluded.v;
$$;
create function public.t39_de(p_k text) returns text language sql stable as $$
  select v from public.t39_estado where k = p_k;
$$;
create function public.t39_id(p_k text) returns uuid language sql stable as $$
  select v::uuid from public.t39_estado where k = p_k;
$$;

create function public.t39_srv(p_fn text, p_args jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  execute 'set session authorization ringworld_api';
  execute format('select api.%I($1)', p_fn) into r using p_args;
  execute 'reset session authorization';
  return r;
end
$$;

create function public.t39_api(p_testigo text, p_op text, p_clave text, p_args jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  execute 'set session authorization ringworld_api';
  r := api.call(p_testigo, p_op, p_clave, p_args);
  execute 'reset session authorization';
  return r;
end
$$;

create function public.t39_como(p_miembro int, p_password_hace int default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', public.t39(p_miembro)::text, true);
  perform set_config('request.jwt.claims', json_build_object(
    'session_id', 's39-' || p_miembro,
    'amr', case when p_password_hace is null then '[]'::json
                else json_build_array(json_build_object('method', 'password',
                                                        'timestamp', floor(extract(epoch from now())) - p_password_hace)) end)::text,
    true);
  execute 'set local role authenticated';
end
$$;

create function public.t39_es(p_que text, p_res jsonb, p_status int, p_code text default null) returns jsonb language plpgsql as $$
begin
  if (p_res->>'status')::int is distinct from p_status
     or (p_code is not null and coalesce(p_res->'body'->'error'->>'code', p_res->'body'->>'error', '') <> p_code) then
    raise exception '% · esperaba % %, dio %', p_que, p_status, coalesce(p_code, ''), p_res;
  end if;
  raise notice 'OK · %', p_que;
  return p_res;
end
$$;

create function public.t39_falla(p_sql text, p_que text, p_texto text) returns void language plpgsql as $$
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

-- El flujo entero, como en 38: registro, /authorize, pantalla, aprobación con contraseña reciente y canje.
create function public.t39_conecta(p_miembro int, p_nombre text) returns jsonb language plpgsql as $$
declare
  uri  text := 'https://claude.ai/api/mcp/auth_callback';
  ver  text := 'verificador-' || p_nombre || '-' || repeat('y', 40);
  cli  jsonb; req jsonb; pant jsonb; apr jsonb; tok jsonb;
begin
  cli := public.t39_srv('oauth_register', jsonb_build_object('client_name', p_nombre, 'redirect_uris', jsonb_build_array(uri)));
  req := public.t39_srv('oauth_authorize', jsonb_build_object(
    'client_id', cli->'body'->>'client_id', 'redirect_uri', uri, 'response_type', 'code',
    'code_challenge', app.oauth_s256(ver), 'code_challenge_method', 'S256', 'scope', 'mcp:read offline_access',
    'state', 'estado-' || p_nombre, 'resource', 'https://mcp.ringworld.test/mcp'));
  perform public.t39_como(p_miembro, 30);
  pant := public.oauth_consent_open((req->'body'->>'request_id')::uuid);
  apr := public.oauth_consent_approve((req->'body'->>'request_id')::uuid, pant->>'state');
  execute 'reset role';
  tok := public.t39_srv('oauth_token', jsonb_build_object(
    'grant_type', 'authorization_code', 'code', apr->>'code', 'code_verifier', ver, 'redirect_uri', uri,
    'client_id', cli->'body'->>'client_id', 'resource', 'https://mcp.ringworld.test/mcp'));
  if (tok->>'status')::int <> 200 then
    raise exception 'no se pudo conectar %: %', p_nombre, tok;
  end if;
  return jsonb_build_object(
    'client_id', cli->'body'->>'client_id',
    'principal', (select principal_id from public.oauth_requests where id = (req->'body'->>'request_id')::uuid),
    'access', tok->'body'->>'access_token', 'refresh', tok->'body'->>'refresh_token');
end
$$;

-- Lo que ve una persona en la web, de lo que siembra este banco: elementos y hilos, ordenados.
create function public.t39_web(p_miembro int) returns jsonb language plpgsql as $$
declare items uuid[]; hilos uuid[];
begin
  perform public.t39_como(p_miembro);
  select coalesce(array_agg(id order by id), '{}') into items
    from public.thread_items where thread_id = any (array[public.t39_id('hilo_ab'), public.t39_id('hilo_ac')]);
  select coalesce(array_agg(id order by id), '{}') into hilos
    from public.threads where id = any (array[public.t39_id('hilo_ab'), public.t39_id('hilo_ac')]);
  execute 'reset role';
  return jsonb_build_object('items', to_jsonb(items), 'hilos', to_jsonb(hilos));
end
$$;

-- Lo esperado, con los nombres del banco, en el mismo orden que `t39_web`.
create function public.t39_ids(p_claves text[]) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x), '[]'::jsonb)
    from (select public.t39_id(k) x from unnest(p_claves) k) s;
$$;

-- Lo que lista por la API el agente de una persona, de los elementos de este banco.
create function public.t39_por_api(p_testigo text) returns jsonb language sql as $$
  select coalesce(jsonb_agg(to_jsonb(x) order by x), '[]'::jsonb)
    from (select (i->>'id')::uuid x
            from jsonb_array_elements(public.t39_api(p_testigo, 'inquiries.list', null, null)->'body'->'items') i) s
   where (select thread_id from public.thread_items where id = s.x)
         = any (array[public.t39_id('hilo_ab'), public.t39_id('hilo_ac')]);
$$;

grant execute on function public.t39(int), public.t39_id(text), public.t39_falla(text, text, text) to authenticated;
grant select on public.t39_estado to authenticated;

-- ── Siembra ──────────────────────────────────────────────────────────────────
do $$
declare i int;
begin
  insert into public.organizations (id, name, country, continent, status, market_access) values
    (public.t39(1), 'Treintaynueve Alpha', 'ES', 'EU', 'APPROVED', true),
    (public.t39(2), 'Treintaynueve Beta', 'ES', 'EU', 'APPROVED', true),
    (public.t39(3), 'Treintaynueve Gamma', 'FR', 'EU', 'APPROVED', true),
    (public.t39(4), 'Treintaynueve Delta', 'PT', 'EU', 'APPROVED', true);
  update public.organizations set visibility_scope_enabled = true where id = public.t39(1);

  foreach i in array array[11, 12, 13, 14, 15, 16, 21, 31, 41] loop
    insert into auth.users (id, email) values (public.t39(i), format('m%s@t39.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (public.t39(i), public.t39(i / 10), format('m%s@t39.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex') where id::text like '39000000-%';
  assert (select role || '/' || visibility_scope from public.members where id = public.t39(11)) = 'ADMIN/ORG_METADATA', '11 es ADMIN';
  assert (select array_agg(distinct role || '/' || visibility_scope) from public.members
           where id in (public.t39(12), public.t39(13), public.t39(14), public.t39(15), public.t39(16))) = array['EDITOR/OWN'],
    '12 a 16 son EDITOR restringidos';

  insert into public.inventory_lines (id, org_id, part_number, brand, quantity, lead_time_days, location_country, product_family, status, partners_only) values
    (public.t39(101), public.t39(2), '39205-2RS', 'SKF', 100, 5, 'ES', 'Bolas', 'PUBLISHED', false),
    (public.t39(102), public.t39(2), '39206-2RS', 'SKF', 100, 5, 'ES', 'Bolas', 'PUBLISHED', false),
    (public.t39(103), public.t39(3), '39207-ZZ', 'FAG', 100, 9, 'FR', 'Bolas', 'PUBLISHED', false),
    (public.t39(104), public.t39(3), '39208-ZZ', 'FAG', 100, 9, 'FR', 'Bolas', 'PUBLISHED', false),
    (public.t39(105), public.t39(3), '39209-ZZ', 'NSK', 100, 9, 'FR', 'Bolas', 'PUBLISHED', false);
end
$$;

-- ── Los agentes, y lo que escriben ───────────────────────────────────────────
do $$
declare a jsonb; p int;
begin
  foreach p in array array[11, 12, 13, 15, 16] loop
    a := public.t39_conecta(p, 'Claude-de-' || p);
    perform public.t39_pon('a' || p, a->>'access');
    perform public.t39_pon('r' || p, a->>'refresh');
    perform public.t39_pon('c' || p, a->>'client_id');
    perform public.t39_pon('p' || p, a->>'principal');
  end loop;
end
$$;

do $$
declare r jsonb; x record;
begin
  for x in select * from (values ('i12', 'a12', 101), ('i13a', 'a13', 102), ('i13b', 'a13', 103),
                                 ('i15', 'a15', 104), ('i16', 'a16', 105)) v(item, agente, linea) loop
    r := public.t39_es('el agente consulta: ' || x.item, public.t39_api(public.t39_de(x.agente), 'inquiries.create', 'k39-' || x.item,
      jsonb_build_object('line_id', public.t39(x.linea), 'quantity', 3)), 201);
    perform public.t39_pon(x.item, r->'body'->>'id');
  end loop;
  perform public.t39_pon('hilo_ab', (select thread_id::text from public.thread_items where id = public.t39_id('i12')));
  perform public.t39_pon('hilo_ac', (select thread_id::text from public.thread_items where id = public.t39_id('i13b')));
  assert (select count(distinct thread_id) from public.thread_items where id in (public.t39_id('i12'), public.t39_id('i13a'))) = 1
     and (select count(distinct thread_id) from public.thread_items
           where id in (public.t39_id('i13b'), public.t39_id('i15'), public.t39_id('i16'))) = 1
     and public.t39_id('hilo_ab') <> public.t39_id('hilo_ac'),
    'la siembra no dejó dos hilos: Alpha-Beta (12 y 13) y Alpha-Gamma (13, 15 y 16)';
  assert (select count(*) from (values ('i12', 'p12'), ('i13a', 'p13'), ('i13b', 'p13'), ('i15', 'p15'), ('i16', 'p16')) v(k, p)
            join public.thread_items ti on ti.id = public.t39_id(v.k)
           where ti.sender_principal_id = public.t39_id(v.p) and ti.sender_member_id is null) = 5,
    'cada consulta no está firmada por su agente';
  assert not exists (select 1 from public.thread_item_keys
                      where item_id in (select public.t39_id(k) from unnest(array['i12','i13a','i13b','i15','i16']) k)),
    'una consulta de agente no lleva claves: no hay contenido';
end
$$;

-- ── agent-scope#4 · lo que hizo su agente lo ve su persona; nadie más ve nada nuevo ───────────────────────────────
do $$
declare
  caso record; w jsonb;
begin
  for caso in select * from (values
      (11, array['i12','i13a','i13b','i15','i16'], array['hilo_ab','hilo_ac'], 'el ADMIN ve todo, como antes'),
      (12, array['i12'],                           array['hilo_ab'],           'la persona ve la consulta de su agente y su hilo, y no la de otro agente en el mismo hilo'),
      (13, array['i13a','i13b'],                   array['hilo_ab','hilo_ac'], 'otra persona ve las de su agente, no las del agente de 12'),
      (14, array[]::text[],                        array[]::text[],            'un compañero sin agente no ve nada nuevo'),
      (15, array['i15'],                           array['hilo_ac'],           'la de 15, solo la suya'),
      (16, array['i16'],                           array['hilo_ac'],           'la de 16, solo la suya'),
      (21, array['i12','i13a'],                    array['hilo_ab'],           'Beta (sin ámbito) ve su hilo con Alpha, como antes'),
      (31, array['i13b','i15','i16'],              array['hilo_ac'],           'Gamma (sin ámbito) ve su hilo con Alpha, como antes'),
      (41, array[]::text[],                        array[]::text[],            'un tercero no ve nada')) v(miembro, items, hilos, que) loop
    w := public.t39_web(caso.miembro);
    if w->'items' is distinct from public.t39_ids(caso.items) or w->'hilos' is distinct from public.t39_ids(caso.hilos) then
      raise exception 'agent-scope#4: % (%) · esperaba % y %, ve %', caso.que, caso.miembro,
        public.t39_ids(caso.items), public.t39_ids(caso.hilos), w;
    end if;
    raise notice 'OK · agent-scope#4: % (%)', caso.que, caso.miembro;
  end loop;
end
$$;

-- La API de su agente (I-P11): exactamente lo mismo que la web, para el ADMIN y para cada persona.
do $$
declare p int; w jsonb; api jsonb;
begin
  foreach p in array array[11, 12, 13, 15, 16] loop
    w := public.t39_web(p);
    api := public.t39_por_api(public.t39_de('a' || p));
    if w->'items' is distinct from api then
      raise exception 'agent-scope#4 / I-P11: % ve en la web % y su agente %', p, w->'items', api;
    end if;
  end loop;
  api := public.t39_por_api(public.t39_de('a12'));
  assert api = public.t39_ids(array['i12']), 'el agente de 12 debía listar su consulta y ninguna otra: ' || api::text;
  raise notice 'OK · agent-scope#4: inquiries.list del agente devuelve lo que su persona ve en la web: la suya, no la de otro agente ni la de otra persona';
end
$$;

-- La política sigue siendo barata: «mis agentes» se calcula una vez por consulta (InitPlan), nunca por fila.
create function public.t39_plan_de(p_sql text) returns table (en_initplan int, por_fila int) language plpgsql as $$
declare j jsonb;
begin
  perform public.t39_como(12);
  execute 'explain (verbose, costs off, format json) ' || p_sql into j;
  execute 'reset role';
  return query
    with recursive n(nodo) as (
      select j->0->'Plan'
      union all
      select c.value from n, jsonb_array_elements(coalesce(n.nodo->'Plans', '[]'::jsonb)) c
    )
    select count(*) filter (where (nodo - 'Plans')::text like '%my_agent_ids%' and nodo->>'Parent Relationship' = 'InitPlan')::int,
           count(*) filter (where (nodo - 'Plans')::text like '%my_agent_ids%' and nodo->>'Parent Relationship' is distinct from 'InitPlan')::int
      from n;
end
$$;

do $$
declare r record; hilos text := format('array[%L, %L]::uuid[]', public.t39_id('hilo_ab'), public.t39_id('hilo_ac'));
begin
  select * into r from public.t39_plan_de('select id from public.thread_items where thread_id = any (' || hilos || ')');
  assert r.en_initplan >= 1 and r.por_fila = 0, format('thread_items: my_agent_ids en InitPlan %s, por fila %s', r.en_initplan, r.por_fila);
  select * into r from public.t39_plan_de('select id from public.threads where id = any (' || hilos || ')');
  assert r.en_initplan >= 1 and r.por_fila = 0, format('threads: my_agent_ids en InitPlan %s, por fila %s', r.en_initplan, r.por_fila);
  assert exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'thread_items_sender_principal_thread_idx')
     and exists (select 1 from pg_indexes where schemaname = 'public' and indexname = 'technical_principals_acts_for_idx'),
    'faltan los índices de 0117';
  raise notice 'OK · agent-scope#4: las políticas de hilos y elementos calculan «mis agentes» una vez por consulta, con índice';
end
$$;

-- Privilegios: `my_agent_ids` solo la ejecuta `authenticated` (la usan sus políticas); las demás, nadie.
do $$
declare malos text[];
begin
  select array_agg(r || ' ' || p.oid::regprocedure::text) into malos
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace,
         unnest(array['public', 'anon', 'authenticated', 'service_role', 'ringworld_api']) r
   where n.nspname = 'app'
     and p.proname in ('guard_principal', 'agent_person_gone', 'guard_agent_mandate', 'member_sees_item_for', 'my_agent_ids')
     and has_function_privilege(r, p.oid, 'execute')
     and not (p.proname = 'my_agent_ids' and r = 'authenticated');
  assert malos is null, 'las funciones de 0117 tienen otros privilegios: ' || array_to_string(malos, ', ');
  assert has_function_privilege('authenticated', 'app.my_agent_ids()', 'execute'), 'authenticated no ejecuta my_agent_ids';
  raise notice 'OK · privilegios de 0117: my_agent_ids para authenticated; las internas, para nadie';
end
$$;

-- ── La persona de un agente no cambia ────────────────────────────────────────
do $$
begin
  perform public.t39_falla(format('update public.technical_principals set acts_for_member_id = %L where id = %L',
                                  public.t39(13), public.t39_id('p12')),
    'pasar el agente de 12 a otra persona', 'misma persona');
  assert (select acts_for_member_id from public.technical_principals where id = public.t39_id('p12')) = public.t39(12),
    'el agente de 12 cambió de persona';
end
$$;

-- ── agent-scope#5 · borrar de Auth a la persona cuyo agente escribió ─────────
do $$
declare
  ag uuid := public.t39_id('p15');
  antes int := (select count(*) from public.integration_audit where principal_id = ag);
  t record;
begin
  assert antes >= 3, 'el agente de 15 debía tener ya su aprobación, su conexión y su consulta en la auditoría';
  assert exists (select 1 from public.oauth_tokens where principal_id = ag), 'el agente de 15 debía tener testigos';
  assert (select created_by_member_id from public.principal_mandates where principal_id = ag) = public.t39(15),
    'el mandato del agente de 15 lo creó 15';

  delete from auth.users where id = public.t39(15);

  assert not exists (select 1 from public.members where id = public.t39(15)), 'agent-scope#5: la persona sigue en members';
  assert exists (select 1 from public.threads where id = public.t39_id('hilo_ac')), 'agent-scope#5: el hilo desapareció';
  assert (select sender_principal_id from public.thread_items where id = public.t39_id('i15')) = ag,
    'agent-scope#5: la consulta desapareció o perdió a su firmante';

  select * into t from public.technical_principals where id = ag;
  assert t.kind = 'AGENTE' and t.state = 'REVOCADO' and t.revoked_at is not null and t.acts_for_member_id is null
         and t.name = 'Claude-de-15' and t.org_id = public.t39(1),
    'agent-scope#5: el agente no quedó como lápida revocada y sin persona: ' || to_jsonb(t)::text;
  assert not exists (select 1 from public.oauth_grants where principal_id = ag)
     and not exists (select 1 from public.oauth_tokens where principal_id = ag)
     and not exists (select 1 from public.oauth_requests where principal_id = ag or member_id = public.t39(15)),
    'agent-scope#5: quedan filas de OAuth del agente o de la persona borrada';
  assert (select version = 1 and actions = app.agent_actions() and created_by_member_id is null
            from public.principal_mandates where principal_id = ag),
    'agent-scope#5: el mandato del agente no quedó igual, sin quien lo creó';

  assert (select count(*) from public.integration_audit where principal_id = ag) = antes + 1
     and (select count(*) from public.integration_audit
           where principal_id = ag and action = 'agent.revoked' and code = 'person_deleted' and member_id is null) = 1,
    'agent-scope#5: la auditoría del agente no sigue entera con su caída por persona borrada';
  assert exists (select 1 from public.integration_audit
                  where principal_id = ag and action = 'inquiries.create' and object_id = public.t39_id('i15')),
    'agent-scope#5: la auditoría ya no dice que el agente escribió la consulta';
  assert not exists (select 1 from public.integration_audit where member_id = public.t39(15)),
    'agent-scope#5: la auditoría guarda a la persona borrada';
end
$$;

do $$
declare w jsonb;
begin
  perform public.t39_es('agent-scope#5: borrada la persona, el acceso de su agente da 401',
    public.t39_api(public.t39_de('a15'), 'me', null, null), 401, 'unauthorized');
  perform public.t39_es('agent-scope#5: y su refresco no vale', public.t39_srv('oauth_token', jsonb_build_object(
    'grant_type', 'refresh_token', 'refresh_token', public.t39_de('r15'), 'client_id', public.t39_de('c15'))), 400, 'invalid_grant');
  perform public.t39_falla(format('update public.technical_principals set state = %L where id = %L', 'ACTIVO', public.t39_id('p15')),
    'reactivar la lápida', 'no vuelve a activarse');

  w := public.t39_web(11);
  assert w->'items' = public.t39_ids(array['i12','i13a','i13b','i15','i16']), 'el ADMIN dejó de ver la consulta del agente de 15: ' || w::text;
  w := public.t39_web(31);
  assert w->'items' = public.t39_ids(array['i13b','i15','i16']), 'Gamma dejó de ver la consulta del agente de 15: ' || w::text;
  perform public.t39_como(11);
  assert (select name from public.integration_principal_names(array[public.t39_id('p15')])) = 'Claude-de-15',
    'el hilo ya no puede decir qué agente escribió la consulta';
  execute 'reset role';
  raise notice 'OK · agent-scope#5: borrar de Auth a la persona cuyo agente escribió funciona; hilo y consulta siguen, firmados por el agente';
  raise notice 'OK · agent-scope#5: el agente queda revocado y sin persona, sin concesión ni testigos, y su auditoría sigue entera con person_deleted';
end
$$;

-- De baja primero (remove_member) y borrada después: una sola caída en la auditoría, la de la baja.
do $$
declare ag uuid := public.t39_id('p16');
begin
  perform public.t39_como(11);
  perform public.remove_member(public.t39(16));
  execute 'reset role';
  assert (select state from public.technical_principals where id = ag) = 'REVOCADO', 'la baja no revocó al agente de 16';
end
$$;

-- El borrado, en su propia transacción y sin sesión de persona, como lo hace Auth.
do $$
declare ag uuid := public.t39_id('p16');
begin
  delete from auth.users where id = public.t39(16);
  assert (select acts_for_member_id is null and state = 'REVOCADO' from public.technical_principals where id = ag),
    'el agente de 16 no quedó como lápida';
  assert not exists (select 1 from public.oauth_grants where principal_id = ag), 'quedó la concesión del agente de 16';
  assert (select count(*) from public.integration_audit where principal_id = ag and action = 'agent.revoked') = 1
     and exists (select 1 from public.integration_audit where principal_id = ag and action = 'agent.revoked' and code = 'person_inactive'),
    'la caída del agente de 16 quedó dos veces, o no la de la baja';
  assert exists (select 1 from public.thread_items where id = public.t39_id('i16') and sender_principal_id = ag), 'la consulta de 16 desapareció';
  raise notice 'OK · agent-scope#5: de baja y después borrada, el agente cae una sola vez y la consulta sigue';
end
$$;

-- Lo que ven los demás no cambia con los borrados.
do $$
declare w jsonb;
begin
  w := public.t39_web(12);
  assert w->'items' = public.t39_ids(array['i12']) and w->'hilos' = public.t39_ids(array['hilo_ab']), '12 tras los borrados: ' || w::text;
  w := public.t39_web(13);
  assert w->'items' = public.t39_ids(array['i13a','i13b']), '13 tras los borrados: ' || w::text;
  w := public.t39_web(14);
  assert w->'items' = '[]'::jsonb and w->'hilos' = '[]'::jsonb, '14 tras los borrados: ' || w::text;
  raise notice 'OK · agent-scope#4: tras los borrados nadie ve de más ni de menos';
end
$$;

drop function public.t39_plan_de(text);
drop function public.t39_por_api(text);
drop function public.t39_web(int);
drop function public.t39_ids(text[]);
drop function public.t39_conecta(int, text);
drop function public.t39_id(text);
drop function public.t39_de(text);
drop function public.t39_pon(text, text);
drop table public.t39_estado;
revoke usage on schema public from ringworld_api;

do $$ begin raise notice '39 · AGENTES: BORRADO Y VISIBILIDAD VERDE'; end $$;
