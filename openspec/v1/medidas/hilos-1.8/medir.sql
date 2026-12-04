-- =============================================================================
-- Medida 1.8 · ADR-004 §9: lista de hilos y lectura de un hilo de 1.000 elementos, con y sin el predicado
-- de círculo, para una empresa en 10 círculos. Se corre en ringworld-e2e (`ogdhyzgjjbbikjbkhxmu`).
-- =============================================================================
-- TODO SE DESHACE. El bloque termina con `raise exception` y el resultado va en el mensaje: el error deshace la
-- siembra y los cambios de política, pase lo que pase con la conexión. Nada queda en la base.
--
--   · «con»: las políticas y `app.can_access_thread` tal como están (0086).
--   · «sin»: lo de antes de la 0086, dentro de la misma transacción: `can_access_thread` de la 0003,
--     `item_keys_select_own` de la 0051 y `threads_select_participant` sin la condición de círculo.
--   · Rondas alternas con, sin, con, sin, para que la deriva de la máquina caiga en los dos lados.
--   · Como el miembro de verdad: rol `authenticated`, RLS encendida, `auth.uid()` por los mismos ajustes que
--     pone PostgREST. Las consultas son las de `threads.ts` (`fetchThreadPage`: página de 30 más el recuento
--     exacto) y `thread-detail.ts` (`fetchThreadItems`, con el embed de `thread_item_keys` como subconsulta
--     correlacionada, que es como lo arma PostgREST).
--
-- Siembra: M (la medida, con un ADMIN y un EDITOR de ámbito OWN) y 20 socias; 10 círculos ACTIVOS con M y 10
-- socias cada uno; 100 hilos de círculo y 20 de mercado de M, con 3 elementos cada uno; un hilo de mercado con
-- 1.000 elementos. Cada elemento lleva clave para el emisor y para una persona de la otra empresa.
--
-- `__N__`, `__RONDAS__` y `__QUIEN__` los rellena `correr.mjs`: la Management API corta cada llamada a los 120 s, así
-- que la medida va en varias llamadas, cada una con su siembra (la misma, con los mismos ids) y su deshacer.
--
-- Escrito por Claude Code (Opus 5.5).
-- =============================================================================
do $medida$
declare
  m        uuid := 'e1800000-0000-4000-8000-000000000000';
  m_admin  uuid := 'e18b0000-0000-4000-8000-000000000000';
  m_editor uuid := 'e18b0000-0000-4000-8000-0000000000ed';
  grande   uuid;
  i int; j int;
  socia uuid; persona uuid; circulo uuid; hilo uuid; item uuid;
  n_rep constant int := __N__;
  r record;
  t0 timestamptz;
  tiempos jsonb := '{}';
  clave text;
  q_lista_pagina constant text :=
    'select count(*) from (select t.id, t.org_low_id, t.org_high_id, t.state, t.last_item_at,
            ol.id, ol.name, ol.country, oh.id, oh.name, oh.country
       from public.threads t
       left join public.organizations ol on ol.id = t.org_low_id
       left join public.organizations oh on oh.id = t.org_high_id
      order by t.last_item_at desc nulls last limit 30) s';
  q_lista_total constant text := 'select count(*) from public.threads';
  q_hilo text;
  ronda text;
  quien uuid;
  variante text;
