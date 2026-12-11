-- =============================================================================
-- 0102 · Destinatarios de un pedido, para cifrar sus adjuntos
-- =============================================================================
--
-- `add-purchase-orders` 2.2 / 4.2. `add_order_attachment` (0101) exige que la clave del fichero vaya exactamente a
-- los destinatarios del pedido que siguen activos; el navegador necesita saber quiénes son y sus claves públicas.
-- `order_keys` solo deja ver la fila propia (0099), así que hace falta una función, como `thread_public_keys`.
--
-- Solo para quien ve el pedido (`app.order_access`); devuelve ids y claves públicas, nada del contenido.
-- Escrita por Claude Code (Opus 5.5) a mano; banco `28_adjuntos_pedido.sql`.
-- =============================================================================

create function public.order_recipients(p_order uuid)
returns table (member_id uuid, public_key bytea)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.id, m.public_key
    from public.order_keys k
    join public.members m on m.id = k.recipient_member_id
   where k.order_id = p_order
     and m.state = 'ACTIVE'
     and app.order_access(p_order)
   order by m.id;
$$;

revoke execute on function public.order_recipients(uuid) from public, anon;
grant execute on function public.order_recipients(uuid) to authenticated;
