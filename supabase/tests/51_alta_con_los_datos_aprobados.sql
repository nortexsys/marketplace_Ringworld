-- =============================================================================
-- 51 · El alta usa los datos aprobados; cambiarlos vuelve a revisión (0130)
-- =============================================================================
\set ON_ERROR_STOP on
begin;

insert into auth.users (id, email) values
  ('50f00001-0000-4000-8000-000000000001', 'ana@t50.test'),
  ('50f00002-0000-4000-8000-000000000002', 'operador@t50.test');
insert into public.platform_operators (id, full_name)
values ('50f00002-0000-4000-8000-000000000002', 'Operador T50');
insert into public.registration_requests
  (id, org_name, country, applicant_full_name, applicant_email, state, decided_by, decided_at)
values ('50000000-0000-4000-8000-000000000001', 'Rodamientos T50 SL', 'ES', 'Ana Prueba', 'Ana@t50.test',
        'INVITED_APPROVED', '50f00002-0000-4000-8000-000000000002', now());
insert into public.access_tokens (purpose, token_hash, registration_request_id, created_by)
values ('REGISTRATION', encode(sha256(convert_to(repeat('a5', 32), 'UTF8')), 'hex'),
        '50000000-0000-4000-8000-000000000001', '50f00002-0000-4000-8000-000000000002');

create function public.t50(p_token text, p_email text, p_legal text, p_country text) returns uuid language sql as $$
  select public.register_organization(p_token, '50f00001-0000-4000-8000-000000000001', p_email, 'Ana Prueba',
    p_legal, 'B50000001', 'Calle Uno 1', '28001', p_country, 'c@t50.test', '+34 600000001', null,
    array['ES'], array[]::text[], 'VISIBLE_TODOS');
$$;

do $$
declare
  t   text := repeat('a5', 32);
  req uuid := '50000000-0000-4000-8000-000000000001';
  c   record;
begin
  for c in select * from (values
      ('otra@t50.test', 'Rodamientos T50 SL', 'ES', '%email del administrador%'),
      ('ana@t50.test',  'Otra Empresa SL',    'ES', '%pide una revision%'),
      ('ana@t50.test',  'Rodamientos T50 SL', 'FR', '%pide una revision%')) v(email, legal, pais, dice) loop
    begin
      perform public.t50(t, c.email, c.legal, c.pais);
      raise exception 'DEBIA FALLAR';
    exception when others then
      assert sqlerrm like 'Datos no validos%' and sqlerrm like c.dice, '0130: ' || c.legal || ' dijo: ' || sqlerrm;
    end;
  end loop;
  assert exists (select 1 from public.registration_link_validate(t)), '0130: un alta rechazada no gasta el enlace';

  -- Pedir el cambio.
  begin
    perform public.request_registration_change(t, ' Rodamientos T50 SL ', 'es');
    raise exception 'DEBIA FALLAR';
  exception when others then
    assert sqlerrm like '%ya estan aprobados%', '0130: sin cambios no hay revisión, dijo: ' || sqlerrm;
  end;
  assert not public.request_registration_change(repeat('b6', 32), 'Rodamientos T50 Iberia SL', 'PT'),
    '0130: un enlace que no existe no cambia nada';
  assert public.request_registration_change(t, 'Rodamientos T50 Iberia SL', 'pt'), '0130: se pide el cambio';
  assert (select (state, org_name, country, decided_by is null)::text from public.registration_requests where id = req)
       = '(PENDING_REVIEW,"Rodamientos T50 Iberia SL",PT,t)', '0130: vuelve a la cola con los datos nuevos';
  assert (select note from public.registration_request_events where request_id = req order by id desc limit 1)
         like '%Antes: Rodamientos T50 SL (ES)%Ahora: Rodamientos T50 Iberia SL (PT)%', '0130: el historial dice qué cambió';
  assert not exists (select 1 from public.registration_link_validate(t)), '0130: el enlace anterior ya no vale';
  assert not public.request_registration_change(t, 'Rodamientos T50 SL', 'ES'), '0130: ni sirve para pedir otro cambio';
  begin
    perform public.t50(t, 'ana@t50.test', 'Rodamientos T50 Iberia SL', 'PT');
    raise exception 'DEBIA FALLAR';
  exception when others then
    assert sqlerrm like 'El enlace no es valido%', '0130: ni para el alta, dijo: ' || sqlerrm;
  end;
end
$$;

-- El Operador aprueba y genera otro enlace: el alta sale con los datos nuevos.
select set_config('request.jwt.claim.sub', '50f00002-0000-4000-8000-000000000002', true);
set local role authenticated;
update public.registration_requests set state = 'INVITED_APPROVED' where id = '50000000-0000-4000-8000-000000000001';
select set_config('t50.tok', (select token from public.issue_registration_link('50000000-0000-4000-8000-000000000001')), true);
reset role;
do $$
declare o uuid;
begin
  o := public.t50(current_setting('t50.tok'), 'ana@t50.test', 'Rodamientos T50 Iberia SL', 'PT');
  assert (select (legal_name, country)::text from public.organizations where id = o) = '("Rodamientos T50 Iberia SL",PT)',
    '0130: la empresa nace con lo aprobado';
  assert not has_function_privilege('authenticated', 'public.request_registration_change(text, text, text)', 'execute')
     and not has_function_privilege('anon', 'public.request_registration_change(text, text, text)', 'execute')
     and has_function_privilege('service_role', 'public.request_registration_change(text, text, text)', 'execute')
     and not has_function_privilege('authenticated',
       'public.register_organization(text, uuid, text, text, text, text, text, text, text, text, text, text, text[], text[], text)', 'execute'),
    '0130: las dos, solo service_role';
  raise notice 'OK · 0130: el alta usa los datos aprobados';
end
$$;
rollback;
