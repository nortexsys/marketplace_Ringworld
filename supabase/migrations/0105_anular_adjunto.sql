-- =============================================================================
-- 0105 · Anular un adjunto del pedido
-- =============================================================================
--
-- C5 del PO de PED-02, 13-dic-2026: un adjunto subido por error no se borra, se ANULA. El PO lo eligió frente a
-- borrar (`DECISIONES-V1.md`). Enmienda `purchase-orders/order-attachments` del change `add-purchase-orders`.
-- Escrita por Claude Code (Opus 5.5) a mano; banco `29_anular_adjunto.sql`.
--
--   · El fichero, su clave y su evento de alta se quedan: un documento fiscal no desaparece (§10 Q-3). Anular
--     solo sella `voided_at` y `voided_by_member_id`, y deja un evento `order.attachment_voided`.
--   · Anula la parte que lo subió: la orden de compra, el cliente; el albarán o la factura, la proveedora.
--   · El documento de devolución NO se anula: es lo que justifica el estado Devuelto (P-2b).
--   · Una sola vez, y solo por `void_order_attachment`: `authenticated` sigue sin UPDATE sobre la tabla.
--   · El evento lleva el tipo y el id del adjunto (`value`), nada del fichero (ADR-003 I-1).
-- =============================================================================

alter table public.order_attachments
  add column voided_at           timestamptz,
  add column voided_by_member_id uuid references public.members (id) on delete set null;

alter table public.order_events drop constraint order_events_event_check;
alter table public.order_events add constraint order_events_event_check
  check (event in ('order.created','order.number_set','order.delivered','order.cancelled','order.returned',
                   'order.attachment_added','order.attachment_voided'));

create function public.void_order_attachment(p_attachment uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  a  public.order_attachments%rowtype;
  r  public.orders%rowtype;
  yo uuid := app.current_org_id();
begin
  if not app.is_active_member() then
    raise exception 'Sin sesión de miembro activo' using errcode = '42501';
  end if;

  select * into a from public.order_attachments where id = p_attachment for update;
  if not found or not app.order_access(a.order_id) then
    raise exception 'Adjunto no encontrado' using errcode = '42501';
  end if;
  select * into r from public.orders where id = a.order_id;

  if a.kind = 'DEVOLUCION' then
    raise exception 'El documento de devolución no se anula: justifica el estado Devuelto.';
  end if;
  if not ((a.kind = 'ORDEN_COMPRA' and yo = r.customer_org_id)
          or (a.kind = 'ALBARAN_FACTURA' and yo = r.supplier_org_id)) then
    raise exception 'Solo anula un adjunto la empresa que lo subió.' using errcode = '42501';
  end if;
  if a.voided_at is not null then
    raise exception 'Este adjunto ya está anulado.';
  end if;

  update public.order_attachments
     set voided_at = now(), voided_by_member_id = auth.uid()
   where id = p_attachment;

  insert into public.order_events (order_id, event, actor_member_id, data)
  values (a.order_id, 'order.attachment_voided', auth.uid(),
          jsonb_build_object('kind', a.kind, 'value', a.id::text));
end;
$$;

revoke execute on function public.void_order_attachment(uuid) from public, anon;
grant execute on function public.void_order_attachment(uuid) to authenticated;
