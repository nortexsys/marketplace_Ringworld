-- =============================================================================
-- 17 · Clave y tarifa por círculo (`0088`, ADR-005 con su enmienda §14)
-- =============================================================================
-- `add-trade-circles` tarea 1.6. Invariantes de ADR-005 §7 que prueba la base:
--   I-K2  solo recibe envoltura quien tiene derecho de precio en ese momento;
--   I-K5  nadie escribe, recifra ni borra el precio de otra empresa;
--   I-K7  sin derecho de precio no se obtiene ninguna fila de precios, envolturas, públicas ni pendientes;
--   I-K9  dos rotaciones de la misma versión dejan una sola (la segunda falla; la carrera la serializa el
--         `for update` sobre el círculo, que un banco de una sola sesión no puede poner en paralelo);
--   I-K10 una empresa readmitida no recibe ninguna versión del tiempo en que estuvo fuera;
--   I-K11 con la rotación pendiente no se escribe ningún precio.
-- Y la parte de base de T-03 (empresa nueva, solo con voto), el borrado al salir, la rotación de 90 días,
-- la reparación (`reject_circle_wrap`), Realtime y la rama TARIFA de `inventory_scope` (0085, decisión 1).
-- I-K1, I-K3 (cliente), I-K4, I-K8 e I-K12 son de Vitest (tarea 2.1).
--
-- Como un miembro de verdad (rol `authenticated`, RLS encendida). Fixture `17a` (empresas), `17b`
-- (personas), `17c` (círculos), `17e` (líneas), dentro de una transacción que se deshace.
--
--   A Alpha (ADMIN aA, EDITOR eA, y nA, que llega después) · B Beta (ADMIN aB, EDITOR eB, sB suspendida)
--   C Gamma (aC) · D Delta (aD) · E Épsilon (aE), sin mercado · F Fi (aF), de fuera · Z Zeta (aZ)
--   Norte = A, B, C, D fundadoras, y Z ACTIVA sin ningún voto ni aceptación (T-03)
--   Sur   = A (ámbito TARIFA), E
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

-- -----------------------------------------------------------------------------
-- 0 · Catálogo: tablas con RLS, sin escritura directa, fuera de Realtime (D-12)
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
  f text;
begin
  foreach t in array array['circle_keys', 'circle_key_wraps', 'circle_prices'] loop
    assert exists (select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
                    where n.nspname = 'public' and c.relname = t and c.relrowsecurity),
      format('falta public.%s con RLS', t);
    assert not exists (select 1 from pg_policies where schemaname = 'public' and tablename = t
                        and cmd <> 'SELECT'),
      format('public.%s tiene una política de escritura: se escribe solo por RPC', t);
    assert not has_table_privilege('anon', 'public.' || t, 'SELECT'), format('anon lee %s', t);
    foreach f in array array['INSERT', 'UPDATE', 'DELETE'] loop
      assert not has_table_privilege('authenticated', 'public.' || t, f), format('authenticated tiene %s en %s', f, t);
    end loop;
    assert not exists (select 1 from pg_publication_tables where schemaname = 'public' and tablename = t),
      format('public.%s está en una publicación de Realtime (D-12)', t);
  end loop;

  foreach f in array array[
    'public.rotate_circle_key(uuid,integer,text,jsonb)', 'public.wrap_circle_key(uuid,integer,jsonb)',
    'public.reject_circle_wrap(uuid,integer)', 'public.circle_public_keys(uuid)', 'public.circle_key_pending(uuid)',
    'public.circle_price_stamp()', 'public.write_circle_prices(uuid,integer,timestamp with time zone,jsonb)',
    'public.delete_circle_prices(uuid,jsonb)', 'public.reencrypt_circle_prices(uuid,jsonb)',
    'public.circle_price_summary()', 'public.circle_key_receipts(timestamp with time zone)'] loop
    assert not has_function_privilege('anon', f, 'EXECUTE'), format('anon ejecuta %s', f);
    assert has_function_privilege('authenticated', f, 'EXECUTE'), format('authenticated no ejecuta %s', f);
  end loop;
  foreach f in array array[
    'app.circle_member_exit()', 'app.circle_mark_periodic_rotation()', 'app.circle_org_legit(uuid,uuid)',
    'app.circle_org_had_key(uuid,uuid)', 'app.circle_may_deliver(uuid,uuid,boolean)',
    'app.circle_member_entitled_key(uuid,uuid)'] loop
    assert not has_function_privilege('anon', f, 'EXECUTE'), format('anon ejecuta %s', f);
    assert not has_function_privilege('authenticated', f, 'EXECUTE'), format('authenticated ejecuta la interna %s', f);
  end loop;
  raise notice 'OK · catálogo: tres tablas con RLS, sin escritura directa, fuera de Realtime; RPC sin anon';
end
$$;

begin;

do $$
declare
  a uuid := '17a00000-0000-4000-8000-000000000001';
  b uuid := '17a00000-0000-4000-8000-000000000002';
  c uuid := '17a00000-0000-4000-8000-000000000003';
  d uuid := '17a00000-0000-4000-8000-000000000004';
  e uuid := '17a00000-0000-4000-8000-000000000005';
  f uuid := '17a00000-0000-4000-8000-000000000006';
  z uuid := '17a00000-0000-4000-8000-000000000007';
  norte uuid := '17c00000-0000-4000-8000-000000000001';
  sur   uuid := '17c00000-0000-4000-8000-000000000002';
  -- persona, empresa. El orden importa: la primera de cada empresa es su ADMIN.
  gente text[][] := array[
    ['17b00000-0000-4000-8000-000000000001', '17a00000-0000-4000-8000-000000000001'],   -- aA
    ['17b00000-0000-4000-8000-000000000002', '17a00000-0000-4000-8000-000000000001'],   -- eA
    ['17b00000-0000-4000-8000-000000000003', '17a00000-0000-4000-8000-000000000002'],   -- aB
    ['17b00000-0000-4000-8000-000000000004', '17a00000-0000-4000-8000-000000000002'],   -- eB
    ['17b00000-0000-4000-8000-000000000005', '17a00000-0000-4000-8000-000000000003'],   -- aC
    ['17b00000-0000-4000-8000-000000000006', '17a00000-0000-4000-8000-000000000004'],   -- aD
    ['17b00000-0000-4000-8000-000000000007', '17a00000-0000-4000-8000-000000000005'],   -- aE
    ['17b00000-0000-4000-8000-000000000008', '17a00000-0000-4000-8000-000000000006'],   -- aF
    ['17b00000-0000-4000-8000-000000000009', '17a00000-0000-4000-8000-000000000007'],   -- aZ
    ['17b00000-0000-4000-8000-00000000000a', '17a00000-0000-4000-8000-000000000002'],   -- sB
    ['17b00000-0000-4000-8000-00000000000b', '17a00000-0000-4000-8000-000000000001']];  -- nA
  i int;
