-- =============================================================================
-- PROTOTIPO de ADR-006. NO ES UNA MIGRACIÓN y no se aplica a ninguna base compartida.
-- Corre sobre las migraciones reales en un Postgres desechable (base.mjs).
-- =============================================================================

create table public.technical_principals (
  id                    uuid primary key default gen_random_uuid(),
  org_id                uuid not null references public.organizations (id),
  kind                  text not null default 'PUENTE' check (kind = 'PUENTE'),
  name                  text not null check (char_length(name) between 1 and 60),
  state                 text not null default 'PENDIENTE' check (state in ('PENDIENTE', 'ACTIVO', 'REVOCADO')),
  box_public_key        bytea not null check (octet_length(box_public_key) = 32),
  sign_public_key       bytea not null check (octet_length(sign_public_key) = 32),
  approved_by_member_id uuid references public.members (id),
  approved_at           timestamptz,
  revoked_at            timestamptz,
  created_at            timestamptz not null default now()
);

create table public.principal_enrollment_codes (
  code_hash  bytea primary key,
  org_id     uuid not null references public.organizations (id),
  created_by uuid not null references public.members (id),
  expires_at timestamptz not null default now() + interval '10 minutes',
  used_at    timestamptz
);

create table public.thread_item_principal_keys (
  item_id          uuid not null references public.thread_items (id) on delete cascade,
  principal_id     uuid not null references public.technical_principals (id),
  wrapped_cek      bytea not null check (octet_length(wrapped_cek) = 48),
  wrap_iv          bytea not null check (octet_length(wrap_iv) = 12),
  ephemeral_pubkey bytea not null check (octet_length(ephemeral_pubkey) = 32),
  primary key (item_id, principal_id)
);

create table public.api_request_nonces (
  principal_id uuid not null references public.technical_principals (id),
  nonce        text not null,
  seen_at      timestamptz not null default now(),
  primary key (principal_id, nonce)
);