begin
  -- 1 · Siembra ---------------------------------------------------------------------------------------------
  insert into public.organizations (id, name, country, continent, status)
  values (m, 'Medida 1.8 M', 'ES', 'EU', 'APPROVED');
  for i in 1 .. 20 loop
    insert into public.organizations (id, name, country, continent, status)
    values (('e1800000-0000-4000-8000-0000000000' || lpad(to_hex(i), 2, '0'))::uuid,
            'Medida 1.8 socia ' || i, 'ES', 'EU', 'APPROVED');
  end loop;

  insert into auth.users (id, email) values (m_admin, 'm-admin@medida18.test'), (m_editor, 'm-editor@medida18.test');
  insert into public.members (id, org_id, email, role, state) values
    (m_admin, m, 'm-admin@medida18.test', 'EDITOR', 'PENDING_REVIEW'),
    (m_editor, m, 'm-editor@medida18.test', 'EDITOR', 'PENDING_REVIEW');
  for i in 1 .. 20 loop
    persona := ('e18b0000-0000-4000-8000-0000000000' || lpad(to_hex(i), 2, '0'))::uuid;
    insert into auth.users (id, email) values (persona, format('s%s@medida18.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (persona, ('e1800000-0000-4000-8000-0000000000' || lpad(to_hex(i), 2, '0'))::uuid,
            format('s%s@medida18.test', i), 'EDITOR', 'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', public_key = decode(repeat('ab', 32), 'hex')
   where id::text like 'e18b0000-%';
  update public.members set visibility_scope = 'OWN' where id = m_editor;

  for i in 1 .. 10 loop
    circulo := ('e18c0000-0000-4000-8000-0000000000' || lpad(to_hex(i), 2, '0'))::uuid;
    insert into public.circles (id, name, status, created_by_org_id, activated_at, key_version)
    values (circulo, 'Medida 1.8 círculo ' || i, 'ACTIVO', m, now(), 0);
    insert into public.circle_members (circle_id, org_id, status, via, joined_at)
    values (circulo, m, 'ACTIVA', 'FUNDADORA', now());
    for j in 0 .. 9 loop
      socia := ('e1800000-0000-4000-8000-0000000000' || lpad(to_hex(((i + j - 1) % 20) + 1), 2, '0'))::uuid;
      insert into public.circle_members (circle_id, org_id, status, via, joined_at)
      values (circulo, socia, 'ACTIVA', 'FUNDADORA', now());
    end loop;
  end loop;

  -- Hilos: 10 de cada círculo y uno de mercado con cada socia; tres elementos en cada uno.
  for r in
    select cm.circle_id, cm.org_id from public.circle_members cm
     where cm.circle_id::text like 'e18c0000-%' and cm.org_id <> m
    union all
    select null, o.id from public.organizations o where o.id::text like 'e1800000-%' and o.id <> m
  loop
    insert into public.threads (org_low_id, org_high_id, created_by_org_id, circle_id)
    values (least(m, r.org_id), greatest(m, r.org_id), r.org_id, r.circle_id)
    returning id into hilo;
    persona := (select id from public.members where org_id = r.org_id);
    for j in 1 .. 3 loop
      insert into public.thread_items (thread_id, sender_org_id, sender_member_id, item_type,
                                       content_ciphertext, content_iv)
      values (hilo, case when j = 2 then m else r.org_id end, case when j = 2 then m_admin else persona end,
              'MENSAJE', decode(repeat('ab', 48), 'hex'), decode(repeat('1a', 12), 'hex'))
      returning id into item;
      insert into public.thread_item_keys (item_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
      select item, x, decode(repeat('cd', 40), 'hex'), decode(repeat('2b', 12), 'hex'), decode(repeat('ef', 32), 'hex')
        from unnest(array[m_admin, m_editor, persona]) x;
    end loop;
    if r.circle_id is null and grande is null then
      grande := hilo;
    end if;
  end loop;

  -- El hilo grande: 1.000 elementos más en el primero de mercado.
  persona := (select mm.id from public.members mm join public.threads t
                on mm.org_id in (t.org_low_id, t.org_high_id) and mm.org_id <> m where t.id = grande);
  for j in 1 .. 1000 loop
    insert into public.thread_items (thread_id, sender_org_id, sender_member_id, item_type,
                                     content_ciphertext, content_iv)
    values (grande, case when j % 2 = 0 then m else (select org_id from public.members where id = persona) end,
            case when j % 2 = 0 then m_admin else persona end,
            'MENSAJE', decode(repeat('ab', 48), 'hex'), decode(repeat('1a', 12), 'hex'))
    returning id into item;
    insert into public.thread_item_keys (item_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
    select item, x, decode(repeat('cd', 40), 'hex'), decode(repeat('2b', 12), 'hex'), decode(repeat('ef', 32), 'hex')
      from unnest(array[m_admin, m_editor, persona]) x;
  end loop;
  analyze public.threads; analyze public.thread_items; analyze public.thread_item_keys;

  q_hilo := format(
    'select count(*) from (select ti.id, ti.item_type, ti.sender_org_id, ti.created_at, ti.estado_changed_at,
            ti.part_number, ti.brand, ti.estado_oferta, ti.estado_consulta, ti.responds_to_item_id,
            ti.superseded_by_item_id, ti.content_ciphertext, ti.content_iv,
            (select json_agg(json_build_object(''wrapped_cek'', k.wrapped_cek, ''wrap_iv'', k.wrap_iv,
                                               ''ephemeral_pubkey'', k.ephemeral_pubkey))
               from public.thread_item_keys k where k.item_id = ti.id) as keys
       from public.thread_items ti where ti.thread_id = %L order by ti.created_at) s', grande);

  -- 2 · Rondas alternas -------------------------------------------------------------------------------------
  foreach ronda in array array[__RONDAS__] loop
    if ronda = 'sin' then
      execute $ddl$
        create or replace function app.circle_read_ids() returns uuid[] language sql stable
          security definer set search_path = public, pg_temp as $f$
          select a.lectura from app.circle_access() a;
        $f$$ddl$;
      execute $ddl$
        create or replace function app.can_access_thread(t_id uuid) returns boolean language sql stable
          security definer set search_path = public, pg_temp as $f$
          select exists (select 1 from public.threads t
                          where t.id = t_id and app.current_org_id() in (t.org_low_id, t.org_high_id));
        $f$$ddl$;
      execute $ddl$
        alter policy item_keys_select_own on public.thread_item_keys
          using (recipient_member_id = (select auth.uid()) and (select app.is_active_member()))$ddl$;
      execute $ddl$
        alter policy threads_select_participant on public.threads using (
          (select app.is_active_member())
          and ((select app.current_org_id()) = org_low_id or (select app.current_org_id()) = org_high_id)
          and ((select app.caller_bypasses_visibility_scope())
               or exists (select 1 from public.thread_item_keys tik join public.thread_items ti on ti.id = tik.item_id
                           where ti.thread_id = threads.id and tik.recipient_member_id = (select auth.uid()))))$ddl$;
    elsif ronda = 'nueva' then
      -- La migración 0089 entera, tal cual está en el repositorio (F-292), metida por correr.mjs.
      __MIGRACION__
    elsif ronda = 'arr' then
      -- El arreglo candidato: una sola lista sin pasar por circle_access(), y el predicado escrito para que el
      -- planificador no lo use como índice. Mismo significado: un hilo de mercado (circle_id nulo) pasa; uno de
      -- círculo, si el círculo está en mi lista de lectura.
      execute $ddl$
        create or replace function app.circle_read_ids() returns uuid[] language sql stable
          security definer set search_path = public, pg_temp as $f$
          select coalesce(array_agg(m.circle_id), '{}')
            from public.circle_members m
            join public.members mm on mm.id = auth.uid() and mm.org_id = m.org_id and mm.state = 'ACTIVE'
            join public.organizations o on o.id = mm.org_id and o.status = 'APPROVED'
           where m.status = 'ACTIVA';
        $f$$ddl$;
      execute $ddl$
        create or replace function app.can_access_thread(t_id uuid) returns boolean language sql stable
          security definer set search_path = public, pg_temp as $f$
          select exists (select 1 from public.threads t
                          where t.id = t_id and app.current_org_id() in (t.org_low_id, t.org_high_id)
                            and case when t.circle_id is null then true
                                     else t.circle_id = any (app.circle_read_ids()) end);
        $f$$ddl$;
      execute $ddl$
        alter policy item_keys_select_own on public.thread_item_keys
          using (recipient_member_id = (select auth.uid()) and (select app.is_active_member())
                 and app.can_access_item(item_id))$ddl$;
      execute $ddl$
        alter policy threads_select_participant on public.threads using (
          (select app.is_active_member())
          and ((select app.current_org_id()) = org_low_id or (select app.current_org_id()) = org_high_id)
          and coalesce(circle_id = any ((select app.circle_read_ids())::uuid[]), circle_id is null)
          and ((select app.caller_bypasses_visibility_scope())
               or exists (select 1 from public.thread_item_keys tik join public.thread_items ti on ti.id = tik.item_id
                           where ti.thread_id = threads.id and tik.recipient_member_id = (select auth.uid()))))$ddl$;
    else
      execute $ddl$
        create or replace function app.circle_read_ids() returns uuid[] language sql stable
          security definer set search_path = public, pg_temp as $f$
          select a.lectura from app.circle_access() a;
        $f$$ddl$;
      execute $ddl$
        create or replace function app.can_access_thread(t_id uuid) returns boolean language sql stable
          security definer set search_path = public, pg_temp as $f$
          select exists (select 1 from public.threads t
                          where t.id = t_id and app.current_org_id() in (t.org_low_id, t.org_high_id)
                            and case when t.circle_id is null then true
                                     else t.circle_id = any (app.circle_read_ids()) end);
        $f$$ddl$;
      execute $ddl$
        alter policy item_keys_select_own on public.thread_item_keys
          using (recipient_member_id = (select auth.uid()) and (select app.is_active_member())
                 and app.can_access_item(item_id))$ddl$;
      execute $ddl$
        alter policy threads_select_participant on public.threads using (
          (select app.is_active_member())
          and ((select app.current_org_id()) = org_low_id or (select app.current_org_id()) = org_high_id)
          and (circle_id is null or circle_id = any ((select app.circle_read_ids())::uuid[]))
          and ((select app.caller_bypasses_visibility_scope())
               or exists (select 1 from public.thread_item_keys tik join public.thread_items ti on ti.id = tik.item_id
                           where ti.thread_id = threads.id and tik.recipient_member_id = (select auth.uid()))))$ddl$;
    end if;

    foreach quien in array array[__QUIEN__] loop
      perform set_config('request.jwt.claim.sub', quien::text, true);
      perform set_config('request.jwt.claims', json_build_object('sub', quien, 'role', 'authenticated')::text, true);
      execute 'set local role authenticated';

      -- Comprobación: lo que se mide devuelve lo que tiene que devolver.
      execute q_lista_total into i;
      assert i = 120, format('%s %s ve %s hilos, se esperaban 120', ronda, quien, i);
      execute q_hilo into i;
      assert i = 1003, format('%s %s lee %s elementos del hilo grande, se esperaban 1003', ronda, quien, i);

      foreach variante in array array['lista', 'hilo'] loop
        clave := ronda || '_' || case when quien = m_admin then 'admin' else 'editor' end || '_' || variante;
        for j in 1 .. 10 loop  -- calentamiento
          if variante = 'lista' then execute q_lista_pagina; execute q_lista_total; else execute q_hilo; end if;
        end loop;
        for j in 1 .. n_rep loop
          t0 := clock_timestamp();
          if variante = 'lista' then execute q_lista_pagina; execute q_lista_total; else execute q_hilo; end if;
          tiempos := jsonb_set(tiempos, array[clave],
            coalesce(tiempos -> clave, '[]') || to_jsonb(extract(epoch from clock_timestamp() - t0) * 1000));
        end loop;
      end loop;
      execute 'reset role';
    end loop;
  end loop;

  -- 3 · Las muestras en bruto: los percentiles los calcula `correr.mjs` sobre todas las llamadas juntas.
  raise exception 'MEDIDA_1_8 %', tiempos;
end
$medida$;
