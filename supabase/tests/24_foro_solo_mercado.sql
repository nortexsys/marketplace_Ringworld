-- =============================================================================
-- 24 · El foro solo existe en el MERCADO (`0097`)
-- =============================================================================
-- Decisión del PO del 9-dic-2026: «No quiero foro para un circulo. los foros se apagan para todos menos para
-- MERCADO». Coincide con Q-1 de `add-trade-circles` (1-dic): una empresa sin permiso de mercado no entra en el foro,
-- porque el foro nombra a la empresa autora y escribir la haría visible a todo el mercado.
-- Se prueba como un miembro de verdad (rol `authenticated`, RLS encendida), en una transacción que se deshace.
-- Fixture propia: prefijo `24a` organizaciones, `24b` personas.
--
--   M Mercado (DISTRIBUIDOR, con mercado) · N Norte (DISTRIBUIDOR, con mercado) · S Socia (OTRA, sin mercado) · op
--
-- Escrito por Claude Code (Opus 5.5); no es contrato del arnés.
-- =============================================================================

\set ON_ERROR_STOP on

begin;

do $$
declare
  nombres text[] := array['Veinticuatro Mercado', 'Veinticuatro Norte', 'Veinticuatro Socia'];
  i int;
begin
  for i in 1 .. 3 loop
    insert into public.organizations (id, name, country, continent, status, org_kind, market_access)
    values (format('24a00000-0000-4000-8000-00000000000%s', i)::uuid, nombres[i], 'ES', 'EU', 'APPROVED',
            case when i = 3 then 'OTRA' else 'DISTRIBUIDOR' end, i <> 3);
    insert into auth.users (id, email)
    values (format('24b00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@veinticuatro.test', i));
    insert into public.members (id, org_id, email, role, state)
    values (format('24b00000-0000-4000-8000-00000000000%s', i)::uuid,
            format('24a00000-0000-4000-8000-00000000000%s', i)::uuid, format('p%s@veinticuatro.test', i), 'EDITOR',
            'PENDING_REVIEW');
  end loop;
  update public.members set state = 'ACTIVE', role = 'ADMIN' where id::text like '24b00000-%';
  insert into auth.users (id, email) values ('24b00000-0000-4000-8000-0000000000ff', 'op@veinticuatro.test');
  insert into public.platform_operators (id, full_name) values ('24b00000-0000-4000-8000-0000000000ff', 'Operador Veinticuatro');
  insert into public.forum_categories (id, slug, name, description, position)
  values ('24c00000-0000-4000-8000-000000000001', 'veinticuatro', 'Veinticuatro', 'Categoría del banco 24', 99);
end
$$;

create function public.t24_como(p_i text) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub',
                      case when p_i = 'op' then '24b00000-0000-4000-8000-0000000000ff'
                           else format('24b00000-0000-4000-8000-00000000000%s', p_i) end, true);
  execute 'set local role authenticated';
end;
$$;
create function public.t24_falla(p_sql text, p_que text) returns void language plpgsql as $$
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
-- Lo que un miembro ve del foro, por todas sus puertas de lectura.
create function public.t24_ve() returns int language sql as $$
  select (select count(*) from public.forum_categories where slug = 'veinticuatro')::int
       + (select count(*) from public.forum_category_stats)::int
       + (select count(*) from public.forum_threads)::int
       + (select count(*) from public.forum_thread_list)::int
       + (select count(*) from public.forum_post_detail)::int
       + (select count(*) from public.forum_reactions)::int;
$$;
grant execute on function public.t24_como(text), public.t24_falla(text, text), public.t24_ve() to authenticated;

-- -----------------------------------------------------------------------------
-- 1 · Una empresa del mercado usa el foro como siempre
-- -----------------------------------------------------------------------------
select public.t24_como('1');
select set_config('t24.hilo',
  public.forum_create_thread('24c00000-0000-4000-8000-000000000001', 'Hilo del banco 24',
                             'Cuerpo del hilo del banco veinticuatro')::text, true);
select set_config('t24.post',
  (select id from public.forum_posts where thread_id = current_setting('t24.hilo')::uuid limit 1)::text, true);
insert into public.forum_reactions (post_id, member_id)
values (current_setting('t24.post')::uuid, '24b00000-0000-4000-8000-000000000001');
do $$
begin
  assert (select count(*) from public.forum_thread_list where id = current_setting('t24.hilo')::uuid) = 1,
    'M ve su hilo';
  raise notice 'OK · forum-market#1: con mercado se crea, se lee y se reacciona';
end
$$;
reset role;

-- -----------------------------------------------------------------------------
-- 2 · Una empresa sin permiso de mercado no ve el foro ni escribe en él
-- -----------------------------------------------------------------------------
select public.t24_como('3');
do $$
begin
  assert public.t24_ve() = 0, format('S, sin mercado, no ve nada del foro (ve %s filas)', public.t24_ve());
  raise notice 'OK · forum-market#2: sin mercado no se lee el foro';
end
$$;
select public.t24_falla($q$select public.forum_create_thread('24c00000-0000-4000-8000-000000000001',
  'Hilo de la socia', 'La socia sin mercado intenta escribir')$q$, 'S crea un hilo');
select public.t24_falla($q$insert into public.forum_posts (thread_id, body)
  values (current_setting('t24.hilo')::uuid, 'Respuesta de la socia sin mercado')$q$, 'S responde en el hilo de M');
select public.t24_falla($q$insert into public.forum_reactions (post_id, member_id)
  values (current_setting('t24.post')::uuid, '24b00000-0000-4000-8000-000000000003')$q$, 'S reacciona');
do $$ begin raise notice 'OK · forum-market#3: sin mercado no se escribe en el foro'; end $$;
reset role;

-- -----------------------------------------------------------------------------
-- 3 · Al retirar el permiso, el foro se apaga en el acto; al devolverlo, vuelve
-- -----------------------------------------------------------------------------
select public.t24_como('op');
select public.set_org_market_access('24a00000-0000-4000-8000-000000000002', false, 'banco 24');
reset role;
select public.t24_como('2');
do $$
begin
  assert public.t24_ve() = 0, 'N, sin mercado desde ahora, deja de ver el foro';
end
$$;
select public.t24_falla($q$select public.forum_create_thread('24c00000-0000-4000-8000-000000000001',
  'Hilo de Norte', 'Norte sin mercado intenta escribir')$q$, 'N, retirada, crea un hilo');
reset role;
select public.t24_como('op');
select public.set_org_market_access('24a00000-0000-4000-8000-000000000002', true, 'banco 24');
reset role;
select public.t24_como('2');
do $$
begin
  assert (select count(*) from public.forum_thread_list where id = current_setting('t24.hilo')::uuid) = 1,
    'N, con el permiso devuelto, vuelve a ver el hilo';
  raise notice 'OK · forum-market#4: el permiso de mercado enciende y apaga el foro en el acto';
end
$$;
reset role;

\echo '24 · FORO SOLO MERCADO VERDE'

rollback;
