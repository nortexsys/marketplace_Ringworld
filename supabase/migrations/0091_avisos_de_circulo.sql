-- =============================================================================
-- 0091 · Avisos de círculo: un registro de hechos que leen los ADMIN (`circle-notifications`)
-- =============================================================================
-- `add-trade-circles` tarea 7.1, enmienda del 5-dic-2026 (PO, cinco filas de `DECISIONES-V1.md`; `design.md` §11).
-- Los ADMIN de las empresas de un círculo se enteran de: un rechazo de entrar, cada voto (sin su sentido), el cierre
-- de una votación, una admisión aprobada, la constitución parcial o total y la disolución. Hoy se ven en Socios; el
-- correo, cuando haya proveedor (F-223), leerá esta misma tabla.
--
-- Decisiones de detalle (para Fable 5.2, fase 6):
--   1. Un registro de HECHOS, solo de inserción. `authenticated` solo tiene SELECT, y únicamente con la política;
--      no hay política ni privilegio de INSERT, UPDATE ni DELETE. Escriben las funciones SECURITY DEFINER de abajo,
--      en la misma transacción que produce el hecho: si el hecho se deshace, el aviso también.
--   2. Disparadores sobre las tablas que ya cambian con cada hecho (votos, votaciones, estado del círculo, miembro
--      que acepta), en vez de redefinir las RPC: así ningún camino que produzca el hecho se olvida de avisar
--      (`cast_*_vote`, `circle_close_motions`, `circle_dissolve`, la caducidad, `withdraw_circle`). La excepción es
--      el rechazo: `decline_circle` BORRA la fila del miembro, y un disparador de borrado no distingue un rechazo de
--      otra limpieza, así que lo escribe la propia RPC (cuerpo idéntico al de la 0084 más el aviso).
--   3. El VOTO no guarda el sentido: ni columna ni JSON. La empresa que vota y la votación, nada más
--      (`partners-screen`, PO 5-dic «"X ha votado" sin el sentido»). El cierre guarda el RESULTADO, no quién votó NO.
--      El sentido sigue solo en las tablas de votos (su lectura por socias activas es `F-293`).
--   4. Quién lee se fija al ocurrir el hecho (`audience`), no al leerlo: las filas del miembro cambian o se borran
--      después (un rechazo borra, una salida pasa a SALIDA), y el aviso es de quien estaba entonces. Votos y cierres:
--      las empresas ACTIVA (sin la que se vota en una expulsión). Admisión aprobada: además la admitida.
--      Constitución y disolución: también las fundadoras aún PROPUESTA, y en la disolución la que acaba de salir y
--      la provoca (`left_at = now()`, la misma transacción).
--   5. La política solo deja leer a un ADMIN activo (`app.is_org_admin`, que mira la suspensión, 0069) cuya empresa
--      esté en `audience`. Comparación con `@>` contra un índice GIN y funciones envueltas en `select` (InitPlan,
--      una vez por consulta): nada por fila (lección de F-292).
--   6. Nombres de círculo y empresas copiados al escribir: un ex-miembro no lee ya el círculo ni, quizá, la empresa
--      (0084, 0085), y el aviso tiene que poder decir de qué habla.
--   7. Constitución TOTAL una sola vez: al activarse sin fundadoras pendientes, o cuando la última fundadora
--      propuesta acepta o rechaza con el círculo ya activo y antes hubo un aviso PARCIAL. Los círculos activados
--      antes de esta migración (sin aviso PARCIAL) no reciben un TOTAL a destiempo.
--   8. Sin Realtime: la pantalla lee al abrir (como los avisos de clave de la 0090).
--
-- Escrita por Claude Code (Opus 5.5).
-- =============================================================================

create table public.circle_events (
  id               bigint generated always as identity primary key,
  circle_id        uuid        not null references public.circles (id),
  circle_name      text        not null,
  kind             text        not null check (kind in ('RECHAZO', 'VOTO', 'VOTACION_CERRADA', 'ADMITIDA',
                                                        'CONSTITUIDO_PARCIAL', 'CONSTITUIDO_TOTAL', 'DISUELTO')),
  -- La empresa de la que habla el aviso: la que rechaza, aquella sobre la que se vota, la admitida.
  org_id           uuid        references public.organizations (id),
  org_name         text,
  -- Solo en VOTO: la empresa que vota (nunca su voto).
  actor_org_id     uuid        references public.organizations (id),
  actor_org_name   text,
  motion_kind      text        check (motion_kind in ('ADMISION', 'EXPULSION')),
  motion_id        uuid,
  result           text        check (result in ('APROBADA', 'RECHAZADA')),
  audience         uuid[]      not null,
  created_at       timestamptz not null default now(),
  check ((kind in ('VOTO', 'VOTACION_CERRADA')) = (motion_kind is not null and motion_id is not null)),
  check ((kind = 'VOTACION_CERRADA') = (result is not null)),
  check ((kind = 'VOTO') = (actor_org_id is not null)),
  check ((kind in ('RECHAZO', 'VOTO', 'VOTACION_CERRADA', 'ADMITIDA')) = (org_id is not null))
);
comment on table public.circle_events is
  'circle-notifications (0091): hechos de un círculo para avisar a sus ADMIN. Solo inserción, por funciones SECURITY DEFINER; nunca el sentido de un voto.';