begin
  insert into public.organizations (id, name, country, continent, status) values
    (a, 'Diecisiete Alpha', 'ES', 'EU', 'APPROVED'), (b, 'Diecisiete Beta', 'ES', 'EU', 'APPROVED'),
    (c, 'Diecisiete Gamma', 'FR', 'EU', 'APPROVED'), (d, 'Diecisiete Delta', 'PT', 'EU', 'APPROVED'),
    (e, 'Diecisiete Epsilon', 'PT', 'EU', 'APPROVED'), (f, 'Diecisiete Fi', 'IT', 'EU', 'APPROVED'),
    (z, 'Diecisiete Zeta', 'DE', 'EU', 'APPROVED');
  update public.organizations set org_kind = 'OTRA', market_access = false where id = e;

  for i in 1 .. 11 loop
    insert into auth.users (id, email) values (gente[i][1]::uuid, format('p%s@diecisiete.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (gente[i][1]::uuid, gente[i][2]::uuid, format('p%s@diecisiete.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  -- Todas con la misma pública de mentira; nA todavía no está activa (llega en §7).
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '17b00000-%' and id <> '17b00000-0000-4000-8000-00000000000b';
  update public.members set state = 'SUSPENDED' where id = '17b00000-0000-4000-8000-00000000000a';
  assert (select role from public.members where id = '17b00000-0000-4000-8000-000000000001') = 'ADMIN', 'aA es ADMIN';
  assert (select role from public.members where id = '17b00000-0000-4000-8000-000000000002') = 'EDITOR', 'eA es EDITOR';
  assert (select role from public.members where id = '17b00000-0000-4000-8000-000000000003') = 'ADMIN', 'aB es ADMIN';

  -- Recién ACTIVOS, como los deja la 0084: versión 0 y rotación pendiente (D-1).
  insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version, key_rotation_pending) values
    (norte, 'Norte', 'ACTIVO', a, now(), 0, true), (sur, 'Sur', 'ACTIVO', a, now(), 0, true);
  insert into public.circle_members (circle_id, org_id, status, via, joined_at, inventory_scope) values
    (norte, a, 'ACTIVA', 'FUNDADORA', now(), 'TODO'), (norte, b, 'ACTIVA', 'FUNDADORA', now(), 'TODO'),
    (norte, c, 'ACTIVA', 'FUNDADORA', now(), 'TODO'), (norte, d, 'ACTIVA', 'FUNDADORA', now(), 'TODO'),
    (norte, z, 'ACTIVA', 'FUNDADORA', now(), 'TODO'),
    (sur, a, 'ACTIVA', 'FUNDADORA', now(), 'TARIFA'), (sur, e, 'ACTIVA', 'FUNDADORA', now(), 'TODO');
  -- Aceptar la formación es el voto de cada fundadora (design §3). Zeta no tiene ninguno.
  insert into public.circle_formation_acceptances (circle_id, org_id, member_id) values
    (norte, a, '17b00000-0000-4000-8000-000000000001'), (norte, b, '17b00000-0000-4000-8000-000000000003'),
    (norte, c, '17b00000-0000-4000-8000-000000000005'), (norte, d, '17b00000-0000-4000-8000-000000000006'),
    (sur, a, '17b00000-0000-4000-8000-000000000001'), (sur, e, '17b00000-0000-4000-8000-000000000007');

  -- De Alpha: la misma referencia en dos almacenes, y una «solo socios» de otra referencia.
  insert into public.inventory_lines (id, org_id, part_number, brand, quantity, status, location_country) values
    ('17e00000-0000-4000-8000-000000000001', a, '6205-2RS', 'SKF', 100, 'PUBLISHED', 'ES'),
    ('17e00000-0000-4000-8000-000000000002', a, '6205-2RS', 'SKF', 40, 'PUBLISHED', 'PT'),
    ('17e00000-0000-4000-8000-000000000003', a, '6306', 'FAG', 30, 'PUBLISHED', 'ES');
  update public.inventory_lines set partners_only = true where id = '17e00000-0000-4000-8000-000000000003';

  perform set_config('t17.norte', norte::text, false);
  perform set_config('t17.sur', sur::text, false);
end
$$;

create function public.t17_como(p_member uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_member::text, true);
  execute 'set local role authenticated';
end;
$$;

create function public.t17_falla(p_sql text, p_que text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    raise notice 'OK · rechazado: % (%)', p_que, sqlerrm;
    return;
  end;
  raise exception 'DEBIA FALLAR y paso: %', p_que;
end;
$$;

create function public.t17_c(p_clave text) returns uuid language sql as $$
  select current_setting('t17.' || p_clave)::uuid;
$$;

-- Envolturas de mentira (48 bytes: 32 de CK y 16 de etiqueta) para estas personas, con su pública vigente
-- salvo que se pida otra.
create function public.t17_env(p_members uuid[], p_pk text default null) returns jsonb language sql security definer
  set search_path = public, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object(
           'member_id', m.id,
           'public_key', coalesce(p_pk, encode(m.public_key, 'hex')),
           'wrapped_key', repeat('77', 48), 'wrap_iv', repeat('12', 12),
           'ephemeral_public_key', repeat('ee', 32))), '[]')
    from public.members m
   where m.id = any (p_members);
$$;

