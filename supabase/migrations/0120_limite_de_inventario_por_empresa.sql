-- =============================================================================
-- 0120 · El límite de inventario se comprueba por empresa
-- =============================================================================
-- El límite es de cada empresa (500.000 líneas PUBLISHED, inventory-management). Hasta hoy el disparador contaba las
-- de todas en cada escritura. Ahora:
--   · solo cuenta las empresas a las que la sentencia les publica líneas (tablas de transición);
--   · pone en fila las publicaciones de una misma empresa, para que dos cargas a la vez no cuenten cada una por su
--     lado. El cerrojo es por empresa y dura la transacción: no hace esperar a nadie más.
-- Cambiar otras columnas de una línea ya publicada, o archivarla, no recuenta nada.
--
-- Postgres no admite tablas de transición en un disparador de varios eventos: van dos, con la misma función.
-- =============================================================================

create or replace function app.check_inventory_line_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  empresas uuid[];
  empresa  uuid;
  n        bigint;
begin
  if tg_op = 'INSERT' then
    select array_agg(distinct x.org_id order by x.org_id) into empresas
      from nuevas x
     where x.status = 'PUBLISHED';
  else
    select array_agg(distinct x.org_id order by x.org_id) into empresas
      from nuevas x
      left join viejas v on v.id = x.id
     where x.status = 'PUBLISHED'
       and (v.id is null or v.status is distinct from 'PUBLISHED' or v.org_id is distinct from x.org_id);
  end if;

  -- En orden, para que dos sentencias que toquen a las mismas empresas no se esperen en cruz.
  foreach empresa in array coalesce(empresas, '{}') loop
    perform pg_advisory_xact_lock(hashtext('inventory_line_limit'), hashtext(empresa::text));
    select count(*) into n
      from public.inventory_lines
     where org_id = empresa and status = 'PUBLISHED';
    if n > 500000 then
      raise exception
        'Límite de inventario alcanzado: tu organización tendría % líneas PUBLISHED (máximo 500000). Archiva o elimina stock antes de continuar.',
        n;
    end if;
  end loop;
  return null;
end;
$$;

revoke execute on function app.check_inventory_line_limit() from public, anon, authenticated;

drop trigger if exists inventory_lines_limit on public.inventory_lines;
drop trigger if exists inventory_lines_limit_insert on public.inventory_lines;
drop trigger if exists inventory_lines_limit_update on public.inventory_lines;

create trigger inventory_lines_limit_insert
  after insert on public.inventory_lines
  referencing new table as nuevas
  for each statement execute function app.check_inventory_line_limit();

create trigger inventory_lines_limit_update
  after update on public.inventory_lines
  referencing old table as viejas new table as nuevas
  for each statement execute function app.check_inventory_line_limit();