create index circle_events_audience_idx on public.circle_events using gin (audience);
create index circle_events_circle_idx on public.circle_events (circle_id, created_at desc);

alter table public.circle_events enable row level security;
revoke all on public.circle_events from public, anon, authenticated;
grant select on public.circle_events to authenticated;

create policy circle_events_select on public.circle_events
  for select to authenticated
  using ((select app.is_org_admin())
         and audience @> array[(select app.current_org_id())]);

-- -----------------------------------------------------------------------------
-- Quién lee: las empresas del círculo en el momento del hecho
-- -----------------------------------------------------------------------------
create or replace function app.circle_event_audience(p_circle uuid, p_with_founders boolean,
                                                     p_with_just_left boolean, p_exclude uuid default null)
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(distinct m.org_id), '{}'::uuid[])
    from public.circle_members m
   where m.circle_id = p_circle
     and (p_exclude is null or m.org_id <> p_exclude)
     and (m.status = 'ACTIVA'
          or (p_with_founders and m.status = 'PROPUESTA' and m.via = 'FUNDADORA')
          or (p_with_just_left and m.status = 'SALIDA' and m.left_at = now()));
$$;

create or replace function app.circle_event_add(p_circle uuid, p_kind text, p_org uuid, p_actor uuid,
                                                p_motion_kind text, p_motion uuid, p_result text, p_audience uuid[])
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if coalesce(array_length(p_audience, 1), 0) = 0 then
    return;  -- nadie a quien avisar
  end if;
  insert into public.circle_events (circle_id, circle_name, kind, org_id, org_name, actor_org_id, actor_org_name,
                                    motion_kind, motion_id, result, audience)
  values (p_circle, (select name from public.circles where id = p_circle), p_kind,
          p_org, (select name from public.organizations where id = p_org),
          p_actor, (select name from public.organizations where id = p_actor),
          p_motion_kind, p_motion, p_result, p_audience);
end;
$$;

