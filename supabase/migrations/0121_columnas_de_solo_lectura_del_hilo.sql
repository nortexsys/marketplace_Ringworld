-- =============================================================================
-- 0121 · Tres columnas del hilo que solo escribe la base
-- =============================================================================
-- `app.guard_thread_item_integrity` enumera lo que no se reescribe en un elemento del hilo. Faltaban dos columnas que
-- 0110 y 0111 leen para saber quién es cada parte de un pedido y a qué línea corresponde:
--
--   · `superseded_by_item_id`: la escribe `counter_offer`, una vez. La oferta que recibe la contraoferta pasa a
--     apuntar a la que acaba de nacer en esa misma transacción, y no vuelve a cambiar.
--   · `inventory_line_id`: la escribe `create_inquiry` al nacer la consulta. Después solo puede quedar vacía, y solo
--     porque la línea se ha borrado (`on delete set null`). Al nacer, la línea es de la empresa que recibe la consulta
--     y es una que quien consulta puede ver.
--
-- Y en `threads`, `created_by_org_id` (quién abrió el hilo) pasa a la lista de lo que no cambia nunca (0086).
--
-- `counter_offer` es SECURITY INVOKER, así que la guardia no puede eximirla por el rol: comprueba el hecho. Las dos
-- lecturas van en ayudantes `definer`, como pide F-155 para las guardias `invoker`.
-- =============================================================================

-- ¿`p_new` es la contraoferta de `p_old` que está naciendo en esta transacción?
create or replace function app.is_new_counter_offer(p_old uuid, p_new uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.thread_items a
      join public.thread_items n on n.id = p_new
     where a.id = p_old
       and a.item_type = 'OFERTA' and n.item_type = 'OFERTA'
       and a.estado_oferta = 'Pendiente' and n.estado_oferta = 'Pendiente'
       and n.thread_id = a.thread_id
       and n.sender_org_id = app.current_org_id()
       and n.sender_org_id <> a.sender_org_id
       and n.responds_to_item_id is not distinct from a.responds_to_item_id
       and n.part_number is not distinct from a.part_number
       and n.brand is not distinct from a.brand
       and n.created_at = now()
       and not exists (select 1 from public.thread_items x where x.superseded_by_item_id = n.id));
$$;

create or replace function app.inventory_line_exists(p_line uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.inventory_lines l where l.id = p_line);
$$;

-- La línea de una consulta: de la otra empresa del hilo y visible para quien consulta en el ámbito del hilo.
create or replace function app.inquiry_line_ok(p_thread uuid, p_line uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.threads t
      join public.inventory_lines l on l.id = p_line
     where t.id = p_thread
       and l.org_id = case when t.org_low_id = app.current_org_id() then t.org_high_id else t.org_low_id end
       and app.line_visible_to_org(l, app.current_org_id())
       and app.line_visible_in_scope(l.id, t.circle_id));
$$;

revoke execute on function app.is_new_counter_offer(uuid, uuid), app.inventory_line_exists(uuid),
  app.inquiry_line_ok(uuid, uuid) from public, anon;
grant execute on function app.is_new_counter_offer(uuid, uuid), app.inventory_line_exists(uuid),
  app.inquiry_line_ok(uuid, uuid) to authenticated;

-- Igual que la vigente (0080 con la guardia de 0111) salvo los dos bloques marcados «0121».
create or replace function app.guard_thread_item_integrity()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
begin
  if session_user in ('postgres','supabase_admin','supabase_auth_admin','authenticator') and (current_user in ('service_role','postgres') or auth.uid() is null) then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.item_type = 'OFERTA'
       and (new.estado_oferta is distinct from 'Pendiente' or new.superseded_by_item_id is not null) then
      raise exception
        'Una oferta nace Pendiente (offer-card): aceptarla, rechazarla o superarla es cosa de quien la recibe, despues.';
    end if;

    if new.item_type = 'CONSULTA' and new.estado_consulta is distinct from 'Pendiente' then
      raise exception
        'Una consulta nace Pendiente (inquiry-card): responderla es cosa de quien la recibe, despues.';
    end if;

    -- 0121 · la línea de la consulta. `session_user`: las funciones de la API ya la comprueban en su núcleo.
    if new.inventory_line_id is not null
       and session_user in ('postgres','supabase_admin','supabase_auth_admin','authenticator')
       and not app.inquiry_line_ok(new.thread_id, new.inventory_line_id) then
      raise exception 'Esta línea de inventario ya no está publicada o no existe.';
    end if;

    return new;
  end if;

  -- 0080 · la etiqueta de un MENSAJE: solo la organización emisora puede cambiarla.
  if old.item_type = 'MENSAJE'
     and (new.part_number, new.brand) is distinct from (old.part_number, old.brand)
     and app.current_org_id() is distinct from old.sender_org_id then
    raise exception
      'La etiqueta de un mensaje solo la cambia la organizacion que lo envio (%).', old.sender_org_id;
  end if;

  if (new.id, new.thread_id, new.sender_org_id, new.sender_member_id, new.item_type,
      new.created_at, new.responds_to_item_id, new.quantity,
      new.content_ciphertext, new.content_iv)
     is distinct from
     (old.id, old.thread_id, old.sender_org_id, old.sender_member_id, old.item_type,
      old.created_at, old.responds_to_item_id, old.quantity,
      old.content_ciphertext, old.content_iv)
     or (old.item_type <> 'MENSAJE'
         and (new.part_number, new.brand) is distinct from (old.part_number, old.brand)) then
    raise exception
      'Lo escrito en un hilo no se reescribe: contenido cifrado, autoria, tipo, referencia, cantidad y a que responde son de solo lectura. Lo que cambia es el estado.';
  end if;

  -- 0121 · la contraoferta y la línea de la consulta.
  if new.superseded_by_item_id is distinct from old.superseded_by_item_id
     and (old.superseded_by_item_id is not null
          or not app.is_new_counter_offer(old.id, new.superseded_by_item_id)) then
    raise exception 'Una oferta la supera su contraoferta, en el momento de enviarla (counter_offer), y eso no cambia despues.';
  end if;

  if new.inventory_line_id is distinct from old.inventory_line_id
     and (new.inventory_line_id is not null or app.inventory_line_exists(old.inventory_line_id)) then
    raise exception 'La linea de inventario de una consulta no se cambia.';
  end if;

  return new;
end;
$$;

create or replace function app.guard_thread_scope()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.circle_id  is distinct from old.circle_id
  or new.org_low_id  is distinct from old.org_low_id
  or new.org_high_id is distinct from old.org_high_id then
    raise exception 'El ámbito de un hilo y sus dos empresas no cambian nunca (ADR-004 D-1).';
  end if;
  if new.created_by_org_id is distinct from old.created_by_org_id then
    raise exception 'La empresa que abrió un hilo no cambia nunca (thread-rate-limiting).';
  end if;
  return new;
end;
$$;
