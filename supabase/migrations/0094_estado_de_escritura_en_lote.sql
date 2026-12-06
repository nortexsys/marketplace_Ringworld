-- =============================================================================
-- 0094 · Estado de escritura de varios hilos a la vez, para la lista (MSG-01-C)
-- =============================================================================
-- `add-trade-circles` tarea 4.2. El complemento aprobado MSG-01-C marca «Solo lectura» los hilos de círculo que
-- ya no se pueden escribir. La lista pinta 30 hilos por página: una llamada a `thread_write_state` (`0093`) por
-- hilo serían 30 viajes. Esta función es la misma regla para una lista de ids, en una sola consulta.
--
--   public.thread_write_states(p_ids uuid[]) → table (thread_id uuid, state text)
--     una fila por id que leo (los que no leo no salen, igual que en `threads`), con el estado de `0093`.
--
-- Decisiones de detalle (para Fable):
--   1. Delega fila a fila en `public.thread_write_state`: una sola definición de los motivos. Es `security
--      definer` como ella y por lo mismo (lee la fila de la otra empresa en `circle_members`).
--   2. Como mucho 100 ids por llamada (la lista pide 30): un array sin tope sería una forma barata de pedir
--      trabajo a la base. Más de 100 es un error, no un recorte silencioso.
--
-- Escrito por Claude Code (Opus 5.5), a mano (`CLAUDE.md` §3). Banco: `21_estado_de_escritura_del_hilo.sql`.
-- =============================================================================

create or replace function public.thread_write_states(p_ids uuid[])
returns table (thread_id uuid, state text)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(cardinality(p_ids), 0) > 100 then
    raise exception 'Como mucho 100 hilos por llamada (%).', cardinality(p_ids);
  end if;
  return query
    select x.id, s.state
      from (select distinct unnest(coalesce(p_ids, '{}'::uuid[])) as id) x
      cross join lateral (select public.thread_write_state(x.id) as state) s
     where s.state is not null;
end;
$$;

comment on function public.thread_write_states(uuid[]) is
  'MSG-01-C (0094): thread_write_state de varios hilos; solo los que leo. Como mucho 100.';

revoke execute on function public.thread_write_states(uuid[]) from public, anon;
grant  execute on function public.thread_write_states(uuid[]) to authenticated;