-- Constitución TOTAL tras una aceptación o un rechazo tardío (decisión 7).
create or replace function app.circle_event_total_if_complete(p_circle uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if (select status from public.circles where id = p_circle) in ('ACTIVO', 'SUSPENDIDO')
     and exists (select 1 from public.circle_events where circle_id = p_circle and kind = 'CONSTITUIDO_PARCIAL')
     and not exists (select 1 from public.circle_events where circle_id = p_circle and kind = 'CONSTITUIDO_TOTAL')
     and not exists (select 1 from public.circle_members
                      where circle_id = p_circle and status = 'PROPUESTA' and via = 'FUNDADORA') then
    perform app.circle_event_add(p_circle, 'CONSTITUIDO_TOTAL', null, null, null, null, null,
                                 app.circle_event_audience(p_circle, true, false));
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- Disparadores
-- -----------------------------------------------------------------------------
-- Un voto: «X ha votado», sin el sentido (decisión 3).
create or replace function app.circle_event_on_vote()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind   text := tg_argv[0];
  v_motion uuid;
  v_target uuid;
begin
  if v_kind = 'ADMISION' then
    v_motion := new.admission_id;
    select org_id into v_target from public.circle_admissions where id = v_motion;
  else
    v_motion := new.expulsion_id;
    select org_id into v_target from public.circle_expulsions where id = v_motion;
  end if;
  perform app.circle_event_add(new.circle_id, 'VOTO', v_target, new.voter_org_id, v_kind, v_motion, null,
                               app.circle_event_audience(new.circle_id, false, false, v_target));
  return null;
end;
$$;

create trigger circle_admission_votes_event after insert on public.circle_admission_votes
  for each row execute function app.circle_event_on_vote('ADMISION');
create trigger circle_expulsion_votes_event after insert on public.circle_expulsion_votes
  for each row execute function app.circle_event_on_vote('EXPULSION');

-- El cierre de una votación con su resultado; si es una admisión aprobada, además la entrada.
-- Una votación RETIRADA no es un resultado y no avisa.
create or replace function app.circle_event_on_motion_close()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_kind text := tg_argv[0];
begin
  if old.status = 'ABIERTA' and new.status in ('APROBADA', 'RECHAZADA') then
    perform app.circle_event_add(new.circle_id, 'VOTACION_CERRADA', new.org_id, null, v_kind, new.id, new.status,
                                 app.circle_event_audience(new.circle_id, false, false, new.org_id));
    if v_kind = 'ADMISION' and new.status = 'APROBADA' then
      perform app.circle_event_add(new.circle_id, 'ADMITIDA', new.org_id, null, null, null, null,
                                   app.circle_event_audience(new.circle_id, false, false) || new.org_id);
    end if;
  end if;
  return null;
end;
$$;

create trigger circle_admissions_event after update of status on public.circle_admissions
  for each row execute function app.circle_event_on_motion_close('ADMISION');
create trigger circle_expulsions_event after update of status on public.circle_expulsions
  for each row execute function app.circle_event_on_motion_close('EXPULSION');

-- Constitución (al activarse por primera vez) y disolución.
create or replace function app.circle_event_on_status()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.status = 'FORMANDOSE' and new.status = 'ACTIVO' then
    perform app.circle_event_add(
      new.id,
      case when exists (select 1 from public.circle_members
                         where circle_id = new.id and status = 'PROPUESTA' and via = 'FUNDADORA')
           then 'CONSTITUIDO_PARCIAL' else 'CONSTITUIDO_TOTAL' end,
      null, null, null, null, null, app.circle_event_audience(new.id, true, false));
  elsif new.status = 'DISUELTO' and old.status <> 'DISUELTO' then
    perform app.circle_event_add(new.id, 'DISUELTO', null, null, null, null, null,
                                 app.circle_event_audience(new.id, true, true));
  end if;
  return null;
end;
$$;

create trigger circles_event after update of status on public.circles
  for each row execute function app.circle_event_on_status();

-- La última fundadora propuesta acepta con el círculo ya activo. `left_at is null` deja fuera a una antigua
-- fundadora readmitida por votación, que no es una aceptación de la formación.
create or replace function app.circle_event_on_founder_accept()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if old.status = 'PROPUESTA' and new.status = 'ACTIVA' and new.via = 'FUNDADORA' and old.left_at is null then
    perform app.circle_event_total_if_complete(new.circle_id);
  end if;
  return null;
end;
$$;

create trigger circle_members_founder_event after update of status on public.circle_members
  for each row execute function app.circle_event_on_founder_accept();

-- -----------------------------------------------------------------------------
-- El rechazo: `decline_circle` de la 0084, idéntica, más el aviso (decisión 2)
-- -----------------------------------------------------------------------------
create or replace function public.decline_circle(p_circle_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid := app.current_org_id();
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN rechaza un círculo' using errcode = '42501';
  end if;
  perform 1 from public.circles where id = p_circle_id for update;
  delete from public.circle_members
   where circle_id = p_circle_id and org_id = v_org and status = 'PROPUESTA' and via = 'FUNDADORA'
     and not exists (select 1 from public.circle_admissions
                      where circle_id = p_circle_id and org_id = v_org and status = 'ABIERTA');
  if not found then
    raise exception 'No hay una propuesta de formación para tu empresa en este círculo';
  end if;
  -- circle-notifications (0091): avisa a las ACTIVA y, si era la última fundadora pendiente, la constitución total.
  perform app.circle_event_add(p_circle_id, 'RECHAZO', v_org, null, null, null, null,
                               app.circle_event_audience(p_circle_id, false, false, v_org));
  perform app.circle_event_total_if_complete(p_circle_id);
end;
$$;

-- -----------------------------------------------------------------------------
-- Privilegios: las internas no se ejecutan desde la API
-- -----------------------------------------------------------------------------
revoke execute on function app.circle_event_audience(uuid, boolean, boolean, uuid) from public, anon, authenticated;
revoke execute on function app.circle_event_add(uuid, text, uuid, uuid, text, uuid, text, uuid[]) from public, anon, authenticated;
revoke execute on function app.circle_event_total_if_complete(uuid) from public, anon, authenticated;
revoke execute on function app.circle_event_on_vote() from public, anon, authenticated;
revoke execute on function app.circle_event_on_motion_close() from public, anon, authenticated;
revoke execute on function app.circle_event_on_status() from public, anon, authenticated;
revoke execute on function app.circle_event_on_founder_accept() from public, anon, authenticated;
-- `decline_circle` conserva los privilegios de la 0084 (create or replace no los cambia).
