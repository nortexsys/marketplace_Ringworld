-- =============================================================================
-- 0118 · Conectar una IA con la web abierta desde hace más de 10 minutos
-- =============================================================================
-- change `add-remote-mcp` (design §2, tasks 5.2), ADR-006 D-5. Decisión del PO del 20-dic-2026: opción B. La 0116 no se
-- edita (aplicada en las dos bases); `oauth_consent_approve` y `oauth_consent_deny` no cambian.
--
-- El hueco: `oauth_consent_approve` exige a la vez (a) la contraseña escrita hace menos de 10 minutos en la sesión que
-- llama (`app.password_recent`, el `amr` del testigo) y (b) que esa sesión sea la que abrió la pantalla. La web comprueba
-- la contraseña como en «Integraciones», con un cliente aparte que entra con ella (`withPassword`) y, por tanto, abre OTRA
-- sesión de GoTrue. Con la web abierta desde hace más de 10 minutos, la sesión de la pantalla no tiene (a) y la recién
-- autenticada no tiene (b): no había forma de aprobar.
--
-- `oauth_consent_rebind` pasa la petición a la sesión recién autenticada, que después aprueba con `oauth_consent_approve`
-- tal cual. Solo lo consigue quien podría aprobar desde la pantalla si su sesión tuviera la contraseña reciente:
--   · la misma persona que reclamó la petición al abrirla (no se reclama una libre: eso es de `oauth_consent_open`);
--   · con el `state` de esa pantalla, comparado como en `oauth_consent_approve` (su SHA-256 contra el guardado);
--   · con la contraseña escrita hace menos de 10 minutos en la sesión que llama: no sirve para saltársela;
--   · con la petición vigente y sin decidir.
-- La sesión anterior pierde la petición (ya no es `session_id`): ni aprueba, ni niega, ni la vuelve a abrir. Repetirlo
-- desde la misma sesión no cambia nada. Bloquea la fila como las otras tres (`for update`): con un `open` de otra
-- pestaña, el que llega después ve lo que dejó el primero (otro `state`, u otra sesión) y se rechaza.
--
-- Auditoría: `agent.consent_rebound` con la persona y la petición (`object_id`); sin sesiones, `state` ni contraseña.
--
-- Escrita por Claude Code (Opus 5.5); no pasa por el arnés. Banco: `40_oauth_rebind.sql`.
-- =============================================================================

create function public.oauth_consent_rebind(p_request uuid, p_state text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  yo  uuid := auth.uid();
  org uuid := app.current_org_id();
  ses text := app.jwt_session_id();
  r   public.oauth_requests%rowtype;
begin
  if not app.person_of(org) then
    raise exception 'Conectar una IA lo hace una persona de la empresa, con su sesión.' using errcode = '42501';
  end if;
  if not app.password_recent() then
    raise exception 'Escribe tu contraseña para conectar una IA: vale durante 10 minutos.'
      using errcode = '42501', hint = 'password_required';
  end if;
  if ses is null then
    raise exception 'No se reconoce tu sesión: vuelve a entrar.' using errcode = '42501';
  end if;
  select * into r from public.oauth_requests where id = p_request for update;
  if not found or r.expires_at <= now() or r.decided_at is not null then
    raise exception 'Este enlace de conexión ya no vale: vuelve a iniciar la conexión desde tu IA.';
  end if;
  -- Sin reclamar, `member_id` y `screen_state_hash` son nulos y no casan con nada.
  if r.member_id is distinct from yo
     or r.screen_state_hash is distinct from sha256(convert_to(coalesce(p_state, ''), 'UTF8')) then
    raise exception 'Esta aprobación no viene de la pantalla de tu sesión: vuelve a iniciar la conexión desde tu IA.'
      using errcode = '42501';
  end if;

  if r.session_id is distinct from ses then
    update public.oauth_requests set session_id = ses where id = r.id;
    insert into public.integration_audit (org_id, member_id, action, object_id, status, code)
    values (org, yo, 'agent.consent_rebound', r.id, 200, 'ok');
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

revoke execute on function public.oauth_consent_rebind(uuid, text) from public, anon, service_role;
grant execute on function public.oauth_consent_rebind(uuid, text) to authenticated;
