-- =============================================================================
-- 0088 · Clave y tarifa por círculo (ADR-005 con su enmienda §14)
-- =============================================================================
-- `add-trade-circles` tarea 1.6. Lo que hace:
--   · `circle_keys` (versión y compromiso), `circle_key_wraps` (envolturas por persona) y `circle_prices` (la
--     tarifa por empresa, círculo, referencia y marca, ADR-005 §14 E-1). Las tres con RLS de solo lectura y sin
--     escritura directa: todo entra por RPC (design §8).
--   · RPC: `rotate_circle_key`, `wrap_circle_key`, `reject_circle_wrap`, `circle_public_keys`,
--     `circle_key_pending`, `circle_price_stamp`, `write_circle_prices`, `delete_circle_prices`,
--     `reencrypt_circle_prices` y `circle_price_summary`.
--   · Disparador de salida en `circle_members`: borra los precios de quien sale y marca la rotación (D-6 paso 2).
--   · La rotación cada 90 días (Q-6), con `pg_cron` si la base lo tiene.
--   · La rama TARIFA de `inventory_scope` (0085, decisión 1) en la política de inventario, en el prefiltro de
--     la búsqueda, en `can_view_inventory_of` y en `line_visible_in_scope` (0086), que es también la de la
--     etiqueta de los mensajes de círculo.
--
-- Decisiones de detalle (ADR-005 no las fija; Fable 5.2 las revisa en la fase 6):
--   1. La marca de tiempo del precio. ADR-005 D-4 dice que la pone la base y que el navegador la pide antes de
--      cifrar, porque va en la AAD. Así que la base la da (`circle_price_stamp()`) y la acepta de vuelta solo si
--      no es futura, tiene como mucho 15 minutos y es posterior a la de la fila que reemplaza. El cliente no puede
--      adelantarla ni reutilizar una vieja; puede elegir un instante dentro de esa ventana, que solo le sirve para
--      fechar su propio precio.
--   2. Escritura, borrado y recifrado van por lotes de hasta 5.000 filas, todo o nada (la tarifa se carga por
--      fichero, ADR-005 §14 E-4; recifrar 500.000 precios fila a fila no cabe en el umbral de §10).
--   3. T-03 en la base. Una empresa es «legítima» en un círculo si es fundadora con su propia aceptación o si tiene
--      una admisión APROBADA. Una fila de miembro sin nada de eso no recibe nunca la clave, ni sale como pendiente.
--      A una empresa que no ha tenido la clave desde su última entrada solo se la envuelve un ADMIN de una empresa
--      que votó SI en esa admisión (o que aceptó la formación, si es fundadora). La versión 1 la crea cualquier
--      miembro legítimo y la envuelve a las legítimas. Quien rota tiene que ser legítimo y haber tenido la clave.
--      Esto frena a un cliente manipulado, no a un servidor que actúa (ADR-005 §8): ese caso lo cubre el
--      navegador, que muestra el nombre de la empresa y el voto.
--   4. La rama TARIFA mira la **existencia** de la fila de tarifa, en cualquier versión (ADR-005 §14 E-5): un precio
--      pendiente de recifrar no esconde la línea. `can_view_inventory_of` y `visible_inventory_owner_ids` cuentan a
--      la dueña en TARIFA como visible (es el prefiltro de la búsqueda); la política filtra línea a línea.
--   5. Los textos cifrados tienen longitud fija y la base la exige: 80 bytes el precio (64 de texto rellenado y 16
--      de etiqueta, D-4) y 48 la envoltura (32 de CK y 16 de etiqueta). Un cliente que no rellene no escribe.
--   6. Al disolverse un círculo no se borran sus precios: nadie tiene ya derecho de precio y la salida no ocurre.
--      Solo `SALIDA` los borra (D-6 paso 2).
--   7. Fuera de esta migración: el estado del precio para VERA (D-11, tarea 5.1) y el pedido directo (D-9,
--      `add-purchase-orders`).
--
-- Escrita por Claude Code (Opus 5.5).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1 · La clave normalizada de la referencia, como función (la misma expresión que `inventory_lines.part_key`,
--     0075; F-254)
-- -----------------------------------------------------------------------------
create or replace function app.part_key_of(p_part_number text)
returns text
language sql
immutable
parallel safe
set search_path = pg_catalog, pg_temp
as $$
  select upper(translate(
           regexp_replace(
             regexp_replace(p_part_number, '[^A-Za-z0-9/.,]', '', 'g'),
             '(?<![0-9])[/.,]|[/.,](?![0-9])', '', 'g'),
           ',', '.'));
