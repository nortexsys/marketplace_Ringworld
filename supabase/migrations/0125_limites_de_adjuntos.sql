-- =============================================================================
-- 0125 · Adjuntos de pedido: límites de subida, y cada uno adjunta lo que ha subido él
-- =============================================================================
--   · Hasta 30 ficheros por empresa y pedido, y 200 por empresa y día. Los cuenta la política de subida, así que
--     también cuentan los que se suben y no se llegan a adjuntar.
--   · `add_order_attachment` (0101) solo admite un fichero que subió quien lo adjunta.
-- =============================================================================

create or replace function public.add_order_attachment(
  p_order           uuid,
  p_kind            text,
  p_object_name     text,
  p_meta_ciphertext text,
  p_meta_iv         text,
  p_keys            jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r       public.orders%rowtype;
  yo      uuid := app.current_org_id();
  tamano  bigint;
  nuevo   uuid;
  sobra   text;
  falta   text;
  filas   integer;
begin
  if not app.is_active_member() then
    raise exception 'Sin sesión de miembro activo' using errcode = '42501';
  end if;

  select * into r from public.orders where id = p_order;
  if not found or not app.order_access(p_order) then
    raise exception 'Pedido no encontrado' using errcode = '42501';
  end if;

  if not ((p_kind = 'ORDEN_COMPRA' and yo = r.customer_org_id)
          or (p_kind in ('ALBARAN_FACTURA','DEVOLUCION') and yo = r.supplier_org_id)) then
    raise exception 'Cada parte adjunta lo suyo: el cliente la orden de compra; la proveedora el albarán, la factura o la devolución (order-attachments).'
      using errcode = '42501';
  end if;

  if p_object_name is null or split_part(p_object_name, '/', 1) <> p_order::text
     or not app.order_object_access(p_object_name) then
    raise exception 'El fichero no está en la carpeta de este pedido.';
  end if;

  if to_regclass('storage.objects') is null then
    raise exception 'Sin almacenamiento: no se puede adjuntar.';
  end if;
  execute 'select (metadata->>''size'')::bigint from storage.objects
            where bucket_id = $1 and name = $2 and coalesce(owner_id, owner::text) = $3'
    into tamano using 'order-attachments', p_object_name, auth.uid()::text;   -- 0125: quien lo adjunta es quien lo subió
  get diagnostics filas = row_count;              -- EXECUTE … INTO no toca FOUND
  if filas = 0 then
    raise exception 'El fichero no se ha subido todavía.';
  end if;

  -- La clave del fichero va exactamente a los destinatarios del pedido que siguen activos.
  select string_agg(k->>'member_id', ', ') into sobra
    from jsonb_array_elements(p_keys) k
   where not exists (select 1 from public.order_keys ok join public.members m on m.id = ok.recipient_member_id
                      where ok.order_id = p_order and ok.recipient_member_id = (k->>'member_id')::uuid
                        and m.state = 'ACTIVE');
  select string_agg(ok.recipient_member_id::text, ', ') into falta
    from public.order_keys ok join public.members m on m.id = ok.recipient_member_id
   where ok.order_id = p_order and m.state = 'ACTIVE'
     and ok.recipient_member_id::text not in (select k->>'member_id' from jsonb_array_elements(p_keys) k);
  if sobra is not null or falta is not null then
    raise exception 'La clave del adjunto va a los destinatarios del pedido, ni más ni menos (sobra: %; falta: %).',
      coalesce(sobra, '-'), coalesce(falta, '-');
  end if;

  insert into public.order_attachments (order_id, kind, storage_path, byte_size, meta_ciphertext, meta_iv,
                                        uploaded_by_member_id)
  values (p_order, p_kind, p_object_name, tamano, decode(p_meta_ciphertext, 'hex'), decode(p_meta_iv, 'hex'),
          auth.uid())
  returning id into nuevo;

  insert into public.order_attachment_keys (attachment_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select nuevo, (k->>'member_id')::uuid, decode(k->>'wrapped_cek', 'hex'), decode(k->>'wrap_iv', 'hex'),
         decode(k->>'ephemeral_pubkey', 'hex')
    from jsonb_array_elements(p_keys) k;

  insert into public.order_events (order_id, event, actor_member_id, data)
  values (p_order, 'order.attachment_added', auth.uid(), jsonb_build_object('kind', p_kind));
  return nuevo;
end;
$$;

create or replace function app.order_upload_allowed(p_name text)
returns boolean
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  yo uuid := app.current_org_id();
  del_pedido integer;
  del_dia integer;
begin
  if not app.order_object_access(p_name) then
    return false;
  end if;
  select count(*) filter (where o.name like split_part(p_name, '/', 1) || '/%'),
         count(*) filter (where o.created_at > now() - interval '24 hours')
    into del_pedido, del_dia
    from storage.objects o
   where o.bucket_id = 'order-attachments'
     and coalesce(o.owner_id, o.owner::text) in (select m.id::text from public.members m where m.org_id = yo);
  return del_pedido < 30 and del_dia < 200;
end;
$$;
revoke execute on function app.order_upload_allowed(text) from public, anon;
grant  execute on function app.order_upload_allowed(text) to authenticated;

do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice '0125: sin esquema storage; la política se salta';
    return;
  end if;
  execute 'drop policy if exists order_attachments_objects_insert on storage.objects';
  execute $p$create policy order_attachments_objects_insert on storage.objects
             for insert to authenticated
             with check (bucket_id = 'order-attachments' and app.order_upload_allowed(name))$p$;
end
$$;
