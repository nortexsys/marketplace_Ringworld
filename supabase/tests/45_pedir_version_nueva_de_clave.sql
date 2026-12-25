-- =============================================================================
-- 45 · Pedir una versión nueva de la clave de un círculo (0122)
-- =============================================================================
--   Empresa A (personas 1 y 2) y B (persona 3), fundadoras; la persona 4 entra en A después de la versión 1.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

create function public.t45(p_n int) returns uuid language sql immutable as $$
  select format('45000000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
$$;
create function public.t45_pide(p_n int) returns text language plpgsql as $$
declare r text;
begin
  perform set_config('request.jwt.claim.sub', public.t45(p_n)::text, true);
  set local role authenticated;
  begin
    r := public.request_circle_rotation(public.t45(90))::text;
  exception when others then
    r := sqlstate;
  end;
  reset role;
  return r;
end;
$$;

insert into public.organizations (id, name, country, continent, status) values
  (public.t45(101), 'T45 A', 'ES', 'EU', 'APPROVED'), (public.t45(102), 'T45 B', 'DE', 'EU', 'APPROVED'),
  (public.t45(103), 'T45 Fuera', 'DE', 'EU', 'APPROVED');
insert into auth.users (id, email) select public.t45(n), n || '@t45.test' from generate_series(1, 5) n;
insert into public.members (id, org_id, email, state, created_at)
select public.t45(n), public.t45(case when n in (1, 2, 4) then 101 when n = 3 then 102 else 103 end), n || '@t45.test',
       'PENDING_REVIEW', now() - case when n = 4 then interval '1 hour' else interval '30 days' end
  from generate_series(1, 5) n;
update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex') where id in (select public.t45(n) from generate_series(1, 5) n);
insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version, key_rotation_pending)
values (public.t45(90), 'T45', 'ACTIVO', public.t45(101), now(), 1, false);
insert into public.circle_members (circle_id, org_id, status, via, joined_at)
select public.t45(90), public.t45(n), 'ACTIVA', 'FUNDADORA', now() - interval '20 days' from generate_series(101, 102) n;
insert into public.circle_formation_acceptances (circle_id, org_id, member_id)
values (public.t45(90), public.t45(101), public.t45(1)), (public.t45(90), public.t45(102), public.t45(3));
insert into public.circle_keys (circle_id, version, key_commitment, created_by_member_id, created_at)
values (public.t45(90), 1, decode(repeat('c1', 32), 'hex'), public.t45(1), now() - interval '2 hours');
insert into public.circle_key_wraps (circle_id, version, recipient_member_id, recipient_public_key, wrapped_key, wrap_iv,
                                     ephemeral_public_key, wrapped_by_member_id)
select public.t45(90), 1, public.t45(n), decode(repeat('ab', 32), 'hex'), decode(repeat('01', 48), 'hex'),
       decode(repeat('02', 12), 'hex'), decode(repeat('03', 32), 'hex'), public.t45(1)
  from unnest(array[1, 3]) n;

do $$
begin
  assert public.t45_pide(2) = 'false', '0122: antes de 24 horas se espera a que alguien la reenvíe';
  update public.circle_keys set created_at = now() - interval '25 hours' where circle_id = public.t45(90);
  assert public.t45_pide(1) = 'false', '0122: quien tiene la vigente no la pide';
  assert public.t45_pide(4) = 'false', '0122: quien entró después de esa versión espera el reparto normal';
  assert public.t45_pide(5) = '42501', '0122: quien no es del círculo no puede: ' || public.t45_pide(5);
  assert not (select key_rotation_pending from public.circles where id = public.t45(90)), '0122: y nada ha cambiado';
  assert public.t45_pide(2) = 'true', '0122: quien se quedó sin ella la pide pasadas 24 horas';
  assert (select key_rotation_pending from public.circles where id = public.t45(90)), '0122: y la rotación queda pendiente';
  assert public.t45_pide(2) = 'false', '0122: una vez pedida, no se repite';
  assert not has_function_privilege('anon', 'public.request_circle_rotation(uuid)', 'execute'), '0122: anon no';
  raise notice 'OK · 0122: pedir una versión nueva de la clave';
end
$$;

rollback;
