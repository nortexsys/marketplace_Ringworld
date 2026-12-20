-- =============================================================================
-- 40 · Conectar una IA con la web abierta desde hace más de 10 minutos (0118, `oauth_consent_rebind`)
-- =============================================================================
-- change `add-remote-mcp` (tasks 5.2), capability `remote-mcp`, requirement `agent-consent`. Decisión del PO del
-- 20-dic-2026 (opción B). La pantalla abre la petición con su sesión; la contraseña se comprueba en una sesión aparte
-- (`withPassword` en la web), que llama a `oauth_consent_rebind` y después a `oauth_consent_approve` tal cual.
--
-- Personas como en 38: `authenticated` con su `sub`, su sesión (`session_id` = `<sesión>-<miembro>`) y, si se pide, la
-- contraseña escrita hace `p_password_hace` segundos (`amr`). El servidor, con la conexión de `ringworld_api`. Las
-- carreras con `oauth_consent_open` se miden con una segunda conexión de verdad (`dblink`), que se instala y se quita
-- aquí mismo en su propio esquema.
--
--   1 = Alpha: 11 ADMIN · 12 EDITOR (la que conecta su IA) · 13 EDITOR (compañero)
--   2 = Beta: 21 ADMIN
--
-- Va después de 39 y no usa su siembra. Cada bloque es su transacción.
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

grant usage on schema public to ringworld_api;

