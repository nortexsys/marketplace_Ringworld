-- =============================================================================
-- 0111 · 4B.2 · El principal técnico y lo que exige una persona (ADR-006 D-1, D-4)
-- =============================================================================
-- Va la primera de la 4B.2 (ADR-006 §9.2, N-1, N-3, N-9): antes de que exista ninguna función con la que una
-- máquina escriba, la base ya se niega a que acepte una oferta o haga nacer un pedido.
--
-- Qué es «una persona»: la conexión la abrió `authenticator` (PostgREST) Y `auth.uid()` es un miembro activo de la
-- empresa que toca. `session_user` es quien abrió la conexión y no cambia dentro de una función SECURITY DEFINER;
-- `auth.uid()` solo no vale, porque es un ajuste de sesión que cualquier rol puede escribir (ADR-006 D-4).
--
-- Qué es «una conexión de confianza» para lo demás: `postgres`, `supabase_admin` o `authenticator`. Lista de
-- permitidos: un rol técnico futuro nace fuera (N-9).
--
-- Escrita por Claude Code (Sonnet 5.5); no pasa por el arnés. Banco: `35_persona_para_aceptar.sql`.
-- =============================================================================

-- ── 1 · Principales técnicos ─────────────────────────────────────────────────

create table public.technical_principals (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references public.organizations (id) on delete restrict,
  kind                  text not null check (kind in ('PUENTE','CREDENCIAL','AGENTE')),
  name                  text not null check (char_length(btrim(name)) between 1 and 60),
  state                 text not null default 'PENDIENTE' check (state in ('PENDIENTE','ACTIVO','REVOCADO')),
  box_public_key        bytea check (box_public_key is null or octet_length(box_public_key) = 32),
  sign_public_key       bytea check (sign_public_key is null or octet_length(sign_public_key) = 32),
  secret_hash           bytea check (secret_hash is null or octet_length(secret_hash) = 32),
  expires_at            timestamptz,
  acts_for_member_id    uuid references public.members (id) on delete cascade,
  approved_by_member_id uuid references public.members (id) on delete set null,
  approved_at           timestamptz,
  revoked_at            timestamptz,
  created_at            timestamptz not null default now(),
  constraint technical_principals_shape_chk check (
    case kind
      when 'PUENTE' then box_public_key is not null and sign_public_key is not null
                         and secret_hash is null and acts_for_member_id is null
      when 'CREDENCIAL' then box_public_key is null and sign_public_key is null
                             and secret_hash is not null and expires_at is not null and acts_for_member_id is null
      when 'AGENTE' then box_public_key is null and sign_public_key is null
                         and secret_hash is not null and expires_at is not null and acts_for_member_id is not null
      else false
    end)
);
create index technical_principals_org_idx on public.technical_principals (org_id, created_at);
create unique index technical_principals_secret_uniq on public.technical_principals (secret_hash)
  where secret_hash is not null;

comment on table public.technical_principals is
  'Identidad no humana de una empresa (ADR-006 D-1). No es un miembro: nace sin ningún permiso. Solo se llega por función.';

alter table public.technical_principals enable row level security;
revoke all on public.technical_principals from public, anon, authenticated;
grant all on public.technical_principals to service_role;

create function app.guard_principal()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if (new.id, new.org_id, new.kind, new.box_public_key, new.sign_public_key, new.created_at)
     is distinct from (old.id, old.org_id, old.kind, old.box_public_key, old.sign_public_key, old.created_at) then
    raise exception 'La empresa, la clase y las claves públicas de un principal no cambian: da de alta otro (ADR-006 D-1).';
  end if;
  if old.state = 'REVOCADO' and new.state <> 'REVOCADO' then
    raise exception 'Un principal revocado no vuelve a activarse (ADR-006 D-8).';
  end if;
  return new;
end;
$$;

create trigger technical_principals_guard before update on public.technical_principals
  for each row execute function app.guard_principal();
revoke execute on function app.guard_principal() from public, anon, authenticated;

-- ── 2 · Quién firma un elemento y un evento ──────────────────────────────────

