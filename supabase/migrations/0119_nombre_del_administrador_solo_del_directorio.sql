-- =============================================================================
-- 0119 · F-315: el nombre de la persona administradora, solo de la propia empresa o del directorio
-- =============================================================================
-- Decisión del PO, 21-dic-2026. La `0058` exigía miembro ACTIVE y empresa APPROVED, pero es anterior al permiso de
-- mercado: daba el nombre de cualquier empresa aprobada a quien conociera su identificador. Ahora aplica el mismo
-- filtro que la política `organizations_select_approved`: la propia empresa o `app.directory_org_ids()`.
-- Fuera de eso devuelve NULL, como una empresa inexistente. `create or replace` conserva los privilegios.
-- =============================================================================

create or replace function public.organization_admin_name(p_org_id uuid)
returns text
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select nullif(btrim(m.full_name), '')
    from public.members m
    join public.organizations o on o.id = m.org_id
   where m.org_id = p_org_id
     and o.status = 'APPROVED'
     and m.role = 'ADMIN'
     and m.state = 'ACTIVE'
     and (select app.is_active_member())
     and (p_org_id = (select app.current_org_id())
          or p_org_id in (select app.directory_org_ids()))
   order by m.created_at, m.id
   limit 1
$$;

revoke execute on function public.organization_admin_name(uuid) from public, anon;
grant  execute on function public.organization_admin_name(uuid) to authenticated;
