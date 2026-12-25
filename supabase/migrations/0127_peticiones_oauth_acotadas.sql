-- =============================================================================
-- 0127 · Las peticiones de autorización del MCP remoto no se acumulan
-- =============================================================================
-- Sobre `api.oauth_authorize` (0116). Cada petición nueva borra hasta 100 caducadas hace más de una hora, y un cliente
-- tiene como mucho 50 sin decidir a la vez (duran diez minutos).
-- =============================================================================

create or replace function api.oauth_authorize(p_params jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  c       public.oauth_clients%rowtype;
  v_uri   text := p_params->>'redirect_uri';
  v_scope text[];
  nuevo   public.oauth_requests%rowtype;
begin
  p_params := coalesce(p_params, '{}'::jsonb);
  select * into c from public.oauth_clients where id = app.try_uuid(p_params->>'client_id');
  if not found then
    return app.oauth_error(400, 'invalid_client', 'Cliente desconocido.') || '{"redirect": false}';
  end if;
  if v_uri is null or not app.oauth_redirect_matches(c.redirect_uris, v_uri) then
    return app.oauth_error(400, 'invalid_request', 'redirect_uri no es una de las que registró este cliente.') || '{"redirect": false}';
  end if;

  if p_params->>'response_type' is distinct from 'code' then
    return app.oauth_error(400, 'unsupported_response_type', 'Solo response_type=code.') || '{"redirect": true}';
  end if;
  if p_params->>'code_challenge_method' is distinct from 'S256'
     or coalesce(p_params->>'code_challenge', '') !~ '^[A-Za-z0-9_-]{43}$' then
    return app.oauth_error(400, 'invalid_request', 'PKCE es obligatorio, con code_challenge_method=S256.') || '{"redirect": true}';
  end if;
  v_scope := array(select distinct s from regexp_split_to_table(btrim(coalesce(p_params->>'scope', '')), '\s+') s
                    where s <> '' order by 1);
  if exists (select 1 from unnest(v_scope) s where s not in ('mcp:read', 'offline_access')) then
    return app.oauth_error(400, 'invalid_scope', 'Los alcances son mcp:read y offline_access.') || '{"redirect": true}';
  end if;
  v_scope := array(select distinct s from unnest(v_scope || array['mcp:read']) s order by 1);
  if char_length(p_params->>'state') > 500 or char_length(p_params->>'resource') > 500 then
    return app.oauth_error(400, 'invalid_request', 'state y resource van hasta 500 caracteres.') || '{"redirect": true}';
  end if;

  -- 0127: las caducadas se van limpiando aquí mismo, y un cliente no acumula peticiones sin decidir.
  delete from public.oauth_requests r
   where r.id in (select x.id from public.oauth_requests x where x.expires_at < now() - interval '1 hour'
                   order by x.expires_at limit 100 for update skip locked);
  if (select count(*) from public.oauth_requests r
       where r.client_id = c.id and r.decided_at is null and r.expires_at > now()) >= 50 then
    return app.oauth_error(429, 'temporarily_unavailable', 'Demasiadas peticiones sin terminar. Inténtalo en unos minutos.')
           || '{"redirect": false}';
  end if;

  insert into public.oauth_requests (client_id, redirect_uri, code_challenge, scope, resource, client_state)
  values (c.id, v_uri, p_params->>'code_challenge', v_scope, nullif(p_params->>'resource', ''), nullif(p_params->>'state', ''))
  returning * into nuevo;
  return jsonb_build_object('status', 200, 'body', jsonb_build_object('request_id', nuevo.id, 'expires_at', nuevo.expires_at));
end;
$$;

create index if not exists oauth_requests_client_idx on public.oauth_requests (client_id, expires_at);
