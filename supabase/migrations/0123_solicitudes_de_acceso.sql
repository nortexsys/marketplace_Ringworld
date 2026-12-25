-- =============================================================================
-- 0123 · Las solicitudes de acceso se cuentan por origen y se anotan en un solo paso
-- =============================================================================
-- Hasta aquí la función `access-request` contaba y después insertaba, con un único techo de 20 por hora para todo
-- el mundo. Ahora lo hace la base, en una transacción y de una en una:
--
--   · una solicitud en revisión por email (igual que antes);
--   · 5 intentos por hora y origen;
--   · 100 solicitudes por hora en total, que no frenan a quien trae la invitación de un círculo.
--
-- El origen llega como huella (HMAC) y se borra a las 24 horas. Sin origen conocido solo cuenta el techo general.
-- =============================================================================

create table public.access_request_attempts (
  id          bigint generated always as identity primary key,
  source_hash text,
  created     boolean not null,
  created_at  timestamptz not null default now(),
  constraint access_request_attempts_hash_chk check (source_hash is null or source_hash ~ '^[0-9a-f]{64}$')
);
create index access_request_attempts_reciente_idx on public.access_request_attempts (created_at);

comment on table public.access_request_attempts is
  'Intentos de solicitud de acceso de las ultimas 24 horas, para los limites por hora. Solo la escribe submit_access_request.';

alter table public.access_request_attempts enable row level security;
revoke all on public.access_request_attempts from public, anon, authenticated;

create or replace function public.submit_access_request(
  p_source_hash text,
  p_email       text,
  p_full_name   text,
  p_org_name    text,
  p_country     text,
  p_phone       text,
  p_website     text,
  p_org_kind    text,
  p_invitation  text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  v_email text := lower(btrim(coalesce(p_email, '')));
  v_since timestamptz := now() - interval '1 hour';
  v_id    uuid;
  v_at    timestamptz;
begin
  -- De una en una: contar e insertar van juntos.
  perform pg_advisory_xact_lock(hashtext('submit_access_request'));
  delete from public.access_request_attempts where created_at < now() - interval '24 hours';

  if exists (select 1 from public.registration_requests
              where state = 'PENDING_REVIEW' and applicant_email = v_email) then
    return jsonb_build_object('result', 'pending');
  end if;

  if p_source_hash is not null
     and (select count(*) from public.access_request_attempts
           where source_hash = p_source_hash and created_at > v_since) >= 5 then
    return jsonb_build_object('result', 'limited');
  end if;

  if p_invitation is null
     and (select count(*) from public.access_request_attempts where created and created_at > v_since) >= 100 then
    return jsonb_build_object('result', 'limited');
  end if;

  begin
    insert into public.registration_requests
      (applicant_email, applicant_full_name, org_name, country, applicant_phone, website, org_kind)
    values (v_email, p_full_name, p_org_name, p_country, p_phone, p_website, p_org_kind)
    returning id, submitted_at into v_id, v_at;
    if p_invitation is not null then
      perform public.attach_circle_invitation(v_id, p_invitation);
    end if;
  exception when raise_exception then
    -- La invitación no vale: la solicitud se deshace y el intento cuenta para su origen.
    if p_invitation is null then
      raise;
    end if;
    insert into public.access_request_attempts (source_hash, created) values (p_source_hash, false);
    return jsonb_build_object('result', 'invalid_invitation');
  end;

  insert into public.access_request_attempts (source_hash, created) values (p_source_hash, true);
  return jsonb_build_object('result', 'ok', 'id', v_id, 'submitted_at', v_at);
end;
$$;

comment on function public.submit_access_request(text, text, text, text, text, text, text, text, text) is
  'Anota una solicitud de acceso con sus limites por hora. Solo la llama la funcion access-request (service_role).';

revoke execute on function public.submit_access_request(text, text, text, text, text, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.submit_access_request(text, text, text, text, text, text, text, text, text)
  to service_role;