-- Una fila de tarifa: 64 bytes de texto en claro rellenado y 16 de etiqueta = 80.
create function public.t17_fila(p_part text, p_brand text, p_bytes int default 80) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('part_key', p_part, 'brand_key', p_brand,
           'ciphertext', repeat('9a', p_bytes), 'iv', repeat('3c', 12)));
$$;

-- Lo que una persona obtiene de un círculo por las cuatro vías de I-K7.
create function public.t17_vias(p_circle uuid) returns text language sql as $$
  select (select count(*) from public.circle_prices where circle_id = p_circle) || '/'
      || (select count(*) from public.circle_key_wraps where circle_id = p_circle) || '/'
      || (select count(*) from public.circle_keys where circle_id = p_circle) || '/'
      || (select count(*) from public.circle_public_keys(p_circle)) || '/'
      || (select count(*) from public.circle_key_pending(p_circle));
$$;

-- Las líneas de Alpha que ve quien llama, por SELECT.
create function public.t17_lineas_de_a() returns text language sql as $$
  select coalesce(string_agg(location_country || ':' || part_number, ',' order by location_country, part_number), '')
    from public.inventory_lines
   where org_id = '17a00000-0000-4000-8000-000000000001';
$$;

grant execute on function public.t17_como(uuid), public.t17_falla(text, text), public.t17_c(text),
  public.t17_env(uuid[], text), public.t17_fila(text, text, int), public.t17_vias(uuid),
  public.t17_lineas_de_a() to authenticated;

-- -----------------------------------------------------------------------------
-- 1 · Versión 0: sin precios hasta la versión 1 (D-1, I-K11)
-- -----------------------------------------------------------------------------
select public.t17_como('17b00000-0000-4000-8000-000000000001');  -- aA
select public.t17_falla($q$select public.write_circle_prices(public.t17_c('norte'), 0, now(), public.t17_fila('62052RS', 'SKF'))$q$,
  'precio en la versión 0');
select public.t17_falla($q$select public.wrap_circle_key(public.t17_c('norte'), 0,
  public.t17_env(array['17b00000-0000-4000-8000-000000000003'::uuid]))$q$, 'envolver la versión 0');
reset role;

-- -----------------------------------------------------------------------------
-- 2 · La versión 1: quién puede rotar y a quién (D-1, D-6, I-K2, I-K9, T-03)
-- -----------------------------------------------------------------------------
-- Zeta está ACTIVA pero sin voto ni aceptación: no rota y nadie le envuelve.
select public.t17_como('17b00000-0000-4000-8000-000000000009');  -- aZ
select public.t17_falla($q$select public.rotate_circle_key(public.t17_c('norte'), 1, repeat('c1', 32),
  public.t17_env(array['17b00000-0000-4000-8000-000000000009'::uuid]))$q$, 'Zeta, sin voto, crea la clave');
reset role;

select public.t17_como('17b00000-0000-4000-8000-000000000001');  -- aA
select public.t17_falla($q$select public.rotate_circle_key(public.t17_c('norte'), 1, repeat('c1', 32),
  public.t17_env(array['17b00000-0000-4000-8000-000000000001', '17b00000-0000-4000-8000-000000000009']::uuid[]))$q$,
  'rotar envolviendo para Zeta');
select public.t17_falla($q$select public.rotate_circle_key(public.t17_c('norte'), 2, repeat('c1', 32),
  public.t17_env(array['17b00000-0000-4000-8000-000000000001'::uuid]))$q$, 'saltarse una versión');
select public.t17_falla($q$select public.rotate_circle_key(public.t17_c('norte'), 1, repeat('c1', 32),
  public.t17_env(array['17b00000-0000-4000-8000-000000000003'::uuid]))$q$, 'rotar sin envolverse a sí misma');
select public.t17_falla($q$select public.rotate_circle_key(public.t17_c('norte'), 1, repeat('c1', 31),
  public.t17_env(array['17b00000-0000-4000-8000-000000000001'::uuid]))$q$, 'compromiso de 31 bytes');
select public.t17_falla($q$select public.rotate_circle_key(public.t17_c('norte'), 1, repeat('c1', 32),
  public.t17_env(array['17b00000-0000-4000-8000-000000000001', '17b00000-0000-4000-8000-00000000000a']::uuid[]))$q$,
  'rotar envolviendo para una persona suspendida (I-K2)');
select public.t17_falla($q$select public.rotate_circle_key(public.t17_c('norte'), 1, repeat('c1', 32),
  public.t17_env(array['17b00000-0000-4000-8000-000000000001', '17b00000-0000-4000-8000-000000000008']::uuid[]))$q$,
  'rotar envolviendo para una empresa que no es del círculo (I-K2)');
select public.t17_falla($q$select public.rotate_circle_key(public.t17_c('norte'), 1, repeat('c1', 32), public.t17_env(array[
    '17b00000-0000-4000-8000-000000000001', '17b00000-0000-4000-8000-000000000002',
    '17b00000-0000-4000-8000-000000000003', '17b00000-0000-4000-8000-000000000004',
    '17b00000-0000-4000-8000-000000000005']::uuid[]))$q$, 'rotar sin envolver a Delta, que tiene derecho (0122)');
do $$
declare v int;
begin
  v := public.rotate_circle_key(public.t17_c('norte'), 1, repeat('c1', 32), public.t17_env(array[
    '17b00000-0000-4000-8000-000000000001', '17b00000-0000-4000-8000-000000000002',
    '17b00000-0000-4000-8000-000000000003', '17b00000-0000-4000-8000-000000000004',
    '17b00000-0000-4000-8000-000000000005', '17b00000-0000-4000-8000-000000000006']::uuid[]));
  assert v = 1, 'la rotación devuelve la versión 1';
end
$$;
-- Lo que sigue prueba una empresa que aún no ha tenido la clave: la de Delta se quita a mano.
reset role;
delete from public.circle_key_wraps where circle_id = public.t17_c('norte')
   and recipient_member_id = '17b00000-0000-4000-8000-000000000006';
