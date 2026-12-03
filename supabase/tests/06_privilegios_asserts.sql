-- =============================================================================
-- 06 · Invariantes de privilegios en `public` (F-192, va con 0071)
-- =============================================================================
-- Llamado desde run.sh justo después de 01_schema_smoke.sql (fase 1, base `postgres`).
-- El stub (`00_auth_stub.sql`) da a las tablas nuevas lo mismo que la plataforma.
--
-- No enumera tablas: mide REGLAS, así que una tabla nueva que nazca abierta lo
-- hace fallar sin que nadie se acuerde de añadirla aquí (F-136: una evidencia
-- que depende de que alguien se acuerde no es evidencia).
--
--   A. `anon` no tiene nada en ninguna tabla, vista, columna ni secuencia.
--   B. `authenticated` no tiene TRUNCATE, REFERENCES, TRIGGER ni MAINTAIN (Postgres 17) en nada.
--   C. Cada SELECT/INSERT/UPDATE/DELETE de `authenticated` sobre una tabla
--      (también por columna) lo usa al menos una política suya o de `public`
--      con ese comando o con ALL. Un privilegio sin política está muerto: o
--      sobra, o falta la política.
--   D. Las vistas son `security_invoker` y `authenticated` solo las lee.
--   E. Todas las tablas tienen RLS activa.
--   F. Las DEFAULT PRIVILEGES de `postgres` en `public` no regalan tablas ni
--      secuencias a `anon` ni a `authenticated`.
--   G. `anon` no ejecuta ninguna función de `public` (tampoco a través de PUBLIC).
--
-- Se lee de `relacl`/`attacl`/`pg_default_acl` y no de information_schema, que
-- filtra por los roles del que pregunta (F-146: privilegios, contra el catálogo).
-- =============================================================================

do $$
declare
  fallos text[] := '{}';
  r record;
begin
  -- A + B + C + D sobre privilegios de tabla y de vista
  for r in
    select c.relname, c.relkind, c.relrowsecurity, c.reloptions,
           pg_get_userbyid(a.grantee) as grantee, a.privilege_type as priv
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(c.relacl) a
    where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'S')
      and a.grantee <> 0
      and pg_get_userbyid(a.grantee) in ('anon', 'authenticated')
  loop
    if r.grantee = 'anon' then
      fallos := fallos || format('A: anon tiene %s en %s', r.priv, r.relname);
    elsif r.relkind = 'S' then
      fallos := fallos || format('A: authenticated tiene %s en la secuencia %s', r.priv, r.relname);
    elsif r.priv in ('TRUNCATE', 'REFERENCES', 'TRIGGER', 'MAINTAIN') then
      fallos := fallos || format('B: authenticated tiene %s en %s', r.priv, r.relname);
    elsif r.relkind in ('v', 'm') then
      if r.priv <> 'SELECT' then
        fallos := fallos || format('D: authenticated tiene %s en la vista %s', r.priv, r.relname);
      end if;
    elsif not exists (
      select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = r.relname
        and p.cmd in (r.priv, 'ALL')
        and p.roles && array['authenticated', 'public']::name[]
    ) then
      fallos := fallos || format('C: authenticated tiene %s en %s y ninguna política lo usa', r.priv, r.relname);
    end if;
  end loop;

  -- A + C sobre privilegios por columna (members los tiene)
  for r in
    select c.relname, att.attname, pg_get_userbyid(a.grantee) as grantee, a.privilege_type as priv
    from pg_attribute att
    join pg_class c on c.oid = att.attrelid
    join pg_namespace n on n.oid = c.relnamespace
    cross join lateral aclexplode(att.attacl) a
    where n.nspname = 'public' and att.attnum > 0 and not att.attisdropped
      and att.attacl is not null
      and pg_get_userbyid(a.grantee) in ('anon', 'authenticated')
  loop
    if r.grantee = 'anon' then
      fallos := fallos || format('A: anon tiene %s en %s.%s', r.priv, r.relname, r.attname);
    elsif not exists (
      select 1 from pg_policies p
      where p.schemaname = 'public' and p.tablename = r.relname
        and p.cmd in (r.priv, 'ALL')
        and p.roles && array['authenticated', 'public']::name[]
    ) then
      fallos := fallos || format('C: authenticated tiene %s en %s.%s y ninguna política lo usa',
                                 r.priv, r.relname, r.attname);
    end if;
  end loop;

  -- D: toda vista de public es security_invoker
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'v'
      and not coalesce('security_invoker=true' = any (c.reloptions), false)
  loop
    fallos := fallos || format('D: la vista %s no es security_invoker', r.relname);
  end loop;

  -- E: toda tabla de public tiene RLS
  for r in
    select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind in ('r', 'p') and not c.relrowsecurity
  loop
    fallos := fallos || format('E: la tabla %s no tiene RLS', r.relname);
  end loop;

  -- F: las tablas nuevas no nacen abiertas
  for r in
    select d.defaclobjtype as tipo, pg_get_userbyid(a.grantee) as grantee, a.privilege_type as priv
    from pg_default_acl d
    join pg_namespace n on n.oid = d.defaclnamespace
    cross join lateral aclexplode(d.defaclacl) a
    where n.nspname = 'public' and pg_get_userbyid(d.defaclrole) = 'postgres'
      and d.defaclobjtype in ('r', 'S')
      and pg_get_userbyid(a.grantee) in ('anon', 'authenticated')
  loop
    fallos := fallos || format('F: las %s nuevas nacen con %s para %s',
                               case r.tipo when 'r' then 'tablas' else 'secuencias' end, r.priv, r.grantee);
  end loop;

  -- G: anon no ejecuta nada de public (has_function_privilege cuenta también PUBLIC)
  for r in
    select p.oid::regprocedure::text as fn
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and has_function_privilege('anon', p.oid, 'EXECUTE')
      -- Las de una extensión no son nuestras (en el banco `pgcrypto` cae en public; en Supabase, en
      -- `extensions`), y `expect_fail`/`expect_denied` son ayudas de 01_schema_smoke.sql, sin migración.
      and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass
                        and d.objid = p.oid and d.deptype = 'e')
      and p.proname not in ('expect_fail', 'expect_denied')
  loop
    fallos := fallos || format('G: anon ejecuta %s', r.fn);
  end loop;

  if cardinality(fallos) > 0 then
    raise exception E'06 · privilegios: % fallo(s)\n  %', cardinality(fallos), array_to_string(fallos, E'\n  ');
  end if;
  raise notice '06 · privilegios: OK';