alter table public.thread_items
  add column sender_principal_id uuid references public.technical_principals (id) on delete restrict,
  alter column sender_member_id drop not null,
  alter column content_ciphertext drop not null,
  alter column content_iv drop not null,
  add constraint thread_items_one_sender_chk check (num_nonnulls(sender_member_id, sender_principal_id) = 1),
  -- D-10: sin contenido solo la consulta sin comentario que envía un principal.
  add constraint thread_items_content_chk check (
    case when content_ciphertext is null or content_iv is null
         then content_ciphertext is null and content_iv is null
              and item_type = 'CONSULTA' and sender_principal_id is not null
         else true
    end);

create index thread_items_sender_principal_idx on public.thread_items (sender_principal_id)
  where sender_principal_id is not null;

alter table public.order_events
  add column actor_principal_id uuid references public.technical_principals (id) on delete restrict,
  add constraint order_events_one_actor_chk check (num_nonnulls(actor_member_id, actor_principal_id) <= 1);

create or replace function app.validate_thread_item()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  t record;
  m_org uuid;
begin
  select org_low_id, org_high_id into t from public.threads where id = new.thread_id;
  if new.sender_org_id not in (t.org_low_id, t.org_high_id) then
    raise exception 'sender_org_id no participa en el hilo %', new.thread_id;
  end if;

  if new.sender_principal_id is not null then
    select org_id into m_org from public.technical_principals where id = new.sender_principal_id;
    if m_org is distinct from new.sender_org_id then
      raise exception 'sender_principal_id no pertenece a sender_org_id';
    end if;
  else
    select org_id into m_org from public.members where id = new.sender_member_id;
    if m_org is distinct from new.sender_org_id then
      raise exception 'sender_member_id no pertenece a sender_org_id';
    end if;
  end if;

  return new;
end;
$$;

-- ── 3 · «Es una persona de esta empresa» ─────────────────────────────────────

-- La conexión de una persona. En función aparte para que el banco, cuyas personas entran como `postgres`, la sustituya
-- en su base desechable (tests/00b_personas_del_banco.sql) sin tocar ningún disparador. `35_*` prueba la de verdad.
create function app.person_session()
returns boolean
language sql
stable
as $$
  select session_user = 'authenticator';
$$;
revoke execute on function app.person_session() from public, anon, authenticated, service_role;

