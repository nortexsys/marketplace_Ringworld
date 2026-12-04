-- =============================================================================
-- 0090 · Aviso a los ADMIN: «<persona> recibe la clave del círculo <C>» (ADR-005 D-3, T-03)
-- =============================================================================
-- `add-trade-circles` tarea 2.3. ADR-005 D-3 pide que, cuando un navegador completa el reparto pendiente a una
-- persona nueva de una empresa miembro, los ADMIN de esa empresa lo sepan: «Detecta, no impide». El navegador que
-- envuelve puede ser de otra empresa, así que no puede avisar él: la RLS de `circle_key_wraps` solo enseña a cada
-- persona su propia envoltura (0088). Esta RPC de lectura deja que un ADMIN vea, de las personas de SU empresa,
-- cuándo recibió cada una por primera vez la clave de cada círculo y qué empresa se la envolvió.
--
-- Decisiones de detalle (para Fable 5.2, fase 6):
--   1. Sin tabla nueva: el aviso se deriva de `circle_key_wraps`, que ya es el registro (quién, a quién, cuándo).
--      Una tabla de avisos aparte sería una segunda verdad que el servidor podría escribir distinta.
--   2. Una fila por persona y círculo, la de su primera envoltura viva: rotaciones y versiones viejas no repiten
--      el aviso. Si la persona anula su envoltura (`reject_circle_wrap`) y otro navegador le envuelve otra, el
--      aviso puede cambiar de fecha: lo que importa es que la persona aparezca, no cuándo exactamente.
--   3. Se devuelve la EMPRESA que envolvió, no la persona: basta para detectar y no enseña a Beta quién de Alpha
--      tiene la sesión abierta.
--   4. Solo ADMIN activos (`app.is_org_admin`, que en la 0069 mira también la suspensión). Un EDITOR no obtiene
--      filas, igual que si no hubiera nada: el aviso es de quien puede dar de baja a la persona.
--   5. `p_since` filtra por fecha para que la pantalla pida solo lo nuevo. No hay estado de «leído» en la base.
--   6. No cubre a un servidor que actúa (A-1, T-02): un servidor así puede ocultar la fila. Es detección frente
--      a un cliente manipulado o a un alta que el ADMIN no reconoce.
--
-- Escrita por Claude Code (Opus 5.5).
-- =============================================================================

create or replace function public.circle_key_receipts(p_since timestamptz default null)
returns table (circle_id uuid, circle_name text, recipient_member_id uuid, recipient_email text,
               wrapped_by_org_id uuid, wrapped_by_org_name text, received_at timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select r.circle_id, c.name, r.recipient_member_id, m.email, r.wrapped_by_org_id, o.name, r.created_at
    from (
      select distinct on (w.circle_id, w.recipient_member_id)
             w.circle_id, w.recipient_member_id, wb.org_id as wrapped_by_org_id, w.created_at
        from public.circle_key_wraps w
        join public.members mm on mm.id = w.recipient_member_id
        left join public.members wb on wb.id = w.wrapped_by_member_id
       where app.is_org_admin()
         and mm.org_id = app.current_org_id()
       order by w.circle_id, w.recipient_member_id, w.created_at, w.version
    ) r
    join public.circles c  on c.id = r.circle_id
    join public.members m  on m.id = r.recipient_member_id
    left join public.organizations o on o.id = r.wrapped_by_org_id
   where p_since is null or r.created_at > p_since
   order by r.created_at desc;
$$;

revoke execute on function public.circle_key_receipts(timestamptz) from public, anon;
grant  execute on function public.circle_key_receipts(timestamptz) to authenticated;

comment on function public.circle_key_receipts(timestamptz) is
  'ADR-005 D-3, T-03 (0090): para un ADMIN, la primera envoltura de cada persona de su empresa en cada círculo, con la empresa que la envolvió. Lectura; sin filas para quien no es ADMIN.';
