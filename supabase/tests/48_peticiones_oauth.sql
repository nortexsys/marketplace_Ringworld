-- =============================================================================
-- 48 · Las peticiones de autorización caducan de verdad y no se acumulan (0127)
-- =============================================================================
\set ON_ERROR_STOP on
begin;

insert into public.oauth_clients (id, name, redirect_uris) values
  ('48000000-0000-4000-8000-000000000001', 'T48 uno', array['https://claude.ai/api/mcp/auth_callback']),
  ('48000000-0000-4000-8000-000000000002', 'T48 dos', array['https://claude.ai/api/mcp/auth_callback']);

create function public.t48(p_n int) returns jsonb language sql as $$
  select api.oauth_authorize(jsonb_build_object('client_id', format('48000000-0000-4000-8000-00000000000%s', p_n),
    'redirect_uri', 'https://claude.ai/api/mcp/auth_callback', 'response_type', 'code', 'code_challenge_method', 'S256',
    'code_challenge', repeat('a', 43)));
$$;

do $$
declare r jsonb;
begin
  for i in 1..50 loop
    r := public.t48(1);
    assert (r ->> 'status')::int = 200, '0127: hasta cincuenta sin decidir: ' || r;
  end loop;
  r := public.t48(1);
  assert (r ->> 'status')::int = 429, '0127: la siguiente espera: ' || r;
  assert (public.t48(2) ->> 'status')::int = 200, '0127: y no frena a otro cliente';

  update public.oauth_requests set expires_at = now() - interval '2 hours'
   where client_id = '48000000-0000-4000-8000-000000000001';
  assert (public.t48(1) ->> 'status')::int = 200, '0127: caducadas, se puede otra vez';
  assert (select count(*) from public.oauth_requests where client_id = '48000000-0000-4000-8000-000000000001') = 1,
    '0127: y las caducadas ya no están';
  raise notice 'OK · 0127: peticiones de autorización acotadas';
end
$$;
rollback;
