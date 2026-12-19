-- =============================================================================
-- 0117 · Agentes de IA: borrar a su persona y lo que ella ve de ellos
-- =============================================================================
-- change `add-remote-mcp` (design §3), ADR-006 D-1, D-6, D-9, D-12, ADR-002 D-8. Dos hallazgos de la 0116, que no se
-- edita (aplicada en las dos bases): todo cambio va aquí, con `create or replace` y `alter`.
--
-- (a) Borrar una persona (de Auth, `members` en cascada) fallaba si su agente había escrito una consulta: el agente
--     caía en cascada (`technical_principals.acts_for_member_id`, 0111) y chocaba con `thread_items.sender_principal_id`
--     (`on delete restrict`, 0111). Se resuelve SIN tocar el hilo: el agente no se borra, se queda como lápida.
--       · `acts_for_member_id` pasa a `on delete set null`; al quedarse sin persona el agente se revoca en la misma
--         fila (guardia de 0111) y la forma de 0111 admite un AGENTE sin persona solo si está REVOCADO.
--       · Su concesión de OAuth (código y testigos, solo SHA-256) se borra entera y queda `agent.revoked` /
--         `person_deleted` en la auditoría.
--     Por qué no `on delete set null` en `thread_items.sender_principal_id`: borrar el principal arrastra en cascada su
--     auditoría (`integration_audit.principal_id`, 0113), que es solo de añadir (D-9); y la consulta se quedaría sin
--     firmante, contra `thread_items_one_sender_chk`, `thread_items_content_chk` y `guard_sender_principal` (D-1). Con
--     la lápida, «qué sistema la escribió» sigue siendo una fila y la auditoría del agente sigue entera; de la persona
--     no queda nada (`integration_audit.member_id` ya era `set null`).
--     Lo que no cambia: quien escribió con su propia mano sigue sin poder borrarse (`sender_member_id`, `restrict`).
--
-- (b) Con el ámbito por persona encendido, un EDITOR no veía la consulta que había lanzado su propio agente (no lleva
--     contenido ni claves). ADR-006 D-6: lo que hace el agente de una persona lo ve esa persona. Se abre la FILA (los
--     metadatos en claro: referencia, marca, cantidad, estado) y su hilo, en la web y en la API del agente, y nada más:
--       · ni para nadie más (la condición es «el firmante es un agente que actúa por quien lee»);
--       · ni el contenido cifrado: la consulta del agente no tiene, y lo que conteste la otra empresa sigue viéndose
--         solo con clave (la RLS de las claves no cambia). El reparto de claves no se toca (ADR-002 §10 Q-1).
--     Barata: la lista de agentes de quien lee se calcula una vez por consulta (InitPlan), con índice.
--
-- Escrita por Claude Code (Opus 5.5); no pasa por el arnés. Banco: `39_agentes_borrado_y_visibilidad.sql`.
-- =============================================================================

-- ── 1 · Índices ──────────────────────────────────────────────────────────────

-- Los agentes de una persona: lo usan el `set null` al borrarla, la política de lectura y `member_sees_item_for`.
create index technical_principals_acts_for_idx on public.technical_principals (acts_for_member_id)
  where acts_for_member_id is not null;

-- «¿Ha escrito en este hilo algún agente de quien lee?»: una sonda por hilo. Cubre también lo que hacía el índice de
-- 0111 (`sender_principal_id` sola), que se retira.
create index thread_items_sender_principal_thread_idx on public.thread_items (sender_principal_id, thread_id)
  where sender_principal_id is not null;
drop index public.thread_items_sender_principal_idx;

-- ── 2 · (a) El agente sobrevive a su persona, revocado ──────────────────────

alter table public.technical_principals
  drop constraint technical_principals_shape_chk,
  add constraint technical_principals_shape_chk check (
    case kind
      when 'PUENTE' then box_public_key is not null and sign_public_key is not null
                         and secret_hash is null and acts_for_member_id is null
      when 'CREDENCIAL' then box_public_key is null and sign_public_key is null
                             and secret_hash is not null and expires_at is not null and acts_for_member_id is null
      -- Sin persona solo una lápida: la persona se borró y el agente quedó revocado (0117).
      when 'AGENTE' then box_public_key is null and sign_public_key is null
                         and secret_hash is not null and expires_at is not null
                         and (acts_for_member_id is not null or (state = 'REVOCADO' and revoked_at is not null))
      else false
    end);

alter table public.technical_principals
  drop constraint technical_principals_acts_for_member_id_fkey,
  add constraint technical_principals_acts_for_member_id_fkey
    foreign key (acts_for_member_id) references public.members (id) on delete set null;

-- La guardia de 0111, más la persona: un agente actúa siempre por la misma (D-12) y, si la pierde, cae ahí mismo.
create or replace function app.guard_principal()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if (new.id, new.org_id, new.kind, new.box_public_key, new.sign_public_key, new.created_at)
     is distinct from (old.id, old.org_id, old.kind, old.box_public_key, old.sign_public_key, old.created_at) then
    raise exception 'La empresa, la clase y las claves públicas de un principal no cambian: da de alta otro (ADR-006 D-1).';
  end if;
  if new.acts_for_member_id is distinct from old.acts_for_member_id then
    if new.acts_for_member_id is not null then
      raise exception 'Un agente actúa siempre por la misma persona: conecta otro (ADR-006 D-12).';
    end if;
    -- Solo llega aquí el `set null` de borrar a la persona (o quien lo imite): sin persona no hay agente.
    new.state := 'REVOCADO';
    new.revoked_at := coalesce(old.revoked_at, now());
  end if;
  if old.state = 'REVOCADO' and new.state <> 'REVOCADO' then
    raise exception 'Un principal revocado no vuelve a activarse (ADR-006 D-8).';
  end if;
  return new;
