-- =============================================================================
-- 0103 · Qué pedidos son nuevos para el miembro (la marca azul de cada fila)
-- =============================================================================
--
-- `add-purchase-orders` 4.1 (spec `orders-screen`, aviso; design §7, §10 Q-4). `orders_unseen_count` (0099) da el
-- número para el menú; la lista de Pedidos marca además CADA fila con cambios de la otra empresa desde la última
-- visita. Misma regla, devolviendo los ids. La pantalla los pide ANTES de `mark_orders_seen`.
-- Escrita por Claude Code (Opus 5.5) a mano; banco `26_pedidos.sql`.
-- =============================================================================

create function public.orders_unseen_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct o.id
    from public.orders o
    join public.order_events e on e.order_id = o.id
    join public.members actor on actor.id = e.actor_member_id
   where app.order_access(o.id)
     and actor.org_id <> app.current_org_id()
     and e.occurred_at > coalesce((select m.orders_seen_at from public.members m where m.id = auth.uid()),
                                  '-infinity'::timestamptz);
$$;

revoke execute on function public.orders_unseen_ids() from public, anon;
grant execute on function public.orders_unseen_ids() to authenticated;
