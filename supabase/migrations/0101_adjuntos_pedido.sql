-- =============================================================================
-- 0101 · Adjuntos del pedido: bucket privado, políticas de almacenamiento y registro cifrado
-- =============================================================================
--
-- `add-purchase-orders` 1.3 (`design.md` §6; spec `purchase-orders/order-attachments`; ADR-003 D-12, I-8; T-41).
-- Escrita por Claude Code (Opus 5.5) a mano; banco `28_adjuntos_pedido.sql`.
--
--   · Bucket `order-attachments`, PRIVADO, con límite de 10 MB más el sobre del cifrado. Ruta `{pedido}/{uuid}`:
--     ni nombre ni tipo del fichero, que van dentro de `meta_ciphertext`.
--   · Políticas sobre `storage.objects`: leer y subir solo si el primer segmento es un pedido que el miembro ve.
--     NINGUNA de UPDATE ni DELETE: un documento fiscal no se borra ni se sustituye (§10 Q-3).
--   · `order_attachments` y `order_attachment_keys`, escritas solo por `add_order_attachment`, que comprueba el
--     papel (el cliente sube órdenes de compra; la proveedora, albaranes, facturas y devoluciones), que el objeto
--     existe en su pedido y que la clave va exactamente a los destinatarios del pedido.
--   · `app.order_has_return_attachment` deja de ser falso: la devolución exige su documento (P-2b).
--
-- En Supabase el esquema `storage` lo pone la plataforma; en el runner local lo pone `00_auth_stub.sql`. Si no
-- existe, la migración crea las tablas y la función y se salta bucket y políticas.
-- =============================================================================

create table public.order_attachments (
  id                    uuid primary key default gen_random_uuid(),
  order_id              uuid not null references public.orders (id) on delete cascade,
  kind                  text not null check (kind in ('ORDEN_COMPRA','ALBARAN_FACTURA','DEVOLUCION')),
  storage_path          text not null unique,
  byte_size             bigint,
  meta_ciphertext       bytea not null,
  meta_iv               bytea not null check (octet_length(meta_iv) = 12),
  uploaded_by_member_id uuid references public.members (id) on delete set null,
  created_at            timestamptz not null default now()
);
create index order_attachments_order_idx on public.order_attachments (order_id, created_at desc);

create table public.order_attachment_keys (
  attachment_id       uuid not null references public.order_attachments (id) on delete cascade,
  recipient_member_id uuid not null references public.members (id) on delete cascade,
  wrapped_cek         bytea not null,
  wrap_iv             bytea not null check (octet_length(wrap_iv) = 12),
  ephemeral_pubkey    bytea not null check (octet_length(ephemeral_pubkey) = 32),
  created_at          timestamptz not null default now(),
  primary key (attachment_id, recipient_member_id)
);

alter table public.order_attachments     enable row level security;
alter table public.order_attachment_keys enable row level security;

create policy order_attachments_select on public.order_attachments
  for select to authenticated using (app.order_access(order_id));
create policy order_attachment_keys_select on public.order_attachment_keys
  for select to authenticated
  using (recipient_member_id = (select auth.uid())
         and app.order_access((select a.order_id from public.order_attachments a where a.id = attachment_id)));

revoke all on public.order_attachments, public.order_attachment_keys from public, anon, authenticated;
grant select on public.order_attachments, public.order_attachment_keys to authenticated;
grant all on public.order_attachments, public.order_attachment_keys to service_role;

-- La ruta de un objeto es `{pedido}/{uuid}`, exactamente; el pedido, uno que el miembro ve.
create function app.order_object_access(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(
    p_name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    and app.order_access(split_part(p_name, '/', 1)::uuid),
    false);
$$;

create or replace function app.order_has_return_attachment(p_order uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (select 1 from public.order_attachments a where a.order_id = p_order and a.kind = 'DEVOLUCION');
$$;

create function public.add_order_attachment(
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
  execute 'select (metadata->>''size'')::bigint from storage.objects where bucket_id = $1 and name = $2'
    into tamano using 'order-attachments', p_object_name;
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

revoke execute on function public.add_order_attachment(uuid, text, text, text, text, jsonb) from public, anon;
grant execute on function public.add_order_attachment(uuid, text, text, text, text, jsonb) to authenticated;
revoke execute on function app.order_object_access(text) from public, anon;
grant execute on function app.order_object_access(text) to authenticated;

-- ── Bucket y políticas (solo donde existe `storage`) ────────────────────────────────────────────────────────
do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    raise notice '0101: sin esquema storage; bucket y políticas se saltan';
    return;
  end if;

  -- 10 MB del fichero más el sobre de AES-GCM (IV y etiqueta), redondeado a 1 KB.
  insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
  values ('order-attachments', 'order-attachments', false, 10485760 + 1024, array['application/octet-stream'])
  on conflict (id) do update
    set public = false, file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  execute 'drop policy if exists order_attachments_objects_select on storage.objects';
  execute 'drop policy if exists order_attachments_objects_insert on storage.objects';
  execute $p$create policy order_attachments_objects_select on storage.objects
             for select to authenticated
             using (bucket_id = 'order-attachments' and app.order_object_access(name))$p$;
  execute $p$create policy order_attachments_objects_insert on storage.objects
             for insert to authenticated
             with check (bucket_id = 'order-attachments' and app.order_object_access(name))$p$;
end
$$;
