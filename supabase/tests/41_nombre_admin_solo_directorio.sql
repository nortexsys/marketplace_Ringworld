-- =============================================================================
-- 41 · El nombre de la persona administradora, solo de empresas del directorio (0119, F-315)
-- =============================================================================
-- capability `organization-directory`, requirement `organization-public-profile`. Decisión del PO, 21-dic-2026.
--
--   1 = quien mira (con mercado) · 2 = empresa con mercado · 3 = sin mercado y sin relación
--   4 = sin mercado, con un hilo con 1
--
-- Escrito por Claude Code (Sonnet 5.5); no es contrato del arnés. Todo se deshace con `rollback`.
-- =============================================================================

begin;

insert into public.organizations (id, name, country, continent, status, market_access) values
  ('41000000-0000-4000-8000-000000000001', 'T41 Mira',     'ES', 'EU', 'APPROVED', true),
  ('41000000-0000-4000-8000-000000000002', 'T41 Mercado',  'DE', 'EU', 'APPROVED', true),
  ('41000000-0000-4000-8000-000000000003', 'T41 Oculta',   'FR', 'EU', 'APPROVED', false),
  ('41000000-0000-4000-8000-000000000004', 'T41 Con hilo', 'IT', 'EU', 'APPROVED', false);
insert into auth.users (id, email) values
  ('41000000-0000-4000-8000-000000000011', 'a@t41.test'),
  ('41000000-0000-4000-8000-000000000012', 'b@t41.test'),
  ('41000000-0000-4000-8000-000000000013', 'c@t41.test'),
  ('41000000-0000-4000-8000-000000000014', 'd@t41.test');
insert into public.members (id, org_id, email, full_name, state) values
  ('41000000-0000-4000-8000-000000000011', '41000000-0000-4000-8000-000000000001', 'a@t41.test', 'Ana Mira',     'ACTIVE'),
  ('41000000-0000-4000-8000-000000000012', '41000000-0000-4000-8000-000000000002', 'b@t41.test', 'Bea Mercado',  'ACTIVE'),
  ('41000000-0000-4000-8000-000000000013', '41000000-0000-4000-8000-000000000003', 'c@t41.test', 'Carla Oculta', 'ACTIVE'),
  ('41000000-0000-4000-8000-000000000014', '41000000-0000-4000-8000-000000000004', 'd@t41.test', 'Dora Hilo',    'ACTIVE');
insert into public.threads (org_low_id, org_high_id, created_by_org_id)
values ('41000000-0000-4000-8000-000000000001', '41000000-0000-4000-8000-000000000004',
        '41000000-0000-4000-8000-000000000001');

do $$
begin
  perform set_config('request.jwt.claim.sub', '41000000-0000-4000-8000-000000000011', true);
  set local role authenticated;
  assert public.organization_admin_name('41000000-0000-4000-8000-000000000002') = 'Bea Mercado',
    'F-315: de una empresa del mercado sí se ve el nombre';
  assert public.organization_admin_name('41000000-0000-4000-8000-000000000004') = 'Dora Hilo',
    'F-315: de una empresa con la que hay hilo sí se ve el nombre';
  assert public.organization_admin_name('41000000-0000-4000-8000-000000000003') is null,
    'F-315: de una empresa fuera del directorio no se ve el nombre';

  -- La empresa sin mercado y sin relación se sigue viendo a sí misma, y no ve a las del mercado.
  perform set_config('request.jwt.claim.sub', '41000000-0000-4000-8000-000000000013', true);
  assert public.organization_admin_name('41000000-0000-4000-8000-000000000003') = 'Carla Oculta',
    'F-315: la propia ficha enseña el nombre aunque la empresa no tenga mercado';
  assert public.organization_admin_name('41000000-0000-4000-8000-000000000002') is null,
    'F-315: sin mercado y sin relación no se ve el nombre de nadie más';
  reset role;
  raise notice 'OK · 0119 · F-315: el nombre del administrador, solo de la propia empresa y de las del directorio';
end
$$;

rollback;
