-- =============================================================================
-- 0084 · Círculos de comercio: tablas, máquina de estados, votaciones y suscripción
-- =============================================================================
-- `add-trade-circles` tarea 1.2. Diseño: `openspec/changes/add-trade-circles/design.md` §1-§5; specs
-- `trade-circles` (circle-lifecycle, circle-formation, circle-admission, circle-exit, circle-subscription,
-- market-access, circle-inventory-scope). Banco: `supabase/tests/15_circulos.sql`.
--
-- Esta migración crea el modelo y sus verbos. NO cambia todavía lo que ve nadie del mercado:
--   · las guardias de visibilidad (inventario, Directorio, claves públicas, favoritos, watchers,
--     `partners_only`, `market_inventory_hidden`, `inventory_scope`) llegan con la 0085;
--   · el ámbito de los hilos (`threads.circle_id`, ADR-004), con la 0086;
--   · la invitación de terceros (`CIRCLE_INVITE`, `org_kind` en el registro), con la 0087;
--   · la clave y la tarifa del círculo (ADR-005 con su §14) y el borrado de precios al salir, con la 0088.
-- Aquí solo se marca `key_rotation_pending` donde ADR-005 D-1 y D-6 lo piden.
--
-- Decisiones de esta migración que el diseño no fijaba a este nivel (se citan en el banco):
--   1. Una fundadora PROPUESTA acepta mientras el círculo está FORMANDOSE, o después solo si todas
--      las empresas ACTIVA entraron como fundadoras. Aceptar es votar SI a las fundadoras
--      (`design.md` §3); una socia admitida después no ha votado a la fundadora pendiente, y dejarla
--      entrar rompería la unanimidad (T-03, T-04).
--   2. La empresa que entra ACTIVA sin suscripción pagada entra suspendida (`suspended_since`): el
--      círculo solo se activa con dos al día (circle-lifecycle#1).
--   3. La afectada por una expulsión no ve la votación ni sus votos, igual que la candidata de una
--      admisión no ve quién votó qué (circle-admission#2).
--   4. Una propuesta rechazada, retirada o de un círculo disuelto devuelve a la candidata a donde
--      estaba: a SALIDA si era una readmisión, sin fila si no.
--   5. Las personas que votan, aceptan o confirman se guardan sin clave foránea a `members`: el
--      registro (T-27) sobrevive a la baja de la persona.
--
-- Escrituras solo por RPC (`design.md` §8): `authenticated` solo tiene SELECT, con política, en las
-- diez tablas nuevas. Todas las funciones `security definer` fijan `search_path` (T-21).
--
-- Escrito por Claude Code (Opus 5.5), a mano (`CLAUDE.md` §3).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1 · organizations: tipo de empresa, permiso de mercado y ocultación al mercado
-- -----------------------------------------------------------------------------
-- Las heredadas quedan DISTRIBUIDOR con permiso de mercado (market-access#1, ADR-004 I-C6).
alter table public.organizations
  add column if not exists org_kind                text    not null default 'DISTRIBUIDOR',
  add column if not exists market_access           boolean not null default true,
  add column if not exists market_inventory_hidden boolean not null default false;

alter table public.organizations drop constraint if exists organizations_org_kind_chk;
alter table public.organizations
  add constraint organizations_org_kind_chk check (org_kind in ('DISTRIBUIDOR', 'OTRA'));

comment on column public.organizations.org_kind is
  'add-trade-circles (0084): DISTRIBUIDOR u OTRA. Lo declara el registro y lo fija el operador (0087).';
comment on column public.organizations.market_access is
  'add-trade-circles (0084): permiso de mercado. Solo el operador lo cambia (set_org_market_access), con registro en market_access_events.';
comment on column public.organizations.market_inventory_hidden is
  'add-trade-circles (0084, Q-7): «el mercado no ve mi inventario». Lo cambia el ADMIN (set_market_inventory_hidden); la 0085 lo aplica.';

-- La guardia de columnas (0067) gana las tres: desde el cliente no se tocan.
create or replace function app.guard_organization_columns()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
begin
  if current_user in ('service_role','postgres') or auth.uid() is null then
    return new;
  end if;
  if new.name   is distinct from old.name
  or new.legal_name is distinct from old.legal_name
  or new.country is distinct from old.country
  or new.continent is distinct from old.continent
  or new.status is distinct from old.status
  or new.created_at is distinct from old.created_at
  or new.favorite_count is distinct from old.favorite_count
  or new.contact_phone is distinct from old.contact_phone
  or new.contact_email is distinct from old.contact_email
  or new.address is distinct from old.address
  or new.city is distinct from old.city
  or new.postal_code is distinct from old.postal_code
  or new.org_kind is distinct from old.org_kind
  or new.market_access is distinct from old.market_access
  or new.market_inventory_hidden is distinct from old.market_inventory_hidden then
    raise exception 'Desde el cliente solo se cambia inventory_visibility_mode y visibility_scope_enabled; el resto es del operador o derivado';
  end if;
  return new;
end;
$$;

create table if not exists public.market_access_events (
  id          uuid primary key default gen_random_uuid(),
  org_id      uuid not null references public.organizations (id),
  from_access boolean not null,
  to_access   boolean not null,
  note        text check (note is null or char_length(note) <= 300),
  changed_by  uuid not null,
  changed_at  timestamptz not null default now()
);
comment on table public.market_access_events is
  'add-trade-circles (0084), market-access#4: cada cambio del permiso de mercado, con el operador y la hora.';

-- -----------------------------------------------------------------------------
-- 2 · Círculos y empresas en un círculo (design §1, §2)
-- -----------------------------------------------------------------------------
create table if not exists public.circles (
  id                   uuid primary key default gen_random_uuid(),
  name                 text not null check (char_length(btrim(name)) between 1 and 80),
  status               text not null default 'FORMANDOSE'
                       check (status in ('FORMANDOSE', 'ACTIVO', 'SUSPENDIDO', 'DISUELTO')),
  created_by_org_id    uuid not null references public.organizations (id),
  created_by_member_id uuid,
  created_at           timestamptz not null default now(),
  status_changed_at    timestamptz not null default now(),
  activated_at         timestamptz,
  -- ADR-005 D-1: nulos hasta la primera activación; entonces 0 y rotación pendiente.
  key_version          integer check (key_version is null or key_version >= 0),
  key_rotation_pending boolean not null default false
);
comment on table public.circles is
  'add-trade-circles (0084): un círculo de comercio. Se escribe solo por RPC; el estado lo lleva app.circle_recompute_status().';

create table if not exists public.circle_members (
  circle_id       uuid not null references public.circles (id),
  org_id          uuid not null references public.organizations (id),
  status          text not null check (status in ('PROPUESTA', 'ACTIVA', 'SALIDA')),
  -- Cómo llegó a PROPUESTA la última vez: fundadora (acepta ella) o admisión (votan las demás).
  via             text not null check (via in ('FUNDADORA', 'ADMISION')),
  inventory_scope text not null default 'TODO' check (inventory_scope in ('TODO', 'TARIFA')),
  suspended_since timestamptz,
  proposed_at     timestamptz not null default now(),
  joined_at       timestamptz,
  left_at         timestamptz,
  exit_reason     text check (exit_reason in ('SALIDA', 'EXPULSION', 'DISOLUCION')),
  primary key (circle_id, org_id),
  check (status = 'ACTIVA' or suspended_since is null),
  check ((status = 'SALIDA') = (exit_reason is not null) or status = 'PROPUESTA')
);
create index if not exists circle_members_org_idx on public.circle_members (org_id);
comment on table public.circle_members is
  'add-trade-circles (0084): empresa en un círculo. suspended_since no nulo = ACTIVA suspendida por impago (ADR-004 D-3). inventory_scope: qué ve ese círculo de mi inventario (Q-7).';

-- Aceptar la formación = votar SI a cada fundadora (design §3). La creadora acepta al crear.
create table if not exists public.circle_formation_acceptances (
  circle_id   uuid not null references public.circles (id),
  org_id      uuid not null references public.organizations (id),
  member_id   uuid not null,
  accepted_at timestamptz not null default now(),
  primary key (circle_id, org_id)
);

create table if not exists public.circle_admissions (
  id                    uuid primary key default gen_random_uuid(),
  circle_id             uuid not null references public.circles (id),
  org_id                uuid not null references public.organizations (id),
  proposed_by_org_id    uuid not null references public.organizations (id),
  proposed_by_member_id uuid not null,
  status                text not null default 'ABIERTA'
                        check (status in ('ABIERTA', 'APROBADA', 'RECHAZADA', 'RETIRADA')),
  created_at            timestamptz not null default now(),
  closed_at             timestamptz
);
create unique index if not exists circle_admissions_una_abierta
  on public.circle_admissions (circle_id, org_id) where status = 'ABIERTA';

create table if not exists public.circle_admission_votes (
  admission_id    uuid not null references public.circle_admissions (id),
  circle_id       uuid not null references public.circles (id),
  voter_org_id    uuid not null references public.organizations (id),
  voter_member_id uuid not null,
  vote            text not null check (vote in ('SI', 'NO')),
  cast_at         timestamptz not null default now(),
  primary key (admission_id, voter_org_id)
);

create table if not exists public.circle_expulsions (
  id                    uuid primary key default gen_random_uuid(),
  circle_id             uuid not null references public.circles (id),
  org_id                uuid not null references public.organizations (id),
  proposed_by_org_id    uuid not null references public.organizations (id),
  proposed_by_member_id uuid not null,
  status                text not null default 'ABIERTA'
                        check (status in ('ABIERTA', 'APROBADA', 'RECHAZADA', 'RETIRADA')),
  created_at            timestamptz not null default now(),
  closed_at             timestamptz
);
create unique index if not exists circle_expulsions_una_abierta
  on public.circle_expulsions (circle_id, org_id) where status = 'ABIERTA';

create table if not exists public.circle_expulsion_votes (
  expulsion_id    uuid not null references public.circle_expulsions (id),
  circle_id       uuid not null references public.circles (id),
  voter_org_id    uuid not null references public.organizations (id),
  voter_member_id uuid not null,
  vote            text not null check (vote in ('SI', 'NO')),
  cast_at         timestamptz not null default now(),
  primary key (expulsion_id, voter_org_id)
);

-- Un voto emitido no cambia ni se borra por ninguna vía (circle-admission#4, #5; T-27).
create or replace function app.guard_vote_immutable()
returns trigger
language plpgsql
set search_path to 'public', 'pg_temp'
as $$
begin
  raise exception 'Un voto emitido no se cambia ni se borra (T-27)';
end;
$$;

drop trigger if exists circle_admission_votes_inmutables on public.circle_admission_votes;
create trigger circle_admission_votes_inmutables
  before update or delete on public.circle_admission_votes
  for each row execute function app.guard_vote_immutable();
drop trigger if exists circle_expulsion_votes_inmutables on public.circle_expulsion_votes;
create trigger circle_expulsion_votes_inmutables
  before update or delete on public.circle_expulsion_votes
  for each row execute function app.guard_vote_immutable();

-- -----------------------------------------------------------------------------
-- 3 · Suscripción por empresa y círculo (VERIFICACION 1.4, consecuencia 1; Q-5)
-- -----------------------------------------------------------------------------
-- Separada de `billing_accounts`, que no se toca.
create table if not exists public.circle_subscriptions (
  circle_id       uuid not null references public.circles (id),
  org_id          uuid not null references public.organizations (id),
  paid_until      timestamptz not null,
  last_payment_at timestamptz not null default now(),
  confirmed_by    uuid not null,
  primary key (circle_id, org_id)
);

create table if not exists public.circle_subscription_payments (
  id           uuid primary key default gen_random_uuid(),
  circle_id    uuid not null references public.circles (id),
  org_id       uuid not null references public.organizations (id),
  payment_date date not null,
  note         text check (note is null or char_length(note) <= 300),
  recorded_by  uuid not null,
  recorded_at  timestamptz not null default now()
);
create index if not exists circle_subscription_payments_idx
  on public.circle_subscription_payments (circle_id, org_id);

-- -----------------------------------------------------------------------------
-- 4 · Funciones del embudo (design §5; ADR-004 D-4; ADR-005 D-5)
-- -----------------------------------------------------------------------------
-- Todas `stable`, `security definer`, y se llaman como `(select …)`: una vez por consulta (F-253).

-- Mis círculos, para las políticas sin recursión sobre `circle_members`. Devuelven un array para
-- envolverse como `(select app.f())` (guardia 0062 del banco):
--   my_circle_ids()          con cualquier estado (la propuesta y la salida incluidas);
--   my_active_circle_ids()   ACTIVA (suspendida o no);
--   my_founder_circle_ids()  ACTIVA, o fundadora PROPUESTA, que ve a las fundadoras (circle-formation#2).
create or replace function app.my_circle_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(m.circle_id), '{}')
    from public.circle_members m
   where m.org_id = app.current_org_id()
     and app.is_active_member();
$$;

create or replace function app.my_active_circle_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(m.circle_id), '{}')
    from public.circle_members m
   where m.org_id = app.current_org_id()
     and m.status = 'ACTIVA'
     and app.is_active_member();
$$;

create or replace function app.my_founder_circle_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(m.circle_id), '{}')
    from public.circle_members m
   where m.org_id = app.current_org_id()
     and (m.status = 'ACTIVA' or (m.status = 'PROPUESTA' and m.via = 'FUNDADORA'))
     and app.is_active_member();
$$;

-- Lectura, escritura y precio por círculo (ADR-004 D-3, D-4; ADR-005 D-5). Escribir en un hilo exige
-- además que la otra empresa pueda (ADR-004 D-3, fila 2): eso lo mira el hilo, en la 0086.
create or replace function app.circle_access()
returns table (lectura uuid[], escritura uuid[], precio uuid[])
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(m.circle_id), '{}'),
         coalesce(array_agg(m.circle_id) filter (where m.suspended_since is null and c.status = 'ACTIVO'), '{}'),
         coalesce(array_agg(m.circle_id) filter (where m.suspended_since is null and c.status = 'ACTIVO'), '{}')
    from public.circle_members m
    join public.circles c on c.id = m.circle_id
   where m.org_id = app.current_org_id()
     and m.status = 'ACTIVA'
     and app.is_active_member();
$$;

-- Socias por círculo: comparto un círculo ACTIVO en el que las dos estamos ACTIVA y al día.
-- `inventory_scope` es el que la socia ha elegido para ese círculo (qué ve el círculo de su inventario).
create or replace function app.partner_circle_scopes()
returns table (org_id uuid, circle_id uuid, inventory_scope text)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select o.org_id, o.circle_id, o.inventory_scope
    from public.circle_members me
    join public.circles c        on c.id = me.circle_id and c.status = 'ACTIVO'
    join public.circle_members o on o.circle_id = me.circle_id
                                and o.org_id <> me.org_id
                                and o.status = 'ACTIVA'
                                and o.suspended_since is null
    join public.organizations og on og.id = o.org_id and og.status = 'APPROVED'
   where me.org_id = app.current_org_id()
     and me.status = 'ACTIVA'
     and me.suspended_since is null
     and app.is_active_member();
$$;

create or replace function app.partner_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct p.org_id from app.partner_circle_scopes() p;
$$;

-- Mi mercado visible: si tengo permiso de mercado, las aprobadas con permiso; si no, ninguna.
create or replace function app.market_visible_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select o.id
    from public.organizations o
   where o.status = 'APPROVED'
     and o.market_access
     and exists (select 1
                   from public.organizations me
                  where me.id = app.current_org_id()
                    and me.status = 'APPROVED'
                    and me.market_access)
     and app.is_active_member();
$$;

revoke execute on function app.my_circle_ids()          from public, anon;
revoke execute on function app.my_active_circle_ids()   from public, anon;
revoke execute on function app.my_founder_circle_ids()  from public, anon;
revoke execute on function app.circle_access()          from public, anon;
revoke execute on function app.partner_circle_scopes()  from public, anon;
revoke execute on function app.partner_org_ids()        from public, anon;
revoke execute on function app.market_visible_org_ids() from public, anon;
grant  execute on function app.my_circle_ids()          to authenticated;
grant  execute on function app.my_active_circle_ids()   to authenticated;
grant  execute on function app.my_founder_circle_ids()  to authenticated;
grant  execute on function app.circle_access()          to authenticated;
grant  execute on function app.partner_circle_scopes()  to authenticated;
grant  execute on function app.partner_org_ids()        to authenticated;
grant  execute on function app.market_visible_org_ids() to authenticated;

-- -----------------------------------------------------------------------------
-- 5 · Máquina de estados del círculo (design §2.1). Internas: nadie de fuera las ejecuta.
-- -----------------------------------------------------------------------------

-- Suspendida desde ahora si no tiene la suscripción del círculo al día; nulo si la tiene.
create or replace function app.circle_unpaid_since(p_circle uuid, p_org uuid)
returns timestamptz
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case when exists (select 1 from public.circle_subscriptions s
                            where s.circle_id = p_circle and s.org_id = p_org and s.paid_until > now())
              then null else now() end;
$$;

-- Devuelve a la candidata de una propuesta que se cierra sin entrar a donde estaba (decisión 4).
create or replace function app.circle_revert_proposal(p_circle uuid, p_org uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.circle_members set status = 'SALIDA'
   where circle_id = p_circle and org_id = p_org and status = 'PROPUESTA' and left_at is not null;
  delete from public.circle_members
   where circle_id = p_circle and org_id = p_org and status = 'PROPUESTA' and left_at is null;
end;
$$;

-- DISUELTO es final: cierra las votaciones abiertas. No borra filas (ADR-004 §8).
create or replace function app.circle_dissolve(p_circle uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
begin
  update public.circles set status = 'DISUELTO', status_changed_at = now()
   where id = p_circle and status <> 'DISUELTO';
  for r in
    update public.circle_admissions set status = 'RETIRADA', closed_at = now()
     where circle_id = p_circle and status = 'ABIERTA'
    returning org_id
  loop
    perform app.circle_revert_proposal(p_circle, r.org_id);
  end loop;
  update public.circle_expulsions set status = 'RETIRADA', closed_at = now()
   where circle_id = p_circle and status = 'ABIERTA';
end;
$$;

create or replace function app.circle_recompute_status(p_circle uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_status text;
  n_activa int;
  n_al_dia int;
  v_nuevo  text;
begin
  select status into v_status from public.circles where id = p_circle for update;
  if v_status is null or v_status = 'DISUELTO' then
    return;
  end if;

  select count(*) filter (where status = 'ACTIVA'),
         count(*) filter (where status = 'ACTIVA' and suspended_since is null)
    into n_activa, n_al_dia
    from public.circle_members where circle_id = p_circle;

  if v_status = 'FORMANDOSE' then
    if n_al_dia >= 2 then
      -- Primera activación (ADR-005 D-1).
      update public.circles
         set status = 'ACTIVO', status_changed_at = now(), activated_at = now(),
             key_version = 0, key_rotation_pending = true
       where id = p_circle;
    elsif n_activa = 0 then
      perform app.circle_dissolve(p_circle);
    end if;
    return;
  end if;

  if n_activa < 2 then
    perform app.circle_dissolve(p_circle);
    return;
  end if;
  v_nuevo := case when n_al_dia >= 2 then 'ACTIVO' else 'SUSPENDIDO' end;
  -- Volver a ACTIVO no cambia de clave (circle-lifecycle#2).
  update public.circles set status = v_nuevo, status_changed_at = now()
   where id = p_circle and status <> v_nuevo;
end;
$$;

-- Salida o expulsión (ADR-004 D-3; ADR-005 D-6). El borrado de sus precios llega con la 0088.
create or replace function app.circle_apply_exit(p_circle uuid, p_org uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.circle_members
     set status = 'SALIDA', left_at = now(), exit_reason = p_reason, suspended_since = null
   where circle_id = p_circle and org_id = p_org and status = 'ACTIVA';
  update public.circles set key_rotation_pending = true
   where id = p_circle and key_version is not null;
  update public.circle_expulsions set status = 'RETIRADA', closed_at = now()
   where circle_id = p_circle and org_id = p_org and status = 'ABIERTA';
  perform app.circle_recompute_status(p_circle);
end;
$$;

-- Cierra las votaciones que ya tienen la unanimidad de las ACTIVA de este momento (design §3). Se
-- llama tras cada voto y tras cada cambio de quién está ACTIVA; repite hasta que nada cambia, porque
-- una expulsión aprobada puede completar otra votación.
create or replace function app.circle_close_motions(p_circle uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
  v_cambio boolean;
begin
  loop
    v_cambio := false;
    exit when (select status from public.circles where id = p_circle) = 'DISUELTO';

    for r in
      select a.id, a.org_id from public.circle_admissions a
       where a.circle_id = p_circle and a.status = 'ABIERTA'
         and exists (select 1 from public.circle_members m
                      where m.circle_id = p_circle and m.status = 'ACTIVA' and m.org_id <> a.org_id)
         and not exists (select 1 from public.circle_members m
                          where m.circle_id = p_circle and m.status = 'ACTIVA' and m.org_id <> a.org_id
                            and not exists (select 1 from public.circle_admission_votes v
                                             where v.admission_id = a.id and v.voter_org_id = m.org_id
                                               and v.vote = 'SI'))
    loop
      update public.circle_admissions set status = 'APROBADA', closed_at = now() where id = r.id;
      update public.circle_members
         set status = 'ACTIVA', joined_at = now(), left_at = null, exit_reason = null,
             suspended_since = app.circle_unpaid_since(p_circle, r.org_id)
       where circle_id = p_circle and org_id = r.org_id and status = 'PROPUESTA';
      perform app.circle_recompute_status(p_circle);
      v_cambio := true;
      exit;  -- el conjunto de ACTIVA ha cambiado: se vuelve a mirar todo
    end loop;

    if not v_cambio then
      for r in
        select e.id, e.org_id from public.circle_expulsions e
         where e.circle_id = p_circle and e.status = 'ABIERTA'
           and exists (select 1 from public.circle_members m
                        where m.circle_id = p_circle and m.status = 'ACTIVA' and m.org_id <> e.org_id)
           and not exists (select 1 from public.circle_members m
                            where m.circle_id = p_circle and m.status = 'ACTIVA' and m.org_id <> e.org_id
                              and not exists (select 1 from public.circle_expulsion_votes v
                                               where v.expulsion_id = e.id and v.voter_org_id = m.org_id
                                                 and v.vote = 'SI'))
      loop
        update public.circle_expulsions set status = 'APROBADA', closed_at = now() where id = r.id;
        perform app.circle_apply_exit(p_circle, r.org_id, 'EXPULSION');
        v_cambio := true;
        exit;
      end loop;
    end if;

    exit when not v_cambio;
  end loop;
end;
$$;

-- Vencimientos: suspende a quien no tiene la suscripción al día y caduca lo que no se formó en 30
-- días (Q-6). Pensada para `pg_cron` (abajo); no la ejecuta ningún cliente.
create or replace function app.circle_evaluate_expirations()
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
begin
  for r in
    with vencidas as (
      update public.circle_members m set suspended_since = now()
       where m.status = 'ACTIVA' and m.suspended_since is null
         and not exists (select 1 from public.circle_subscriptions s
                          where s.circle_id = m.circle_id and s.org_id = m.org_id and s.paid_until > now())
      returning m.circle_id
    )
    select distinct v.circle_id from vencidas v
  loop
    perform app.circle_recompute_status(r.circle_id);
  end loop;

  for r in
    select id from public.circles
     where status = 'FORMANDOSE' and created_at <= now() - interval '30 days'
  loop
    perform app.circle_dissolve(r.id);
  end loop;
end;
$$;

revoke execute on function app.circle_unpaid_since(uuid, uuid)          from public, anon, authenticated;
revoke execute on function app.circle_revert_proposal(uuid, uuid)       from public, anon, authenticated;
revoke execute on function app.circle_dissolve(uuid)                    from public, anon, authenticated;
revoke execute on function app.circle_recompute_status(uuid)            from public, anon, authenticated;
revoke execute on function app.circle_apply_exit(uuid, uuid, text)      from public, anon, authenticated;
revoke execute on function app.circle_close_motions(uuid)               from public, anon, authenticated;
revoke execute on function app.circle_evaluate_expirations()            from public, anon, authenticated;
revoke execute on function app.guard_vote_immutable()                   from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 6 · RPC de formación, admisión, salida y expulsión (design §3)
-- -----------------------------------------------------------------------------
-- Comprobación común: ADMIN activo de una empresa APPROVED (0069).
create or replace function public.create_circle(p_name text, p_org_ids uuid[])
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org    uuid := app.current_org_id();
  v_otras  uuid[];
  v_id     uuid;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN crea un círculo' using errcode = '42501';
  end if;
  if p_name is null or char_length(btrim(p_name)) not between 1 and 80 then
    raise exception 'El nombre del círculo tiene entre 1 y 80 caracteres';
  end if;

  v_otras := array(select distinct u from unnest(p_org_ids) u where u is not null and u <> v_org);
  if cardinality(v_otras) = 0 then
    raise exception 'Un círculo necesita al menos otra empresa';
  end if;
  if cardinality(v_otras) > 49 then
    raise exception 'Un círculo nace con 50 empresas como mucho';
  end if;
  -- Solo empresas visibles para la creadora (design §3); a las demás se las invita (0087).
  if exists (select 1 from unnest(v_otras) u
              where not exists (select 1 from app.market_visible_org_ids() v where v = u)
                and not exists (select 1 from app.partner_org_ids() p where p = u)) then
    raise exception 'Alguna de las empresas propuestas no se puede proponer desde tu empresa';
  end if;

  insert into public.circles (name, created_by_org_id, created_by_member_id)
  values (btrim(p_name), v_org, auth.uid())
  returning id into v_id;

  insert into public.circle_members (circle_id, org_id, status, via, joined_at, suspended_since)
  values (v_id, v_org, 'ACTIVA', 'FUNDADORA', now(), now());
  insert into public.circle_members (circle_id, org_id, status, via)
  select v_id, u, 'PROPUESTA', 'FUNDADORA' from unnest(v_otras) u;

  insert into public.circle_formation_acceptances (circle_id, org_id, member_id)
  values (v_id, v_org, auth.uid());
  return v_id;
end;
$$;

-- Aceptar la formación: la empresa propuesta, por un ADMIN propio (decisión 1).
create or replace function public.accept_circle(p_circle_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org    uuid := app.current_org_id();
  v_circle public.circles%rowtype;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN acepta un círculo' using errcode = '42501';
  end if;
  select * into v_circle from public.circles where id = p_circle_id for update;

  if v_circle.id is null
     or not exists (select 1 from public.circle_members
                     where circle_id = p_circle_id and org_id = v_org
                       and status = 'PROPUESTA' and via = 'FUNDADORA')
     or exists (select 1 from public.circle_admissions
                 where circle_id = p_circle_id and org_id = v_org and status = 'ABIERTA')
     or not (
          (v_circle.status = 'FORMANDOSE' and v_circle.created_at > now() - interval '30 days')
       or (v_circle.status in ('ACTIVO', 'SUSPENDIDO')
           and not exists (select 1 from public.circle_members
                            where circle_id = p_circle_id and status = 'ACTIVA' and via <> 'FUNDADORA'))
     ) then
    raise exception 'No hay una propuesta de formación vigente para tu empresa en este círculo';
  end if;

  update public.circle_members
     set status = 'ACTIVA', joined_at = now(),
         suspended_since = app.circle_unpaid_since(p_circle_id, v_org)
   where circle_id = p_circle_id and org_id = v_org;
  insert into public.circle_formation_acceptances (circle_id, org_id, member_id)
  values (p_circle_id, v_org, auth.uid())
  on conflict (circle_id, org_id) do update
     set member_id = excluded.member_id, accepted_at = excluded.accepted_at;

  perform app.circle_recompute_status(p_circle_id);
  perform app.circle_close_motions(p_circle_id);
end;
$$;

-- Rechazar la formación: la fila se cierra y la empresa no ve nada más del círculo.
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
end;
$$;

-- La creadora retira un círculo que no se ha formado (circle-lifecycle#4).
create or replace function public.withdraw_circle(p_circle_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN retira un círculo' using errcode = '42501';
  end if;
  perform 1 from public.circles
   where id = p_circle_id and status = 'FORMANDOSE' and created_by_org_id = app.current_org_id()
   for update;
  if not found then
    raise exception 'Solo la empresa creadora retira un círculo que todavía se está formando';
  end if;
  perform app.circle_dissolve(p_circle_id);
end;
$$;

-- Proponer la admisión de una empresa en un círculo ACTIVO (readmisión incluida).
create or replace function public.propose_admission(p_circle_id uuid, p_org_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org    uuid := app.current_org_id();
  v_estado text;
  v_previo text;
  v_id     uuid;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN propone una admisión' using errcode = '42501';
  end if;
  select status into v_estado from public.circles where id = p_circle_id for update;
  if v_estado is distinct from 'ACTIVO'
     or not exists (select 1 from public.circle_members
                     where circle_id = p_circle_id and org_id = v_org and status = 'ACTIVA') then
    raise exception 'Solo una empresa ACTIVA de un círculo ACTIVO propone una admisión';
  end if;

  select status into v_previo from public.circle_members where circle_id = p_circle_id and org_id = p_org_id;
  if p_org_id is null or p_org_id = v_org or v_previo in ('PROPUESTA', 'ACTIVA') then
    raise exception 'Esa empresa ya está en el círculo o tiene una propuesta abierta';
  end if;
  -- Visible para quien propone, o una ex-socia de este círculo (readmisión, ADR-004 Q-1).
  if v_previo is null
     and not exists (select 1 from app.market_visible_org_ids() v where v = p_org_id)
     and not exists (select 1 from app.partner_org_ids() p where p = p_org_id) then
    raise exception 'Esa empresa no se puede proponer desde tu empresa';
  end if;

  if v_previo = 'SALIDA' then
    update public.circle_members set status = 'PROPUESTA', via = 'ADMISION', proposed_at = now()
     where circle_id = p_circle_id and org_id = p_org_id;
  else
    insert into public.circle_members (circle_id, org_id, status, via)
    values (p_circle_id, p_org_id, 'PROPUESTA', 'ADMISION');
  end if;

  insert into public.circle_admissions (circle_id, org_id, proposed_by_org_id, proposed_by_member_id)
  values (p_circle_id, p_org_id, v_org, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

-- Votar una admisión: un ADMIN por empresa ACTIVA; un NO la rechaza; el SI que completa la
-- unanimidad la aprueba en la misma transacción (T-04, T-27).
create or replace function public.cast_admission_vote(p_admission_id uuid, p_vote text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org    uuid := app.current_org_id();
  v_voto   text := upper(btrim(p_vote));
  v_circle uuid;
  v_adm    public.circle_admissions%rowtype;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN vota' using errcode = '42501';
  end if;
  if v_voto is null or v_voto not in ('SI', 'NO') then
    raise exception 'El voto es SI o NO';
  end if;
  select circle_id into v_circle from public.circle_admissions where id = p_admission_id;
  perform 1 from public.circles where id = v_circle for update;
  select * into v_adm from public.circle_admissions where id = p_admission_id;

  if v_adm.id is null or v_adm.status <> 'ABIERTA'
     or v_adm.org_id = v_org
     or not exists (select 1 from public.circle_members
                     where circle_id = v_adm.circle_id and org_id = v_org and status = 'ACTIVA') then
    raise exception 'Tu empresa no puede votar en esta admisión';
  end if;
  if exists (select 1 from public.circle_admission_votes
              where admission_id = p_admission_id and voter_org_id = v_org) then
    raise exception 'Tu empresa ya ha votado en esta admisión';
  end if;

  insert into public.circle_admission_votes (admission_id, circle_id, voter_org_id, voter_member_id, vote)
  values (p_admission_id, v_adm.circle_id, v_org, auth.uid(), v_voto);

  if v_voto = 'NO' then
    update public.circle_admissions set status = 'RECHAZADA', closed_at = now() where id = p_admission_id;
    perform app.circle_revert_proposal(v_adm.circle_id, v_adm.org_id);
  else
    perform app.circle_close_motions(v_adm.circle_id);
  end if;
  return (select status from public.circle_admissions where id = p_admission_id);
end;
$$;

create or replace function public.withdraw_admission(p_admission_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_adm public.circle_admissions%rowtype;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN retira una admisión' using errcode = '42501';
  end if;
  select * into v_adm from public.circle_admissions where id = p_admission_id for update;
  if v_adm.id is null or v_adm.status <> 'ABIERTA' or v_adm.proposed_by_org_id <> app.current_org_id() then
    raise exception 'Solo la empresa que la propuso retira una admisión abierta';
  end if;
  update public.circle_admissions set status = 'RETIRADA', closed_at = now() where id = p_admission_id;
  perform app.circle_revert_proposal(v_adm.circle_id, v_adm.org_id);
end;
$$;

-- Salir: un ADMIN de la propia empresa, sin voto (ADR-004 D-3, D-5; ADR-005 D-6).
create or replace function public.leave_circle(p_circle_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid := app.current_org_id();
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN saca a su empresa de un círculo' using errcode = '42501';
  end if;
  perform 1 from public.circles where id = p_circle_id for update;
  if not exists (select 1 from public.circle_members
                  where circle_id = p_circle_id and org_id = v_org and status = 'ACTIVA') then
    raise exception 'Tu empresa no está ACTIVA en este círculo';
  end if;
  perform app.circle_apply_exit(p_circle_id, v_org, 'SALIDA');
  perform app.circle_close_motions(p_circle_id);
end;
$$;

-- Expulsión: la propone un ADMIN de una empresa ACTIVA y la aprueban todas las demás ACTIVA, sin
-- contar a la afectada (Q-3).
create or replace function public.propose_expulsion(p_circle_id uuid, p_org_id uuid)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org    uuid := app.current_org_id();
  v_estado text;
  v_id     uuid;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN propone una expulsión' using errcode = '42501';
  end if;
  select status into v_estado from public.circles where id = p_circle_id for update;
  if v_estado not in ('ACTIVO', 'SUSPENDIDO')
     or p_org_id = v_org
     or not exists (select 1 from public.circle_members
                     where circle_id = p_circle_id and org_id = v_org and status = 'ACTIVA')
     or not exists (select 1 from public.circle_members
                     where circle_id = p_circle_id and org_id = p_org_id and status = 'ACTIVA') then
    raise exception 'No se puede proponer esa expulsión';
  end if;
  insert into public.circle_expulsions (circle_id, org_id, proposed_by_org_id, proposed_by_member_id)
  values (p_circle_id, p_org_id, v_org, auth.uid())
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.cast_expulsion_vote(p_expulsion_id uuid, p_vote text)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org    uuid := app.current_org_id();
  v_voto   text := upper(btrim(p_vote));
  v_circle uuid;
  v_exp    public.circle_expulsions%rowtype;
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN vota' using errcode = '42501';
  end if;
  if v_voto is null or v_voto not in ('SI', 'NO') then
    raise exception 'El voto es SI o NO';
  end if;
  select circle_id into v_circle from public.circle_expulsions where id = p_expulsion_id;
  perform 1 from public.circles where id = v_circle for update;
  select * into v_exp from public.circle_expulsions where id = p_expulsion_id;

  if v_exp.id is null or v_exp.status <> 'ABIERTA'
     or v_exp.org_id = v_org
     or not exists (select 1 from public.circle_members
                     where circle_id = v_exp.circle_id and org_id = v_org and status = 'ACTIVA') then
    raise exception 'Tu empresa no puede votar en esta expulsión';
  end if;
  if exists (select 1 from public.circle_expulsion_votes
              where expulsion_id = p_expulsion_id and voter_org_id = v_org) then
    raise exception 'Tu empresa ya ha votado en esta expulsión';
  end if;

  insert into public.circle_expulsion_votes (expulsion_id, circle_id, voter_org_id, voter_member_id, vote)
  values (p_expulsion_id, v_exp.circle_id, v_org, auth.uid(), v_voto);

  if v_voto = 'NO' then
    update public.circle_expulsions set status = 'RECHAZADA', closed_at = now() where id = p_expulsion_id;
  else
    perform app.circle_close_motions(v_exp.circle_id);
  end if;
  return (select status from public.circle_expulsions where id = p_expulsion_id);
end;
$$;

create or replace function public.withdraw_expulsion(p_expulsion_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN retira una expulsión' using errcode = '42501';
  end if;
  update public.circle_expulsions set status = 'RETIRADA', closed_at = now()
   where id = p_expulsion_id and status = 'ABIERTA' and proposed_by_org_id = app.current_org_id();
  if not found then
    raise exception 'Solo la empresa que la propuso retira una expulsión abierta';
  end if;
end;
$$;

-- -----------------------------------------------------------------------------
-- 7 · Ajustes de la empresa: ámbito por círculo y ocultación al mercado (Q-7)
-- -----------------------------------------------------------------------------
create or replace function public.set_circle_inventory_scope(p_circle_id uuid, p_scope text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN cambia lo que ve un círculo' using errcode = '42501';
  end if;
  if p_scope is null or p_scope not in ('TODO', 'TARIFA') then
    raise exception 'El ámbito es TODO o TARIFA';
  end if;
  update public.circle_members set inventory_scope = p_scope
   where circle_id = p_circle_id and org_id = app.current_org_id() and status in ('PROPUESTA', 'ACTIVA');
  if not found then
    raise exception 'Tu empresa no está en este círculo';
  end if;
end;
$$;

create or replace function public.set_market_inventory_hidden(p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not app.is_org_admin() then
    raise exception 'Solo un ADMIN oculta el inventario al mercado' using errcode = '42501';
  end if;
  if p_hidden is null then
    raise exception 'Hay que decir si se oculta o no';
  end if;
  update public.organizations set market_inventory_hidden = p_hidden where id = app.current_org_id();
end;
$$;

-- -----------------------------------------------------------------------------
-- 8 · Operador de Plataforma: permiso de mercado y cobro del círculo (market-access#4; Q-5)
-- -----------------------------------------------------------------------------
create or replace function public.set_org_market_access(p_org_id uuid, p_access boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_antes boolean;
begin
  if not app.is_platform_operator() then
    raise exception 'Solo un Operador de Plataforma cambia el permiso de mercado' using errcode = '42501';
  end if;
  if p_access is null then
    raise exception 'Hay que decir si se concede o se retira';
  end if;
  select market_access into v_antes from public.organizations where id = p_org_id for update;
  if v_antes is null then
    raise exception 'La organizacion % no existe', p_org_id;
  end if;
  if v_antes = p_access then
    return;
  end if;
  update public.organizations set market_access = p_access where id = p_org_id;
  insert into public.market_access_events (org_id, from_access, to_access, note, changed_by)
  values (p_org_id, v_antes, p_access, p_note, auth.uid());
end;
$$;

-- Un año desde la fecha del pago, como `billing_confirm_payment` (0034).
create or replace function public.confirm_circle_payment(
  p_circle_id    uuid,
  p_org_id       uuid,
  p_payment_date date,
  p_note         text default null
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hasta timestamptz;
begin
  if not app.is_platform_operator() then
    raise exception 'Solo un Operador de Plataforma confirma un pago' using errcode = '42501';
  end if;
  if p_payment_date is null or p_payment_date > current_date then
    raise exception 'La fecha del pago no puede ser futura';
  end if;
  perform 1 from public.circles where id = p_circle_id and status <> 'DISUELTO' for update;
  if not found
     or not exists (select 1 from public.circle_members
                     where circle_id = p_circle_id and org_id = p_org_id and status in ('PROPUESTA', 'ACTIVA')) then
    raise exception 'Esa empresa no está en un círculo vivo con ese identificador';
  end if;

  v_hasta := (p_payment_date + interval '1 year')::timestamp at time zone 'UTC';
  insert into public.circle_subscription_payments (circle_id, org_id, payment_date, note, recorded_by)
  values (p_circle_id, p_org_id, p_payment_date, p_note, auth.uid());
  insert into public.circle_subscriptions (circle_id, org_id, paid_until, last_payment_at, confirmed_by)
  values (p_circle_id, p_org_id, v_hasta, now(), auth.uid())
  on conflict (circle_id, org_id) do update
     set paid_until = excluded.paid_until, last_payment_at = excluded.last_payment_at,
         confirmed_by = excluded.confirmed_by;

  if v_hasta > now() then
    update public.circle_members set suspended_since = null
     where circle_id = p_circle_id and org_id = p_org_id and status = 'ACTIVA';
  end if;
  perform app.circle_recompute_status(p_circle_id);
end;
$$;

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.create_circle(text,uuid[])', 'public.accept_circle(uuid)', 'public.decline_circle(uuid)',
    'public.withdraw_circle(uuid)', 'public.propose_admission(uuid,uuid)',
    'public.cast_admission_vote(uuid,text)', 'public.withdraw_admission(uuid)', 'public.leave_circle(uuid)',
    'public.propose_expulsion(uuid,uuid)', 'public.cast_expulsion_vote(uuid,text)',
    'public.withdraw_expulsion(uuid)', 'public.set_circle_inventory_scope(uuid,text)',
    'public.set_market_inventory_hidden(boolean)', 'public.set_org_market_access(uuid,boolean,text)',
    'public.confirm_circle_payment(uuid,uuid,date,text)'] loop
    execute format('revoke execute on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end
$$;

-- -----------------------------------------------------------------------------
-- 9 · RLS: solo lectura, y solo de lo que toca (design §8)
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['circles', 'circle_members', 'circle_formation_acceptances', 'circle_admissions',
    'circle_admission_votes', 'circle_expulsions', 'circle_expulsion_votes', 'circle_subscriptions',
    'circle_subscription_payments', 'market_access_events'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end
$$;

-- Círculos: los míos en cualquier estado (también la propuesta), y el operador todos.
drop policy if exists circles_select_member on public.circles;
create policy circles_select_member on public.circles
  for select to authenticated
  using (id = any ((select app.my_circle_ids())::uuid[]) or (select app.is_platform_operator()));

-- Miembros: la propia fila siempre; las del círculo si estoy ACTIVA o soy fundadora propuesta (ve a
-- las fundadoras, circle-formation#2); el operador, todas (cobro).
drop policy if exists circle_members_select on public.circle_members;
create policy circle_members_select on public.circle_members
  for select to authenticated
  using (
    circle_id = any ((select app.my_founder_circle_ids())::uuid[])
    or (org_id = (select app.current_org_id()) and (select app.is_active_member()))
    or (select app.is_platform_operator())
  );

drop policy if exists circle_formation_acceptances_select on public.circle_formation_acceptances;
create policy circle_formation_acceptances_select on public.circle_formation_acceptances
  for select to authenticated
  using (circle_id = any ((select app.my_founder_circle_ids())::uuid[]));

-- Admisiones: las ACTIVA del círculo; la candidata ve la suya, no los votos (circle-admission#2).
drop policy if exists circle_admissions_select on public.circle_admissions;
create policy circle_admissions_select on public.circle_admissions
  for select to authenticated
  using (
    circle_id = any ((select app.my_active_circle_ids())::uuid[])
    or (org_id = (select app.current_org_id()) and (select app.is_active_member()))
  );

drop policy if exists circle_admission_votes_select on public.circle_admission_votes;
create policy circle_admission_votes_select on public.circle_admission_votes
  for select to authenticated
  using (circle_id = any ((select app.my_active_circle_ids())::uuid[]));

-- Expulsiones: las ACTIVA del círculo, salvo la afectada (decisión 3).
drop policy if exists circle_expulsions_select on public.circle_expulsions;
create policy circle_expulsions_select on public.circle_expulsions
  for select to authenticated
  using (
    circle_id = any ((select app.my_active_circle_ids())::uuid[])
    and org_id <> (select app.current_org_id())
  );

drop policy if exists circle_expulsion_votes_select on public.circle_expulsion_votes;
create policy circle_expulsion_votes_select on public.circle_expulsion_votes
  for select to authenticated
  using (
    circle_id = any ((select app.my_active_circle_ids())::uuid[])
    and expulsion_id in (select e.id from public.circle_expulsions e
                          where e.org_id <> (select app.current_org_id()))
  );

-- Suscripciones y pagos: la propia empresa y el operador.
drop policy if exists circle_subscriptions_select on public.circle_subscriptions;
create policy circle_subscriptions_select on public.circle_subscriptions
  for select to authenticated
  using ((org_id = (select app.current_org_id()) and (select app.is_active_member()))
         or (select app.is_platform_operator()));

drop policy if exists circle_subscription_payments_select on public.circle_subscription_payments;
create policy circle_subscription_payments_select on public.circle_subscription_payments
  for select to authenticated
  using ((org_id = (select app.current_org_id()) and (select app.is_active_member()))
         or (select app.is_platform_operator()));

drop policy if exists market_access_events_select on public.market_access_events;
create policy market_access_events_select on public.market_access_events
  for select to authenticated
  using ((select app.is_platform_operator()));

-- -----------------------------------------------------------------------------
-- 10 · Vencimientos cada hora, si la base tiene `pg_cron` (patrón de 0063)
-- -----------------------------------------------------------------------------
do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice '0084: pg_cron no esta disponible en esta base; los vencimientos de circulos no se programan (esperado en el banco de esquema)';
    return;
  end if;
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.schedule('circle-evaluate-expirations', '23 * * * *', 'select app.circle_evaluate_expirations()');
end
$$;