create function public.t40(p_n int) returns uuid language sql immutable strict as $$
  select format('40000000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
$$;

create table public.t40_estado (k text primary key, v text not null);

create function public.t40_pon(p_k text, p_v text) returns void language sql as $$
  insert into public.t40_estado (k, v) values (p_k, p_v) on conflict (k) do update set v = excluded.v;
$$;
create function public.t40_de(p_k text) returns text language sql stable as $$
  select v from public.t40_estado where k = p_k;
$$;

create function public.t40_srv(p_fn text, p_args jsonb) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  execute 'set session authorization ringworld_api';
  execute format('select api.%I($1)', p_fn) into r using p_args;
  execute 'reset session authorization';
  return r;
end
$$;

-- Una persona en la web. `p_sesion` nulo: un testigo sin `session_id`.
create function public.t40_como(p_miembro int, p_password_hace int default null, p_sesion text default 'pantalla') returns void
language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', public.t40(p_miembro)::text, true);
  perform set_config('request.jwt.claims', (
    jsonb_build_object('amr', case when p_password_hace is null then '[]'::jsonb
                                   else jsonb_build_array(jsonb_build_object(
                                          'method', 'password',
                                          'timestamp', floor(extract(epoch from now())) - p_password_hace)) end)
    || case when p_sesion is null then '{}'::jsonb else jsonb_build_object('session_id', p_sesion || '-' || p_miembro) end)::text,
    true);
  execute 'set local role authenticated';
end
$$;

-- Que falle, por lo que se espera y, si se dice, con la pista que lee la web (`password_required`).
create function public.t40_falla(p_sql text, p_que text, p_texto text, p_pista text default null) returns void language plpgsql as $$
declare pista text;
begin
  begin
    execute p_sql;
  exception when others then
    get stacked diagnostics pista = pg_exception_hint;
    if position(p_texto in sqlerrm) = 0 then
      raise exception 'Falló, pero por otra cosa: % (esperaba «%», dio «%»)', p_que, p_texto, sqlerrm;
    end if;
    if p_pista is not null and pista is distinct from p_pista then
      raise exception 'Falló sin la pista «%»: % (dio «%»)', p_pista, p_que, pista;
    end if;
    raise notice 'OK · rechazado: %', p_que;
    return;
  end;
  raise exception 'DEBIA FALLAR y paso: %', p_que;
end
$$;

-- Una petición de /authorize, como la deja el servidor: sin reclamar. Cliente propio por petición.
create function public.t40_peticion(p_nombre text) returns uuid language plpgsql as $$
declare cli jsonb; req jsonb;
begin
  cli := public.t40_srv('oauth_register', jsonb_build_object('client_name', 'IA ' || p_nombre,
           'redirect_uris', jsonb_build_array('https://claude.ai/api/mcp/auth_callback')));
  req := public.t40_srv('oauth_authorize', jsonb_build_object(
    'client_id', cli->'body'->>'client_id', 'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'response_type', 'code',
    'code_challenge', app.oauth_s256('verificador-' || p_nombre || '-' || repeat('v', 40)), 'code_challenge_method', 'S256',
    'scope', 'mcp:read offline_access', 'state', 'estado-' || p_nombre, 'resource', 'https://mcp.ringworld.test/mcp'));
  if (req->>'status')::int is distinct from 200 then
    raise exception 'authorize de %: %', p_nombre, req->>'status';
  end if;
  perform public.t40_pon('cliente_' || p_nombre, cli->'body'->>'client_id');
  return (req->'body'->>'request_id')::uuid;
end
$$;

-- Abre la pantalla como `p_miembro` desde `p_sesion`, sin contraseña reciente (la web lleva rato abierta), y da su state.
create function public.t40_abre(p_req uuid, p_miembro int, p_sesion text default 'pantalla') returns text language plpgsql as $$
declare pant jsonb;
begin
  perform public.t40_como(p_miembro, null, p_sesion);
  pant := public.oauth_consent_open(p_req);
  execute 'reset role';
  return pant->>'state';
end
$$;

-- La petición tal como está: quién la reclamó, desde qué sesión, con qué pantalla y si se decidió.
create function public.t40_fila(p_req uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('member', member_id, 'session', session_id, 'hash', encode(screen_state_hash, 'hex'),
                            'decided', decided_at, 'principal', principal_id, 'expires', expires_at)
    from public.oauth_requests where id = p_req;
$$;

create function public.t40_rebinds(p_req uuid default null) returns bigint language sql stable as $$
  select count(*) from public.integration_audit
   where action = 'agent.consent_rebound' and (p_req is null or object_id = p_req);
$$;

grant execute on function public.t40(int), public.t40_como(int, int, text), public.t40_falla(text, text, text, text)
  to anon, authenticated, service_role;

-- ── Siembra ──────────────────────────────────────────────────────────────────
do $$
declare i int;
begin
  insert into public.organizations (id, name, country, continent, status, market_access) values
    (public.t40(1), 'Cuarenta Alpha', 'ES', 'EU', 'APPROVED', true),
    (public.t40(2), 'Cuarenta Beta', 'ES', 'EU', 'APPROVED', true);
  foreach i in array array[11, 12, 13, 21] loop
    insert into auth.users (id, email) values (public.t40(i), format('m%s@t40.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (public.t40(i), public.t40(i / 10), format('m%s@t40.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('cd', 32), 'hex') where id::text like '40000000-%';
  assert (select count(*) from public.members where id::text like '40000000-%' and state = 'ACTIVE') = 4,
    'la siembra no dejó cuatro personas activas';
end
$$;

-- ── Privilegios: como las otras tres del consentimiento ──────────────────────
do $$
declare f oid := 'public.oauth_consent_rebind(uuid, text)'::regprocedure;
begin
  assert (select prosecdef from pg_proc where oid = f), 'rebind no es security definer';
  assert (select proconfig from pg_proc where oid = f) = array['search_path=public, pg_temp'], 'rebind sin search_path fijo';
  assert has_function_privilege('authenticated', f, 'execute'), 'authenticated no ejecuta rebind';
  assert not has_function_privilege('anon', f, 'execute'), 'anon ejecuta rebind';
  assert not has_function_privilege('service_role', f, 'execute'), 'service_role ejecuta rebind';
  assert not has_function_privilege('ringworld_api', f, 'execute'), 'ringworld_api ejecuta rebind';
  assert (select proacl is not null and not exists (select 1 from aclexplode(proacl) a where a.grantee = 0)
            from pg_proc where oid = f), 'PUBLIC ejecuta rebind';
  raise notice 'OK · rebind: security definer con search_path fijo; solo la ejecuta authenticated (ni PUBLIC, ni anon, ni service_role, ni ringworld_api)';
end
$$;

do $$
declare llamada text := format('select public.oauth_consent_rebind(%L, %L)', gen_random_uuid(), 'x');
begin
  execute 'set local role anon';
  perform public.t40_falla(llamada, 'anon no ejecuta rebind', 'permission denied for function oauth_consent_rebind');
  execute 'reset role';
  execute 'set local role service_role';
  perform public.t40_falla(llamada, 'service_role no ejecuta rebind', 'permission denied for function oauth_consent_rebind');
  execute 'reset role';
end
$$;

-- ── El camino de la web: rebind con la sesión recién autenticada y, después, aprobar con ella ──
do $$
declare req uuid := public.t40_peticion('feliz');
begin
  perform public.t40_pon('feliz', req::text);
  perform public.t40_pon('feliz_state', public.t40_abre(req, 12));
end
$$;

do $$
declare
  req     uuid := public.t40_de('feliz')::uuid;
  st      text := public.t40_de('feliz_state');
  aprueba text := format('select public.oauth_consent_approve(%L, %L)', req, st);
  antes   jsonb := public.t40_fila(req);
  r       jsonb;
begin
  assert antes->>'member' = public.t40(12)::text and antes->>'session' = 'pantalla-12' and antes->>'decided' is null,
    'la pantalla no reclamó la petición para 12 y su sesión: ' || antes::text;

  -- El hueco de la 0116, tal cual: la sesión de la pantalla no tiene la contraseña reciente y la recién autenticada no
  -- es la de la pantalla.
  perform public.t40_como(12, null, 'pantalla');
  perform public.t40_falla(aprueba, 'hueco de la 0116: la sesión de la pantalla, abierta hace más de 10 minutos',
    'Escribe tu contraseña', 'password_required');
  perform public.t40_como(12, 30, 'nueva');
  perform public.t40_falla(aprueba, 'hueco de la 0116: la sesión recién autenticada, sin rebind', 'no viene de la pantalla de tu sesión');

  r := public.oauth_consent_rebind(req, st);
  execute 'reset role';
  assert r = '{"ok": true}'::jsonb, 'rebind no devuelve {ok: true}: ' || r::text;
  assert public.t40_fila(req) = jsonb_set(antes, '{session}', '"nueva-12"'),
    'rebind cambió algo más que la sesión: ' || public.t40_fila(req)::text;
  assert (select count(*) from public.integration_audit a
           where a.action = 'agent.consent_rebound' and a.object_id = req and a.org_id = public.t40(1)
             and a.member_id = public.t40(12) and a.principal_id is null and a.mandate_version is null
             and a.status = 200 and a.code = 'ok') = 1
     and public.t40_rebinds(req) = 1,
    'rebind: la auditoría no tiene una sola fila agent.consent_rebound de 12 con la petición';
  raise notice 'OK · rebind: la persona que abrió la pantalla, con su state y la contraseña recién escrita, pasa la petición a su sesión nueva, solo cambia la sesión y queda en la auditoría';
end
$$;

do $$
declare
  req uuid := public.t40_de('feliz')::uuid;
  st  text := public.t40_de('feliz_state');
  r   jsonb;
begin
  perform public.t40_como(12, 30, 'nueva');
  r := public.oauth_consent_rebind(req, st);
  execute 'reset role';
  assert r = '{"ok": true}'::jsonb and public.t40_fila(req)->>'session' = 'nueva-12' and public.t40_rebinds(req) = 1,
    'repetir el rebind desde la misma sesión cambió algo o dejó otra fila de auditoría';
  raise notice 'OK · rebind: repetirlo desde la misma sesión no cambia nada ni deja otra fila de auditoría';
end
$$;

do $$
declare
  req   uuid := public.t40_de('feliz')::uuid;
  st    text := public.t40_de('feliz_state');
  antes jsonb := public.t40_fila(req);
begin
  -- Ni con la contraseña reciente: la sesión de la pantalla ya no es la de la petición.
  perform public.t40_como(12, 30, 'pantalla');
  perform public.t40_falla(format('select public.oauth_consent_approve(%L, %L)', req, st),
    'tras el rebind, la sesión de la pantalla no aprueba (ni con la contraseña reciente)', 'no viene de la pantalla de tu sesión');
  perform public.t40_falla(format('select public.oauth_consent_deny(%L, %L)', req, st),
    'tras el rebind, la sesión de la pantalla no niega', 'no viene de la pantalla de tu sesión');
  perform public.t40_falla(format('select public.oauth_consent_open(%L)', req),
    'tras el rebind, la sesión de la pantalla no vuelve a abrir la petición', 'otra persona u otra sesión');
  execute 'reset role';
  assert public.t40_fila(req) = antes, 'la sesión anterior cambió la petición: ' || public.t40_fila(req)::text;
  raise notice 'OK · rebind: la sesión anterior pierde la petición: ni aprueba, ni niega, ni la vuelve a abrir';
end
$$;

do $$
declare
  req uuid := public.t40_de('feliz')::uuid;
  st  text := public.t40_de('feliz_state');
  apr jsonb;
  tok jsonb;
begin
  perform public.t40_como(12, 30, 'nueva');
  apr := public.oauth_consent_approve(req, st);
  perform public.t40_falla(format('select public.oauth_consent_rebind(%L, %L)', req, st),
    'una petición ya aprobada no se vuelve a ligar', 'ya no vale');
  execute 'reset role';
  assert apr->>'redirect_uri' = 'https://claude.ai/api/mcp/auth_callback' and apr->>'state' = 'estado-feliz'
         and apr->>'code' ~ '^rwc_[0-9a-f]{64}$', 'la aprobación tras el rebind no devuelve a dónde volver';
  assert exists (select 1 from public.technical_principals tp join public.oauth_requests r on r.principal_id = tp.id
                  where r.id = req and tp.kind = 'AGENTE' and tp.org_id = public.t40(1) and tp.acts_for_member_id = public.t40(12)),
    'la aprobación tras el rebind no hizo nacer el agente de 12';
  tok := public.t40_srv('oauth_token', jsonb_build_object(
    'grant_type', 'authorization_code', 'code', apr->>'code', 'code_verifier', 'verificador-feliz-' || repeat('v', 40),
    'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'client_id', public.t40_de('cliente_feliz'),
    'resource', 'https://mcp.ringworld.test/mcp'));
  assert (tok->>'status')::int = 200, 'el código de la aprobación tras el rebind no se canjea: ' || coalesce(tok->>'status', '');
  raise notice 'OK · rebind: después, la sesión nueva aprueba con oauth_consent_approve sin cambios y el código se canjea';
end
$$;

-- ── Lo que se rechaza, sin tocar la petición ─────────────────────────────────
do $$
declare req uuid := public.t40_peticion('rechazos'); otra uuid := public.t40_peticion('otra-pantalla');
begin
  perform public.t40_pon('rechazos', req::text);
  perform public.t40_pon('rechazos_state', public.t40_abre(req, 12));
  perform public.t40_pon('otra_state', public.t40_abre(otra, 12));
end
$$;

do $$
declare
  req   uuid := public.t40_de('rechazos')::uuid;
  st    text := public.t40_de('rechazos_state');
  ajeno text := public.t40_de('otra_state');
  liga  text := format('select public.oauth_consent_rebind(%L, %L)', public.t40_de('rechazos'), public.t40_de('rechazos_state'));
  antes jsonb := public.t40_fila(req);
  n     bigint := public.t40_rebinds();
begin
  perform public.t40_como(13, 30, 'nueva');
  perform public.t40_falla(liga, 'otra persona de la empresa, con el state de la pantalla y su contraseña recién escrita',
    'no viene de la pantalla de tu sesión');
  perform public.t40_como(21, 30, 'nueva');
  perform public.t40_falla(liga, 'una persona de otra empresa, con el state de la pantalla', 'no viene de la pantalla de tu sesión');
  perform public.t40_como(99, 30, 'nueva');
  perform public.t40_falla(liga, 'quien no es persona de ninguna empresa', 'lo hace una persona de la empresa');

  perform public.t40_como(12, 30, 'nueva');
  perform public.t40_falla(format('select public.oauth_consent_rebind(%L, %L)', req, 'un-state-inventado'),
    'la misma persona con un state inventado', 'no viene de la pantalla de tu sesión');
  perform public.t40_falla(format('select public.oauth_consent_rebind(%L, null)', req),
    'la misma persona sin state', 'no viene de la pantalla de tu sesión');
  perform public.t40_falla(format('select public.oauth_consent_rebind(%L, %L)', req, ajeno),
    'la misma persona con el state de otra pantalla suya', 'no viene de la pantalla de tu sesión');
  perform public.t40_falla(format('select public.oauth_consent_rebind(%L, %L)', gen_random_uuid(), st),
    'una petición que no existe', 'ya no vale');

  perform public.t40_como(12, null, 'nueva');
  perform public.t40_falla(liga, 'sin contraseña en la sesión que llama', 'Escribe tu contraseña', 'password_required');
  perform public.t40_como(12, 601, 'nueva');
  perform public.t40_falla(liga, 'con la contraseña de hace más de 10 minutos', 'Escribe tu contraseña', 'password_required');
  perform public.t40_como(12, 30, null);
  perform public.t40_falla(liga, 'un testigo sin sesión', 'No se reconoce tu sesión');
  execute 'reset role';

  assert public.t40_fila(req) = antes, 'un rechazo cambió la petición: ' || public.t40_fila(req)::text;
  assert public.t40_rebinds() = n, 'un rechazo dejó auditoría';
  raise notice 'OK · rebind: otra persona (de la empresa o de fuera), un state que no es el de esa pantalla, sin contraseña reciente, sin sesión o sin ser persona: rechazado y la petición no cambia';
end
$$;

do $$
declare
  caducada uuid := public.t40_peticion('caducada');
  negada   uuid := public.t40_peticion('negada');
  libre    uuid := public.t40_peticion('libre');
  st_c     text := public.t40_abre(caducada, 12);
  st_n     text := public.t40_abre(negada, 12);
  antes_c  jsonb;
begin
  update public.oauth_requests set expires_at = now() - interval '1 second' where id = caducada;
  antes_c := public.t40_fila(caducada);
  perform public.t40_como(12, null, 'pantalla');
  perform public.oauth_consent_deny(negada, st_n);
  execute 'reset role';

  perform public.t40_como(12, 30, 'nueva');
  perform public.t40_falla(format('select public.oauth_consent_rebind(%L, %L)', caducada, st_c), 'una petición caducada', 'ya no vale');
  perform public.t40_falla(format('select public.oauth_consent_rebind(%L, %L)', negada, st_n), 'una petición ya negada', 'ya no vale');
  perform public.t40_falla(format('select public.oauth_consent_rebind(%L, %L)', libre, ''),
    'una petición que nadie ha abierto, con el state vacío', 'no viene de la pantalla de tu sesión');
  perform public.t40_falla(format('select public.oauth_consent_rebind(%L, %L)', libre, st_c),
    'una petición que nadie ha abierto, con el state de otra pantalla', 'no viene de la pantalla de tu sesión');
  execute 'reset role';

  assert public.t40_fila(caducada) = antes_c, 'rebind tocó la petición caducada';
  assert public.t40_fila(negada)->>'session' = 'pantalla-12' and public.t40_fila(negada)->>'decided' is not null,
    'rebind tocó la petición negada';
  assert public.t40_fila(libre)->>'member' is null and public.t40_fila(libre)->>'session' is null
         and public.t40_fila(libre)->>'hash' is null, 'rebind reclamó una petición libre: ' || public.t40_fila(libre)::text;
  assert (select count(*) from public.integration_audit
           where action = 'agent.consent_rebound' and object_id in (caducada, negada, libre)) = 0,
    'un rebind rechazado dejó auditoría';
  raise notice 'OK · rebind: una petición caducada, ya decidida o que nadie ha abierto se rechaza y no cambia (reclamar es de oauth_consent_open)';
end
$$;

-- ── Otra pestaña y reasignar ─────────────────────────────────────────────────
do $$
declare
  req  uuid := public.t40_de('rechazos')::uuid;
  st   text := public.t40_de('rechazos_state');
  st2  text;
  apr  jsonb;
begin
  -- Otra pestaña con la misma sesión vuelve a abrir la pantalla: la base da otro state y el de la primera ya no vale.
  st2 := public.t40_abre(req, 12, 'pantalla');
  assert st2 is distinct from st, 'volver a abrir no cambió el state';
  perform public.t40_como(12, 30, 'nueva');
  perform public.t40_falla(format('select public.oauth_consent_rebind(%L, %L)', req, st),
    'con el state de la pestaña que se abrió antes', 'no viene de la pantalla de tu sesión');
  perform public.oauth_consent_rebind(req, st2);
  execute 'reset role';
  assert public.t40_fila(req)->>'session' = 'nueva-12' and public.t40_rebinds(req) = 1, 'el rebind con el state vigente no ligó';

  -- Ya ligada, la pestaña de la sesión de la pantalla no la vuelve a abrir (no le cambia el state a la que va a aprobar).
  perform public.t40_como(12, null, 'pantalla');
  perform public.t40_falla(format('select public.oauth_consent_open(%L)', req),
    'ligada a la sesión nueva, otra pestaña de la sesión de la pantalla no la abre', 'otra persona u otra sesión');

  -- Reasignar desde una tercera sesión, con todo lo anterior: la segunda la pierde.
  perform public.t40_como(12, 30, 'tercera');
  perform public.oauth_consent_rebind(req, st2);
  execute 'reset role';
  assert public.t40_fila(req)->>'session' = 'tercera-12' and public.t40_rebinds(req) = 2, 'reasignar no movió la sesión o no quedó auditado';
  perform public.t40_como(12, 30, 'nueva');
  perform public.t40_falla(format('select public.oauth_consent_approve(%L, %L)', req, st2),
    'reasignada, la sesión del primer rebind ya no aprueba', 'no viene de la pantalla de tu sesión');
  perform public.t40_como(12, 30, 'tercera');
  apr := public.oauth_consent_approve(req, st2);
  execute 'reset role';
  assert apr->>'code' ~ '^rwc_[0-9a-f]{64}$', 'la sesión reasignada no aprueba';
  raise notice 'OK · rebind: otra pestaña que vuelve a abrir deja sin valor el state anterior; una petición ya ligada se reasigna solo con todo lo anterior y la sesión anterior la pierde';
end
$$;

-- ── Carreras: el rebind bloquea la fila como las otras tres (`for update`) ───
-- Una segunda conexión de verdad deja un rebind a medias (transacción abierta). Se usa el rebind que no cambia nada
-- (la petición ya es de esa sesión): ahí el único bloqueo es el `for update`, así que esto mide justo eso.
create schema t40_x;
create extension dblink with schema t40_x;

do $$
declare req uuid := public.t40_peticion('carrera'); st text;
begin
  st := public.t40_abre(req, 12);
  perform public.t40_como(12, 30, 'nueva');
  perform public.oauth_consent_rebind(req, st);
  execute 'reset role';
  perform public.t40_pon('carrera', req::text);
  perform public.t40_pon('carrera_state', st);
end
$$;

do $$
declare
  req uuid := public.t40_de('carrera')::uuid;
  st  text := public.t40_de('carrera_state');
begin
  perform t40_x.dblink_connect('t40', format('dbname=%s user=postgres', current_database()));
  perform t40_x.dblink_exec('t40', 'begin');
  perform t40_x.dblink_exec('t40', format(
    'do $r$ begin perform public.t40_como(12, 30, %L); perform public.oauth_consent_rebind(%L, %L); end $r$', 'nueva', req, st));

  perform set_config('lock_timeout', '500ms', true);
  perform public.t40_como(12, null, 'pantalla');
  perform public.t40_falla(format('select public.oauth_consent_open(%L)', req),
    'con un rebind en curso, abrir desde otra pestaña espera a que acabe', 'lock timeout');
  perform public.t40_como(12, 30, 'nueva');
  perform public.t40_falla(format('select public.oauth_consent_approve(%L, %L)', req, st),
    'con un rebind en curso, aprobar espera a que acabe', 'lock timeout');
  execute 'reset role';
  perform set_config('lock_timeout', '0', true);

  perform t40_x.dblink_exec('t40', 'commit');
  perform t40_x.dblink_disconnect('t40');
  assert public.t40_fila(req)->>'session' = 'nueva-12' and public.t40_fila(req)->>'decided' is null and public.t40_rebinds(req) = 1,
    'la carrera dejó la petición de otra forma';
  raise notice 'OK · rebind: bloquea la petición (for update) como open, approve y deny: con uno en curso, los demás esperan';
end
$$;

drop extension dblink;
drop schema t40_x;

drop function public.t40_rebinds(uuid);
drop function public.t40_fila(uuid);
drop function public.t40_abre(uuid, int, text);
drop function public.t40_peticion(text);
drop function public.t40_falla(text, text, text, text);
drop function public.t40_como(int, int, text);
drop function public.t40_srv(text, jsonb);
drop function public.t40_de(text);
drop function public.t40_pon(text, text);
drop table public.t40_estado;
revoke usage on schema public from ringworld_api;

do $$ begin raise notice '40 · REBIND DEL CONSENTIMIENTO VERDE'; end $$;
