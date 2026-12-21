-- Datos sintéticos de E1 (`UMBRAL-ESTRES-RINGWORLD.md`). SOLO contra el proyecto de estrés: se lanza con psql.mjs.
--   node supabase/estres/psql.mjs sembrar.sql lineas=100000
-- Incremental: `lineas` es el total que debe quedar; se añaden las que falten (100k → 500k → 1M).
-- Ningún dato de una empresa real. Escrito por Claude Code (Sonnet 5.5).
\set ON_ERROR_STOP on
set statement_timeout = 0;

-- 200 empresas: 30 % sin acceso al mercado (solo las ven sus socias), 5 % con visibilidad restringida.
insert into public.organizations (id, name, legal_name, country, continent, status, market_access, inventory_visibility_mode)
select md5('estres-org-' || i)::uuid, 'Estrés ' || i, 'Estrés ' || i || ' S.L.',
       (array['ES','DE','FR','IT','PT','PL','NL','BE'])[1 + i % 8], 'EU', 'APPROVED',
       i % 10 < 7,
       case when i % 20 = 0 then 'RESTRINGIDA' else 'VISIBLE_TODOS' end
  from generate_series(1, 200) i
on conflict (id) do nothing;

-- Una persona activa por empresa. Las columnas vacías evitan el 500 de GoTrue (`F-013`).
insert into auth.users (instance_id, id, aud, role, email, encrypted_password, email_confirmed_at, created_at, updated_at,
  raw_app_meta_data, raw_user_meta_data, confirmation_token, recovery_token, email_change_token_new, email_change,
  email_change_token_current, phone_change, phone_change_token, reauthentication_token)
select '00000000-0000-0000-0000-000000000000', md5('estres-user-' || i)::uuid, 'authenticated', 'authenticated',
       'u' || i || '@estres.test', extensions.crypt(:'pw', extensions.gen_salt('bf', 6)), now(), now(), now(),
       '{"provider":"email","providers":["email"]}'::jsonb, '{}'::jsonb, '', '', '', '', '', '', '', ''
  from generate_series(1, 200) i
on conflict (id) do nothing;

insert into auth.identities (id, user_id, provider_id, provider, identity_data, created_at, updated_at)
select gen_random_uuid(), u.id, u.id::text, 'email',
       jsonb_build_object('sub', u.id, 'email', u.email, 'email_verified', true, 'phone_verified', false), now(), now()
  from auth.users u where u.email like '%@estres.test'
on conflict (provider_id, provider) do nothing;

insert into public.members (id, org_id, email, full_name, role, state)
select md5('estres-user-' || i)::uuid, md5('estres-org-' || i)::uuid, 'u' || i || '@estres.test', 'Persona ' || i, 'EDITOR', 'ACTIVE'
  from generate_series(1, 200) i
on conflict (id) do nothing;

-- 40 círculos de 10 empresas; cada empresa queda en 2. Uno de cada cinco comparte «solo tarifa».
insert into public.circles (id, name, status, created_by_org_id, created_by_member_id, activated_at, key_version)
select md5('estres-circulo-' || c)::uuid, 'Círculo de estrés ' || c, 'ACTIVO',
       md5('estres-org-' || (1 + ((c - 1) * 5) % 200))::uuid, md5('estres-user-' || (1 + ((c - 1) * 5) % 200))::uuid, now(), 1
  from generate_series(1, 40) c
on conflict (id) do nothing;

insert into public.circle_members (circle_id, org_id, status, via, inventory_scope, joined_at)
select md5('estres-circulo-' || c)::uuid, md5('estres-org-' || (1 + ((c - 1) * 5 + j) % 200))::uuid,
       'ACTIVA', 'FUNDADORA', case when c % 5 = 0 then 'TARIFA' else 'TODO' end, now()
  from generate_series(1, 40) c, generate_series(0, 9) j
on conflict do nothing;

insert into public.circle_keys (circle_id, version, key_commitment, created_by_member_id)
select id, 1, extensions.gen_random_bytes(32), created_by_member_id from public.circles where name like 'Círculo de estrés %'
on conflict do nothing;

-- Líneas, en tandas de 100k. 20.000 referencias con popularidad desigual, 12 marcas.
select setseed(0.42);
select format($q$
  insert into public.inventory_lines (org_id, part_number, brand, quantity, location_country, status, lead_time_days, partners_only, last_upload_at)
  select md5('estres-org-' || (1 + floor(power(random(), 1.5) * 200))::int)::uuid,
         (array['60','62','63','68','69','72','22','30','32','NU2'])[1 + r %% 10] || lpad(((r / 10) %% 100)::text, 2, '0')
           || (array['','-2RS','-ZZ','-2Z',' C3',' C4','-2RS C3','-ZZ C3','-RS','-Z',' E',' EC',' ECP',' K',' K C3','-2RSH',' J2',' A',' B',' M'])[1 + (r / 1000) %% 20],
         (array['SKF','FAG','NSK','NTN','TIMKEN','KOYO','INA','NACHI','SNR','ZKL','FBJ','URB'])[1 + floor(power(random(), 2) * 12)::int],
         (random() * 500)::int, (array['ES','DE','FR','IT','PT','PL','NL','BE'])[1 + floor(random() * 8)::int],
         case when random() < 0.95 then 'PUBLISHED' else 'DRAFT' end, (random() * 20)::int, random() < 0.05,
         now() - random() * interval '60 days'
    from (select floor(power(random(), 2) * 20000)::int as r from generate_series(1, %s)) s
$q$, least(100000, falta - desde))
  from (select greatest(:lineas - count(*), 0)::int as falta from public.inventory_lines) f,
       generate_series(0, greatest(f.falta - 1, 0), 100000) desde
 where f.falta > 0
\gexec

-- Precios de los círculos «solo tarifa»: la mitad de las referencias de cada socia. Cifrado de relleno (80 bytes al azar).
insert into public.circle_prices (owner_org_id, circle_id, part_key, brand_key, key_version, price_ciphertext, price_iv, updated_at, updated_by_member_id)
select distinct on (l.org_id, cm.circle_id, l.part_key, upper(btrim(l.brand)))
       l.org_id, cm.circle_id, l.part_key, upper(btrim(l.brand)), 1,
       extensions.gen_random_bytes(80), extensions.gen_random_bytes(12), now(),
       (select m.id from public.members m where m.org_id = l.org_id limit 1)
  from public.circle_members cm
  join public.inventory_lines l on l.org_id = cm.org_id and l.status = 'PUBLISHED'
 where cm.inventory_scope = 'TARIFA' and hashtext(l.part_key) % 2 = 0
on conflict do nothing;

analyze public.organizations, public.members, public.circles, public.circle_members, public.inventory_lines, public.circle_prices;

select (select count(*) from public.inventory_lines) as lineas,
       (select count(distinct part_key) from public.inventory_lines) as referencias,
       (select count(*) from public.circle_prices) as precios_de_circulo,
       pg_size_pretty(pg_database_size(current_database())) as base;