select public.t17_como('17b00000-0000-4000-8000-000000000001');  -- aA
do $$
begin
  assert public.t17_vias(public.t17_c('norte')) = '0/1/1/6/1',
    'aA: sin precios, su envoltura, la versión, seis públicas con derecho y Delta pendiente: ' || public.t17_vias(public.t17_c('norte'));
  assert (select version from public.circle_key_pending(public.t17_c('norte'))) = 1, 'Delta pendiente de la 1';
  assert (select needs_vote from public.circle_key_pending(public.t17_c('norte'))), 'Delta no tenía la clave: necesita voto';
  raise notice 'OK · D-1: la versión 1 la crea una fundadora, y queda pendiente quien no la tiene';
end
$$;
select public.t17_falla($q$select public.rotate_circle_key(public.t17_c('norte'), 1, repeat('c2', 32),
  public.t17_env(array['17b00000-0000-4000-8000-000000000001'::uuid]))$q$,
  'segunda rotación a la misma versión (I-K9)');
select public.t17_falla($q$select public.rotate_circle_key(public.t17_c('norte'), 2, repeat('c2', 32),
  public.t17_env(array['17b00000-0000-4000-8000-000000000001'::uuid]))$q$,
  'rotar sin rotación pendiente');
reset role;
do $$
begin
  assert (select key_version from public.circles where id = public.t17_c('norte')) = 1, 'Norte queda en la 1';
  assert not (select key_rotation_pending from public.circles where id = public.t17_c('norte')), 'sin rotación pendiente';
  assert (select count(*) from public.circle_keys where circle_id = public.t17_c('norte')) = 1, 'una sola versión (I-K9)';
  assert (select count(*) from public.circle_key_wraps where circle_id = public.t17_c('norte')
           and wrapped_by_member_id = '17b00000-0000-4000-8000-000000000001') = 5, 'wrapped_by lo pone la base';
  raise notice 'OK · I-K9: una segunda rotación de la misma versión falla y queda una sola';
end
$$;

-- -----------------------------------------------------------------------------
-- 3 · El reparto pendiente: empresa nueva solo con voto (D-3, T-03) y destinatarios sin derecho (I-K2)
-- -----------------------------------------------------------------------------
-- El EDITOR de Beta, con la clave, no completa a Delta: Delta no la tenía.
select public.t17_como('17b00000-0000-4000-8000-000000000004');  -- eB
select public.t17_falla($q$select public.wrap_circle_key(public.t17_c('norte'), 1,
  public.t17_env(array['17b00000-0000-4000-8000-000000000006'::uuid]))$q$, 'un EDITOR envuelve a una empresa nueva');
select public.t17_falla($q$select public.wrap_circle_key(public.t17_c('norte'), 1,
  public.t17_env(array['17b00000-0000-4000-8000-000000000009'::uuid]))$q$, 'envolver para Zeta, sin voto');
select public.t17_falla($q$select public.wrap_circle_key(public.t17_c('norte'), 1,
  public.t17_env(array['17b00000-0000-4000-8000-000000000007'::uuid]))$q$, 'envolver para Épsilon, que no es de Norte');
select public.t17_falla($q$select public.wrap_circle_key(public.t17_c('norte'), 1,
  public.t17_env(array['17b00000-0000-4000-8000-00000000000a'::uuid]))$q$, 'envolver para sB, suspendida');
reset role;
-- El ADMIN de Beta, que aceptó la formación (su voto a cada fundadora), sí. Con otra pública, no.
select public.t17_como('17b00000-0000-4000-8000-000000000003');  -- aB
select public.t17_falla($q$select public.wrap_circle_key(public.t17_c('norte'), 1,
  public.t17_env(array['17b00000-0000-4000-8000-000000000006'::uuid], repeat('cd', 32)))$q$,
  'envolver con una pública que no es la vigente');
do $$
begin
  assert public.wrap_circle_key(public.t17_c('norte'), 1,
    public.t17_env(array['17b00000-0000-4000-8000-000000000006'::uuid])) = 1, 'aB envuelve a Delta';
  assert public.wrap_circle_key(public.t17_c('norte'), 1,
    public.t17_env(array['17b00000-0000-4000-8000-000000000006'::uuid])) = 0, 'la segunda inserción se descarta';
  assert public.t17_vias(public.t17_c('norte')) = '0/1/1/6/0', 'aB: nadie pendiente: ' || public.t17_vias(public.t17_c('norte'));
  assert (select count(*) from public.circle_public_keys(public.t17_c('norte'))
           where member_id = '17b00000-0000-4000-8000-000000000009') = 0, 'Zeta no sale entre las públicas con derecho';
  raise notice 'OK · T-03: a una empresa nueva la completa un ADMIN que la votó; Zeta, sin voto, nunca';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 4 · Sin derecho de precio, nada por ninguna vía (I-K7, D-5)
-- -----------------------------------------------------------------------------
select public.t17_como('17b00000-0000-4000-8000-000000000008');  -- aF, de fuera
do $$ begin
  assert public.t17_vias(public.t17_c('norte')) = '0/0/0/0/0', 'F, de fuera: ' || public.t17_vias(public.t17_c('norte'));
end $$;
reset role;
select public.t17_como('17b00000-0000-4000-8000-000000000007');  -- aE, socia de A solo en Sur
do $$ begin
  assert public.t17_vias(public.t17_c('norte')) = '0/0/0/0/0', 'E no ve Norte: ' || public.t17_vias(public.t17_c('norte'));
end $$;
reset role;
update public.circle_members set suspended_since = now()
 where circle_id = public.t17_c('norte') and org_id = '17a00000-0000-4000-8000-000000000003';
select public.t17_como('17b00000-0000-4000-8000-000000000005');  -- aC, suspendida por impago
do $$ begin
  assert public.t17_vias(public.t17_c('norte')) = '0/0/0/0/0', 'C suspendida: ' || public.t17_vias(public.t17_c('norte'));
end $$;
reset role;
update public.circle_members set suspended_since = null
 where circle_id = public.t17_c('norte') and org_id = '17a00000-0000-4000-8000-000000000003';