$$;

revoke execute on function app.part_key_of(text) from public, anon;
grant  execute on function app.part_key_of(text) to authenticated;

-- -----------------------------------------------------------------------------
-- 2 · Tablas (ADR-005 D-1, D-2; §14 E-1)
-- -----------------------------------------------------------------------------
create table if not exists public.circle_keys (
  circle_id            uuid not null references public.circles (id),
  version              integer not null check (version >= 1),
  key_commitment       bytea not null check (octet_length(key_commitment) = 32),
  created_by_member_id uuid not null,
  created_at           timestamptz not null default now(),
  primary key (circle_id, version)
);
comment on table public.circle_keys is
  'ADR-005 D-1 (0088): versiones de la clave de cada círculo, con su compromiso HKDF de 32 bytes. Se escribe solo por rotate_circle_key.';

create table if not exists public.circle_key_wraps (
  circle_id            uuid not null,
  version              integer not null,
  recipient_member_id  uuid not null references public.members (id) on delete cascade,
  recipient_public_key bytea not null check (octet_length(recipient_public_key) = 32),
  wrapped_key          bytea not null check (octet_length(wrapped_key) = 48),
  wrap_iv              bytea not null check (octet_length(wrap_iv) = 12),
  ephemeral_public_key bytea not null check (octet_length(ephemeral_public_key) = 32),
  wrapped_by_member_id uuid not null,
  created_at           timestamptz not null default now(),
  primary key (circle_id, version, recipient_member_id),
  foreign key (circle_id, version) references public.circle_keys (circle_id, version)
);
create index if not exists circle_key_wraps_recipient_idx on public.circle_key_wraps (recipient_member_id);
comment on table public.circle_key_wraps is
  'ADR-005 D-2 (0088): la clave del círculo envuelta para cada persona con derecho de precio. Entra por rotate_circle_key y wrap_circle_key; sale solo por reject_circle_wrap, la propia.';

create table if not exists public.circle_prices (
  owner_org_id         uuid not null references public.organizations (id),
  circle_id            uuid not null,
  part_key             text not null check (part_key <> '' and part_key = app.part_key_of(part_key)),
  brand_key            text not null check (brand_key <> '' and brand_key = upper(btrim(brand_key))),
  key_version          integer not null,
  price_ciphertext     bytea not null check (octet_length(price_ciphertext) = 80),
  price_iv             bytea not null check (octet_length(price_iv) = 12),
  updated_at           timestamptz not null,
  updated_by_member_id uuid not null,
  primary key (owner_org_id, circle_id, part_key, brand_key),
  foreign key (circle_id, key_version) references public.circle_keys (circle_id, version)
);
create index if not exists circle_prices_circle_idx on public.circle_prices (circle_id, key_version);
comment on table public.circle_prices is
  'ADR-005 §14 E-1 (0088): la tarifa de una empresa en un círculo, por referencia y marca normalizadas, sin FK a la línea. Precio AES-256-GCM de 80 bytes (64 rellenados + etiqueta). Se escribe solo por RPC.';

-- -----------------------------------------------------------------------------
-- 3 · Embudo de derecho de precio (D-5) y reglas de reparto (D-2, D-3, T-03)
-- -----------------------------------------------------------------------------
-- Mis círculos con derecho de precio: la tercera lista de `app.circle_access()` (0084).
create or replace function app.circle_price_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.precio from app.circle_access() a;
$$;

-- La empresa entró con voto: fundadora con su aceptación, o admisión aprobada (decisión 3).
create or replace function app.circle_org_legit(p_circle uuid, p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.circle_members cm
     where cm.circle_id = p_circle and cm.org_id = p_org
       and ((cm.via = 'FUNDADORA'
             and exists (select 1 from public.circle_formation_acceptances fa
                          where fa.circle_id = p_circle and fa.org_id = p_org))
         or exists (select 1 from public.circle_admissions ad
                     where ad.circle_id = p_circle and ad.org_id = p_org and ad.status = 'APROBADA'))
  );
$$;

-- La pública vigente de una persona con derecho de precio en el círculo, de una empresa legítima; si no, null.
create or replace function app.circle_member_entitled_key(p_circle uuid, p_member uuid)
returns bytea
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select mm.public_key
    from public.members mm
    join public.organizations o  on o.id = mm.org_id and o.status = 'APPROVED'
    join public.circle_members cm on cm.circle_id = p_circle and cm.org_id = mm.org_id
                                 and cm.status = 'ACTIVA' and cm.suspended_since is null
    join public.circles c         on c.id = p_circle and c.status = 'ACTIVO'
   where mm.id = p_member
     and mm.state = 'ACTIVE'
     and mm.public_key is not null
     and app.circle_org_legit(p_circle, mm.org_id);