-- D-1: nadie llega a estas tablas con una sesión; solo por función.
do $$
declare t text;
begin
  foreach t in array array['technical_principals', 'principal_enrollment_codes', 'thread_item_principal_keys',
                           'api_request_nonces'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated, service_role', t);
  end loop;
end $$;

-- D-1: las públicas no cambian nunca y un puente revocado no vuelve.
create function app.guard_principal() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if (new.id, new.org_id, new.box_public_key, new.sign_public_key)
     is distinct from (old.id, old.org_id, old.box_public_key, old.sign_public_key) then
    raise exception 'Las claves y la empresa de un puente no cambian: da de alta otro.';
  end if;
  if old.state = 'REVOCADO' and new.state <> 'REVOCADO' then
    raise exception 'Un puente revocado no vuelve a activarse.';
  end if;
  return new;
end $$;
create trigger technical_principals_guard before update on public.technical_principals
  for each row execute function app.guard_principal();

-- D-4: lo que exige una persona. `auth.uid()` no basta: cualquier rol puede escribir ese ajuste de sesión. Por eso se
-- mira antes `session_user`, que es quien abrió la conexión y no cambia dentro de una función SECURITY DEFINER.
create function app.person_of(p_org uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select session_user <> 'ringworld_api' and exists (
    select 1 from public.members m join public.organizations o on o.id = m.org_id and o.status = 'APPROVED'
     where m.id = auth.uid() and m.state = 'ACTIVE' and m.org_id = p_org);
$$;

create function app.guard_accept_needs_person() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_receptora uuid;
begin
  if new.estado_oferta is distinct from 'Aceptada' then return new; end if;
  if tg_op = 'UPDATE' then
    if old.estado_oferta = 'Aceptada' then return new; end if;
    select case when t.org_low_id = old.sender_org_id then t.org_high_id else t.org_low_id end into v_receptora
      from public.threads t where t.id = old.thread_id;
    if app.person_of(v_receptora) then return new; end if;
  end if;
  raise exception 'Aceptar una oferta exige una persona de la empresa que la recibe (ADR-006 D-4).';
end $$;
create trigger thread_items_accept_needs_person before insert or update on public.thread_items
  for each row execute function app.guard_accept_needs_person();

create function app.guard_order_needs_person() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if new.origin = 'DIRECTO' and app.person_of(new.customer_org_id) then return new; end if;
  if new.origin = 'OFERTA' and exists (select 1 from public.thread_items i
       where i.id = new.offer_item_id and i.item_type = 'OFERTA' and i.estado_oferta = 'Aceptada') then return new; end if;
  raise exception 'Un pedido nace de una persona de la empresa cliente o de una oferta aceptada (ADR-006 D-4).';
end $$;
create trigger orders_need_person before insert on public.orders
  for each row execute function app.guard_order_needs_person();

-- D-6: al confirmar la transacción, toda oferta lleva envoltura para cada puente activo de las dos empresas, entre por
-- donde entre. Diferido, porque el elemento se inserta antes que sus envolturas.
create function app.check_principal_keys() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if exists (select 1 from public.threads t
               join public.technical_principals p on p.org_id in (t.org_low_id, t.org_high_id) and p.state = 'ACTIVO'
              where t.id = new.thread_id
                and not exists (select 1 from public.thread_item_principal_keys k
                                 where k.item_id = new.id and k.principal_id = p.id)) then
    raise exception 'Los puentes de esta conversación han cambiado: vuelve a pedir los destinatarios.' using errcode = '40001';
  end if;
  return null;
end $$;
create constraint trigger thread_items_principal_keys after insert on public.thread_items
  deferrable initially deferred for each row when (new.item_type = 'OFERTA')
  execute function app.check_principal_keys();

-- D-6 (N-4): la hora la pone la base. Con la del cliente, una fecha atrasada se saltaba el control de arriba.
create function app.stamp_item_time() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  new.created_at := now();
  return new;
end $$;
create trigger thread_items_stamp_time before insert on public.thread_items
  for each row execute function app.stamp_item_time();
revoke execute on function app.stamp_item_time() from public;

-- D-4 (N-1): las guardias del hilo eximen a `postgres`, que es `current_user` dentro de una función de `api`. Esta mira
-- quién abrió la conexión.
create function app.guard_machine_rewrite() returns trigger language plpgsql set search_path = public, pg_temp as $$
begin
  if session_user = 'ringworld_api' and
     (new.id, new.thread_id, new.sender_org_id, new.sender_member_id, new.item_type, new.created_at, new.part_number,
      new.brand, new.responds_to_item_id, new.quantity, new.content_ciphertext, new.content_iv)
     is distinct from
     (old.id, old.thread_id, old.sender_org_id, old.sender_member_id, old.item_type, old.created_at, old.part_number,
      old.brand, old.responds_to_item_id, old.quantity, old.content_ciphertext, old.content_iv) then
    raise exception 'Lo escrito en un hilo no se reescribe, tampoco desde una función de la API (ADR-006 D-4).';
  end if;
  return new;
end $$;
create trigger thread_items_guard_machine before update on public.thread_items
  for each row execute function app.guard_machine_rewrite();
revoke execute on function app.guard_machine_rewrite() from public;

-- ── Web: las llama una persona con su sesión ────────────────────────────────

create function public.create_bridge_code(p_code_hash text) returns timestamptz
language plpgsql security definer set search_path = public, pg_temp as $$
declare v timestamptz;
begin
  if not app.is_active_member() or not app.is_org_admin() then
    raise exception 'Solo un ADMIN añade un puente.' using errcode = '42501';
  end if;
  insert into public.principal_enrollment_codes (code_hash, org_id, created_by)
  values (decode(p_code_hash, 'hex'), app.current_org_id(), auth.uid()) returning expires_at into v;
  return v;
end $$;

create function public.my_bridges()
returns table (id uuid, org_id uuid, name text, state text, box_public_key bytea, sign_public_key bytea)
language sql stable security definer set search_path = public, pg_temp as $$
  select p.id, p.org_id, p.name, p.state, p.box_public_key, p.sign_public_key
    from public.technical_principals p
   where p.org_id = app.current_org_id() and app.is_active_member() and app.is_org_admin()
   order by p.created_at;
$$;

-- D-5.5: se aprueban las públicas que el navegador comprobó, no «la fila que haya».
create function public.approve_bridge(p_id uuid, p_box text, p_sign text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.is_active_member() or not app.is_org_admin() then
    raise exception 'Solo un ADMIN aprueba un puente.' using errcode = '42501';
  end if;
  perform 1 from public.organizations where id = app.current_org_id() for update;
  if (select count(*) from public.technical_principals
       where org_id = app.current_org_id() and state = 'ACTIVO') >= 2 then
    raise exception 'Como mucho dos puentes activos por empresa.';
  end if;
  update public.technical_principals
     set state = 'ACTIVO', approved_by_member_id = auth.uid(), approved_at = now()
   where id = p_id and org_id = app.current_org_id() and state = 'PENDIENTE'
     and box_public_key = decode(p_box, 'hex') and sign_public_key = decode(p_sign, 'hex');
  if not found then
    raise exception 'Ese puente no está pendiente o sus claves no son las que has comprobado.';
  end if;
end $$;

create function public.revoke_bridge(p_id uuid) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.is_active_member() or not app.is_org_admin() then
    raise exception 'Solo un ADMIN retira un puente.' using errcode = '42501';
  end if;
  update public.technical_principals set state = 'REVOCADO', revoked_at = now()
   where id = p_id and org_id = app.current_org_id() and state <> 'REVOCADO';
  if not found then raise exception 'Ese puente no existe o ya está retirado.'; end if;
  delete from public.thread_item_principal_keys where principal_id = p_id;
end $$;

-- Los puentes para los que hay que envolver: los activos de las dos empresas del hilo.
create function public.thread_principal_keys(p_thread uuid)
returns table (principal_id uuid, org_id uuid, public_key bytea)
language sql volatile security definer set search_path = public, pg_temp as $$
  select p.id, p.org_id, p.box_public_key
    from public.threads t
    join public.technical_principals p on p.org_id in (t.org_low_id, t.org_high_id) and p.state = 'ACTIVO'
   where t.id = p_thread and app.can_write_thread(t.id);
$$;

create function app.store_principal_keys(p_item uuid, p_keys jsonb) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_thread uuid;
begin
  -- Solo el elemento que esta misma transacción acaba de crear, y por quien lo firma.
  select thread_id into v_thread from public.thread_items
   where id = p_item and sender_member_id = auth.uid() and created_at = now();
  if not found then raise exception 'Solo quien crea el elemento reparte sus claves.' using errcode = '42501'; end if;

  -- Bloquea los puentes del hilo: si hay una retirada en marcha, espera a que acabe y la ve.
  perform 1 from public.technical_principals p join public.threads t
     on t.id = v_thread and p.org_id in (t.org_low_id, t.org_high_id) order by p.id for share of p;
  if (select coalesce(array_agg(k.principal_id order by k.principal_id), '{}') from public.thread_principal_keys(v_thread) k)
     is distinct from
     (select coalesce(array_agg((k->>'principal_id')::uuid order by (k->>'principal_id')::uuid), '{}')
        from jsonb_array_elements(p_keys) k) then
    raise exception 'Los puentes de esta conversación han cambiado: vuelve a pedir los destinatarios.' using errcode = '40001';
  end if;

  insert into public.thread_item_principal_keys
  select p_item, (k->>'principal_id')::uuid, decode(k->>'wrapped_cek', 'hex'), decode(k->>'wrap_iv', 'hex'),
         decode(k->>'ephemeral_pubkey', 'hex')
    from jsonb_array_elements(p_keys) k;
end $$;

-- La create_offer real (0055), sin tocar, y además los puentes. Todo en una transacción.
create function public.create_offer_with_principals(
  p_thread uuid, p_part text, p_brand text, p_ciphertext text, p_iv text, p_keys jsonb, p_quantity integer,
  p_principal_keys jsonb) returns uuid
language plpgsql set search_path = public, pg_temp as $$
declare v uuid;
begin
  v := public.create_offer(p_thread, null, p_part, p_brand, p_ciphertext, p_iv, p_keys, p_quantity);
  perform app.store_principal_keys(v, p_principal_keys);
  return v;
end $$;

-- ── API: las llama la función de borde con el rol ringworld_api ─────────────

create schema api;
revoke all on schema api from public;

create function api.enroll(p_code_hash text, p_name text, p_box text, p_sign text)
returns table (principal_id uuid, org_id uuid)
language plpgsql security definer set search_path = public, pg_temp as $$
declare v_org uuid;
begin
  update public.principal_enrollment_codes c set used_at = now()
   where c.code_hash = decode(p_code_hash, 'hex') and c.used_at is null and c.expires_at > now()
  returning c.org_id into v_org;
  if not found then raise exception 'Código de alta no válido, usado o caducado.' using errcode = '28000'; end if;
  return query
    insert into public.technical_principals as t (org_id, name, box_public_key, sign_public_key)
    values (v_org, p_name, decode(p_box, 'hex'), decode(p_sign, 'hex')) returning t.id, t.org_id;
end $$;

create function api.sign_key(p_principal uuid) returns bytea
language sql stable security definer set search_path = public, pg_temp as $$
  select sign_public_key from public.technical_principals where id = p_principal;
$$;

create function api.use_nonce(p_principal uuid, p_nonce text) returns void
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  insert into public.api_request_nonces (principal_id, nonce) values (p_principal, p_nonce);
exception when unique_violation then
  raise exception 'Petición repetida.' using errcode = '28000';
end $$;

create function api.my_state(p_principal uuid) returns text
language sql stable security definer set search_path = public, pg_temp as $$
  select state from public.technical_principals where id = p_principal;
$$;

create function api.offers(p_principal uuid)
returns table (item_id uuid, created_at timestamptz, sender_org_id uuid, sender_name text, receiver_org_id uuid,
               circle_id uuid, part_number text, brand text, quantity integer, ciphertext bytea, iv bytea,
               wrapped_cek bytea, wrap_iv bytea, ephemeral_pubkey bytea)
language plpgsql security definer set search_path = public, pg_temp as $$
begin
  perform 1 from public.technical_principals p join public.organizations o on o.id = p.org_id and o.status = 'APPROVED'
    where p.id = p_principal and p.state = 'ACTIVO' for share of p;
  if not found then raise exception 'Este puente no está activo.' using errcode = '28000'; end if;
  return query
    select i.id, i.created_at, i.sender_org_id, o.name,
           case when t.org_low_id = i.sender_org_id then t.org_high_id else t.org_low_id end,
           t.circle_id, i.part_number, i.brand, i.quantity, i.content_ciphertext, i.content_iv,
           k.wrapped_cek, k.wrap_iv, k.ephemeral_pubkey
      from public.thread_item_principal_keys k
      join public.thread_items i on i.id = k.item_id and i.item_type = 'OFERTA'
      join public.threads t on t.id = i.thread_id
      join public.organizations o on o.id = i.sender_org_id
     where k.principal_id = p_principal
     order by i.created_at desc limit 100;
end $$;

-- D-3: un rol con login, sin tablas y sin saltarse RLS. La contraseña la pone base.mjs, al azar en cada arranque.
create role ringworld_api login noinherit nobypassrls nocreatedb nocreaterole;
grant usage on schema api to ringworld_api;
revoke execute on all functions in schema api from public;
grant execute on all functions in schema api to ringworld_api;

do $$
declare f text;
begin
  foreach f in array array['public.create_bridge_code(text)', 'public.my_bridges()',
    'public.approve_bridge(uuid,text,text)', 'public.revoke_bridge(uuid)', 'public.thread_principal_keys(uuid)',
    'public.create_offer_with_principals(uuid,text,text,text,text,jsonb,integer,jsonb)',
    'app.store_principal_keys(uuid,jsonb)'] loop
    execute format('revoke execute on function %s from public, anon, service_role', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;
revoke execute on function app.guard_principal() from public;
revoke execute on function app.guard_accept_needs_person() from public;
revoke execute on function app.guard_order_needs_person() from public;
revoke execute on function app.check_principal_keys() from public;
revoke execute on function app.person_of(uuid) from public;
