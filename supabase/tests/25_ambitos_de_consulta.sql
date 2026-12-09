-- =============================================================================
-- 25 · En qué ámbitos se puede consultar una línea (`0098`, `inquiry_scopes`)
-- =============================================================================
-- Tarea 4.6 de `add-trade-circles` (`circle-thread-scope#3`, ADR-004 D-6): una consulta sobre una línea «solo socios»
-- va a un hilo de un círculo que la pareja comparta, elegido por el usuario si hay varios. Quien decide si una línea
-- admite consulta de mercado o de un círculo es la base (`app.line_visible_in_scope` y `app.thread_scope_writable`,
-- `0086`/`0088`); `inquiry_scopes` se lo dice al cliente para que pinte «Solo socios» y pida el círculo, sin
-- reimplementar la regla. Que `create_inquiry` rechace la línea «solo socios» y `create_circle_inquiry` la acepte en
-- el círculo elegido ya lo prueba `16_hilos_por_circulo.sql`.
-- Se prueba como un miembro de verdad (rol `authenticated`, RLS encendida), en una transacción que se deshace.
-- Fixture propia: prefijo `25a` organizaciones, `25b` personas, `25e` líneas.
--
--   A Alfa (dueña de las líneas) · B Beta · C Gamma · op.  Norte (A, B) · Sur (A, B) · Este (A, C)
--   L1 pública · L2 «solo socios»
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  nombres text[] := array['Veinticinco Alfa', 'Veinticinco Beta', 'Veinticinco Gamma'];
  i int;
