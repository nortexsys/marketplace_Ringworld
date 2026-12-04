-- =============================================================================
-- Medida 1.8 B · montaje (persistente; lo retira `limpieza.sql`). Solo en ringworld-e2e.
-- =============================================================================
-- __PASO__ = 0: empresas, personas, círculos y la versión 1 de la clave de «TARIFA».
-- __PASO__ = 1..5: 100.000 líneas publicadas de la proveedora cada uno (500.000 en total).
-- __PASO__ = 6: la tarifa de la proveedora en «TARIFA», con la mitad de sus referencias y marcas.
--
--   P  proveedora, con mercado: 500.000 líneas
--   VM la ve por el mercado (con mercado, sin círculos)            → la vía de antes de los círculos
--   VT socia en «TODO» (sin mercado): P tiene ámbito TODO allí
--   VF socia en «TARIFA» (sin mercado): P tiene ámbito TARIFA allí
--
-- Prefijo de ids `e19…`. Escrito por Claude Code (Opus 5.5).
-- =============================================================================
do $montaje$
declare
  paso constant int := __PASO__;
  p  uuid := 'e1900000-0000-4000-8000-000000000001';
  vm uuid := 'e1900000-0000-4000-8000-000000000002';
  vt uuid := 'e1900000-0000-4000-8000-000000000003';
  vf uuid := 'e1900000-0000-4000-8000-000000000004';
  c_todo   uuid := 'e19c0000-0000-4000-8000-000000000001';
  c_tarifa uuid := 'e19c0000-0000-4000-8000-000000000002';
  i int;
begin
  if paso = 0 then
    insert into public.organizations (id, name, country, continent, status) values
      (p, 'Medida 1.8 proveedora', 'ES', 'EU', 'APPROVED'), (vm, 'Medida 1.8 mercado', 'ES', 'EU', 'APPROVED'),
      (vt, 'Medida 1.8 socia TODO', 'ES', 'EU', 'APPROVED'), (vf, 'Medida 1.8 socia TARIFA', 'ES', 'EU', 'APPROVED');
    update public.organizations set org_kind = 'OTRA', market_access = false where id in (vt, vf);
    for i in 1 .. 4 loop
      insert into auth.users (id, email)
      values (('e19b0000-0000-4000-8000-00000000000' || i)::uuid, format('v%s@medida18b.test', i));
      insert into public.members (id, org_id, email, role, state)
      values (('e19b0000-0000-4000-8000-00000000000' || i)::uuid, ('e1900000-0000-4000-8000-00000000000' || i)::uuid,
              format('v%s@medida18b.test', i), 'EDITOR', 'PENDING_REVIEW');
    end loop;
    update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
     where id::text like 'e19b0000-%';
    insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version) values
      (c_todo, 'Medida 1.8 TODO', 'ACTIVO', p, now(), 1), (c_tarifa, 'Medida 1.8 TARIFA', 'ACTIVO', p, now(), 1);
    insert into public.circle_members (circle_id, org_id, status, via, joined_at, inventory_scope) values
      (c_todo, p, 'ACTIVA', 'FUNDADORA', now(), 'TODO'), (c_todo, vt, 'ACTIVA', 'FUNDADORA', now(), 'TODO'),
      (c_tarifa, p, 'ACTIVA', 'FUNDADORA', now(), 'TARIFA'), (c_tarifa, vf, 'ACTIVA', 'FUNDADORA', now(), 'TODO');
    insert into public.circle_keys (circle_id, version, key_commitment, created_by_member_id)
    values (c_tarifa, 1, decode(repeat('c1', 32), 'hex'), 'e19b0000-0000-4000-8000-000000000001');

  elsif paso between 1 and 5 then
    -- Cinco familias, 10.000 números, ocho marcas que cambian cada 50.000 líneas, cuatro almacenes.
    insert into public.inventory_lines (org_id, part_number, brand, quantity, status, location_country)
    select p,
           (array['6205', '6306', 'NU2', 'HK', '2220'])[1 + g % 5] || '-' || ((g / 5) % 10000)::text,
           (array['SKF', 'FAG', 'NSK', 'NTN', 'TIMKEN', 'INA', 'KOYO', 'ZKL'])[1 + (g / 50000) % 8],
           1 + g % 500, 'PUBLISHED', (array['ES', 'PT', 'FR', 'IT'])[1 + (g / 7) % 4]
      from generate_series((paso - 1) * 100000, paso * 100000 - 1) g;

  elsif paso = 6 then
    insert into public.circle_prices (owner_org_id, circle_id, part_key, brand_key, key_version, price_ciphertext,
                                      price_iv, updated_at, updated_by_member_id)
    select p, c_tarifa, k.part_key, k.brand_key, 1, decode(repeat('9a', 80), 'hex'), decode(repeat('3c', 12), 'hex'),
           now(), 'e19b0000-0000-4000-8000-000000000001'
      from (select distinct l.part_key, upper(btrim(l.brand)) as brand_key
              from public.inventory_lines l
             where l.org_id = p and l.status = 'PUBLISHED') k
     where abs(hashtext(k.part_key || '|' || k.brand_key)) % 2 = 0;
    analyze public.inventory_lines; analyze public.circle_prices;
  end if;
end
$montaje$;
