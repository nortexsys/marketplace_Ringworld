-- =============================================================================
-- 0106 · No se escribe a una empresa suspendida en la plataforma
-- =============================================================================
--
-- Change `block-writes-to-suspended-org`, decisión del PO del 14-dic-2026 (`DECISIONES-V1.md`). Hasta aquí, una
-- empresa con `organizations.status = 'SUSPENDED'` (impago, `billing_suspend_organization`, 0034) no leía ni
-- escribía nada (`app.is_active_member`, 0069), pero las demás sí podían escribirle en hilos que ya existían, en el
-- mercado y en los círculos. En un círculo, además, podían abrir hilo y consultar, porque la suspensión de
-- plataforma no toca `circle_members.suspended_since`. Ella no lo leía hasta que la reactivasen.
--
--   · `app.thread_scope_writable` (0086) exige además que la OTRA empresa esté `APPROVED`. Es el embudo único de
--     escritura (ADR-004 D-4): políticas INSERT/UPDATE de `threads` y `thread_items`, `resolve_thread`,
--     `create_circle_inquiry` y, por RLS, `create_thread_item`, `create_offer` y `counter_offer`. Con el UPDATE de
--     `thread_items` cae también aceptar una oferta, y con él el pedido desde oferta (`order_from_offer`, 0099).
--   · `public.thread_write_state` (0093) devuelve `OTRA_NO_DISPONIBLE`, en el mercado y en el círculo, justo después
--     de `CIRCULO_DISUELTO` (lo más definitivo sigue primero). No dice «suspendida»: el cobro es un dato que la
--     otra empresa no ve (0034, `billing_accounts` aparte de `organizations`); el texto lo pone el cliente.
--
-- Fuera, a propósito: los pedidos que ya existen (`order_access`, 0099) siguen su curso, porque son registro fiscal,
-- y el pedido directo ya exigía la proveedora `APPROVED` (0100). La lectura no cambia.
--
-- Escrita por Claude Code (Opus 5.5) a mano (`CLAUDE.md` §3). Banco: `30_no_escribir_a_suspendida.sql`.
-- Pendiente de Fable 5.2 con el resto de círculos y pedidos (PO, 9-dic).
-- =============================================================================

create or replace function app.thread_scope_writable(p_circle uuid, p_low uuid, p_high uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with yo as (select app.current_org_id() as org),
  otra as (
    select case when (select org from yo) = p_low then p_high else p_low end as org
  )
  select (select org from yo) in (p_low, p_high)
     and app.is_active_member()
     and exists (select 1 from public.organizations b
                  where b.id = (select org from otra) and b.status = 'APPROVED')
     and case
           when p_circle is null then
             exists (select 1 from public.organizations a, public.organizations b
                      where a.id = (select org from yo) and b.id = (select org from otra)
                        and a.market_access and b.market_access)
           else
             p_circle = any (app.circle_write_ids())
             and exists (select 1 from public.circle_members m
                          where m.circle_id = p_circle
                            and m.org_id = (select org from otra)
                            and m.status = 'ACTIVA'
                            and m.suspended_since is null)
         end;
$$;

create or replace function public.thread_write_state(t_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with yo as (select app.current_org_id() as org),
  h as (
    select t.circle_id, t.org_low_id, t.org_high_id,
           case when t.org_low_id = (select org from yo) then t.org_high_id else t.org_low_id end as otra
      from public.threads t
     where t.id = t_id
       and app.can_access_thread(t_id)
  )
  select case
           when app.thread_scope_writable(h.circle_id, h.org_low_id, h.org_high_id) then 'ESCRIBE'
           when c.status = 'DISUELTO'                   then 'CIRCULO_DISUELTO'
           when og.status is distinct from 'APPROVED'   then 'OTRA_NO_DISPONIBLE'
           when h.circle_id is null                     then 'SIN_MERCADO'
           when mia.suspended_since is not null         then 'EMPRESA_SUSPENDIDA'
           when c.status = 'SUSPENDIDO'                 then 'CIRCULO_SUSPENDIDO'
           when ot.status is distinct from 'ACTIVA'     then 'SALIDA'
           when ot.suspended_since is not null          then 'OTRA_SUSPENDIDA'
           else 'SOLO_LECTURA'
         end
    from h
    left join public.organizations og   on og.id = h.otra
    left join public.circles c          on c.id = h.circle_id
    left join public.circle_members mia on mia.circle_id = h.circle_id and mia.org_id = (select org from yo)
    left join public.circle_members ot  on ot.circle_id = h.circle_id and ot.org_id = h.otra;
$$;

comment on function public.thread_write_state(uuid) is
  'ADR-004 D-5/D-9 (0093, 0106): si el hilo se puede escribir y, si no, por qué. null si no lo leo.';

revoke execute on function public.thread_write_state(uuid) from public, anon;
grant  execute on function public.thread_write_state(uuid) to authenticated;
