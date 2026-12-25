-- =============================================================================
-- 44 · Límites de las solicitudes de acceso (0123)
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create function public.t44(p_origen text, p_email text, p_inv text default null) returns text language sql as $$
  select public.submit_access_request(repeat(p_origen, 64), p_email, 'Nombre Apellido', 'Empresa', 'ES', '600000000',
                                      'https://empresa.test', 'DISTRIBUIDOR', p_inv) ->> 'result';
$$;
grant execute on function public.t44(text, text, text) to service_role;

insert into public.organizations (id, name, country, continent, status)
values ('44000000-0000-4000-8000-000000000001', 'T44 A', 'ES', 'EU', 'APPROVED');
insert into auth.users (id, email) values ('44000000-0000-4000-8000-000000000011', 'a@t44.test');
insert into public.members (id, org_id, email, state)
values ('44000000-0000-4000-8000-000000000011', '44000000-0000-4000-8000-000000000001', 'a@t44.test', 'PENDING_REVIEW');
insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version)
values ('44000000-0000-4000-8000-000000000021', 'T44', 'ACTIVO', '44000000-0000-4000-8000-000000000001', now(), 0);
insert into public.circle_members (circle_id, org_id, status, via, joined_at)
values ('44000000-0000-4000-8000-000000000021', '44000000-0000-4000-8000-000000000001', 'ACTIVA', 'FUNDADORA', now());
insert into public.access_tokens (purpose, token_hash, circle_id, inviter_org_id, created_by, expires_at)
values ('CIRCLE_INVITE', encode(sha256(convert_to('invitacion-del-circulo-t44', 'UTF8')), 'hex'),
        '44000000-0000-4000-8000-000000000021', '44000000-0000-4000-8000-000000000001',
        '44000000-0000-4000-8000-000000000011', now() + interval '1 day');

do $$
declare
  i int;
  antes int;
begin
  set local role service_role;
  assert public.t44('a', 'Uno@T44.test') = 'ok', '0123: la primera entra';
  assert public.t44('b', 'uno@t44.test') = 'pending', '0123: una en revisión por email, sin mirar mayúsculas';
  for i in 2..5 loop
    assert public.t44('a', 'uno' || i || '@t44.test') = 'ok', '0123: hasta cinco por hora y origen';
  end loop;
  assert public.t44('a', 'uno6@t44.test') = 'limited', '0123: la sexta del mismo origen espera';
  assert public.t44('b', 'dos@t44.test') = 'ok', '0123: y no frena a los demás';

  reset role;
  select count(*) into antes from public.registration_requests;
  set local role service_role;
  assert public.t44('c', 'tres@t44.test', 'invitacion-que-no-existe') = 'invalid_invitation', '0123: invitación que no vale';
  reset role;
  assert (select count(*) from public.registration_requests) = antes, '0123: y no deja solicitud';
  assert exists (select 1 from public.access_request_attempts where source_hash = repeat('c', 64) and not created),
    '0123: pero el intento cuenta para su origen';

  -- El techo general.
  insert into public.access_request_attempts (source_hash, created) select null, true from generate_series(1, 100);
  set local role service_role;
  assert public.t44('d', 'cuatro@t44.test') = 'limited', '0123: techo general';
  assert public.t44('d', 'cuatro@t44.test', 'invitacion-del-circulo-t44') = 'ok', '0123: que no frena a quien viene invitado';
  reset role;
  assert (select origin_circle_id from public.registration_requests where applicant_email = 'cuatro@t44.test')
           = '44000000-0000-4000-8000-000000000021', '0123: y la invitación queda atada';

  -- Pasada la hora se vuelve a poder, y a las 24 horas no queda nada.
  update public.access_request_attempts set created_at = now() - interval '2 hours';
  set local role service_role;
  assert public.t44('a', 'uno6@t44.test') = 'ok', '0123: pasada la hora, el mismo origen puede';
  reset role;
  update public.access_request_attempts set created_at = now() - interval '25 hours';
  perform public.t44('e', 'cinco@t44.test');
  assert (select count(*) from public.access_request_attempts) = 1, '0123: los intentos de más de un día se borran';

  assert not has_function_privilege('authenticated', 'public.submit_access_request(text,text,text,text,text,text,text,text,text)', 'execute')
     and not has_function_privilege('anon', 'public.submit_access_request(text,text,text,text,text,text,text,text,text)', 'execute')
     and not has_table_privilege('authenticated', 'public.access_request_attempts', 'select'),
    '0123: solo la función del servidor';
  raise notice 'OK · 0123: límites de las solicitudes de acceso';
end
$$;

rollback;
