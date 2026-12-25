-- =============================================================================
-- 47 · Empresa activa en VERA y en las altas, y límite de comprobaciones de email (0126)
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create function public.t47(p_n int) returns uuid language sql immutable as $$
  select format('47000000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
$$;
create function public.t47_error(p_sql text) returns text language plpgsql as $$
begin
  execute p_sql;
  return 'pasó';
exception when others then
  return sqlerrm;
end;
$$;
grant execute on function public.t47(int), public.t47_error(text) to authenticated;

-- 1, ADMIN activa · 2, ADMIN de una suspendida · 3, cuenta sin empresa · 4, miembro sin activar · 5, operador
insert into public.organizations (id, name, country, continent, status) values
  (public.t47(101), 'T47 A', 'ES', 'EU', 'APPROVED'), (public.t47(102), 'T47 B', 'DE', 'EU', 'APPROVED');
insert into auth.users (id, email) select public.t47(n), n || '@t47.test' from generate_series(1, 5) n;
insert into public.members (id, org_id, email, state) values
  (public.t47(1), public.t47(101), '1@t47.test', 'PENDING_REVIEW'), (public.t47(2), public.t47(102), '2@t47.test', 'PENDING_REVIEW'),
  (public.t47(4), public.t47(101), '4@t47.test', 'PENDING_REVIEW');
update public.members set state = 'ACTIVE' where id in (public.t47(1), public.t47(2));
update public.organizations set status = 'SUSPENDED' where id = public.t47(102);
insert into public.platform_operators (id, full_name) values (public.t47(5), 'Operador T47');

set local role authenticated;
do $$
declare e text;
begin
  perform set_config('request.jwt.claim.sub', public.t47(1)::text, true);
  assert (public.vera_abrir_turno() ->> 'permitido')::boolean, '0126: un miembro activo usa VERA';
  perform set_config('request.jwt.claim.sub', public.t47(5)::text, true);
  assert (public.vera_abrir_turno() ->> 'permitido')::boolean, '0126: y el operador';
  for n in 2..4 loop
    perform set_config('request.jwt.claim.sub', public.t47(n)::text, true);
    assert public.vera_abrir_turno() ->> 'motivo' = 'organizacion_no_activa', '0126: sin empresa activa no hay turno, persona ' || n;
  end loop;

  perform set_config('request.jwt.claim.sub', public.t47(2)::text, true);
  e := public.t47_error($q$select public.email_has_account('1@t47.test')$q$);
  assert e like 'Solo el administrador%', '0126: una empresa suspendida no comprueba emails: ' || e;

  perform set_config('request.jwt.claim.sub', public.t47(1)::text, true);
  assert public.invite_member('2@t47.test') is null, '0126: un email con cuenta da null';
  assert public.invite_member('nueva@t47.test') is not null, '0126: uno libre, la invitación';
  for i in 3..100 loop
    assert not public.email_has_account('libre' || i || '@t47.test'), '0126: hasta cien por hora';
  end loop;
  e := public.t47_error($q$select public.email_has_account('otra@t47.test')$q$);
  assert e like '%demasiadas comprobaciones%', '0126: la 101 espera: ' || e;
  e := public.t47_error($q$select public.invite_member('otra@t47.test')$q$);
  assert e like '%demasiadas comprobaciones%', '0126: y se cuenta igual al invitar: ' || e;
end
$$;
reset role;

do $$
begin
  set local role service_role;
  assert public.member_registration_check(public.t47(1)) = 'limited', '0126: y al registrar';
  assert public.member_registration_check(public.t47(2)) = 'not_allowed', '0126: una suspendida no registra';
  assert public.member_registration_check(public.t47(4)) = 'not_allowed', '0126: ni quien no es ADMIN activa';
  reset role;
  update public.email_lookups set created_at = now() - interval '2 hours';
  assert public.member_registration_check(public.t47(1)) = 'ok', '0126: pasada la hora, se puede';
  assert not has_function_privilege('authenticated', 'public.member_registration_check(uuid)', 'execute')
     and not has_function_privilege('authenticated', 'app.note_email_lookup(uuid)', 'execute')
     and not has_table_privilege('authenticated', 'public.email_lookups', 'select'), '0126: internas';
  raise notice 'OK · 0126: empresa activa y comprobaciones de email';
end
$$;
rollback;
