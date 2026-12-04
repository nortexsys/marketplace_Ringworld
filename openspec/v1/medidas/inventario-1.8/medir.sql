-- =============================================================================
-- Medida 1.8 B · la búsqueda como mercado, como socia en TODO y como socia en TARIFA. Solo lee.
-- =============================================================================
-- Como cada persona de verdad: rol `authenticated`, RLS encendida, `auth.uid()` por los ajustes de PostgREST. Las
-- dos fases de la búsqueda de la pantalla (0076): `search_part_keys` y `search_offers` de la página 1, con la misma
-- referencia. Termina en error a propósito, con las muestras en el mensaje (no hay nada que deshacer, pero así el
-- resultado sale igual que en la medida A). Las marcas de sustitución (N, ORDEN, REF y PROLOGO) las rellena `correr.mjs`;
-- el prólogo es vacío, o una variante (`variante-*.sql`) que se deshace con el resto al terminar en error.
--
-- Escrito por Claude Code (Opus 5.5).
-- =============================================================================
do $medida$
declare
  n_rep constant int := __N__;
  quien text;
  persona uuid;
  t0 timestamptz;
  j int;
  claves bigint; ofertas bigint;
  ref constant text := '__REF__';
  tiempos jsonb := '{}';
  vistas jsonb := '{}';
begin
  __PROLOGO__
  foreach quien in array array[__ORDEN__] loop
    persona := case quien when 'mercado' then 'e19b0000-0000-4000-8000-000000000002'
                          when 'todo'    then 'e19b0000-0000-4000-8000-000000000003'
                          else                'e19b0000-0000-4000-8000-000000000004' end;
    perform set_config('request.jwt.claim.sub', persona::text, true);
    perform set_config('request.jwt.claims', json_build_object('sub', persona, 'role', 'authenticated')::text, true);
    execute 'set local role authenticated';

    select count(*) into claves from public.search_part_keys(ref);
    select count(*) into ofertas from public.search_offers(p_ref := ref);
    assert claves > 0 and ofertas > 0, format('%s no encuentra nada con %s', quien, ref);
    vistas := vistas || jsonb_build_object(quien, jsonb_build_object('claves', claves, 'ofertas', ofertas,
      'total_ofertas', (select max(total_offers) from public.search_part_keys(ref))));

    for j in 1 .. 5 loop  -- calentamiento
      perform count(*) from public.search_part_keys(ref);
      perform count(*) from public.search_offers(p_ref := ref);
    end loop;
    for j in 1 .. n_rep loop
      t0 := clock_timestamp();
      perform count(*) from public.search_part_keys(ref);
      perform count(*) from public.search_offers(p_ref := ref);
      tiempos := jsonb_set(tiempos, array[quien],
        coalesce(tiempos -> quien, '[]') || to_jsonb(extract(epoch from clock_timestamp() - t0) * 1000));
    end loop;
    execute 'reset role';
  end loop;
  raise exception 'MEDIDA_1_8B %', jsonb_build_object('tiempos', tiempos, 'vistas', vistas);
end
$medida$;