update public.circles set status = 'SUSPENDIDO' where id = public.t17_c('norte');
select public.t17_como('17b00000-0000-4000-8000-000000000003');  -- aB, con Norte SUSPENDIDO
do $$ begin
  assert public.t17_vias(public.t17_c('norte')) = '0/0/0/0/0', 'Norte SUSPENDIDO: ' || public.t17_vias(public.t17_c('norte'));
end $$;
reset role;
update public.circles set status = 'ACTIVO' where id = public.t17_c('norte');
do $$ begin
  assert (select key_version from public.circles where id = public.t17_c('norte')) = 1
     and not (select key_rotation_pending from public.circles where id = public.t17_c('norte')),
    'suspender no rota (Q-3)';
  raise notice 'OK · I-K7: de fuera, de otro círculo, suspendida o con el círculo SUSPENDIDO, cero filas por las cinco vías';
end $$;

-- -----------------------------------------------------------------------------
-- 5 · Escribir la tarifa: solo la propia, con la versión vigente y la marca de la base (D-4, E-1, I-K5)
-- -----------------------------------------------------------------------------
select public.t17_como('17b00000-0000-4000-8000-000000000002');  -- eA
select public.t17_falla($q$select public.write_circle_prices(public.t17_c('norte'), 1, now(),
  public.t17_fila('62052RS', 'SKF', 64))$q$, 'texto cifrado sin rellenar a 64 bytes');
select public.t17_falla($q$select public.write_circle_prices(public.t17_c('norte'), 1, now(),
  public.t17_fila('6205-2RS', 'SKF'))$q$, 'referencia sin normalizar');
select public.t17_falla($q$select public.write_circle_prices(public.t17_c('norte'), 1, now(),
  public.t17_fila('62052RS', 'skf'))$q$, 'marca sin normalizar');
select public.t17_falla($q$select public.write_circle_prices(public.t17_c('norte'), 1, now() + interval '1 minute',
  public.t17_fila('62052RS', 'SKF'))$q$, 'marca de tiempo futura');
select public.t17_falla($q$select public.write_circle_prices(public.t17_c('norte'), 1, now() - interval '1 hour',
  public.t17_fila('62052RS', 'SKF'))$q$, 'marca de tiempo de hace una hora');
do $$
begin
  assert public.circle_price_stamp() = now(), 'la marca la da la base';
  assert public.write_circle_prices(public.t17_c('norte'), 1, now() - interval '10 minutes',
    public.t17_fila('62052RS', 'SKF')) = 1, 'eA escribe el precio de 6205-2RS SKF en Norte';
  assert (select updated_by_member_id from public.circle_prices
           where circle_id = public.t17_c('norte') and part_key = '62052RS') = '17b00000-0000-4000-8000-000000000002',
    'el autor lo pone la base';
  assert (select owner_org_id from public.circle_prices
           where circle_id = public.t17_c('norte') and part_key = '62052RS') = '17a00000-0000-4000-8000-000000000001',
    'la dueña es la empresa de quien escribe';
  assert public.write_circle_prices(public.t17_c('norte'), 1, now() - interval '5 minutes',
    public.t17_fila('62052RS', 'SKF')) = 1, 'eA lo actualiza con una marca posterior';
end
$$;
select public.t17_falla($q$select public.write_circle_prices(public.t17_c('norte'), 1, now() - interval '8 minutes',
  public.t17_fila('62052RS', 'SKF'))$q$, 'sobrescribir con una marca anterior a la que hay');
reset role;

select public.t17_como('17b00000-0000-4000-8000-000000000003');  -- aB, socia de A en Norte
do $$
declare antes text;
begin
  antes := (select md5(string_agg(p::text, '|')) from public.circle_prices p where circle_id = public.t17_c('norte'));
  assert (select count(*) from public.circle_prices where circle_id = public.t17_c('norte')) = 1, 'B ve el precio de A';
  update public.circle_prices set price_iv = decode(repeat('00', 12), 'hex') where circle_id = public.t17_c('norte');
  delete from public.circle_prices where circle_id = public.t17_c('norte');
exception when insufficient_privilege then
  raise notice 'OK · rechazado: B modifica por SQL directo el precio de A (%)', sqlerrm;
end
$$;
do $$
declare antes text;
begin
  antes := (select md5(string_agg(p::text, '|')) from public.circle_prices p where circle_id = public.t17_c('norte'));
  assert public.delete_circle_prices(public.t17_c('norte'),
    '[{"part_key": "62052RS", "brand_key": "SKF"}]') = 0, 'B no borra el precio de A por RPC';
  assert public.reencrypt_circle_prices(public.t17_c('norte'), jsonb_build_array(jsonb_build_object(
    'part_key', '62052RS', 'brand_key', 'SKF', 'from_version', 1,
    'ciphertext', repeat('00', 80), 'iv', repeat('00', 12)))) = 0, 'B no recifra el precio de A';
  -- Lo que B escribe es de B, aunque sea la misma referencia.
  assert public.write_circle_prices(public.t17_c('norte'), 1, now(), public.t17_fila('62052RS', 'SKF')) = 1, 'B escribe el suyo';
  assert (select md5(string_agg(p::text, '|')) from public.circle_prices p
           where circle_id = public.t17_c('norte') and owner_org_id = '17a00000-0000-4000-8000-000000000001') = antes,
    'el precio de A no ha cambiado';
  raise notice 'OK · I-K5: B no escribe, recifra ni borra el precio de A; lo que escribe es suyo';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 6 · Rama TARIFA: Sur solo ve lo que está en la tarifa de Sur (0085 decisión 1, E-1, E-5)
-- -----------------------------------------------------------------------------
select public.t17_como('17b00000-0000-4000-8000-000000000007');  -- aE
do $$ begin
  assert public.t17_lineas_de_a() = '', 'E, socia en Sur (TARIFA) sin tarifa, no ve líneas de A: ' || public.t17_lineas_de_a();
  assert not app.line_visible_in_scope('17e00000-0000-4000-8000-000000000001', public.t17_c('sur')),
    'sin tarifa, la línea no está en el ámbito de Sur';
