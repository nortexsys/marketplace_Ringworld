-- =============================================================================
-- 32 · «Precios para socios» solo lista círculos ACTIVO (`0108`)
-- =============================================================================
-- Change `tariffs-active-circles-only` (15-dic-2026). Escenario circle-pricing/tariff-circles-active#1.
-- Como un miembro de verdad (rol `authenticated`). Fixture `32a` (empresas), `32b` (personas), en una transacción
-- que se deshace. A sigue `ACTIVA` en Norte en todos los pasos; lo que cambia es el estado del círculo.
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  a uuid := '32a00000-0000-4000-8000-000000000001';
  b uuid := '32a00000-0000-4000-8000-000000000002';
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Treinta y dos Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Treinta y dos Beta', 'ES', 'EU', 'APPROVED');
  for i in 1 .. 2 loop
    insert into auth.users (id, email)
    values (format('32b00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@treintaydos.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (format('32b00000-0000-4000-8000-00000000000%s', i)::uuid,
            format('32a00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@treintaydos.test', i),
            'ADMIN', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '32b00000-%';
  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version) values
    ('32c00000-0000-4000-8000-000000000001', 'Norte', 'ACTIVO', a, now(), 1);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at) values
    ('32c00000-0000-4000-8000-000000000001', a, 'ACTIVA', 'FUNDADORA', now()),
    ('32c00000-0000-4000-8000-000000000001', b, 'ACTIVA', 'FUNDADORA', now());
end
$$;

create function public.t32_como(p_i int) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', format('32b00000-0000-4000-8000-00000000000%s', p_i), true);
  execute 'set local role authenticated';
end;
$$;

create function public.t32_ve_norte() returns boolean language sql as $$
  select exists (select 1 from public.circle_price_summary()
                  where circle_id = '32c00000-0000-4000-8000-000000000001');
$$;
grant execute on function public.t32_ve_norte() to authenticated;

-- Ancla: con Norte ACTIVO, A lo ve en su resumen (F-047).
select public.t32_como(1);
do $$ begin
  assert public.t32_ve_norte(), 'A no ve Norte ACTIVO en su resumen';
  raise notice 'OK · tariff-circles-active#1: con Norte ACTIVO, A lo ve en «Precios para socios»';
end $$;
reset role;

-- Suspendido: fuera, aunque A siga ACTIVA.
update public.circles set status = 'SUSPENDIDO' where id = '32c00000-0000-4000-8000-000000000001';
select public.t32_como(1);
do $$ begin
  assert not public.t32_ve_norte(), 'A ve Norte SUSPENDIDO';
  raise notice 'OK · tariff-circles-active#1: con Norte SUSPENDIDO no sale';
end $$;
reset role;

-- Disuelto con A dentro, como lo deja la salida de las demás: fuera.
update public.circles set status = 'ACTIVO' where id = '32c00000-0000-4000-8000-000000000001';
select app.circle_dissolve('32c00000-0000-4000-8000-000000000001');
select public.t32_como(1);
do $$ begin
  assert (select status from public.circle_members
           where circle_id = '32c00000-0000-4000-8000-000000000001'
             and org_id = '32a00000-0000-4000-8000-000000000001') = 'ACTIVA', 'A ya no está ACTIVA: el caso no se reproduce';
  assert not public.t32_ve_norte(), 'A ve Norte DISUELTO';
  raise notice 'OK · tariff-circles-active#1: con Norte DISUELTO y A aún ACTIVA, no sale';
end $$;
reset role;

rollback;

do $$ begin raise notice 'OK · 32_tarifas_solo_activos: todo en verde'; end $$;
