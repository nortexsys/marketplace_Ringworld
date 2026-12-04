-- Medida 1.8 B · retira el montaje (prefijo `e19…`). Las líneas van por lotes (`__LOTE__`) para no pasar de los
-- 120 s por llamada de la Management API; `__FINAL__` = true retira lo demás.
do $limpieza$
declare
  p uuid := 'e1900000-0000-4000-8000-000000000001';
begin
  delete from public.circle_prices where owner_org_id = p;
  delete from public.inventory_lines
   where id in (select id from public.inventory_lines where org_id = p limit __LOTE__);
  if __FINAL__ then
    if exists (select 1 from public.inventory_lines where org_id = p) then
      raise exception 'Quedan líneas de la proveedora: repite la limpieza por lotes';
    end if;
    delete from public.circle_keys where circle_id::text like 'e19c0000-%';
    delete from public.circle_members where circle_id::text like 'e19c0000-%';
    delete from public.circles where id::text like 'e19c0000-%';
    delete from auth.users where id::text like 'e19b0000-%';
    delete from public.billing_accounts where org_id::text like 'e1900000-%';
    delete from public.organizations where id::text like 'e1900000-%';
  end if;
end
$limpieza$;
