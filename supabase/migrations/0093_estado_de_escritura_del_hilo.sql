-- =============================================================================
-- 0093 · Estado de escritura de un hilo, para la pantalla (ADR-004 D-5, D-9)
-- =============================================================================
-- `add-trade-circles` tarea 4.2. La pantalla del hilo tiene que saber si se puede escribir y, si no, por qué
-- (`trade-circles/circle-thread-access#4`: «Cerrado por salida del círculo», sin campo de escribir; `design.md`
-- §6: «Círculo suspendido», «Tu empresa está suspendida en este círculo», «Círculo disuelto»). La regla ya
-- vive en la base (`app.thread_scope_writable`, `0086`, con la suspensión de `0084`/`0092`); esta función solo
-- la expone con el motivo, para que el cliente no la reescriba (D-4: un único embudo).
--
--   public.thread_write_state(t_id) → text
--     null                  el hilo no existe o no lo leo (indistinguible a propósito: `can_access_thread`);
--     'ESCRIBE'             se puede escribir;
--     'SIN_MERCADO'         hilo de mercado y alguna de las dos sin permiso de mercado (`0086` decisión 3);
--     'CIRCULO_DISUELTO'    el círculo está DISUELTO (D-3 fila 5);
--     'EMPRESA_SUSPENDIDA'  mi empresa está suspendida por impago en ese círculo (D-3 fila 3);
--     'CIRCULO_SUSPENDIDO'  el círculo está SUSPENDIDO (D-3 fila 4);
--     'SALIDA'              la otra empresa ya no es ACTIVA en el círculo (D-3 fila 2, Q-2);
--     'OTRA_SUSPENDIDA'     la otra empresa está suspendida por impago en ese círculo;
--     'SOLO_LECTURA'        cualquier otro caso en que la base no deja escribir (p. ej. un círculo FORMANDOSE).
--
-- Decisiones de detalle (para Fable):
--   1. El «se puede escribir» es `app.thread_scope_writable`, la misma función que usan las políticas de
--      escritura y las RPC (`0086`); el motivo solo se calcula cuando es falso. Así la pantalla nunca dice
--      «se puede» donde la base rechaza, ni al revés.
--   2. El orden de los motivos va de lo más definitivo a lo más pasajero: disuelto, mi suspensión, círculo
--      suspendido, salida de la otra, suspensión de la otra.
--   3. `security definer` porque lee la fila de la otra empresa en `circle_members`, que RLS solo enseña a una
--      empresa ACTIVA o fundadora (una suspendida sigue siendo ACTIVA y la ve). No devuelve nada que la
--      pantalla Socios no muestre ya a un miembro del círculo: estado del círculo y situación de las dos
--      empresas. Para un hilo que no leo devuelve null, igual que si no existiera.
--   4. `OTRA_SUSPENDIDA` no tiene texto en `design.md` §6; lo pone `lib/thread-scope.ts` y es decisión de
--      Claude Code, anotada en la tarea 4.2.
--
-- Escrito por Claude Code (Opus 5.5), a mano (`CLAUDE.md` §3). Banco: `21_estado_de_escritura_del_hilo.sql`.
-- =============================================================================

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
           when h.circle_id is null                     then 'SIN_MERCADO'
           when c.status = 'DISUELTO'                   then 'CIRCULO_DISUELTO'
           when mia.suspended_since is not null         then 'EMPRESA_SUSPENDIDA'
           when c.status = 'SUSPENDIDO'                 then 'CIRCULO_SUSPENDIDO'
           when ot.status is distinct from 'ACTIVA'     then 'SALIDA'
           when ot.suspended_since is not null          then 'OTRA_SUSPENDIDA'
           else 'SOLO_LECTURA'
         end
    from h
    left join public.circles c          on c.id = h.circle_id
    left join public.circle_members mia on mia.circle_id = h.circle_id and mia.org_id = (select org from yo)
    left join public.circle_members ot  on ot.circle_id = h.circle_id and ot.org_id = h.otra;
$$;

comment on function public.thread_write_state(uuid) is
  'ADR-004 D-5/D-9 (0093): si el hilo se puede escribir y, si no, por qué. null si no lo leo.';

revoke execute on function public.thread_write_state(uuid) from public, anon;
grant  execute on function public.thread_write_state(uuid) to authenticated;
