-- Deshace `montaje.sql` en ringworld-e2e (`ogdhyzgjjbbikjbkhxmu`).
drop function if exists public.medida_recifrado_escribir(uuid, uuid, integer, jsonb);
drop function if exists public.medida_recifrado_leer(uuid, uuid, integer, text, integer);
drop table if exists public.medida_recifrado_precios;
notify pgrst, 'reload schema';