begin
  for i in 1 .. 3 loop
    insert into public.organizations (id, name, country, continent, status)
    values (format('25a00000-0000-4000-8000-00000000000%s', i)::uuid, nombres[i], 'ES', 'EU', 'APPROVED');
    insert into auth.users (id, email)
    values (format('25b00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@veinticinco.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (format('25b00000-0000-4000-8000-00000000000%s', i)::uuid,
            format('25a00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@veinticinco.test', i), 'EDITOR',
            'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', role = 'ADMIN', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like '25b00000-%';
  insert into auth.users (id, email) values ('25b00000-0000-4000-8000-0000000000ff', 'op@veinticinco.test');
  insert into public.platform_operators (id, full_name) values ('25b00000-0000-4000-8000-0000000000ff', 'Operador Veinticinco');
  insert into public.inventory_lines (id, org_id, part_number, brand, quantity, status, location_country) values
    ('25e00000-0000-4000-8000-000000000001', '25a00000-0000-4000-8000-000000000001', '6205-2RS', 'SKF', 100, 'PUBLISHED', 'ES'),
    ('25e00000-0000-4000-8000-000000000002', '25a00000-0000-4000-8000-000000000001', '6306', 'FAG', 30, 'PUBLISHED', 'ES');
  update public.inventory_lines set partners_only = true where id = '25e00000-0000-4000-8000-000000000002';
end
$$;

create function public.t25_como(p_i text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub',
                      case when p_i = 'op' then '25b00000-0000-4000-8000-0000000000ff'
                           else format('25b00000-0000-4000-8000-00000000000%s', p_i) end, true);
  execute 'set local role authenticated';
end;
$$;
create function public.t25_org(p_i int) returns uuid language sql as $$
  select format('25a00000-0000-4000-8000-00000000000%s', p_i)::uuid;
$$;
create function public.t25_c(p_clave text) returns uuid language sql as $$
  select current_setting('t25.' || p_clave)::uuid;
$$;
create function public.t25_circulo(p_clave text, p_nombre text, p_otras int[]) returns void language plpgsql as $$
declare i int;
begin
  perform public.t25_como('1');
  perform set_config('t25.' || p_clave,
                     public.create_circle(p_nombre, (select array_agg(public.t25_org(x)) from unnest(p_otras) x))::text,
                     false);
  reset role;
  perform public.t25_como('op');
  perform public.confirm_circle_payment(public.t25_c(p_clave), public.t25_org(1), current_date, null);
  foreach i in array p_otras loop
    perform public.confirm_circle_payment(public.t25_c(p_clave), public.t25_org(i), current_date, null);
  end loop;
  reset role;
  foreach i in array p_otras loop
    perform public.t25_como(i::text);
    perform public.accept_circle(public.t25_c(p_clave));
    reset role;
  end loop;
end;
$$;
-- Los ámbitos de una línea, como texto: «mercado» y los nombres de los círculos, en el orden que da la RPC.
create function public.t25_ambitos(p_linea int) returns text language sql as $$
  select coalesce(string_agg(coalesce(s.circle_name, 'mercado'), ',' order by s.ord), '')
    from (select q.circle_name, row_number() over () as ord
            from public.inquiry_scopes(array[format('25e00000-0000-4000-8000-00000000000%s', p_linea)::uuid]) q) s;
$$;
grant execute on function public.t25_como(text), public.t25_org(int), public.t25_c(text), public.t25_ambitos(int)
  to authenticated;

select public.t25_circulo('norte', 'Norte', array[2]);
select public.t25_circulo('sur', 'Sur', array[2]);
select public.t25_circulo('este', 'Este', array[3]);

-- -----------------------------------------------------------------------------
-- 1 · Línea pública: mercado primero y después los círculos compartidos; «solo socios»: solo los círculos
-- -----------------------------------------------------------------------------
select public.t25_como('2');
do $$
begin
  assert public.t25_ambitos(1) = 'mercado,Norte,Sur',
    format('B consulta L1 en mercado, Norte o Sur (da «%s»)', public.t25_ambitos(1));
  assert public.t25_ambitos(2) = 'Norte,Sur',
    format('B consulta L2, «solo socios», solo en Norte o Sur (da «%s»)', public.t25_ambitos(2));
  assert (select count(distinct line_id) from public.inquiry_scopes(array['25e00000-0000-4000-8000-000000000001',
            '25e00000-0000-4000-8000-000000000002']::uuid[])) = 2, 'varias líneas en una llamada';
  raise notice 'OK · circle-thread-scope#3: B ve mercado y sus círculos con A; «solo socios», solo los círculos';
end
$$;
reset role;

select public.t25_como('3');
do $$
begin
  assert public.t25_ambitos(1) = 'mercado,Este', format('C consulta L1 en mercado o Este (da «%s»)', public.t25_ambitos(1));
  assert public.t25_ambitos(2) = 'Este', format('C consulta L2 solo en Este (da «%s»)', public.t25_ambitos(2));
  raise notice 'OK · circle-thread-scope#3: cada empresa ve solo los círculos que comparte con la dueña';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 2 · Nada de lo que no toca: la línea propia, una que no existe, y el círculo donde B ya no está al día
-- -----------------------------------------------------------------------------
select public.t25_como('1');
do $$
begin
  assert public.t25_ambitos(1) = '', 'A no consulta su propia línea';
end
$$;
reset role;
select public.t25_como('2');
do $$
begin
  assert not exists (select 1 from public.inquiry_scopes(array['25e00000-0000-4000-8000-0000000000ff']::uuid[])),
    'una línea que no existe no da ámbitos';
  assert not exists (select 1 from public.inquiry_scopes(null)), 'sin líneas, nada';
end
$$;
reset role;
update public.circle_subscriptions set paid_until = now() - interval '1 day'
 where circle_id = public.t25_c('sur') and org_id = public.t25_org(2);
select app.circle_evaluate_expirations();
select public.t25_como('2');
do $$
begin
  assert public.t25_ambitos(2) = 'Norte', format('B, suspendida en Sur, consulta L2 solo en Norte (da «%s»)', public.t25_ambitos(2));
  raise notice 'OK · circle-thread-scope#3: ni la línea propia, ni la que no existe, ni un círculo sin estar al día';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 3 · Privilegios: autenticado sí, anónimo no
-- -----------------------------------------------------------------------------
do $$
begin
  assert has_function_privilege('authenticated', 'public.inquiry_scopes(uuid[])', 'EXECUTE'), 'authenticated la ejecuta';
  assert not has_function_privilege('anon', 'public.inquiry_scopes(uuid[])', 'EXECUTE'), 'anon no la ejecuta';
  assert not (select prosecdef from pg_proc where oid = 'public.inquiry_scopes(uuid[])'::regprocedure),
    'es security invoker: la RLS de inventory_lines y de circles decide qué líneas y qué nombres';
  raise notice 'OK · privilegios de inquiry_scopes';
end
$$;

\echo '25 · AMBITOS DE CONSULTA VERDE'

rollback;
