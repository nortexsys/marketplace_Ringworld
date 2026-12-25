-- =============================================================================
-- 42 · El límite de inventario es de cada empresa (0120, inventory-management)
-- =============================================================================
-- Una empresa por encima del límite no afecta a las demás. Todo se deshace con `rollback`.
-- =============================================================================
\set ON_ERROR_STOP on
begin;

insert into public.organizations (id, name, country, continent, status) values
  ('42000000-0000-4000-8000-000000000001', 'T42 Llena', 'ES', 'EU', 'APPROVED'),
  ('42000000-0000-4000-8000-000000000002', 'T42 Otra',  'DE', 'EU', 'APPROVED');

-- El estado de partida se siembra sin disparadores: la empresa 1, por encima del límite.
set local session_replication_role = replica;
insert into public.inventory_lines (org_id, part_number, brand, quantity, location_country, status)
select '42000000-0000-4000-8000-000000000001', 'T42-' || g, 'FAG', 1, 'ES', 'PUBLISHED'
  from generate_series(1, 500002) g;
set local session_replication_role = origin;

do $$
declare bloqueado boolean;
begin
  insert into public.inventory_lines (org_id, part_number, brand, quantity, location_country, status)
  values ('42000000-0000-4000-8000-000000000002', '6205-2RS', 'SKF', 5, 'DE', 'PUBLISHED');
  update public.inventory_lines set quantity = 6 where org_id = '42000000-0000-4000-8000-000000000002';
  assert (select quantity from public.inventory_lines where org_id = '42000000-0000-4000-8000-000000000002') = 6,
    '0120: la otra empresa publica y cambia su inventario';
  assert exists (select 1 from pg_locks where locktype = 'advisory' and pid = pg_backend_pid()
                    and classid::bigint = (hashtext('inventory_line_limit')::bigint & 4294967295)
                    and objid::bigint = (hashtext('42000000-0000-4000-8000-000000000002')::bigint & 4294967295)),
    '0120: publicar toma el cerrojo de la empresa hasta el final de la transacción';

  begin
    insert into public.inventory_lines (org_id, part_number, brand, quantity, location_country, status)
    values ('42000000-0000-4000-8000-000000000001', 'T42-UNA-MAS', 'SKF', 5, 'ES', 'PUBLISHED');
    bloqueado := false;
  exception when others then
    bloqueado := sqlerrm like 'Límite de inventario alcanzado%';
    assert sqlerrm not like '%42000000%', '0120: el mensaje no lleva identificadores';
  end;
  assert bloqueado, '0120: la empresa por encima del límite no publica más';

  update public.inventory_lines set status = 'ARCHIVED'
   where org_id = '42000000-0000-4000-8000-000000000001' and part_number in ('T42-1');
  assert (select status from public.inventory_lines where part_number = 'T42-1') = 'ARCHIVED',
    '0120: y puede archivar poco a poco para volver a caber';

  begin
    update public.inventory_lines set status = 'PUBLISHED' where part_number = 'T42-1';
    bloqueado := false;
  exception when others then
    bloqueado := sqlerrm like 'Límite de inventario alcanzado%';
  end;
  assert bloqueado, '0120: volver a publicar también cuenta';
  raise notice 'OK · 0120: el límite de inventario se comprueba por empresa';
end
$$;

rollback;
