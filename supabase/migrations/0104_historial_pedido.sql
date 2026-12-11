-- =============================================================================
-- 0104 · Historial de un pedido con quién lo hizo
-- =============================================================================
--
-- `add-purchase-orders` 4.2 (spec `order-events`, `order-screen`; PED-02 «Historial»). La ficha dice «Ana Ruiz
-- (Rodamientos García SA) puso el Nº de pedido…», y la RLS de `members` no deja leer los miembros de la otra
-- empresa. Esta función da, para un pedido que el miembro ve, cada evento con el nombre del actor y su empresa: lo
-- mismo que la otra parte ya ve en el pedido, nada de su plantilla. Sin campo comercial: `data` es la de
-- `order_events`, que solo admite claves de una lista cerrada (I-1).
-- Escrita por Claude Code (Opus 5.5) a mano; banco `26_pedidos.sql`.
-- =============================================================================

create function public.order_history(p_order uuid)
returns table (
  id             uuid,
  event          text,
  occurred_at    timestamptz,
  data           jsonb,
  actor_name     text,
  actor_org_id   uuid,
  actor_org_name text
)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select e.id, e.event, e.occurred_at, e.data,
         coalesce(nullif(btrim(m.full_name), ''), m.email), m.org_id, og.name
    from public.order_events e
    left join public.members m on m.id = e.actor_member_id
    left join public.organizations og on og.id = m.org_id
   where e.order_id = p_order
     and app.order_access(p_order)
   order by e.occurred_at, e.id;
$$;

revoke execute on function public.order_history(uuid) from public, anon;
grant execute on function public.order_history(uuid) to authenticated;