create function app.person_of(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select app.person_session() and exists (
    select 1
      from public.members m
      join public.organizations o on o.id = m.org_id and o.status = 'APPROVED'
     where m.id = auth.uid() and m.state = 'ACTIVE' and m.org_id = p_org);
$$;
revoke execute on function app.person_of(uuid) from public, anon, authenticated, service_role;

-- ── 4 · Quién es la cliente y quién la proveedora de una oferta ──────────────
-- Una sola función para el disparador de aceptar, el del pedido y `order_from_offer` (N-3). Es la regla de 0110:
-- la cliente es quien envió la consulta inicial; en una oferta directa, la proveedora es quien hizo la primera oferta
-- de la cadena.

create function app.offer_parties(p_item public.thread_items)
returns table (customer_org_id uuid, supplier_org_id uuid, inventory_line_id uuid)
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  hilo     public.threads%rowtype;
  consulta public.thread_items%rowtype;
begin
  select * into hilo from public.threads where id = (p_item).thread_id;

  select * into consulta
    from public.thread_items c
   where c.id = (p_item).responds_to_item_id
     and c.item_type = 'CONSULTA'
     and c.thread_id = (p_item).thread_id
     and c.sender_org_id in (hilo.org_low_id, hilo.org_high_id);

  if consulta.id is not null then
    customer_org_id := consulta.sender_org_id;
    supplier_org_id := case when hilo.org_low_id = customer_org_id then hilo.org_high_id else hilo.org_low_id end;
    select l.id into inventory_line_id
      from public.inventory_lines l
     where l.id = consulta.inventory_line_id and l.org_id = supplier_org_id;
  else
    with recursive cadena(id, emisora, paso) as (
      select (p_item).id, (p_item).sender_org_id, 0
      union all
      select t.id, t.sender_org_id, c.paso + 1
        from cadena c
        join public.thread_items t on t.superseded_by_item_id = c.id and t.thread_id = (p_item).thread_id
       where c.paso < 1000
    )
    select emisora into supplier_org_id from cadena order by paso desc limit 1;
    customer_org_id := case when hilo.org_low_id = supplier_org_id then hilo.org_high_id else hilo.org_low_id end;
  end if;
  return next;
end;
$$;
revoke execute on function app.offer_parties(public.thread_items) from public, anon, authenticated, service_role;

create or replace function app.order_from_offer()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  hilo   public.threads%rowtype;
  partes record;
  nuevo  uuid;
begin
  if new.item_type <> 'OFERTA' or old.estado_oferta is distinct from 'Pendiente'
     or new.estado_oferta is distinct from 'Aceptada' then
    return null;
  end if;

  select * into hilo from public.threads where id = new.thread_id;
  select * into partes from app.offer_parties(new);

  insert into public.orders (origin, customer_org_id, supplier_org_id, circle_id, offer_item_id, inventory_line_id,
                             part_number, brand, quantity, content_ciphertext, content_iv, created_by_member_id)
  values ('OFERTA', partes.customer_org_id, partes.supplier_org_id, hilo.circle_id, new.id, partes.inventory_line_id,
          new.part_number, new.brand, new.quantity, new.content_ciphertext, new.content_iv, auth.uid())
  on conflict (offer_item_id) do nothing
  returning id into nuevo;

  if nuevo is null then
    return null;                                   -- I-4: ya tenía pedido
  end if;

  insert into public.order_keys (order_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select nuevo, k.recipient_member_id, k.wrapped_cek, k.wrap_iv, k.ephemeral_pubkey
    from public.thread_item_keys k
   where k.item_id = new.id;

  insert into public.order_events (order_id, event, actor_member_id, data)
  values (nuevo, 'order.created', auth.uid(), jsonb_build_object('to', 'EN_CURSO'));
  return null;
end;
$$;

-- ── 5 · Aceptar ──────────────────────────────────────────────────────────────
-- No exime a ningún rol y cubre crear y modificar. La única excepción es UNA fila, por su id: la oferta aceptada del
-- hilo de demostración (supabase/seed/demo-content.mjs), que se repone ya aceptada con la clave de servicio o como
-- `postgres`. Ninguna conexión de máquina entra por ahí.

create function app.guard_offer_needs_person()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  hilo      public.threads%rowtype;
  receptora uuid;
  partes    record;
begin
  if new.item_type <> 'OFERTA' then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.estado_oferta = 'Aceptada'
       and not (new.id = '12111111-0000-4000-8000-000000000004'
                and session_user in ('postgres', 'supabase_admin', 'supabase_auth_admin', 'authenticator')
                and auth.uid() is null) then
      raise exception 'Ninguna oferta nace aceptada: la acepta después una persona de la empresa que la recibe (ADR-006 D-4).'
        using errcode = '42501';
    end if;
    if new.estado_oferta is distinct from 'Pendiente' and new.estado_oferta is distinct from 'Aceptada'
       and session_user not in ('postgres', 'supabase_admin', 'supabase_auth_admin', 'authenticator') then
      raise exception 'Una máquina solo crea ofertas Pendientes (ADR-006 D-4).' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.estado_oferta is not distinct from old.estado_oferta then
    return new;
  end if;

  -- Rechazar o superar tampoco lo hace una máquina en esta versión (ADR-006 D-10, N-12).
  if session_user not in ('postgres', 'supabase_admin', 'supabase_auth_admin', 'authenticator') then
    raise exception 'El estado de una oferta lo mueve una persona (ADR-006 D-4, D-10).' using errcode = '42501';
  end if;

  if new.estado_oferta is distinct from 'Aceptada' then
    return new;
  end if;

  select * into hilo from public.threads where id = old.thread_id;
  receptora := case when hilo.org_low_id = old.sender_org_id then hilo.org_high_id else hilo.org_low_id end;
  if not app.person_of(receptora) then
    raise exception 'Aceptar una oferta exige una persona de la empresa que la recibe (ADR-006 D-4).'
      using errcode = '42501';
  end if;

  if old.sender_principal_id is not null then
    select * into partes from app.offer_parties(old);
    if partes.customer_org_id = old.sender_org_id then
      raise exception 'Esta contraoferta la emitió un sistema de la empresa compradora y nadie de ella la ha confirmado (ADR-006 D-4, Q-8).'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;
revoke execute on function app.guard_offer_needs_person() from public, anon, authenticated;

create trigger thread_items_needs_person before insert or update on public.thread_items
  for each row execute function app.guard_offer_needs_person();

-- ── 6 · El pedido ────────────────────────────────────────────────────────────

create function app.guard_order_needs_person()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  oferta public.thread_items%rowtype;
  partes record;
begin
  if tg_op = 'UPDATE' then
    -- Cancelar y devolver no tienen vuelta atrás (D-10, N-12). Marcar entregado sí lo hace un sistema.
    if new.status is distinct from old.status and new.status <> 'ENTREGADO'
       and session_user not in ('postgres', 'supabase_admin', 'supabase_auth_admin', 'authenticator') then
      raise exception 'Cancelar o devolver un pedido lo hace una persona (ADR-006 D-4, D-10).' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.status <> 'EN_CURSO' then
    raise exception 'Un pedido nace En curso (order-states).' using errcode = '42501';
  end if;

  if new.origin = 'DIRECTO' then
    if app.person_of(new.customer_org_id) then
      return new;
    end if;
    raise exception 'Un pedido directo lo hace una persona de la empresa cliente (ADR-006 D-4).' using errcode = '42501';
  end if;

  -- De oferta: la oferta se ha aceptado en ESTA transacción, y empresas y cantidad son las suyas (N-16).
  select * into oferta from public.thread_items
   where id = new.offer_item_id and item_type = 'OFERTA' and estado_oferta = 'Aceptada' and estado_changed_at = now();
  if found then
    select * into partes from app.offer_parties(oferta);
    if new.customer_org_id = partes.customer_org_id and new.supplier_org_id = partes.supplier_org_id
       and new.quantity is not distinct from oferta.quantity and app.person_session() then
      return new;
    end if;
  end if;
  raise exception 'Un pedido de oferta nace de la aceptación de esa oferta por una persona, con sus empresas y su cantidad (ADR-006 D-4).'
    using errcode = '42501';
end;
$$;
revoke execute on function app.guard_order_needs_person() from public, anon, authenticated;

create trigger orders_needs_person before insert or update on public.orders
  for each row execute function app.guard_order_needs_person();

-- ── 7 · Votos y rotación de claves: nunca desde una conexión de máquina ──────
-- Quién puede y con qué rol ya lo comprueban sus funciones con `auth.uid()`; esto cierra que ese `auth.uid()` lo haya
-- puesto a mano otro rol.

create function app.guard_not_machine()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if session_user not in ('postgres', 'supabase_admin', 'supabase_auth_admin', 'authenticator') then
    raise exception 'Esta operación la hace una persona (ADR-006 D-4).' using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;
revoke execute on function app.guard_not_machine() from public, anon, authenticated;

create trigger circle_admission_votes_not_machine before insert or update or delete on public.circle_admission_votes
  for each row execute function app.guard_not_machine();
create trigger circle_expulsion_votes_not_machine before insert or update or delete on public.circle_expulsion_votes
  for each row execute function app.guard_not_machine();
create trigger circle_keys_not_machine before insert or update or delete on public.circle_keys
  for each row execute function app.guard_not_machine();
create trigger circle_key_wraps_not_machine before insert or update or delete on public.circle_key_wraps
  for each row execute function app.guard_not_machine();
create trigger thread_item_keys_not_machine before insert or update or delete on public.thread_item_keys
  for each row execute function app.guard_not_machine();
create trigger order_keys_not_machine before insert or update or delete on public.order_keys
  for each row execute function app.guard_not_machine();

-- ── 8 · La hora de un elemento la pone la base (D-6, N-4) ────────────────────
-- Quedan fuera la siembra y la reposición de la demo, que escriben historia: `postgres` y la clave de servicio.

create function app.stamp_item_time()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if session_user not in ('postgres', 'supabase_admin') and current_user <> 'service_role' then
    new.created_at := now();
  end if;
  return new;
end;
$$;
revoke execute on function app.stamp_item_time() from public, anon, authenticated;

create trigger thread_items_stamp_time before insert on public.thread_items
  for each row execute function app.stamp_item_time();

-- ── 9 · Las guardias de siempre también corren para la API (N-1) ─────────────
-- Eximían por `current_user` o por `auth.uid()` nulo, y dentro de una función SECURITY DEFINER llamada por una máquina
-- se dan las dos cosas. Se les antepone quién abrió la conexión. Se reescriben desde su propia definición, todas las
-- que tengan esa forma, para no copiar aquí veinte funciones; el banco comprueba que no queda ninguna.

do $$
declare
  f record;
  antes text;
  despues text;
begin
  for f in
    select p.oid from pg_proc p join pg_namespace n on n.oid = p.pronamespace
     where n.nspname in ('app', 'public') and p.prokind = 'f' and p.prorettype = 'trigger'::regtype
  loop
    antes := pg_get_functiondef(f.oid);
    despues := replace(antes,
      $s$if current_user in ('service_role','postgres') or auth.uid() is null then$s$,
      $s$if session_user in ('postgres','supabase_admin','supabase_auth_admin','authenticator') and (current_user in ('service_role','postgres') or auth.uid() is null) then$s$);
    despues := replace(despues,
      $s$if current_user in ('service_role','postgres') then$s$,
      $s$if session_user in ('postgres','supabase_admin','supabase_auth_admin','authenticator') and current_user in ('service_role','postgres') then$s$);
    despues := replace(despues,
      $s$if current_user = 'service_role' or (current_user = 'postgres' and auth.uid() is null) then$s$,
      $s$if session_user in ('postgres','supabase_admin','supabase_auth_admin','authenticator') and (current_user = 'service_role' or (current_user = 'postgres' and auth.uid() is null)) then$s$);
    if despues <> antes then
      execute despues;
    end if;
  end loop;
end;
$$;

-- El estado del hilo lo deriva la base cuando un sistema escribe una consulta: ese `update` llega desde otro
-- disparador (`sync_thread_state`). Directamente, una máquina no lo mueve.
create or replace function app.guard_thread_state()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if session_user in ('postgres','supabase_admin','supabase_auth_admin','authenticator') then
    if current_user in ('service_role','postgres') or auth.uid() is null then
      return new;
    end if;
  elsif new.state is distinct from old.state then
    if pg_trigger_depth() < 2 or new.state = 'ACUERDO ALCANZADO' and old.state <> 'ACUERDO ALCANZADO'
       and app.derive_thread_state(old.id) <> 'ACUERDO ALCANZADO' then
      raise exception 'El estado de un hilo no lo mueve un sistema (ADR-006 D-4).' using errcode = '42501';
    end if;
    return new;
  else
    return new;
  end if;

  if new.state is distinct from old.state then
    if new.state not in ('CERRADO SIN ACUERDO','ABIERTO') then
      raise exception
        'Desde el cliente solo se cierra el hilo o se revierte a ABIERTO; el resto del ciclo lo deriva la base (thread-lifecycle).';
    end if;

    if old.state = 'ACUERDO ALCANZADO' and new.state = 'ABIERTO' then
      if app.thread_has_live_order(old.id) then
        raise exception
          'Este acuerdo tiene un pedido que no está Cancelado: no se revierte. Cancela antes el pedido (P-3).';
      end if;
      new.agreement_reverted_at := now();
    end if;
  end if;

  return new;
end;
$$;