end
$$;

-- =============================================================================
-- T-23 · un miembro no cambia su rol, su ámbito ni su organización desde el cliente
-- =============================================================================
-- `MODELO-AMENAZAS-1.5.md` T-23 y §6. El estado ya lo prueba `01_schema_smoke.sql` (0038) y el
-- ámbito de un EDITOR sobre sí mismo, su línea 66. Faltaban el rol, la organización, el ADMIN
-- sobre otro miembro, la segunda guarda y cualquier RPC que abra el camino por detrás.
--
-- Hay tres guardas y se miden las tres:
--   H. Catálogo: en `members`, `authenticated` solo actualiza `public_key` y no inserta (0052, 0071).
--   I. Catálogo: ninguna función que `authenticated` pueda ejecutar escribe `role`,
--      `visibility_scope` ni `org_id` de `members`. Regla, no lista: una RPC nueva que lo haga
--      falla aquí sin que nadie la añada (F-136).
--   J. Conducta: los UPDATE directos se deniegan por privilegio; y si alguien concediera las
--      columnas, el disparador `app.guard_member_privileges` (0052) los sigue parando.
-- H e I llevan su ancla negativa: un cebo que la regla tiene que ver (F-047).
-- Todo lo que crea se deshace con `rollback`.

create function pg_temp.t23_columnas_abiertas() returns setof text
language sql stable as $$
  select 'H: authenticated tiene UPDATE en toda la tabla members'
   where has_table_privilege('authenticated', 'public.members', 'UPDATE')
  union all
  select 'H: authenticated tiene INSERT en members'
   where has_table_privilege('authenticated', 'public.members', 'INSERT')
  union all
  select format('H: authenticated tiene %s en members.%s', p.priv, a.attname)
    from pg_attribute a
    cross join (values ('UPDATE'), ('INSERT')) p(priv)
   where a.attrelid = 'public.members'::regclass and a.attnum > 0 and not a.attisdropped
     and has_column_privilege('authenticated', a.attrelid, a.attnum, p.priv)
     and not (p.priv = 'UPDATE' and a.attname = 'public_key');
