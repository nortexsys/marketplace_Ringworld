-- =============================================================================
-- 37 · Eventos, webhooks y la pantalla de integraciones (0114, 0115)
-- =============================================================================
-- Va después de 36 y usa su siembra: las cuatro empresas, sus miembros y sus credenciales. Cada bloque es su propia
-- transacción, porque `events.list` solo sirve eventos de transacciones ya cerradas.
-- =============================================================================

grant usage on schema public to ringworld_webhooks;

create function public.t37_como(p_miembro int, p_password_hace int default null) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', public.t36(p_miembro)::text, true);
  perform set_config('request.jwt.claims',
    case when p_password_hace is null then '{}'
         else json_build_object('amr', json_build_array(json_build_object(
                'method', 'password', 'timestamp', floor(extract(epoch from now())) - p_password_hace)))::text end, true);
  execute 'set local role authenticated';
end
$$;

create function public.t37_falla(p_sql text, p_que text, p_texto text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if position(p_texto in sqlerrm) = 0 then
      raise exception 'Falló, pero por otra cosa: % (esperaba «%», dio «%»)', p_que, p_texto, sqlerrm;
    end if;
    raise notice 'OK · rechazado: %', p_que;
    return;
  end;
  raise exception 'DEBIA FALLAR y paso: %', p_que;
end
$$;
grant execute on function public.t37_falla(text, text, text), public.t36(int) to authenticated;

-- El ADMIN de cada empresa es su primer miembro (0001). Se comprueba, porque todo lo de abajo depende de ello.
do $$ begin
  assert (select role from public.members where id = public.t36(11)) = 'ADMIN', 'el miembro 11 es el ADMIN de Alpha';
end $$;

-- ── Quién da permisos a un sistema (D-5) ─────────────────────────────────────
do $$
declare v uuid; h text := encode(sha256('secreto-de-pantalla'), 'hex');
begin
  perform public.t37_como(11);
  perform public.t37_falla(format($q$select public.integration_create_credential('ERP', %L)$q$, h),
    'crear una credencial sin contraseña reciente', 'Escribe tu contraseña');
  perform public.t37_como(11, 601);
  perform public.t37_falla(format($q$select public.integration_create_credential('ERP', %L)$q$, h),
    'crear una credencial con la contraseña de hace más de 10 minutos', 'Escribe tu contraseña');
  perform public.t37_falla($q$select public.integration_create_webhook('https://erp.example.com/avisos')$q$,
    'dar de alta un webhook con la contraseña caducada', 'Escribe tu contraseña');
  perform public.t37_como(11, 30);
  v := public.integration_create_credential('ERP de pantalla', h);
  execute 'reset role';
  assert (select actions from public.principal_mandates where principal_id = v) = array['read','search'], 'D-9: una credencial nace de solo lectura';
  assert (select expires_at between now() + interval '364 days' and now() + interval '367 days'
            from public.technical_principals where id = v), 'D-2: caduca en un año';
  raise notice 'OK · D-5: crear una credencial pide contraseña reciente, y nace de solo lectura';
end
$$;

do $$
declare v uuid := (select id from public.technical_principals where name = 'ERP de pantalla');
begin
  perform public.t37_como(11);
  perform public.t37_falla(format($q$select public.integration_set_mandate(%L, '{"actions":["read","search","order.deliver"]}')$q$, v),
    'ampliar el mandato sin contraseña', 'Escribe tu contraseña');
  assert public.integration_set_mandate(v, '{"actions":["read"],"ops_per_hour":10,"ops_per_day":10,"searches_per_day":0}') = 2,
    'reducir el mandato no debía pedir contraseña';
  perform public.t37_falla(format($q$select public.integration_set_mandate(%L, '{"actions":["read"],"ops_per_hour":11,"ops_per_day":10,"searches_per_day":0}')$q$, v),
    'subir un cupo es ampliar', 'Escribe tu contraseña');
  perform public.t37_como(11, 30);
  assert public.integration_set_mandate(v, '{"actions":["read","search","order.deliver"]}') = 3, 'ampliar con contraseña';
  perform public.t37_falla(format($q$select public.integration_set_mandate(%L, '{"actions":["read","offer.accept"]}')$q$, v),
    'un mandato con una acción que no existe', 'principal_mandates_actions_check');
  execute 'reset role';
  raise notice 'OK · D-5/D-9: ampliar pide contraseña, reducir no, y cada cambio es una versión';
end
$$;

-- Ni un editor, ni el ADMIN de otra empresa.
do $$
declare v uuid := (select id from public.technical_principals where name = 'ERP de pantalla');
begin
  insert into auth.users (id, email) values (public.t36(12), 'm12@t36.test');
  insert into public.members (id, org_id, email, role, state) values (public.t36(12), public.t36(1), 'm12@t36.test', 'EDITOR', 'PENDING_REVIEW');
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex') where id = public.t36(12);
  assert (select role from public.members where id = public.t36(12)) = 'EDITOR', 'el miembro 12 es EDITOR';

  perform public.t37_como(12, 30);
  perform public.t37_falla($q$select public.integration_overview()$q$, 'un EDITOR no ve las integraciones', 'Solo un administrador');
  perform public.t37_falla(format($q$select public.integration_revoke_principal(%L)$q$, v), 'un EDITOR no retira credenciales', 'Solo un administrador');
  assert exists (select 1 from public.integration_notices() where action = 'credential.created' and credential = 'ERP de pantalla'),
    'D-5: un EDITOR tiene que ver el aviso de que se ha creado una credencial';
  perform public.t37_como(21, 30);
  perform public.t37_falla(format($q$select public.integration_revoke_principal(%L)$q$, v), 'el ADMIN de otra empresa no retira la mía', 'no existe o ya está retirada');
  perform public.t37_falla(format($q$select public.integration_set_mandate(%L, '{"actions":["read"]}')$q$, v), 'ni le cambia el mandato', 'no existe o está retirada');
  perform public.t37_falla($q$select secret_hash from public.technical_principals$q$, 'nadie con sesión lee los resúmenes', 'permission denied');
  perform public.t37_falla($q$select * from public.integration_audit$q$, 'ni la tabla de auditoría', 'permission denied');
  perform public.t37_falla($q$select * from public.integration_events$q$, 'ni la de eventos', 'permission denied');
  execute 'reset role';
  raise notice 'OK · D-5: solo el ADMIN de su empresa, y toda la empresa recibe el aviso';
end
$$;

-- Retirar no pide contraseña y corta al momento.
do $$
declare v uuid := (select id from public.technical_principals where name = 'ERP de pantalla'); r jsonb;
begin
  r := public.t36_api('secreto-de-pantalla', 'me', null, null);
  assert (r->>'status')::int = 200, 'la credencial recién creada no entra: ' || r;
  perform public.t37_como(11);
  assert not (public.integration_overview()::text ~* 'secret'), 'la vista de la pantalla lleva el resumen del secreto';
  perform public.integration_revoke_principal(v);
  execute 'reset role';
  r := public.t36_api('secreto-de-pantalla', 'me', null, null);
  assert (r->>'status')::int = 401, 'retirada y sigue entrando';
  raise notice 'OK · D-8: retirar no pide contraseña y la siguiente petición se rechaza';
end
$$;

-- ── Webhooks y eventos ───────────────────────────────────────────────────────
do $$
begin
  delete from public.integration_events;
  perform public.t37_como(11, 30);
  perform public.t37_falla($q$select public.integration_create_webhook('http://erp.example.com/avisos')$q$, 'un webhook sin https', 'https://');
  perform public.t37_falla($q$select public.integration_create_webhook('https://usuario:clave@erp.example.com/')$q$, 'un webhook con usuario en la dirección', 'https://');
  perform public.integration_create_webhook('https://erp.example.com/avisos');
  execute 'reset role';
end
$$;

-- Beta marca algo sobre una línea suya y Alpha le consulta: nace un evento para cada empresa con sistemas.
do $$
declare r jsonb;
begin
  r := public.t36_api('secreto-alpha', 'inquiries.create', 'evento-1', jsonb_build_object('line_id', public.t36(107), 'quantity', 10));
  assert (r->>'status')::int = 201, 'no se pudo crear la consulta: ' || r;
end
$$;

do $$
declare r jsonb; c text;
begin
  assert (select count(*) from public.integration_events where event = 'inquiry.created') = 2, 'un evento por empresa';
  assert (select count(*) from public.webhook_deliveries) = 1, 'una entrega: solo Alpha tiene webhook';
  r := public.t36_api('secreto-beta', 'events.list', null, null);
  assert (r->>'status')::int = 200 and jsonb_array_length(r->'body'->'items') = 1, 'Beta no ve su evento: ' || r;
  assert r->'body'->'items'->0->>'event' = 'inquiry.created', 'evento equivocado';
  c := r->'body'->>'cursor';
  r := public.t36_api('secreto-beta', 'events.list', null, jsonb_build_object('cursor', c));
  assert jsonb_array_length(r->'body'->'items') = 0 and r->'body'->>'cursor' = c, 'con el cursor puesto no debe repetir nada';
  r := public.t36_api('secreto-beta', 'events.list', null, '{"cursor":"; drop table x"}');
  assert (r->>'status')::int = 422, 'un cursor inventado no se interpreta';
  raise notice 'OK · eventos: uno por empresa, por cursor y sin repetir';
end
$$;

-- Lo que hace una persona también sale como evento: la proveedora acepta o contesta desde la web.
do $$
declare v uuid := (select id from public.thread_items where inventory_line_id = public.t36(107) and item_type = 'CONSULTA');
begin
  perform public.t37_como(21);
  update public.thread_items set estado_consulta = 'Sin stock' where id = v;
  execute 'reset role';
end
$$;

do $$
begin
  assert (select count(*) from public.integration_events where event = 'inquiry.no_stock') = 2, 'contestar desde la web no emitió el evento';
  raise notice 'OK · eventos: lo que hace una persona en la web también se emite';
end
$$;

-- El emisor se dispara con cada evento de pedido: si su lista no cubriera alguno, la acción de la web que lo causa
-- fallaría en las empresas con sistemas. Se compara contra la restricción de `order_events`, no contra una copia.
do $$
declare faltan text[];
begin
  select array_agg(e) into faltan
    from (select (regexp_matches(pg_get_constraintdef(oid), '''(order\.[a-z_]+)''', 'g'))[1] as e
            from pg_constraint where conname = 'order_events_event_check') x
   where not exists (
     select 1 from pg_constraint c
      where c.conrelid = 'public.integration_events'::regclass and c.contype = 'c'
        and position('''' || x.e || '''' in pg_get_constraintdef(c.oid)) > 0);
  assert faltan is null, 'eventos de pedido que integration_events no admite: ' || array_to_string(faltan, ', ');
  raise notice 'OK · eventos: todo lo que puede registrar un pedido se puede emitir';
end
$$;

create function public.t37_reclama() returns jsonb language plpgsql as $$
declare r jsonb;
begin
  execute 'set session authorization ringworld_webhooks';
  select coalesce(jsonb_agg(to_jsonb(c)), '[]') into r from api_hooks.claim(10) c;
  execute 'reset session authorization';
  return r;
end
$$;
create function public.t37_informa(p_id bigint, p_status int) returns void language plpgsql as $$
begin
  execute 'set session authorization ringworld_webhooks';
  perform api_hooks.report(p_id, p_status, null);
  execute 'reset session authorization';
end
$$;

do $$
declare r jsonb; d bigint;
begin
  r := public.t37_reclama();
  assert jsonb_array_length(r) = 2, 'debían salir dos entregas para Alpha (consulta y sin stock): ' || r;
  assert r->0->>'url' = 'https://erp.example.com/avisos' and r->0->'payload'->>'organization_id' = public.t36(1)::text, 'destino equivocado';
  assert r::text !~* 'price|cipher|quantity', 'I-P3: el aviso lleva más que identificadores';
  assert jsonb_array_length(public.t37_reclama()) = 0, 'lo que está llevado no se vuelve a repartir';
  d := (r->0->>'delivery_id')::bigint;
  perform public.t37_informa(d, 204);
  assert (select delivered_at is not null from public.webhook_deliveries where id = d), 'un 204 la cierra';
  d := (r->1->>'delivery_id')::bigint;
  perform public.t37_informa(d, 500);
  assert (select delivered_at is null and failed_at is null and next_attempt_at > now() from public.webhook_deliveries where id = d), 'un 500 la reprograma';
  update public.webhook_deliveries set attempts = 8 where id = d;
  perform public.t37_informa(d, 500);
  assert (select failed_at is not null from public.webhook_deliveries where id = d), 'al octavo intento se da por perdida';
  raise notice 'OK · webhooks: se reparten una vez, 2xx cierra, el fallo reintenta y se rinde';
end
$$;

-- Un webhook retirado no recibe nada, ni lo que ya estaba en cola.
do $$
declare v uuid := (select id from public.webhook_endpoints where state = 'ACTIVO' and org_id = public.t36(1));
begin
  update public.webhook_deliveries set failed_at = null, attempts = 0, next_attempt_at = now() where delivered_at is null;
  perform public.t37_como(11);
  perform public.integration_revoke_webhook(v);
  execute 'reset role';
  assert jsonb_array_length(public.t37_reclama()) = 0, 'un webhook retirado siguió recibiendo';
  raise notice 'OK · webhooks: retirado, no sale nada más';
end
$$;

-- El rol que entrega no alcanza otra cosa.
do $$
declare malos text[];
begin
  select array_agg(n.nspname || '.' || c.relname) into malos
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where c.relkind in ('r','p','v','m','f') and n.nspname not in ('pg_catalog','information_schema') and n.nspname !~ '^pg_'
     and (has_table_privilege('ringworld_webhooks', c.oid, 'select, insert, update, delete, truncate')
          or has_any_column_privilege('ringworld_webhooks', c.oid, 'select, insert, update'))
     and has_schema_privilege('ringworld_webhooks', n.oid, 'usage');
  assert malos is null, 'ringworld_webhooks tiene privilegios sobre ' || array_to_string(malos, ', ');
  assert not has_schema_privilege('ringworld_webhooks', 'api', 'usage'), 'ringworld_webhooks no entra en api';
  assert not has_schema_privilege('ringworld_api', 'api_hooks', 'usage'), 'ringworld_api no entra en api_hooks';
  raise notice 'OK · webhooks: su rol no tiene tablas ni alcanza la API';
end
$$;

revoke usage on schema public from ringworld_webhooks;
revoke usage on schema public from ringworld_api;

do $$ begin raise notice '37 · WEBHOOKS E INTEGRACIONES VERDE'; end $$;