end;
$$;

-- Lo que queda después: la concesión fuera (código y testigos, en cascada) y la caída en la auditoría, sin persona.
create function app.agent_person_gone()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.kind <> 'AGENTE' then
    return null;
  end if;
  delete from public.oauth_grants where principal_id = new.id;
  if old.state is distinct from 'REVOCADO' then
    insert into public.integration_audit (org_id, principal_id, member_id, action, status, code)
    values (new.org_id, new.id, null, 'agent.revoked', 200, 'person_deleted');
  end if;
  return null;
end;
$$;

create trigger technical_principals_person_gone after update of acts_for_member_id on public.technical_principals
  for each row when (old.acts_for_member_id is not null and new.acts_for_member_id is null)
  execute function app.agent_person_gone();

-- El mandato de un agente sigue sin cambiar (0116), salvo perder a quien lo creó: `created_by_member_id` es
-- `on delete set null` (0113) y, ahora que el agente sobrevive a su persona, ese `set null` llega hasta aquí.
create or replace function app.guard_agent_mandate()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'UPDATE' then
    if exists (select 1 from public.technical_principals tp
                where tp.id in (new.principal_id, old.principal_id) and tp.kind = 'AGENTE')
       and not (new.created_by_member_id is null
                and to_jsonb(new) - 'created_by_member_id' = to_jsonb(old) - 'created_by_member_id') then
      raise exception 'El mandato de un agente de IA lo fija la base y no cambia (ADR-006 D-10, D-12).' using errcode = '42501';
    end if;
    return new;
  end if;
  if exists (select 1 from public.technical_principals tp where tp.id = new.principal_id and tp.kind = 'AGENTE')
     and (new.version <> 1 or new.actions is distinct from app.agent_actions() or not new.market
          or new.circle_ids is not null or new.counterparty_ids is not null or new.max_quantity is not null) then
    raise exception 'El mandato de un agente de IA lo fija la base y no cambia: buscar, leer y consultar sin comentario (ADR-006 D-10, D-12).'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ── 3 · (b) Lo que hizo su agente lo ve su persona (ADR-006 D-6) ─────────────

-- Los agentes por los que actúa quien llama, también los ya revocados: lo que hicieron sigue siendo suyo. Para las
-- políticas, envuelta en `(select …)` para que se calcule una vez por consulta.
create function app.my_agent_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(tp.id order by tp.id), '{}'::uuid[])
    from public.technical_principals tp
   where tp.acts_for_member_id = auth.uid() and tp.kind = 'AGENTE';
$$;

-- El elemento: lo de 0051, más «lo firmó uno de mis agentes».
alter policy thread_items_select_participant on public.thread_items
  using (
    (select app.is_active_member())
    and app.can_access_thread(thread_id)
    and (
      (select app.caller_bypasses_visibility_scope())
      or exists (
        select 1
          from public.thread_item_keys tik
         where tik.item_id = thread_items.id
           and tik.recipient_member_id = (select auth.uid())
      )
      or sender_principal_id = any ((select app.my_agent_ids())::uuid[])
    )
  );

-- El hilo: lo de 0089, más «en él escribió uno de mis agentes». Sin esto la persona no llega a la consulta desde la
-- lista de conversaciones.
alter policy threads_select_participant on public.threads
  using (
    (select app.is_active_member())
    and ((select app.current_org_id()) = org_low_id or (select app.current_org_id()) = org_high_id)
    and case when circle_id is null then true
             else circle_id = any ((select app.circle_read_ids())::uuid[]) end
    and (
      (select app.caller_bypasses_visibility_scope())
      or exists (
        select 1
          from public.thread_item_keys tik
          join public.thread_items ti on ti.id = tik.item_id
         where ti.thread_id = threads.id
           and tik.recipient_member_id = (select auth.uid())
      )
      or exists (
        select 1
          from public.thread_items ti
         where ti.thread_id = threads.id
           and ti.sender_principal_id = any ((select app.my_agent_ids())::uuid[])
      )
    )
  );

-- La API del agente (I-P11): el mismo criterio que la web, con el miembro como argumento.
create or replace function app.member_sees_item_for(p_member uuid, p_item public.thread_items)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.members m
     where m.id = p_member
       and (not app.org_scope_on(m.org_id)
            or m.visibility_scope = 'ORG_METADATA'
            or exists (select 1 from public.thread_item_keys k
                        where k.item_id = (p_item).id and k.recipient_member_id = m.id)
            or exists (select 1 from public.technical_principals tp
                        where tp.id = (p_item).sender_principal_id
                          and tp.acts_for_member_id = m.id and tp.kind = 'AGENTE')));
$$;

-- ── 4 · Privilegios ──────────────────────────────────────────────────────────
-- Internas de nadie; `my_agent_ids` la necesitan las políticas (y Realtime, que las reutiliza: 0011), así que la ejecuta
-- `authenticated`. Es STABLE y solo devuelve identificadores de los agentes de quien llama.

revoke execute on function
  app.guard_principal(),
  app.agent_person_gone(),
  app.guard_agent_mandate(),
  app.member_sees_item_for(uuid, public.thread_items)
  from public, anon, authenticated, service_role;

revoke execute on function app.my_agent_ids() from public, anon, service_role;
grant execute on function app.my_agent_ids() to authenticated;
