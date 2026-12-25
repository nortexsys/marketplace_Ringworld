-- =============================================================================
-- 0122 · La clave nueva de un círculo llega a todas las personas que la tenían que recibir
-- =============================================================================
-- Sobre 0088 (ADR-005 D-1, D-3 y D-6).
--
--   1. `rotate_circle_key` exige una envoltura para cada persona con derecho de precio de las empresas que ya
--      tenían la clave (en la versión 1, de todas las legítimas). Si falta alguna, por ejemplo porque entró entre
--      medias, da el mismo `40001` que una carrera y el navegador vuelve a leer la lista y repite.
--   2. `request_circle_rotation`: quien tiene derecho y se ha quedado sin la clave vigente, porque lo que recibió
--      no abría y nadie se la ha reenviado en 24 horas, pide una versión nueva.
-- =============================================================================

create or replace function public.rotate_circle_key(p_circle_id uuid, p_new_version integer, p_commitment text,
                                                    p_wraps jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c record;
  v_org uuid := app.current_org_id();
begin
  select status, key_version, key_rotation_pending into c
    from public.circles where id = p_circle_id for update;
  if not found or not (p_circle_id = any (app.circle_price_ids())) then
    raise exception 'Sin derecho de precio en este círculo' using errcode = '42501';
  end if;
  if not c.key_rotation_pending or p_new_version is distinct from c.key_version + 1 then
    raise exception 'La clave de este círculo ya está en la versión %: toma la vigente', c.key_version
      using errcode = '40001';
  end if;
  if not app.circle_org_legit(p_circle_id, v_org)
     or (c.key_version > 0 and not app.circle_org_had_key(p_circle_id, v_org)) then
    raise exception 'Tu empresa no puede crear la clave de este círculo' using errcode = '42501';
  end if;
  if octet_length(decode(p_commitment, 'hex')) is distinct from 32 then
    raise exception 'El compromiso de la clave tiene 32 bytes';
  end if;

  perform app.circle_check_wraps(p_circle_id, p_new_version, p_wraps, c.key_version = 0, false);
  if not exists (select 1 from jsonb_array_elements(p_wraps) w where (w->>'member_id')::uuid = auth.uid()) then
    raise exception 'Quien rota se envuelve también la clave nueva';
  end if;
  -- 0122: nadie de los que la tenían que recibir se queda fuera.
  if exists (select 1
               from public.circle_public_keys(p_circle_id) k
              where (c.key_version = 0 or app.circle_org_had_key(p_circle_id, k.org_id))
                and not exists (select 1 from jsonb_array_elements(p_wraps) w
                                 where (w->>'member_id')::uuid = k.member_id)) then
    raise exception 'Faltan personas por recibir la clave nueva de este círculo: vuelve a leer la lista'
      using errcode = '40001';
  end if;

  insert into public.circle_keys (circle_id, version, key_commitment, created_by_member_id)
  values (p_circle_id, p_new_version, decode(p_commitment, 'hex'), auth.uid());
  insert into public.circle_key_wraps (circle_id, version, recipient_member_id, recipient_public_key, wrapped_key,
                                       wrap_iv, ephemeral_public_key, wrapped_by_member_id)
  select p_circle_id, p_new_version, (w->>'member_id')::uuid, decode(w->>'public_key', 'hex'),
         decode(w->>'wrapped_key', 'hex'), decode(w->>'wrap_iv', 'hex'), decode(w->>'ephemeral_public_key', 'hex'),
         auth.uid()
    from jsonb_array_elements(p_wraps) w;
  update public.circles set key_version = p_new_version, key_rotation_pending = false where id = p_circle_id;
  return p_new_version;
end;
$$;

-- Devuelve si la rotación queda pendiente por esta petición. Sin las condiciones, `false` y nada cambia.
create or replace function public.request_circle_rotation(p_circle_id uuid)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c record;
begin
  select key_version, key_rotation_pending into c
    from public.circles where id = p_circle_id for update;
  if not found or not (p_circle_id = any (app.circle_price_ids()))
     or app.circle_member_entitled_key(p_circle_id, auth.uid()) is null then
    raise exception 'Sin derecho de precio en este círculo' using errcode = '42501';
  end if;
  if c.key_rotation_pending or c.key_version = 0
     or not app.circle_org_had_key(p_circle_id, app.current_org_id())
     or exists (select 1 from public.circle_key_wraps
                 where circle_id = p_circle_id and version = c.key_version and recipient_member_id = auth.uid())
     or not exists (select 1
                      from public.circle_keys k
                      join public.members m on m.id = auth.uid()
                     where k.circle_id = p_circle_id and k.version = c.key_version
                       and k.created_at < now() - interval '24 hours'
                       and m.created_at < k.created_at) then
    return false;
  end if;
  update public.circles set key_rotation_pending = true where id = p_circle_id;
  return true;
end;
$$;

comment on function public.request_circle_rotation(uuid) is
  '0122: quien tiene derecho de precio y lleva 24 h sin la clave vigente pide una version nueva.';
revoke execute on function public.request_circle_rotation(uuid) from public, anon;
grant  execute on function public.request_circle_rotation(uuid) to authenticated;