$$;

-- La empresa ha tenido la clave desde su última entrada (alguna envoltura de alguna de sus personas).
create or replace function app.circle_org_had_key(p_circle uuid, p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.circle_key_wraps w
      join public.members mm        on mm.id = w.recipient_member_id and mm.org_id = p_org
      join public.circle_members cm on cm.circle_id = p_circle and cm.org_id = p_org
     where w.circle_id = p_circle
       and w.created_at >= coalesce(cm.joined_at, cm.proposed_at)
  );
$$;

-- ¿Puede quien llama entregar la clave a personas de esta empresa? (decisión 3)
--   · la suya, o una que ya la tenía: sí;
--   · en la primera versión (p_first): si es legítima;
--   · si no: solo un ADMIN cuya empresa votó SI en su última admisión aprobada, o aceptó la formación si es
--     fundadora.
create or replace function app.circle_may_deliver(p_circle uuid, p_org uuid, p_first boolean)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_org = app.current_org_id()
      or app.circle_org_had_key(p_circle, p_org)
      or (p_first and app.circle_org_legit(p_circle, p_org))
      or (app.is_org_admin()
          and exists (
            select 1 from public.circle_members cm
             where cm.circle_id = p_circle and cm.org_id = p_org
               and ((cm.via = 'ADMISION'
                     and exists (select 1
                                   from public.circle_admissions ad
                                   join public.circle_admission_votes v on v.admission_id = ad.id
                                  where ad.circle_id = p_circle and ad.org_id = p_org and ad.status = 'APROBADA'
                                    and ad.closed_at >= cm.joined_at
                                    and v.voter_org_id = app.current_org_id() and v.vote = 'SI'))
                 or (cm.via = 'FUNDADORA'
                     and exists (select 1 from public.circle_formation_acceptances fa
                                  where fa.circle_id = p_circle and fa.org_id = app.current_org_id())))));
$$;

revoke execute on function app.circle_price_ids()                      from public, anon;
grant  execute on function app.circle_price_ids()                      to authenticated;
revoke execute on function app.circle_org_legit(uuid, uuid)            from public, anon, authenticated;
revoke execute on function app.circle_member_entitled_key(uuid, uuid)  from public, anon, authenticated;
revoke execute on function app.circle_org_had_key(uuid, uuid)          from public, anon, authenticated;
revoke execute on function app.circle_may_deliver(uuid, uuid, boolean) from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 4 · RLS: solo lectura, y solo con derecho de precio (D-2, D-4, D-5; I-K7)
-- -----------------------------------------------------------------------------
do $$
declare
  t text;