$$;

create function pg_temp.t23_rpcs_que_escriben() returns setof text
language plpgsql stable as $$
declare
  r record; m text[]; clausula text;
begin
  for r in
    select p.oid::regprocedure::text as fn, p.prosrc
      from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname not in ('pg_catalog', 'information_schema') and n.nspname not like 'pg_temp%'
       and p.prorettype <> 'trigger'::regtype
       and has_function_privilege('authenticated', p.oid, 'EXECUTE')
       and not exists (select 1 from pg_depend d where d.classid = 'pg_proc'::regclass
                         and d.objid = p.oid and d.deptype = 'e')
  loop
    for m in select regexp_matches(r.prosrc, 'update\s+(?:public\.)?members\s+set\s+([^;]*)', 'gi') loop
      -- Solo la cláusula SET: `where ... role = 'ADMIN'` (0038) filtra, no escribe.
      clausula := (regexp_split_to_array(m[1], '\swhere\s', 'i'))[1];
      if clausula ~* '\m(role|visibility_scope|org_id)\M\s*=' then
        return next format('I: %s escribe members (%s)', r.fn, left(regexp_replace(clausula, '\s+', ' ', 'g'), 60));
      end if;
    end loop;
  end loop;
end;
$$;

-- H e I sobre el esquema tal cual
do $$
declare fallos text[];
begin
  select array_agg(x) into fallos
    from (select pg_temp.t23_columnas_abiertas() union all select pg_temp.t23_rpcs_que_escriben()) s(x);
  if fallos is not null then
    raise exception E'T-23 · % fallo(s)\n  %', cardinality(fallos), array_to_string(fallos, E'\n  ');
  end if;
  raise notice 'OK · T-23 H: en members, authenticated solo actualiza public_key';
  raise notice 'OK · T-23 I: ninguna función ejecutable por authenticated escribe role, visibility_scope ni org_id';
end
$$;

-- Anclas negativas: con un cebo de cada clase, las reglas tienen que verlo.
begin;
  grant update (role) on public.members to authenticated;
  create function public.t23_cebo() returns void
  language sql security definer set search_path = public, pg_temp as $$
    update public.members set role = 'ADMIN' where id = auth.uid();
  $$;
  grant execute on function public.t23_cebo() to authenticated;
  do $$
  begin
    assert exists (select 1 from pg_temp.t23_columnas_abiertas() x where x like '%members.role%'),
      'T-23 H: la regla no ve un UPDATE (role) concedido a authenticated';
    assert exists (select 1 from pg_temp.t23_rpcs_que_escriben() x where x like '%t23_cebo%'),
      'T-23 I: la regla no ve una RPC que escribe members.role';
    assert not exists (select 1 from pg_temp.t23_rpcs_que_escriben() x where x like '%activate_own_membership%'),
      'T-23 I: falso positivo con el WHERE de activate_own_membership (0038)';
    raise notice 'OK · T-23 H e I: las dos reglas ven su cebo y no confunden el WHERE con el SET';
  end
  $$;
rollback;

