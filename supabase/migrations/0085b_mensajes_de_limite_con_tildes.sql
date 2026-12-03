-- 0085b · Los mensajes de los dos límites, con tildes también en producción.
--
-- Al cruzar el catálogo de las dos bases con las migraciones `0001`–`0085` (3-dic-2026)
-- solo apareció una diferencia de código: en `troxminloxkjwihwfevs` las dos funciones
-- de abajo lanzan su mensaje sin tildes («Limite de inventario alcanzado…», «Limite
-- diario alcanzado…»), mientras que `0002` y `0003`, y la base de e2e, las llevan. El
-- texto llega tal cual al socio, porque la app enseña el mensaje de la excepción.
--
-- Se recrean con el cuerpo exacto de `0002` y `0003`. `create or replace` conserva el
-- dueño, los permisos y los disparadores que las usan. En e2e no cambia nada. Va como
-- `0085b` y no como `0086` porque `0086`–`0088` ya están asignadas en
-- `openspec/changes/add-trade-circles/tasks.md`.

create or replace function app.check_inventory_line_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  offending record;
begin
  for offending in
    select org_id, count(*) as n
    from public.inventory_lines
    where status = 'PUBLISHED'
    group by org_id
    having count(*) > 500000
  loop
    raise exception
      'Límite de inventario alcanzado: la organización % tendría % líneas PUBLISHED (máximo 500000). Archiva o elimina stock antes de continuar.',
      offending.org_id, offending.n;
  end loop;
  return null;
end;
$$;

create or replace function app.check_thread_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  n integer;
begin
  select count(*) into n
  from public.threads
  where created_by_org_id = new.created_by_org_id
    and created_at >= date_trunc('day', now())
    and created_at <  date_trunc('day', now()) + interval '1 day';

  if n >= 25 then
    raise exception
      'Límite diario alcanzado: 25 hilos nuevos por día natural (thread-rate-limiting). Los hilos ya existentes no se ven afectados.';
  end if;
  return new;
end;
$$;