begin
  foreach t in array array['circle_keys', 'circle_key_wraps', 'circle_prices'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
  end loop;
end
$$;

drop policy if exists circle_keys_select on public.circle_keys;
create policy circle_keys_select on public.circle_keys
  for select to authenticated
  using (circle_id = any ((select app.circle_price_ids())::uuid[]));

drop policy if exists circle_key_wraps_select_own on public.circle_key_wraps;
create policy circle_key_wraps_select_own on public.circle_key_wraps
  for select to authenticated
  using (recipient_member_id = (select auth.uid())
         and circle_id = any ((select app.circle_price_ids())::uuid[]));

drop policy if exists circle_prices_select on public.circle_prices;
create policy circle_prices_select on public.circle_prices
  for select to authenticated
  using (circle_id = any ((select app.circle_price_ids())::uuid[]));

-- -----------------------------------------------------------------------------
-- 5 · Rotar y envolver (D-1, D-2, D-3, D-6; I-K2, I-K9, I-K10)
-- -----------------------------------------------------------------------------
-- Comprueba un lote de envolturas, todo o nada. Interna: la llaman las dos RPC, que insertan desde el mismo jsonb.
create or replace function app.circle_check_wraps(p_circle uuid, p_version integer, p_wraps jsonb, p_first boolean,
                                                  p_old boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  r record;
  v_pk bytea;
  v_org uuid;
begin
  if p_wraps is null or jsonb_typeof(p_wraps) <> 'array' or jsonb_array_length(p_wraps) = 0 then
    raise exception 'Hace falta al menos una envoltura';
  end if;
  if jsonb_array_length(p_wraps) > 5000 then
    raise exception 'Como mucho 5.000 envolturas por llamada';
  end if;

  for r in
    select (w->>'member_id')::uuid as member_id,
           decode(w->>'public_key', 'hex') as public_key,
           decode(w->>'wrapped_key', 'hex') as wrapped_key,
           decode(w->>'wrap_iv', 'hex') as wrap_iv,
           decode(w->>'ephemeral_public_key', 'hex') as ephemeral_public_key
      from jsonb_array_elements(p_wraps) w
  loop
    v_pk := app.circle_member_entitled_key(p_circle, r.member_id);
    select org_id into v_org from public.members where id = r.member_id;
    -- El mismo error para todos los casos: no se aprende quién tiene derecho y quién no (I-K2).
    if v_pk is null or r.public_key is distinct from v_pk
       or not app.circle_may_deliver(p_circle, v_org, p_first)
       or (p_old and not exists (select 1 from public.circle_prices cp
                                  where cp.circle_id = p_circle and cp.owner_org_id = v_org
                                    and cp.key_version = p_version)) then
      raise exception 'Una envoltura va a alguien que no puede recibir esta versión de la clave del círculo'
        using errcode = '42501';
    end if;
  end loop;
end;
$$;

revoke execute on function app.circle_check_wraps(uuid, integer, jsonb, boolean, boolean) from public, anon, authenticated;

-- Paso 1 de D-6: crea la versión siguiente, guarda las envolturas, sube la versión y quita la marca, de una vez.
create or replace function public.rotate_circle_key(p_circle_id uuid, p_new_version integer, p_commitment text,
                                                    p_wraps jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c record;
  v_org uuid := app.current_org_id();
begin
  select status, key_version, key_rotation_pending into c
    from public.circles where id = p_circle_id for update;
  if not found or not (p_circle_id = any (app.circle_price_ids())) then
    raise exception 'Sin derecho de precio en este círculo' using errcode = '42501';
  end if;
  if not c.key_rotation_pending or p_new_version is distinct from c.key_version + 1 then
    raise exception 'La clave de este círculo ya está en la versión %: toma la vigente', c.key_version
      using errcode = '40001';
  end if;
  if not app.circle_org_legit(p_circle_id, v_org)
     or (c.key_version > 0 and not app.circle_org_had_key(p_circle_id, v_org)) then
    raise exception 'Tu empresa no puede crear la clave de este círculo' using errcode = '42501';
  end if;
  if octet_length(decode(p_commitment, 'hex')) is distinct from 32 then
    raise exception 'El compromiso de la clave tiene 32 bytes';
  end if;

  perform app.circle_check_wraps(p_circle_id, p_new_version, p_wraps, c.key_version = 0, false);
  if not exists (select 1 from jsonb_array_elements(p_wraps) w where (w->>'member_id')::uuid = auth.uid()) then
    raise exception 'Quien rota se envuelve también la clave nueva';
  end if;

  insert into public.circle_keys (circle_id, version, key_commitment, created_by_member_id)
  values (p_circle_id, p_new_version, decode(p_commitment, 'hex'), auth.uid());
  insert into public.circle_key_wraps (circle_id, version, recipient_member_id, recipient_public_key, wrapped_key,
                                       wrap_iv, ephemeral_public_key, wrapped_by_member_id)
  select p_circle_id, p_new_version, (w->>'member_id')::uuid, decode(w->>'public_key', 'hex'),
         decode(w->>'wrapped_key', 'hex'), decode(w->>'wrap_iv', 'hex'), decode(w->>'ephemeral_public_key', 'hex'),
         auth.uid()
    from jsonb_array_elements(p_wraps) w;
  update public.circles set key_version = p_new_version, key_rotation_pending = false where id = p_circle_id;
  return p_new_version;
end;
$$;

-- D-3: completa lo pendiente de una versión que quien llama tiene. Una envoltura que ya existe con la misma
-- pública se descarta; una con una pública vieja (tras recuperar la privada, ADR-001) se reemplaza.
create or replace function public.wrap_circle_key(p_circle_id uuid, p_version integer, p_wraps jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_current integer;
  n integer;
begin
  select key_version into v_current from public.circles where id = p_circle_id for share;
  if not found or not (p_circle_id = any (app.circle_price_ids()))
     or not exists (select 1 from public.circle_key_wraps
                     where circle_id = p_circle_id and version = p_version and recipient_member_id = auth.uid()) then
    raise exception 'Sin esa versión de la clave de este círculo' using errcode = '42501';
  end if;

  perform app.circle_check_wraps(p_circle_id, p_version, p_wraps, false, p_version < v_current);

  insert into public.circle_key_wraps (circle_id, version, recipient_member_id, recipient_public_key, wrapped_key,
                                       wrap_iv, ephemeral_public_key, wrapped_by_member_id)
  select p_circle_id, p_version, (w->>'member_id')::uuid, decode(w->>'public_key', 'hex'),
         decode(w->>'wrapped_key', 'hex'), decode(w->>'wrap_iv', 'hex'), decode(w->>'ephemeral_public_key', 'hex'),
         auth.uid()
    from jsonb_array_elements(p_wraps) w
  on conflict (circle_id, version, recipient_member_id) do update
     set recipient_public_key = excluded.recipient_public_key, wrapped_key = excluded.wrapped_key,
         wrap_iv = excluded.wrap_iv, ephemeral_public_key = excluded.ephemeral_public_key,
         wrapped_by_member_id = excluded.wrapped_by_member_id, created_at = now()
   where circle_key_wraps.recipient_public_key is distinct from excluded.recipient_public_key;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Reparación (D-2): la única forma de quitar una envoltura, y solo la propia.
create or replace function public.reject_circle_wrap(p_circle_id uuid, p_version integer)
returns boolean
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if not app.is_active_member() then
    return false;
  end if;
  delete from public.circle_key_wraps
   where circle_id = p_circle_id and version = p_version and recipient_member_id = auth.uid();
  return found;
end;
$$;

-- Las públicas de quienes tienen derecho de precio, solo para quien también lo tiene (D-2).
create or replace function public.circle_public_keys(p_circle_id uuid)
returns table (member_id uuid, org_id uuid, public_key bytea)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select mm.id, mm.org_id, mm.public_key
    from public.members mm
   where p_circle_id = any (app.circle_price_ids())
     and app.circle_member_entitled_key(p_circle_id, mm.id) is not null;
$$;

-- Lo pendiente (D-3): la versión vigente para quien no la tiene con su pública de hoy, y las viejas solo a quien
-- tiene precios propios en ellas. `needs_vote`: su empresa no ha tenido la clave desde que entró (T-03).
create or replace function public.circle_key_pending(p_circle_id uuid)
returns table (member_id uuid, org_id uuid, public_key bytea, version integer, needs_vote boolean)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with derecho as (
    select k.member_id, k.org_id, k.public_key
      from public.circle_public_keys(p_circle_id) k
  ),
  versiones as (
    select ck.version, ck.version = c.key_version as vigente
      from public.circle_keys ck
      join public.circles c on c.id = ck.circle_id
     where ck.circle_id = p_circle_id
  )
  select d.member_id, d.org_id, d.public_key, v.version, not app.circle_org_had_key(p_circle_id, d.org_id)
    from derecho d
    cross join versiones v
   where (v.vigente
          or exists (select 1 from public.circle_prices cp
                      where cp.circle_id = p_circle_id and cp.owner_org_id = d.org_id and cp.key_version = v.version))
     and not exists (select 1 from public.circle_key_wraps w
                      where w.circle_id = p_circle_id and w.version = v.version
                        and w.recipient_member_id = d.member_id and w.recipient_public_key = d.public_key);
$$;

-- -----------------------------------------------------------------------------
-- 6 · La tarifa: escribir, borrar, recifrar y resumir (D-4, D-6 paso 3, §14 E-1; I-K5, I-K11)
-- -----------------------------------------------------------------------------
-- La marca de tiempo que va en la AAD la da la base (decisión 1).
create or replace function public.circle_price_stamp()
returns timestamptz
language sql
stable
set search_path = pg_catalog, pg_temp
as $$
  select now();
$$;

-- Quien escribe tiene derecho de precio, la versión es la vigente y no hay rotación pendiente. Bloquea el círculo
-- en modo compartido: una rotación espera a que termine y ninguna escritura queda con la clave vieja.
create or replace function app.circle_price_writable(p_circle uuid, p_version integer)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c record;
begin
  select key_version, key_rotation_pending into c from public.circles where id = p_circle for share;
  if not found or not (p_circle = any (app.circle_price_ids())) then
    raise exception 'Sin derecho de precio en este círculo' using errcode = '42501';
  end if;
  if c.key_rotation_pending or coalesce(c.key_version, 0) < 1 or p_version is distinct from c.key_version then
    raise exception 'La clave de este círculo tiene que rotar antes de escribir precios' using errcode = '40001';
  end if;
end;
$$;

revoke execute on function app.circle_price_writable(uuid, integer) from public, anon, authenticated;

create or replace function public.write_circle_prices(p_circle_id uuid, p_key_version integer,
                                                      p_updated_at timestamptz, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_org uuid := app.current_org_id();
  n integer;
begin
  perform app.circle_price_writable(p_circle_id, p_key_version);
  if p_updated_at is null or p_updated_at > now() or p_updated_at < now() - interval '15 minutes' then
    raise exception 'La marca de tiempo del precio la da circle_price_stamp() y vale 15 minutos';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 5000 then
    raise exception 'Entre 1 y 5.000 precios por llamada';
  end if;

  if exists (select 1
               from jsonb_array_elements(p_rows) r
               join public.circle_prices cp
                 on cp.owner_org_id = v_org and cp.circle_id = p_circle_id
                and cp.part_key = r->>'part_key' and cp.brand_key = r->>'brand_key'
              where cp.updated_at >= p_updated_at) then
    raise exception 'Hay un precio más reciente que esta escritura: pide otra marca de tiempo';
  end if;

  insert into public.circle_prices (owner_org_id, circle_id, part_key, brand_key, key_version, price_ciphertext,
                                    price_iv, updated_at, updated_by_member_id)
  select v_org, p_circle_id, r->>'part_key', r->>'brand_key', p_key_version, decode(r->>'ciphertext', 'hex'),
         decode(r->>'iv', 'hex'), p_updated_at, auth.uid()
    from jsonb_array_elements(p_rows) r
  on conflict (owner_org_id, circle_id, part_key, brand_key) do update
     set key_version = excluded.key_version, price_ciphertext = excluded.price_ciphertext,
         price_iv = excluded.price_iv, updated_at = excluded.updated_at,
         updated_by_member_id = excluded.updated_by_member_id;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Borra filas de la tarifa propia (E-3). Solo la propia: la dueña es siempre la empresa de quien llama.
create or replace function public.delete_circle_prices(p_circle_id uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  n integer;
begin
  if not (p_circle_id = any (app.circle_price_ids())) then
    raise exception 'Sin derecho de precio en este círculo' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 5000 then
    raise exception 'Entre 1 y 5.000 precios por llamada';
  end if;
  delete from public.circle_prices cp
   using jsonb_array_elements(p_rows) r
   where cp.owner_org_id = app.current_org_id() and cp.circle_id = p_circle_id
     and cp.part_key = r->>'part_key' and cp.brand_key = r->>'brand_key';
  get diagnostics n = row_count;
  return n;
end;
$$;

-- D-6 paso 3: cada empresa recifra lo suyo a la versión vigente, con la misma marca y el mismo autor. Solo toca
-- filas propias que siguen en la versión de la que se recifró: reanudable, y nunca dos veces.
create or replace function public.reencrypt_circle_prices(p_circle_id uuid, p_rows jsonb)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_current integer;
  n integer;
begin
  select key_version into v_current from public.circles where id = p_circle_id;
  perform app.circle_price_writable(p_circle_id, v_current);
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) not between 1 and 5000 then
    raise exception 'Entre 1 y 5.000 precios por llamada';
  end if;
  update public.circle_prices cp
     set key_version = v_current, price_ciphertext = decode(r->>'ciphertext', 'hex'),
         price_iv = decode(r->>'iv', 'hex')
    from jsonb_array_elements(p_rows) r
   where cp.owner_org_id = app.current_org_id() and cp.circle_id = p_circle_id
     and cp.part_key = r->>'part_key' and cp.brand_key = r->>'brand_key'
     and cp.key_version = (r->>'from_version')::integer
     and cp.key_version < v_current;
  get diagnostics n = row_count;
  return n;
end;
$$;

-- Resumen de INV-08 (design §7): solo metadatos de la tarifa propia, sin descifrar nada.
create or replace function public.circle_price_summary()
returns table (circle_id uuid, circle_name text, priced bigint, pending bigint, without_stock bigint,
               last_updated_at timestamptz, last_updated_by uuid)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select c.id, c.name,
         count(cp.part_key),
         count(cp.part_key) filter (where cp.key_version < c.key_version),
         count(cp.part_key) filter (where not exists (
           select 1 from public.inventory_lines l
            where l.org_id = cp.owner_org_id and l.status = 'PUBLISHED'
              and l.part_key = cp.part_key and upper(btrim(l.brand)) = cp.brand_key)),
         max(cp.updated_at),
         (array_agg(cp.updated_by_member_id order by cp.updated_at desc) filter (where cp.part_key is not null))[1]
    from public.circles c
    left join public.circle_prices cp on cp.circle_id = c.id and cp.owner_org_id = app.current_org_id()
   where c.id = any (app.my_active_circle_ids())
   group by c.id, c.name;
$$;

-- -----------------------------------------------------------------------------
-- 7 · Salida: borra los precios de quien sale y marca la rotación (D-6 paso 2)
-- -----------------------------------------------------------------------------
create or replace function app.circle_member_exit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  delete from public.circle_prices where circle_id = new.circle_id and owner_org_id = new.org_id;
  update public.circles set key_rotation_pending = true
   where id = new.circle_id and key_version is not null and not key_rotation_pending;
  return null;
end;
$$;

drop trigger if exists circle_members_exit on public.circle_members;
create trigger circle_members_exit
  after update of status on public.circle_members
  for each row
  when (old.status = 'ACTIVA' and new.status = 'SALIDA')
  execute function app.circle_member_exit();

revoke execute on function app.circle_member_exit() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 8 · Rotación cada 90 días (Q-6)
-- -----------------------------------------------------------------------------
create or replace function app.circle_mark_periodic_rotation()
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  n integer;
begin
  update public.circles c set key_rotation_pending = true
   where c.status = 'ACTIVO' and c.key_version >= 1 and not c.key_rotation_pending
     and exists (select 1 from public.circle_keys k
                  where k.circle_id = c.id and k.version = c.key_version
                    and k.created_at <= now() - interval '90 days');
  get diagnostics n = row_count;
  return n;
end;
$$;

revoke execute on function app.circle_mark_periodic_rotation() from public, anon, authenticated;

do $$
begin
  if not exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    raise notice '0088: pg_cron no esta disponible en esta base; la rotacion de 90 dias no se programa (esperado en el banco de esquema)';
    return;
  end if;
  create extension if not exists pg_cron with schema pg_catalog;
  perform cron.schedule('circle-key-periodic-rotation', '41 3 * * *', 'select app.circle_mark_periodic_rotation()');
end
$$;

-- -----------------------------------------------------------------------------
-- 9 · La rama TARIFA de `inventory_scope` (0085 decisión 1; ADR-005 §14 E-5; decisión 4)
-- -----------------------------------------------------------------------------
-- Socias que me dejan ver, en algún círculo, solo lo que está en su tarifa de ese círculo.
create or replace function app.partner_tariff_owner_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(array_agg(distinct p.org_id), '{}')
    from app.partner_circle_scopes() p
   where p.inventory_scope = 'TARIFA';
$$;

-- Esta referencia y marca de esa socia está en su tarifa de un círculo en el que me deja ver por tarifa.
create or replace function app.tariff_line_visible(p_owner uuid, p_part_key text, p_brand text)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from app.partner_circle_scopes() p
      join public.circle_prices cp on cp.owner_org_id = p.org_id and cp.circle_id = p.circle_id
     where p.org_id = p_owner
       and p.inventory_scope = 'TARIFA'
       and cp.part_key = p_part_key
       and cp.brand_key = upper(btrim(p_brand))
  );
$$;

revoke execute on function app.partner_tariff_owner_ids()                from public, anon;
revoke execute on function app.tariff_line_visible(uuid, text, text)     from public, anon;
grant  execute on function app.partner_tariff_owner_ids()                to authenticated;
grant  execute on function app.tariff_line_visible(uuid, text, text)     to authenticated;

-- El prefiltro de la búsqueda (0076) y su versión por fila cuentan a la socia en TARIFA (decisión 4).
create or replace function app.visible_inventory_owner_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select o.id from public.organizations o where o.id = app.current_org_id()
  union
  select x from app.market_inventory_owner_ids() x
  union
  select x from app.partner_inventory_owner_ids() x
  union
  select unnest(app.partner_tariff_owner_ids());
$$;

create or replace function app.can_view_inventory_of(owner uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with viewer as (
    select o.id, o.country, o.continent, o.status, o.market_access
      from public.organizations o
     where o.id = app.current_org_id()
  )
  select
    case
      when (select id from viewer) is null then false
      when owner = (select id from viewer) then true
      when exists (select 1 from app.partner_circle_scopes() p
                    where p.org_id = owner and p.inventory_scope = 'TODO') then true
      when owner = any (app.partner_tariff_owner_ids()) then true
      when not app.is_active_member() then false
      when (select status from viewer) is distinct from 'APPROVED' then false
      when not (select market_access from viewer) then false
      when not exists (select 1 from public.organizations o
                        where o.id = owner and o.status = 'APPROVED'
                          and o.market_access and not o.market_inventory_hidden) then false
      when (select inventory_visibility_mode from public.organizations where id = owner)
           = 'VISIBLE_TODOS' then true
      else not exists (
        select 1
          from public.inventory_exclusions e, viewer v
         where e.owner_org_id = owner
           and (e.excluded_org_id    = v.id
             or e.excluded_country   = v.country
             or e.excluded_continent = v.continent))
    end;
$$;

-- `create or replace` conserva los privilegios; se repiten para que el fichero diga lo que hay (F-146).
revoke execute on function app.visible_inventory_owner_ids() from public, anon;
revoke execute on function app.can_view_inventory_of(uuid)   from public, anon;
grant  execute on function app.visible_inventory_owner_ids() to authenticated;
grant  execute on function app.can_view_inventory_of(uuid)   to authenticated;

-- La política: socia en TODO; socia en TARIFA si la línea está en su tarifa; o mercado si no es «solo socios».
drop policy if exists inventory_select_cross_org on public.inventory_lines;
create policy inventory_select_cross_org on public.inventory_lines
  for select to authenticated
  using (
    status = 'PUBLISHED'
    and org_id <> (select app.current_org_id())
    and (select app.is_active_member())
    and (org_id in (select app.partner_inventory_owner_ids())
         or (not partners_only and org_id in (select app.market_inventory_owner_ids()))
         or (org_id = any ((select app.partner_tariff_owner_ids())::uuid[])
             and app.tariff_line_visible(org_id, part_key, brand)))
  );

-- La línea en el ámbito de un círculo (0086): TODO, o TARIFA con la referencia y marca en la tarifa de ese
-- círculo. Es también la regla de la etiqueta de los mensajes de círculo (`validate_message_tag`, 0086).
create or replace function app.line_visible_in_scope(p_line uuid, p_circle uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.inventory_lines l
      join public.organizations o on o.id = l.org_id
     where l.id = p_line
       and l.status = 'PUBLISHED'
       and case
             when p_circle is null then
               not l.partners_only and not o.market_inventory_hidden and o.market_access
             else
               exists (select 1
                         from public.circle_members w
                         join public.circles c on c.id = w.circle_id and c.status = 'ACTIVO'
                        where w.circle_id = p_circle
                          and w.org_id = l.org_id
                          and w.status = 'ACTIVA'
                          and w.suspended_since is null
                          and (w.inventory_scope = 'TODO'
                               or exists (select 1 from public.circle_prices cp
                                           where cp.owner_org_id = l.org_id and cp.circle_id = p_circle
                                             and cp.part_key = l.part_key
                                             and cp.brand_key = upper(btrim(l.brand)))))
           end
  );
$$;

revoke execute on function app.line_visible_in_scope(uuid, uuid) from public, anon;
grant  execute on function app.line_visible_in_scope(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 10 · Privilegios de las RPC: ninguna de `anon` (design §8)
-- -----------------------------------------------------------------------------
revoke execute on function public.rotate_circle_key(uuid, integer, text, jsonb)                   from public, anon;
revoke execute on function public.wrap_circle_key(uuid, integer, jsonb)                           from public, anon;
revoke execute on function public.reject_circle_wrap(uuid, integer)                               from public, anon;
revoke execute on function public.circle_public_keys(uuid)                                        from public, anon;
revoke execute on function public.circle_key_pending(uuid)                                        from public, anon;
revoke execute on function public.circle_price_stamp()                                            from public, anon;
revoke execute on function public.write_circle_prices(uuid, integer, timestamptz, jsonb)          from public, anon;
revoke execute on function public.delete_circle_prices(uuid, jsonb)                               from public, anon;
revoke execute on function public.reencrypt_circle_prices(uuid, jsonb)                            from public, anon;
revoke execute on function public.circle_price_summary()                                          from public, anon;
grant  execute on function public.rotate_circle_key(uuid, integer, text, jsonb)                   to authenticated;
grant  execute on function public.wrap_circle_key(uuid, integer, jsonb)                           to authenticated;
grant  execute on function public.reject_circle_wrap(uuid, integer)                               to authenticated;
grant  execute on function public.circle_public_keys(uuid)                                        to authenticated;
grant  execute on function public.circle_key_pending(uuid)                                        to authenticated;
grant  execute on function public.circle_price_stamp()                                            to authenticated;
grant  execute on function public.write_circle_prices(uuid, integer, timestamptz, jsonb)          to authenticated;
grant  execute on function public.delete_circle_prices(uuid, jsonb)                               to authenticated;
grant  execute on function public.reencrypt_circle_prices(uuid, jsonb)                            to authenticated;
grant  execute on function public.circle_price_summary()                                          to authenticated;
