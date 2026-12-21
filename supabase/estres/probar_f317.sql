-- F-317: la lista de empresas visibles se calcula una vez (InitPlan) en lugar de por línea. SOLO proyecto de estrés.
--   node supabase/estres/psql.mjs probar_f317.sql modo=aplicar    (o modo=quitar)
\set ON_ERROR_STOP on
select set_config('estres.modo', :'modo', false) \g /dev/null
do $$
declare
  antes   text := 'and l.org_id in (select app.visible_inventory_owner_ids())';
  despues text := 'and l.org_id = any ((select array(select app.visible_inventory_owner_ids()))::uuid[])';
  def     text := pg_get_functiondef('app.search_where(text,text[],text,integer,text,text,text,text)'::regprocedure);
begin
  if current_setting('estres.modo') = 'quitar' then
    def := replace(def, despues, antes);
  else
    if strpos(def, antes) = 0 and strpos(def, despues) = 0 then raise exception 'No encuentro el texto a cambiar'; end if;
    def := replace(def, antes, despues);
  end if;
  execute def;
end $$;
select strpos(prosrc, 'select array(select app.visible_inventory_owner_ids())') > 0 as arreglo_puesto from pg_proc where proname = 'search_where';