end $$;
reset role;
select public.t17_como('17b00000-0000-4000-8000-000000000001');  -- aA
select public.rotate_circle_key(public.t17_c('sur'), 1, repeat('c3', 32),
  public.t17_env(array['17b00000-0000-4000-8000-000000000001', '17b00000-0000-4000-8000-000000000002',
                       '17b00000-0000-4000-8000-000000000007']::uuid[]));
select public.write_circle_prices(public.t17_c('sur'), 1, now(), public.t17_fila('62052RS', 'SKF'));
reset role;
select public.t17_como('17b00000-0000-4000-8000-000000000007');  -- aE
do $$ begin
  assert public.t17_lineas_de_a() = 'ES:6205-2RS,PT:6205-2RS',
    'E ve las dos líneas de 6205-2RS SKF (dos almacenes, un precio) y no la 6306: ' || public.t17_lineas_de_a();
  assert app.line_visible_in_scope('17e00000-0000-4000-8000-000000000002', public.t17_c('sur')), 'la de Portugal, en Sur';
  assert not app.line_visible_in_scope('17e00000-0000-4000-8000-000000000003', public.t17_c('sur')), 'la 6306, no';
  assert app.can_view_inventory_of('17a00000-0000-4000-8000-000000000001'), 'E ve parte del inventario de A';
  assert '17a00000-0000-4000-8000-000000000001'::uuid in (select app.visible_inventory_owner_ids()),
    'A entra en el prefiltro de la búsqueda de E';
  assert (select count(*) from public.circle_prices where circle_id = public.t17_c('sur')) = 1, 'E ve el precio de Sur';
  assert (select count(*) from public.circle_prices where circle_id = public.t17_c('norte')) = 0, 'y ninguno de Norte (E-6)';
end $$;
reset role;
-- El precio sobrevive a la recarga del stock: la línea se borra y vuelve con otro id (E-1, E-3).
update public.inventory_lines set status = 'DELETED' where id = '17e00000-0000-4000-8000-000000000001';
insert into public.inventory_lines (id, org_id, part_number, brand, quantity, status, location_country) values
  ('17e00000-0000-4000-8000-000000000004', '17a00000-0000-4000-8000-000000000001', '6205 2RS', 'skf ', 80, 'PUBLISHED', 'ES');
select public.t17_como('17b00000-0000-4000-8000-000000000007');  -- aE
do $$ begin
  assert public.t17_lineas_de_a() = 'ES:6205 2RS,PT:6205-2RS',
    'la línea nueva se ve en Sur sin volver a cargar el precio: ' || public.t17_lineas_de_a();
  assert (select count(*) from public.circle_prices where circle_id = public.t17_c('sur')) = 1, 'la tarifa sigue ahí';
  raise notice 'OK · TARIFA: Sur ve solo lo que tiene precio en Sur, en los dos almacenes, y tras recargar el stock';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 7 · Salida: borra los precios de quien sale y marca la rotación (D-6, I-K11); versiones viejas (D-3)
-- -----------------------------------------------------------------------------
select public.t17_como('17b00000-0000-4000-8000-000000000005');  -- aC
select public.write_circle_prices(public.t17_c('norte'), 1, now(), public.t17_fila('NU216', 'FAG'));
select public.leave_circle(public.t17_c('norte'));
reset role;
do $$ begin
  assert (select count(*) from public.circle_prices
           where circle_id = public.t17_c('norte') and owner_org_id = '17a00000-0000-4000-8000-000000000003') = 0,
    'los precios de Gamma en Norte se borran al salir';
  assert (select count(*) from public.circle_prices where circle_id = public.t17_c('norte')) = 2, 'los de A y B siguen';
  assert (select key_rotation_pending from public.circles where id = public.t17_c('norte')), 'la salida marca la rotación';
  raise notice 'OK · D-6: la salida borra los precios de quien sale y marca la rotación';
end $$;

select public.t17_como('17b00000-0000-4000-8000-000000000002');  -- eA
select public.t17_falla($q$select public.write_circle_prices(public.t17_c('norte'), 1, now(), public.t17_fila('6306', 'FAG'))$q$,
  'escribir con la rotación pendiente (I-K11)');
select public.t17_falla($q$select public.reencrypt_circle_prices(public.t17_c('norte'), jsonb_build_array(jsonb_build_object(
  'part_key', '62052RS', 'brand_key', 'SKF', 'from_version', 1, 'ciphertext', repeat('11', 80), 'iv', repeat('11', 12))))$q$,
  'recifrar con la rotación pendiente');
select public.t17_falla($q$select public.rotate_circle_key(public.t17_c('norte'), 2, repeat('c4', 32),
  public.t17_env(array['17b00000-0000-4000-8000-000000000002', '17b00000-0000-4000-8000-000000000005']::uuid[]))$q$,
  'rotar envolviendo para Gamma, que ha salido (I-K2)');
do $$ begin
  assert public.rotate_circle_key(public.t17_c('norte'), 2, repeat('c4', 32), public.t17_env(array[
    '17b00000-0000-4000-8000-000000000001', '17b00000-0000-4000-8000-000000000002',
    '17b00000-0000-4000-8000-000000000003', '17b00000-0000-4000-8000-000000000004',
    '17b00000-0000-4000-8000-000000000006']::uuid[])) = 2, 'un EDITOR de una fundadora con la clave rota a la 2';
end $$;
reset role;

-- nA entra en Alpha: le falta la 2 y, como Alpha tiene precios en la 1, también la 1. Beta no tiene en la 1...
update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
 where id = '17b00000-0000-4000-8000-00000000000b';
select public.t17_como('17b00000-0000-4000-8000-000000000002');  -- eA
do $$ begin
  assert (select string_agg(version::text || ':' || needs_vote::text, ',' order by version)
            from public.circle_key_pending(public.t17_c('norte'))
           where member_id = '17b00000-0000-4000-8000-00000000000b') = '1:false,2:false',
    'nA está pendiente de la 1 y la 2, sin voto: ' || coalesce((select string_agg(version::text, ',')
       from public.circle_key_pending(public.t17_c('norte')) where member_id = '17b00000-0000-4000-8000-00000000000b'), '-');
  assert public.wrap_circle_key(public.t17_c('norte'), 1,
    public.t17_env(array['17b00000-0000-4000-8000-00000000000b'::uuid])) = 1, 'eA envuelve la 1 a nA';
  assert public.wrap_circle_key(public.t17_c('norte'), 2,
    public.t17_env(array['17b00000-0000-4000-8000-00000000000b'::uuid])) = 1, 'y la 2';
