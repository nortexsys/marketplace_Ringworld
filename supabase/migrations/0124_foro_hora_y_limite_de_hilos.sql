-- =============================================================================
-- 0124 · La hora de una publicación del foro la pone la base, y los hilos tienen límite por hora
-- =============================================================================
-- `guard_forum_author` (0029) ya firmaba con el miembro y la empresa; ahora también pone la hora. El límite de 10
-- publicaciones por hora (RNG-FORO-06, 0031) cuenta por esa hora. Los hilos nuevos llevan el mismo límite: hasta
-- aquí solo contaban sus publicaciones.
-- =============================================================================

create or replace function app.guard_forum_author()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
begin
  if session_user in ('postgres','supabase_admin','supabase_auth_admin','authenticator')
     and (current_user in ('service_role','postgres') or auth.uid() is null) then
    return new;
  end if;

  -- La firma la pone la base. Si se dejara al cliente, cualquiera podría
  -- publicar a nombre de otra organización en el único sitio del producto donde
  -- el contenido se lee en claro.
  new.author_member_id := auth.uid();
  new.author_org_id    := app.current_org_id();

  if new.author_org_id is null then
    raise exception 'Solo un miembro activo de una organizacion publica en el foro.';
  end if;

  -- 0124: la hora de publicar también la pone la base. El orden del foro y el límite por hora salen de ella.
  new.created_at := now();

  return new;
end;
$$;

-- La cuenta va en una función `definer`: quien publica no necesita leer nada más (F-155).
create or replace function app.forum_threads_this_hour(p_org uuid)
returns integer
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select count(*)::integer from public.forum_threads
   where author_org_id = p_org and created_at >= date_trunc('hour', now());
$$;
revoke execute on function app.forum_threads_this_hour(uuid) from public, anon;
grant  execute on function app.forum_threads_this_hour(uuid) to authenticated;

create or replace function app.guard_forum_thread()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if session_user in ('postgres','supabase_admin','supabase_auth_admin','authenticator')
     and (current_user in ('service_role','postgres') or auth.uid() is null) then
    return new;
  end if;
  new.last_post_at := now();
  if app.forum_threads_this_hour(new.author_org_id) >= 10 then
    raise exception 'RNG-FORO-06: tu organizacion ha alcanzado el limite de 10 hilos nuevos por hora.';
  end if;
  return new;
end;
$$;

-- El nombre va detrás del de `guard_forum_author` por orden alfabético: la empresa ya está puesta.
drop trigger if exists forum_threads_limit on public.forum_threads;
create trigger forum_threads_limit
  before insert on public.forum_threads
  for each row execute function app.guard_forum_thread();