-- J · conducta, con una empresa propia (ADMIN y EDITOR) y otra a la que mudarse.
begin;
  insert into public.organizations (id, name, country, continent, status) values
    ('23000000-0000-0000-0000-00000000000a', 'T23 Casa',  'ES', 'EU', 'APPROVED'),
    ('23000000-0000-0000-0000-00000000000b', 'T23 Fuera', 'FR', 'EU', 'APPROVED');
  insert into auth.users (id, email) values
    ('a2300001-0000-0000-0000-000000000001', 'admin@t23.test'),
    ('a2300002-0000-0000-0000-000000000002', 'editor@t23.test');
  insert into public.members (id, org_id, email, state) values
    ('a2300001-0000-0000-0000-000000000001', '23000000-0000-0000-0000-00000000000a', 'admin@t23.test',  'ACTIVE');
  insert into public.members (id, org_id, email, state) values
    ('a2300002-0000-0000-0000-000000000002', '23000000-0000-0000-0000-00000000000a', 'editor@t23.test', 'ACTIVE');

  do $$
  begin
    assert (select role from public.members where id = 'a2300001-0000-0000-0000-000000000001') = 'ADMIN'
       and (select role from public.members where id = 'a2300002-0000-0000-0000-000000000002') = 'EDITOR',
      'T-23 J: la fixture no sale con ADMIN y EDITOR';
  end
  $$;

  -- J.1 · el EDITOR, sobre sí mismo
  select set_config('request.jwt.claim.sub', 'a2300002-0000-0000-0000-000000000002', true);
  set local role authenticated;
  select public.expect_denied(
    $q$update public.members set role = 'ADMIN' where id = 'a2300002-0000-0000-0000-000000000002'$q$,
    'T-23: un EDITOR no se hace ADMIN');
  select public.expect_denied(
    $q$update public.members set org_id = '23000000-0000-0000-0000-00000000000b' where id = 'a2300002-0000-0000-0000-000000000002'$q$,
    'T-23: un EDITOR no se muda de organización');
  -- Control positivo: la columna que sí tiene sigue abierta, así que lo de arriba no es «members cerrada».
  update public.members set public_key = public_key where id = 'a2300002-0000-0000-0000-000000000002';

  -- J.2 · el ADMIN, sobre otro miembro de su empresa
  select set_config('request.jwt.claim.sub', 'a2300001-0000-0000-0000-000000000001', true);
  select public.expect_denied(
    $q$update public.members set role = 'ADMIN' where id = 'a2300002-0000-0000-0000-000000000002'$q$,
    'T-23: un ADMIN no cambia el rol de otro miembro desde el cliente');
  select public.expect_denied(
    $q$update public.members set visibility_scope = 'ORG_METADATA' where id = 'a2300002-0000-0000-0000-000000000002'$q$,
    'T-23: un ADMIN no cambia el ámbito de otro miembro desde el cliente');
  select public.expect_denied(
    $q$update public.members set role = 'EDITOR' where id = 'a2300001-0000-0000-0000-000000000001'$q$,
    'T-23: un ADMIN no se cambia el rol a sí mismo');

  -- J.3 · segunda guarda: con las columnas concedidas por error, el disparador sigue parando.
  reset role;
  grant update (role, visibility_scope, org_id) on public.members to authenticated;
  select set_config('request.jwt.claim.sub', 'a2300002-0000-0000-0000-000000000002', true);
  set local role authenticated;
  do $$
  declare
    intento record;
  begin
    for intento in
      select * from (values
        ('role',             $q$update public.members set role = 'ADMIN' where id = auth.uid()$q$,
                             'members.role no se cambia desde el cliente'),
        ('visibility_scope', $q$update public.members set visibility_scope = 'ORG_METADATA' where id = auth.uid()$q$,
                             'members.visibility_scope no se cambia desde el cliente'),
        ('org_id',           $q$update public.members set org_id = '23000000-0000-0000-0000-00000000000b' where id = auth.uid()$q$,
                             'members.org_id es inmutable')
      ) v(columna, sentencia, mensaje)
    loop
      begin
        execute intento.sentencia;
        raise exception 'T-23 J.3: con UPDATE (%) concedido, el disparador no lo paró', intento.columna;
      exception when raise_exception then
        if sqlerrm not like intento.mensaje || '%' then
          raise exception 'T-23 J.3: % paró, pero no por el disparador: %', intento.columna, sqlerrm;
        end if;
      end;
    end loop;
    raise notice 'OK · T-23 J.3: con las columnas concedidas, guard_member_privileges para rol, ámbito y organización';
  end
  $$;

  -- Nada se movió.
  reset role;
  do $$
  begin
    assert (select (role, visibility_scope, org_id)::text from public.members where id = 'a2300002-0000-0000-0000-000000000002')
         = '(EDITOR,OWN,23000000-0000-0000-0000-00000000000a)',
      'T-23 J: el EDITOR acabó con otro rol, ámbito u organización';
    assert (select role from public.members where id = 'a2300001-0000-0000-0000-000000000001') = 'ADMIN',
      'T-23 J: el ADMIN acabó con otro rol';
    raise notice 'OK · T-23 J: rol, ámbito y organización no se mueven desde el cliente';
  end
  $$;
rollback;