end $$;
reset role;
-- ...pero B sí tiene precio en la 1. A Delta, que no tiene ninguno, no se le envuelve la 1.
select public.t17_como('17b00000-0000-4000-8000-000000000001');  -- aA
select public.t17_falla($q$select public.wrap_circle_key(public.t17_c('norte'), 1,
  public.t17_env(array['17b00000-0000-4000-8000-000000000006'::uuid]))$q$,
  'envolver la versión 1 a Delta, que no tiene precios en ella');

-- Recifrar: A lo suyo, con la misma marca y el mismo autor; la tarifa pendiente cuenta en el resumen.
do $$
declare
  antes record;
  r record;
begin
  select updated_at, updated_by_member_id into antes from public.circle_prices
   where circle_id = public.t17_c('norte') and owner_org_id = '17a00000-0000-4000-8000-000000000001';
  select * into r from public.circle_price_summary() where circle_id = public.t17_c('norte');
  assert r.priced = 1 and r.pending = 1, format('resumen de A en Norte antes de recifrar: %s', r);
  assert r.without_stock = 0, 'la 6205-2RS SKF tiene stock';
  assert public.reencrypt_circle_prices(public.t17_c('norte'), jsonb_build_array(jsonb_build_object(
    'part_key', '62052RS', 'brand_key', 'SKF', 'from_version', 1,
    'ciphertext', repeat('11', 80), 'iv', repeat('11', 12)))) = 1, 'A recifra su precio a la 2';
  assert public.reencrypt_circle_prices(public.t17_c('norte'), jsonb_build_array(jsonb_build_object(
    'part_key', '62052RS', 'brand_key', 'SKF', 'from_version', 1,
    'ciphertext', repeat('22', 80), 'iv', repeat('22', 12)))) = 0, 'reanudar no recifra dos veces';
  assert (select key_version from public.circle_prices
           where circle_id = public.t17_c('norte') and owner_org_id = '17a00000-0000-4000-8000-000000000001') = 2, 'en la 2';
  assert (select (updated_at, updated_by_member_id) = (antes.updated_at, antes.updated_by_member_id)
            from public.circle_prices
           where circle_id = public.t17_c('norte') and owner_org_id = '17a00000-0000-4000-8000-000000000001'),
    'el recifrado conserva la marca de tiempo y el autor';
  assert (select key_version from public.circle_prices
           where circle_id = public.t17_c('norte') and owner_org_id = '17a00000-0000-4000-8000-000000000002') = 1,
    'el de B sigue en la 1: cada empresa recifra lo suyo (Q-5)';
  select * into r from public.circle_price_summary() where circle_id = public.t17_c('norte');
  assert r.pending = 0, 'recifrado, nada pendiente';
  raise notice 'OK · D-6 paso 3: cada empresa recifra lo suyo, con la misma marca y el mismo autor, y se reanuda';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 8 · La readmitida no recibe el pasado (I-K10, §12 hallazgo 2)
-- -----------------------------------------------------------------------------
-- Gamma (X) ya salió y la clave rotó a la 2. Ahora sale Delta (Y) y rota a la 3; Gamma vuelve por admisión.
select public.t17_como('17b00000-0000-4000-8000-000000000006');  -- aD
select public.leave_circle(public.t17_c('norte'));
reset role;
select public.t17_como('17b00000-0000-4000-8000-000000000003');  -- aB
select public.rotate_circle_key(public.t17_c('norte'), 3, repeat('c5', 32), public.t17_env(array[
  '17b00000-0000-4000-8000-000000000001', '17b00000-0000-4000-8000-000000000002',
  '17b00000-0000-4000-8000-000000000003', '17b00000-0000-4000-8000-000000000004',
  '17b00000-0000-4000-8000-00000000000b']::uuid[]));
reset role;
-- La readmisión, como la deja `circle_close_motions`: admisión APROBADA con el SI de A, y joined_at nuevo. Las
-- envolturas que Gamma tuvo antes de salir son de antes de volver.
update public.circle_key_wraps set created_at = now() - interval '1 day'
 where recipient_member_id = '17b00000-0000-4000-8000-000000000005';
with adm as (
  insert into public.circle_admissions (circle_id, org_id, proposed_by_org_id, proposed_by_member_id, status, closed_at)
  values (public.t17_c('norte'), '17a00000-0000-4000-8000-000000000003', '17a00000-0000-4000-8000-000000000001',
          '17b00000-0000-4000-8000-000000000001', 'APROBADA', now())
  returning id
)
insert into public.circle_admission_votes (admission_id, circle_id, voter_org_id, voter_member_id, vote)
select adm.id, public.t17_c('norte'), '17a00000-0000-4000-8000-000000000001', '17b00000-0000-4000-8000-000000000001', 'SI'
  from adm;
update public.circle_members
   set status = 'ACTIVA', via = 'ADMISION', joined_at = now(), left_at = null, exit_reason = null
 where circle_id = public.t17_c('norte') and org_id = '17a00000-0000-4000-8000-000000000003';

select public.t17_como('17b00000-0000-4000-8000-000000000003');  -- aB, que no votó a Gamma
do $$ begin
  assert (select string_agg(version::text || ':' || needs_vote::text, ',')
            from public.circle_key_pending(public.t17_c('norte'))
           where member_id = '17b00000-0000-4000-8000-000000000005') = '3:true',
    'Gamma está pendiente solo de la vigente, y con voto';
end $$;
select public.t17_falla($q$select public.wrap_circle_key(public.t17_c('norte'), 3,
  public.t17_env(array['17b00000-0000-4000-8000-000000000005'::uuid]))$q$,
  'un ADMIN que no votó a Gamma le entrega la clave');
