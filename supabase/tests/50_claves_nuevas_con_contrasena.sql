-- =============================================================================
-- 50 · Generar claves nuevas pide la contraseña y deja un aviso (0129)
-- =============================================================================
\set ON_ERROR_STOP on
begin;

insert into public.organizations (id, name, country, continent, status)
values ('49000000-0000-4000-8000-000000000101', 'T49', 'ES', 'EU', 'APPROVED');
insert into auth.users (id, email) values
  ('49000000-0000-4000-8000-000000000001', '1@t49.test'), ('49000000-0000-4000-8000-000000000002', '2@t49.test');
insert into public.members (id, org_id, email, state) values
  ('49000000-0000-4000-8000-000000000001', '49000000-0000-4000-8000-000000000101', '1@t49.test', 'PENDING_REVIEW'),
  ('49000000-0000-4000-8000-000000000002', '49000000-0000-4000-8000-000000000101', '2@t49.test', 'PENDING_REVIEW');
update public.members set state = 'ACTIVE', public_key = decode(repeat('a7', 32), 'hex')
 where org_id = '49000000-0000-4000-8000-000000000101';

create function public.t49_entrar(p_uid uuid, p_segundos int) returns void language sql as $$
  select set_config('request.jwt.claim.sub', p_uid::text, true),
         set_config('request.jwt.claims', json_build_object('sub', p_uid, 'role', 'authenticated',
           'amr', json_build_array(json_build_object('method', 'password',
             'timestamp', extract(epoch from now())::bigint - p_segundos)))::text, true);
$$;

do $$
declare
  yo uuid := '49000000-0000-4000-8000-000000000001';
  h  text;
begin
  perform public.t49_entrar(yo, 3600);
  begin
    perform public.discard_key_backup();
    raise exception 'DEBIA FALLAR';
  exception when insufficient_privilege then
    get stacked diagnostics h = pg_exception_hint;
    assert h = 'password_required', '0129: dice que falta la contraseña, dijo: ' || h;
  end;
  assert (select state = 'ACTIVE' and public_key is not null from public.members where id = yo),
    '0129: sin contraseña reciente no cambia nada';
  assert not exists (select 1 from public.member_key_resets where member_id = yo), '0129: ni se anota';

  perform public.t49_entrar(yo, 30);
  perform public.discard_key_backup();
  assert (select state = 'REGISTERED' and public_key is null from public.members where id = yo),
    '0129: con contraseña reciente, sí';
  assert (select count(*) from public.member_key_resets where member_id = yo) = 1, '0129: y queda anotado';
end
$$;

-- Cada uno ve lo suyo, y nadie lo escribe ni lo borra.
select set_config('request.jwt.claim.sub', '49000000-0000-4000-8000-000000000001', true);
set local role authenticated;
do $$ begin assert (select count(*) from public.member_key_resets) = 1, '0129: la persona ve su aviso'; end $$;
reset role;
select public.t49_entrar('49000000-0000-4000-8000-000000000002', 30);
set local role authenticated;
do $$ begin assert (select count(*) from public.member_key_resets) = 0, '0129: otra persona no lo ve'; end $$;
reset role;
do $$
begin
  assert not has_table_privilege('authenticated', 'public.member_key_resets', 'insert, update, delete')
     and not has_table_privilege('anon', 'public.member_key_resets', 'select'), '0129: solo se lee';
  raise notice 'OK · 0129: claves nuevas con contraseña y con aviso';
end
$$;
rollback;
