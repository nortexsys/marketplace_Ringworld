-- =============================================================================
-- 35 · Lo que exige una persona (0111, ADR-006 D-4)
-- =============================================================================
-- Aquí NO vale la sustitución del banco: se repone la `app.person_session()` de verdad y cada caso se ejecuta con la
-- conexión que le toca, con `set session authorization`: `authenticator` para una persona y `ringworld_api` para la
-- API. I-P1, I-P13, I-P17, N-1, N-3, N-4, N-9, N-16.
-- =============================================================================

create or replace function app.person_session()
returns boolean language sql stable as $$ select session_user = 'authenticator'; $$;

do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    create role authenticator nologin noinherit;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'rol_tecnico_futuro') then
    create role rol_tecnico_futuro nologin;
  end if;
end
$$;
grant anon, authenticated, service_role to authenticator;
grant usage on schema public to authenticator, ringworld_api, rol_tecnico_futuro;

create function public.t35(p_n int) returns uuid language sql immutable strict as $$
  select format('35000000-0000-4000-8000-%s', lpad(p_n::text, 12, '0'))::uuid;
$$;

-- 1 = empresa cliente (miembro 11) · 2 = empresa proveedora (miembro 21) · 31 = credencial de la cliente
do $$
declare i int;
begin
  insert into public.organizations (id, name, country, continent, status, market_access) values
    (public.t35(1), 'Treinta y cinco Cliente', 'ES', 'EU', 'APPROVED', true),
    (public.t35(2), 'Treinta y cinco Proveedora', 'ES', 'EU', 'APPROVED', true);
  foreach i in array array[11, 21] loop
    insert into auth.users (id, email) values (public.t35(i), format('m%s@t35.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (public.t35(i), public.t35(i / 10), format('m%s@t35.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id in (public.t35(11), public.t35(21));
  insert into public.technical_principals (id, org_id, kind, name, state, secret_hash, expires_at)
  values (public.t35(31), public.t35(1), 'CREDENCIAL', 'ERP 35', 'ACTIVO', sha256('t35'), now() + interval '1 day');
  insert into public.threads (id, org_low_id, org_high_id, created_by_org_id)
  values (public.t35(41), least(public.t35(1), public.t35(2)), greatest(public.t35(1), public.t35(2)), public.t35(1));
  -- La consulta inicial es de la cliente, escrita por su credencial y sin comentario.
  insert into public.thread_items (id, thread_id, sender_org_id, sender_principal_id, item_type, part_number, brand,
                                   estado_consulta, quantity)
  values (public.t35(51), public.t35(41), public.t35(1), public.t35(31), 'CONSULTA', '6205-2RS', 'SKF', 'Pendiente', 40);
  -- Dos ofertas de la proveedora y una contraoferta escrita por un sistema de la cliente.
  insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, part_number, brand,
                                   quantity, estado_oferta, responds_to_item_id, content_ciphertext, content_iv)
  select public.t35(n), public.t35(41), public.t35(2), public.t35(21), 'OFERTA', '6205-2RS', 'SKF', 40, 'Pendiente',
         public.t35(51), decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex')
    from unnest(array[61, 62]) n;
  insert into public.thread_items (id, thread_id, sender_org_id, sender_principal_id, item_type, part_number, brand,
                                   quantity, estado_oferta, responds_to_item_id, content_ciphertext, content_iv)
  values (public.t35(63), public.t35(41), public.t35(1), public.t35(31), 'OFERTA', '6205-2RS', 'SKF', 40, 'Pendiente',
          public.t35(51), decode(repeat('c1', 64), 'hex'), decode(repeat('0f', 12), 'hex'));
end
$$;

-- Ejecuta `p_sql` con la conexión `p_conexion`, con `p_miembro` puesto en los claims y, si se pide, con el rol
-- `authenticated`. Devuelve 'ok' o el mensaje del error. Todo se deshace salvo que `p_guardar`.
create function public.t35_corre(p_conexion text, p_miembro int, p_rol text, p_sql text, p_guardar boolean default false)
returns text language plpgsql as $$
declare v text := 'ok';
begin
  begin
    execute format('set session authorization %I', p_conexion);
    perform set_config('request.jwt.claim.sub', coalesce(public.t35(p_miembro)::text, ''), true);
    if p_rol is not null then execute format('set local role %I', p_rol); end if;
    execute p_sql;
    execute 'reset role';
    execute 'reset session authorization';
    if not p_guardar then raise exception 'deshacer' using errcode = 'RW999'; end if;
  exception
    when sqlstate 'RW999' then v := 'ok';
    when others then v := sqlerrm;
  end;
  execute 'reset session authorization';
  perform set_config('request.jwt.claim.sub', '', true);
  return v;
end
$$;

-- Lo que podría hacer una función de `api` con un fallo: SECURITY DEFINER, del dueño, llamable por el rol de la API.
create function public.t35_como_dueno(p_miembro int, p_sql text) returns void
language plpgsql security definer as $$
begin
  if p_miembro is not null then
    perform set_config('request.jwt.claim.sub', public.t35(p_miembro)::text, true);
  end if;
  execute p_sql;
end
$$;
grant execute on function public.t35_como_dueno(int, text), public.t35(int) to ringworld_api, rol_tecnico_futuro;

create function public.t35_falla(p_que text, p_res text, p_texto text) returns void language plpgsql as $$
begin
  if p_res = 'ok' then raise exception 'DEBIA FALLAR y paso: %', p_que; end if;
  if position(p_texto in p_res) = 0 then
    raise exception 'Falló, pero por otra cosa: % (esperaba «%», dio «%»)', p_que, p_texto, p_res;
  end if;
  raise notice 'OK · rechazado: %', p_que;
end
$$;

do $$
declare
  acepta61 text := $q$update public.thread_items set estado_oferta = 'Aceptada' where id = public.t35(61)$q$;
  api61    text := $q$select public.t35_como_dueno(11, $x$update public.thread_items set estado_oferta = 'Aceptada' where id = public.t35(61)$x$)$q$;
  r text;
begin
  -- I-P1 · nadie que no sea una persona de la empresa que la recibe.
  perform public.t35_falla('I-P1: postgres sin persona', public.t35_corre('postgres', null, null, acepta61), 'exige una persona');
  perform public.t35_falla('I-P1: postgres con una identidad puesta a mano', public.t35_corre('postgres', 11, null, acepta61), 'exige una persona');
  perform public.t35_falla('I-P1: postgres haciéndose authenticated', public.t35_corre('postgres', 11, 'authenticated', acepta61), 'exige una persona');
  perform public.t35_falla('I-P1: la clave de servicio', public.t35_corre('authenticator', null, 'service_role', acepta61), 'exige una persona');
  perform public.t35_falla('I-P1: la API, por una función de dueño con la identidad de la cliente puesta', public.t35_corre('ringworld_api', null, null, api61), 'lo mueve una persona');
  perform public.t35_falla('N-9: un rol técnico que no existía al escribir el disparador', public.t35_corre('rol_tecnico_futuro', null, null, api61), 'lo mueve una persona');
  perform public.t35_falla('I-P1: la persona de la empresa que la emitió', public.t35_corre('authenticator', 21, 'authenticated', acepta61), 'la decide quien la recibe');

  -- I-P1 · tampoco creando.
  perform public.t35_falla('I-P1: la API crea una oferta ya aceptada', public.t35_corre('ringworld_api', null, null,
    $q$select public.t35_como_dueno(11, $x$insert into public.thread_items (thread_id, sender_org_id, sender_member_id, item_type, part_number, brand, estado_oferta, content_ciphertext, content_iv)
       values (public.t35(41), public.t35(2), public.t35(21), 'OFERTA', 'X', 'Y', 'Aceptada', '\xc1', decode(repeat('0f', 12), 'hex'))$x$)$q$), 'nace');
  perform public.t35_falla('I-P1: la clave de servicio crea una oferta ya aceptada', public.t35_corre('authenticator', null, 'service_role',
    $q$insert into public.thread_items (thread_id, sender_org_id, sender_member_id, item_type, part_number, brand, estado_oferta, content_ciphertext, content_iv)
       values (public.t35(41), public.t35(2), public.t35(21), 'OFERTA', 'X', 'Y', 'Aceptada', '\xc1', decode(repeat('0f', 12), 'hex'))$q$), 'nace');

  -- D-10 · rechazar tampoco lo hace una máquina.
  perform public.t35_falla('D-10: la API rechaza una oferta', public.t35_corre('ringworld_api', null, null,
    $q$select public.t35_como_dueno(11, $x$update public.thread_items set estado_oferta = 'Rechazada' where id = public.t35(61)$x$)$q$), 'lo mueve una persona');

  -- N-3 · la contraoferta de un sistema de la cliente no la acepta ni una persona de la proveedora.
  perform public.t35_falla('N-3: aceptar la contraoferta de un sistema de la compradora', public.t35_corre('authenticator', 21, 'authenticated',
    $q$update public.thread_items set estado_oferta = 'Aceptada' where id = public.t35(63)$q$), 'nadie de ella la ha confirmado');

  -- I-P17 / N-1 · la API no reescribe lo escrito.
  perform public.t35_falla('N-1: la API cambia la cantidad de una oferta', public.t35_corre('ringworld_api', null, null,
    $q$select public.t35_como_dueno(null, $x$update public.thread_items set quantity = 1 where id = public.t35(61)$x$)$q$), 'no se reescribe');
  perform public.t35_falla('N-1: la API cambia el contenido cifrado', public.t35_corre('ringworld_api', null, null,
    $q$select public.t35_como_dueno(null, $x$update public.thread_items set content_ciphertext = '\xdead' where id = public.t35(61)$x$)$q$), 'no se reescribe');
  perform public.t35_falla('N-1: la API cambia la autoría', public.t35_corre('ringworld_api', null, null,
    $q$select public.t35_como_dueno(null, $x$update public.thread_items set sender_member_id = null, sender_principal_id = public.t35(31) where id = public.t35(61)$x$)$q$), 'no se reescribe');
  perform public.t35_falla('N-1: la API cierra un hilo', public.t35_corre('ringworld_api', null, null,
    $q$select public.t35_como_dueno(null, $x$update public.threads set state = 'CERRADO SIN ACUERDO' where id = public.t35(41)$x$)$q$), 'no lo mueve un sistema');

  -- I-P13 · ningún pedido sin persona.
  perform public.t35_falla('I-P13: la API inserta un pedido de oferta', public.t35_corre('ringworld_api', null, null,
    $q$select public.t35_como_dueno(11, $x$insert into public.orders (origin, customer_org_id, supplier_org_id, offer_item_id, part_number, brand, quantity, content_ciphertext, content_iv)
       values ('OFERTA', public.t35(1), public.t35(2), public.t35(61), 'X', 'Y', 40, '\xc1', decode(repeat('0f', 12), 'hex'))$x$)$q$), 'nace de la aceptación');
  perform public.t35_falla('I-P13: postgres inserta un pedido directo', public.t35_corre('postgres', 11, null,
    $q$insert into public.orders (origin, customer_org_id, supplier_org_id, circle_id, part_number, brand, quantity, content_ciphertext, content_iv, client_request_id, price_row_ciphertext, price_row_iv, price_row_key_version, price_row_updated_at)
       values ('DIRECTO', public.t35(1), public.t35(2), public.t35(99), 'X', 'Y', 1, '\xc1', decode(repeat('0f', 12), 'hex'), gen_random_uuid(), '\xc2', decode(repeat('0f', 12), 'hex'), 1, now())$q$), 'lo hace una persona de la empresa cliente');

  -- Y la persona sí: acepta la 61 y nace su pedido, con la cliente que consultó.
  r := public.t35_corre('authenticator', 11, 'authenticated', acepta61, true);
  assert r = 'ok', 'la persona de la empresa que recibe no pudo aceptar: ' || r;
  assert (select (customer_org_id, supplier_org_id, quantity) = (public.t35(1), public.t35(2), 40)
            from public.orders where offer_item_id = public.t35(61)),
    'la aceptación de una persona no hizo nacer el pedido con sus partes';
  raise notice 'OK · I-P1: una persona de la empresa que la recibe acepta, y nace el pedido';

  -- N-16 · un pedido no se ata a una oferta aceptada en otra transacción. (Se envejece la marca: `now()` no avanza aquí.)
  update public.thread_items set estado_changed_at = now() - interval '1 hour' where id = public.t35(61);
  delete from public.orders where offer_item_id = public.t35(61);
  perform public.t35_falla('N-16: pedido de una oferta aceptada antes', public.t35_corre('authenticator', 11, null,
    $q$select public.t35_como_dueno(11, $x$insert into public.orders (origin, customer_org_id, supplier_org_id, offer_item_id, part_number, brand, quantity, content_ciphertext, content_iv)
       values ('OFERTA', public.t35(1), public.t35(2), public.t35(61), 'X', 'Y', 40, '\xc1', decode(repeat('0f', 12), 'hex'))$x$)$q$), 'nace de la aceptación');
end
$$;

grant execute on function public.t35_como_dueno(int, text), public.t35(int) to authenticator;

-- D-10 · cancelar un pedido tampoco lo hace una máquina; marcarlo entregado sí.
do $$
declare p uuid;
begin
  update public.thread_items set estado_oferta = 'Pendiente' where false;
  alter table public.orders disable trigger orders_needs_person;
  insert into public.orders (id, origin, customer_org_id, supplier_org_id, offer_item_id, part_number, brand, quantity,
                             shipment_number, content_ciphertext, content_iv)
  values (public.t35(71), 'OFERTA', public.t35(1), public.t35(2), public.t35(61), '6205-2RS', 'SKF', 40, 'ENV-35',
          '\xc1', decode(repeat('0f', 12), 'hex'));
  alter table public.orders enable trigger orders_needs_person;
  perform public.t35_falla('D-10: la API cancela un pedido', public.t35_corre('ringworld_api', null, null,
    $q$select public.t35_como_dueno(11, $x$update public.orders set status = 'CANCELADO' where id = public.t35(71)$x$)$q$), 'lo hace una persona');
  assert public.t35_corre('ringworld_api', null, null,
    $q$select public.t35_como_dueno(null, $x$update public.orders set status = 'ENTREGADO' where id = public.t35(71)$x$)$q$) = 'ok',
    'marcar entregado debía poder hacerlo un sistema';
  raise notice 'OK · D-10: cancelar es de persona; marcar entregado, también de sistema';
end
$$;

-- N-4 · la hora la pone la base cuando escribe una persona.
do $$
declare r text;
begin
  r := public.t35_corre('authenticator', 21, null,
    $q$select public.t35_como_dueno(21, $x$insert into public.thread_items (id, thread_id, sender_org_id, sender_member_id, item_type, created_at, part_number, brand, quantity, estado_oferta, content_ciphertext, content_iv)
       values (public.t35(64), public.t35(41), public.t35(2), public.t35(21), 'OFERTA', '2000-01-01', '6205-2RS', 'SKF', 1, 'Pendiente', '\xc1', decode(repeat('0f', 12), 'hex'))$x$)$q$, true);
  assert r = 'ok', 'no se pudo insertar la oferta de la prueba: ' || r;
  assert (select created_at > now() - interval '1 minute' from public.thread_items where id = public.t35(64)),
    'N-4: una oferta fechada en 2000 conservó su fecha';
  raise notice 'OK · N-4: la hora del elemento la pone la base';
end
$$;

-- N-1 en el catálogo: ninguna función de disparador conserva la exención antigua, sin mirar quién abrió la conexión.
do $$
declare sueltas text[];
begin
  select array_agg(n.nspname || '.' || p.proname) into sueltas
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('app', 'public') and p.prokind = 'f' and p.prorettype = 'trigger'::regtype
     and p.prosrc ~* 'if\s+current_user\s+(in\s*\(\s*''service_role''|=\s*''service_role'')'
     and p.proname <> 'guard_thread_state';
  assert sueltas is null, 'N-1: guardias que eximen por current_user sin mirar session_user: ' || array_to_string(sueltas, ', ');
  raise notice 'OK · N-1: todas las guardias miran quién abrió la conexión';
end
$$;

-- Lo que queda de la prueba no debe molestar a las siguientes, que simulan personas sobre `postgres`.
create or replace function app.person_session()
returns boolean language sql stable as $$
  select session_user = 'authenticator'
      or (session_user = 'postgres' and current_setting('role', true) = 'authenticated');
$$;

-- En Supabase, borrar un usuario lo hace el servicio de Auth con su propio rol, y la cascada pasa por los
-- disparadores de `members`. Cerrar la puerta a las máquinas no puede cerrársela a él.
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'supabase_auth_admin') then
    create role supabase_auth_admin nologin;
  end if;
end
$$;
grant usage on schema auth to supabase_auth_admin;
grant select, delete on auth.users to supabase_auth_admin;

insert into auth.users (id, email) values (public.t35(12), 'm12@t35.test');
insert into public.members (id, org_id, email, role, state)
values (public.t35(12), public.t35(1), 'm12@t35.test', 'EDITOR', 'PENDING_REVIEW');
set session authorization supabase_auth_admin;
delete from auth.users where id = public.t35(12);
reset session authorization;
do $$
begin
  assert not exists (select 1 from public.members where id = public.t35(12)), 'la baja de un usuario no llegó a members';
  raise notice 'OK · borrar un usuario desde Auth sigue llevándose su ficha de miembro';
end
$$;

do $$ begin raise notice '35 · PERSONA PARA ACEPTAR VERDE'; end $$;