reset role;
select public.t17_como('17b00000-0000-4000-8000-000000000001');  -- aA, que votó SI
select public.t17_falla($q$select public.wrap_circle_key(public.t17_c('norte'), 2,
  public.t17_env(array['17b00000-0000-4000-8000-000000000005'::uuid]))$q$,
  'entregar a Gamma la 2, del tiempo en que estuvo fuera (I-K10)');
select public.t17_falla($q$select public.wrap_circle_key(public.t17_c('norte'), 1,
  public.t17_env(array['17b00000-0000-4000-8000-000000000005'::uuid]))$q$,
  'entregar a Gamma la 1, cuyos precios se borraron al salir (I-K10)');
do $$ begin
  assert public.wrap_circle_key(public.t17_c('norte'), 3,
    public.t17_env(array['17b00000-0000-4000-8000-000000000005'::uuid])) = 1, 'aA, que la votó, le entrega la 3';
  assert not exists (select 1 from public.circle_key_pending(public.t17_c('norte'))
                      where member_id = '17b00000-0000-4000-8000-000000000005'), 'Gamma ya no está pendiente';
  raise notice 'OK · I-K10: la readmitida recibe solo la vigente, y solo de quien la votó';
end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 9 · Reparación: cada cual anula solo la suya y vuelve a pendiente (D-2, circle-key-repair)
-- -----------------------------------------------------------------------------
select public.t17_como('17b00000-0000-4000-8000-000000000001');  -- aA
do $$ begin
  assert public.reject_circle_wrap(public.t17_c('norte'), 3), 'aA anula la suya';
  assert not public.reject_circle_wrap(public.t17_c('norte'), 3), 'una segunda vez no queda nada que anular';
end $$;
reset role;
select public.t17_como('17b00000-0000-4000-8000-000000000004');  -- eB
do $$ begin
  assert public.reject_circle_wrap(public.t17_c('norte'), 3), 'eB anula su envoltura de la 3';
  assert exists (select 1 from public.circle_key_pending(public.t17_c('norte'))
                  where member_id = '17b00000-0000-4000-8000-000000000004' and version = 3 and not needs_vote),
    'eB vuelve a pendiente, sin voto: su empresa tenía la clave';
end $$;
select public.t17_falla($q$delete from public.circle_key_wraps where recipient_member_id = '17b00000-0000-4000-8000-000000000003'$q$,
  'borrar por DELETE directo la envoltura de otra persona');
reset role;
do $$ begin
  assert (select count(*) from public.circle_key_wraps where circle_id = public.t17_c('norte') and version = 3
           and recipient_member_id = '17b00000-0000-4000-8000-000000000003') = 1, 'la de aB sigue';
  assert (select count(*) from public.circle_key_wraps where circle_id = public.t17_c('norte') and version = 3
           and recipient_member_id = '17b00000-0000-4000-8000-000000000001') = 0, 'aA anuló la suya';
  raise notice 'OK · circle-key-repair: cada persona anula solo la suya y vuelve a pendiente';
end $$;

-- -----------------------------------------------------------------------------
-- 10 · Rotación cada 90 días (Q-6)
-- -----------------------------------------------------------------------------
update public.circle_keys set created_at = now() - interval '91 days' where circle_id = public.t17_c('sur');
do $$ begin
  assert app.circle_mark_periodic_rotation() = 1, 'marca un círculo';
  assert (select key_rotation_pending from public.circles where id = public.t17_c('sur')), 'Sur, con la 1 de hace 91 días, rota';
  assert not (select key_rotation_pending from public.circles where id = public.t17_c('norte')), 'Norte, recién rotado, no';
  assert app.circle_mark_periodic_rotation() = 0, 'una segunda pasada no marca nada';
  raise notice 'OK · Q-6: la base marca la rotación cuando la versión vigente cumple 90 días';
end $$;

-- -----------------------------------------------------------------------------
-- 11 · Aviso a los ADMIN de quién recibe la clave (0090; ADR-005 D-3, T-03)
-- -----------------------------------------------------------------------------
-- eA envolvió a nA en §7, y aB a Delta en §3. Cada ADMIN ve a las personas de SU empresa, una vez por círculo.
select public.t17_como('17b00000-0000-4000-8000-000000000001');  -- aA
do $$ begin
  assert (select count(*) from public.circle_key_receipts()
           where recipient_member_id = '17b00000-0000-4000-8000-00000000000b' and circle_id = public.t17_c('norte')) = 1,
    'aA ve una sola vez a nA en Norte, aunque recibió la 1 y la 2';
  assert (select wrapped_by_org_name from public.circle_key_receipts()
           where recipient_member_id = '17b00000-0000-4000-8000-00000000000b') = 'Diecisiete Alpha',
    'y quién se la envolvió: la empresa, no la persona';
  assert not exists (select 1 from public.circle_key_receipts() r
                      join public.members m on m.id = r.recipient_member_id
                     where m.org_id <> '17a00000-0000-4000-8000-000000000001'),
    'aA no ve a personas de otras empresas';
  assert (select count(*) from public.circle_key_receipts(now() + interval '1 second')) = 0, 'p_since filtra';
end $$;
reset role;
select public.t17_como('17b00000-0000-4000-8000-000000000002');  -- eA, EDITOR
do $$ begin
  assert (select count(*) from public.circle_key_receipts()) = 0, 'un EDITOR no obtiene avisos';
end $$;
reset role;
select public.t17_como('17b00000-0000-4000-8000-000000000006');  -- aD
do $$ begin
  assert (select wrapped_by_org_name from public.circle_key_receipts()
           where recipient_member_id = '17b00000-0000-4000-8000-000000000006' and circle_id = public.t17_c('norte'))
         = 'Diecisiete Beta', 'Delta sabe que su clave de Norte se la envolvió Beta, que la votó';
  raise notice 'OK · 0090: cada ADMIN ve quién de su empresa recibe la clave y qué empresa se la envolvió';
end $$;
reset role;

rollback;

do $$ begin raise notice 'OK · 17_precio_por_circulo: todo en verde'; end $$;
