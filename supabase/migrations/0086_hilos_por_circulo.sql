-- =============================================================================
-- 0086 · Hilos por círculo (ADR-004): ámbito del hilo, unicidad, lectura y escritura por círculo
-- =============================================================================
-- `add-trade-circles` tarea 1.4. ADR-004 entero (D-1..D-7), aceptado el 25-nov-2026; `design.md` §6; specs
-- `trade-circles` (circle-thread-scope, circle-thread-access, market-access#2) y `messaging-and-negotiation`
-- (single-thread-model#4-#5, thread-rate-limiting#2, message-reference-tag#6). Banco:
-- `supabase/tests/16_hilos_por_circulo.sql` (I-C1..I-C5); I-C6 son los bancos heredados, sin tocar.
--
--   · `threads.circle_id` (null = mercado), inmutable con `org_low_id` y `org_high_id` (D-1, I-C3);
--   · unicidad por pareja y ámbito con `nulls not distinct` (D-2);
--   · lectura: el par y, si es de círculo, derecho de lectura sobre él (D-3, D-4.1, D-4.2, D-4.4);
--   · escritura: las dos empresas pueden escribir en el ámbito del hilo (D-3, D-4.3, I-C2). En un hilo de
--     mercado, las dos con permiso de mercado (D-6, market-access#2);
--   · el límite de 25 hilos al día cuenta solo los de mercado (D-6, Q-4);
--   · la etiqueta valida contra lo que se ve en el ámbito del hilo (D-7, I-C4);
--   · el Directorio y `thread_public_keys`, que la 0085 dejó a la espera de `circle_id`, miran el ámbito.
--
-- Decisiones de esta migración que el ADR no fijaba a este nivel (se citan en el banco):
--   1. Las firmas heredadas no cambian. `open_thread` y `create_inquiry` siguen siendo lo que eran,
--      entradas de MERCADO: dos bancos heredados comprueban la firma de `open_thread` (01, 14) e I-C6 exige
--      que pasen sin tocarlos. El ámbito de círculo entra por dos RPC nuevas, `open_circle_thread` y
--      `create_circle_inquiry`, con el círculo como primer argumento. `create_thread_item`,
--      `create_offer` y `counter_offer` escriben en un hilo que ya existe: su ámbito es el del hilo, y un
--      `p_circle_id` sería una segunda fuente que podría contradecirlo. D-6 se cumple en lo que pide
--      (nada heredado cambia de comportamiento; el ámbito se elige al nacer el hilo), no en la letra.
--   2. Escribir incluye ACTUALIZAR un elemento (aceptar, rechazar o superar una oferta, responder una
--      consulta, cambiar la etiqueta). D-4 enumera los INSERT y el UPDATE del hilo; sin esto, el ex-socio
--      que conserva la lectura (Q-2) podría aceptar una oferta en un hilo «en solo lectura», contra D-5 y
--      circle-thread-access#4.
--   3. En un hilo de mercado escriben las dos empresas solo si las dos tienen permiso de mercado. La 0085
--      ya lo usa para `thread_public_keys` (su decisión 4) y market-access lo pide en los dos sentidos.
--      Las heredadas tienen todas permiso (market-access#1): para ellas no cambia nada.
--   4. Una consulta sobre una línea «solo socios», o de una empresa oculta al mercado, no se hace por la
--      entrada de mercado (circle-thread-scope#3): `create_inquiry` la rechaza con el error de «no
--      existe», el mismo que ve quien no la ve (I-C4).
--   5. `create_circle_inquiry` es `security definer` y comprueba a mano lo que comprobaría RLS: la
--      línea tiene que verse en ESE círculo, no basta con que se vea (por el mercado o por otro círculo).
--      `open_circle_thread` es `invoker` y delega en `app.resolve_thread` y en `create_thread_item`, así
--      que el mensaje se inserta bajo la política de siempre.
--   6. `item_keys_select_own` mira el hilo de cada clave por fila (`app.can_access_item`). Es el punto
--      que ADR-004 §9 pide vigilar; la medida es la tarea 1.8.
--
-- Todas las funciones `security definer` fijan `search_path` (T-21); ninguna RPC para `anon`.
--
-- Escrito por Claude Code (Opus 5.5), a mano (`CLAUDE.md` §3).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1 · El ámbito del hilo (D-1, D-2)
-- -----------------------------------------------------------------------------
alter table public.threads
  add column if not exists circle_id uuid references public.circles (id) on delete restrict;
comment on column public.threads.circle_id is
  'ADR-004 (0086): ámbito del hilo. null = mercado; si no, el círculo. Se fija al crear el hilo y no cambia nunca (D-1).';

drop index if exists public.threads_pair_uniq;
create unique index if not exists threads_pair_scope_uniq
  on public.threads (org_low_id, org_high_id, circle_id) nulls not distinct;
create index if not exists threads_circle_idx
  on public.threads (circle_id) where circle_id is not null;

-- El ámbito y la pareja no cambian, por ninguna vía (I-C3). Sin excepción para `service_role`: no hay
-- ningún caso legítimo y la siembra no los toca.
create or replace function app.guard_thread_scope()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if new.circle_id  is distinct from old.circle_id
  or new.org_low_id  is distinct from old.org_low_id
  or new.org_high_id is distinct from old.org_high_id then
    raise exception 'El ámbito de un hilo y sus dos empresas no cambian nunca (ADR-004 D-1).';
  end if;
  return new;
end;
$$;
revoke execute on function app.guard_thread_scope() from public, anon, authenticated;

drop trigger if exists threads_guard_scope on public.threads;
create trigger threads_guard_scope
  before update on public.threads
  for each row execute function app.guard_thread_scope();

-- -----------------------------------------------------------------------------
-- 2 · El embudo del hilo (D-3, D-4)
-- -----------------------------------------------------------------------------
-- Las dos listas de `app.circle_access()` como arrays sueltos, para envolverlas como `(select app.f())`
-- en las políticas (guardia 0062 del banco).
create or replace function app.circle_read_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.lectura from app.circle_access() a;
$$;

create or replace function app.circle_write_ids()
returns uuid[]
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select a.escritura from app.circle_access() a;
$$;

-- ¿Pueden escribir las dos empresas en ese ámbito? Mi empresa tiene que ser una de las dos.
--   · mercado (null): las dos con permiso de mercado (decisión 3);
--   · círculo: mi empresa lo escribe (ACTIVA, al día, círculo ACTIVO) y la otra está ACTIVA y al día en él.
create or replace function app.thread_scope_writable(p_circle uuid, p_low uuid, p_high uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with yo as (select app.current_org_id() as org),
  otra as (
    select case when (select org from yo) = p_low then p_high else p_low end as org
  )
  select (select org from yo) in (p_low, p_high)
     and app.is_active_member()
     and case
           when p_circle is null then
             exists (select 1 from public.organizations a, public.organizations b
                      where a.id = (select org from yo) and b.id = (select org from otra)
                        and a.market_access and b.market_access)
           else
             p_circle = any (app.circle_write_ids())
             and exists (select 1 from public.circle_members m
                          where m.circle_id = p_circle
                            and m.org_id = (select org from otra)
                            and m.status = 'ACTIVA'
                            and m.suspended_since is null)
         end;
$$;

-- Lectura (D-4.1): el par y, si el hilo es de círculo, derecho de lectura sobre él. El `case` evita
-- calcular los círculos para un hilo de mercado.
create or replace function app.can_access_thread(t_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.threads t
     where t.id = t_id
       and app.current_org_id() in (t.org_low_id, t.org_high_id)
       and case when t.circle_id is null then true
                else t.circle_id = any (app.circle_read_ids()) end
  );
$$;

-- Escritura (D-4.3, decisión 2): lo que se lee y, además, el ámbito se puede escribir.
create or replace function app.can_write_thread(t_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.threads t
     where t.id = t_id
       and app.can_access_thread(t.id)
       and app.thread_scope_writable(t.circle_id, t.org_low_id, t.org_high_id)
  );
$$;

-- Una clave envuelta se lee si se lee el hilo de su elemento (D-4.4).
create or replace function app.can_access_item(p_item uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce((select app.can_access_thread(ti.thread_id)
                     from public.thread_items ti where ti.id = p_item), false);
$$;

revoke execute on function app.circle_read_ids()                        from public, anon;
revoke execute on function app.circle_write_ids()                       from public, anon;
revoke execute on function app.thread_scope_writable(uuid, uuid, uuid)  from public, anon;
revoke execute on function app.can_access_thread(uuid)                  from public, anon;
revoke execute on function app.can_write_thread(uuid)                   from public, anon;
revoke execute on function app.can_access_item(uuid)                    from public, anon;
grant  execute on function app.circle_read_ids()                        to authenticated;
grant  execute on function app.circle_write_ids()                       to authenticated;
grant  execute on function app.thread_scope_writable(uuid, uuid, uuid)  to authenticated;
grant  execute on function app.can_access_thread(uuid)                  to authenticated;
grant  execute on function app.can_write_thread(uuid)                   to authenticated;
grant  execute on function app.can_access_item(uuid)                    to authenticated;

-- -----------------------------------------------------------------------------
-- 3 · Políticas: los cuatro sitios de D-4 (con la decisión 2). `alter policy` conserva rol y comando.
-- -----------------------------------------------------------------------------
alter policy threads_insert_participant on public.threads
  with check (
    (select app.is_active_member())
    and created_by_org_id = (select app.current_org_id())
    and ((select app.current_org_id()) = org_low_id or (select app.current_org_id()) = org_high_id)
    and app.thread_scope_writable(circle_id, org_low_id, org_high_id)
  );

alter policy threads_select_participant on public.threads
  using (
    (select app.is_active_member())
    and ((select app.current_org_id()) = org_low_id or (select app.current_org_id()) = org_high_id)
    and (circle_id is null or circle_id = any ((select app.circle_read_ids())::uuid[]))
    and (
      (select app.caller_bypasses_visibility_scope())
      or exists (
        select 1
          from public.thread_item_keys tik
          join public.thread_items ti on ti.id = tik.item_id
         where ti.thread_id = threads.id
           and tik.recipient_member_id = (select auth.uid())
      )
    )
  );

alter policy threads_update_participant on public.threads
  using (
    ((select app.current_org_id()) = org_low_id or (select app.current_org_id()) = org_high_id)
    and (select app.is_active_member())
    and (circle_id is null or circle_id = any ((select app.circle_read_ids())::uuid[]))
  )
  with check (
    ((select app.current_org_id()) = org_low_id or (select app.current_org_id()) = org_high_id)
    and app.thread_scope_writable(circle_id, org_low_id, org_high_id)
  );

alter policy thread_items_insert_own on public.thread_items
  with check (
    (select app.is_active_member())
    and sender_member_id = (select auth.uid())
    and sender_org_id = (select app.current_org_id())
    and app.can_write_thread(thread_id)
  );

-- `using` sigue siendo la lectura (la fila se ve); `with check` exige poder escribir (decisión 2).
alter policy thread_items_update_participant on public.thread_items
  using (app.can_access_thread(thread_id) and (select app.is_active_member()))
  with check (app.can_write_thread(thread_id));

alter policy item_keys_select_own on public.thread_item_keys
  using (
    recipient_member_id = (select auth.uid())
    and (select app.is_active_member())
    and app.can_access_item(item_id)
  );

-- -----------------------------------------------------------------------------
-- 4 · Nacer un hilo: `resolve_thread` con ámbito; límite de 25 solo en mercado (D-6, Q-4)
-- -----------------------------------------------------------------------------
drop function if exists app.resolve_thread(uuid, uuid);

create or replace function app.resolve_thread(p_low uuid, p_high uuid, p_circle_id uuid default null)
returns uuid
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $FN$
declare
  t_id uuid;
begin
  -- El cinturón de 0023: lo que diría `threads_insert_participant`, dicho aquí.
  if not app.is_active_member() then
    raise exception 'Solo un miembro activo puede abrir un hilo.';
  end if;
  if app.current_org_id() not in (p_low, p_high) then
    raise exception 'No puedes abrir un hilo entre organizaciones ajenas.';
  end if;
  if not app.thread_scope_writable(p_circle_id, p_low, p_high) then
    if p_circle_id is null then
      raise exception 'Un hilo de mercado exige que las dos empresas tengan permiso de mercado (ADR-004 D-6).';
    end if;
    raise exception 'En un círculo solo se escribe si las dos empresas están activas y al día y el círculo está activo (ADR-004 D-3).';
  end if;

  select id into t_id from public.threads
   where org_low_id = p_low and org_high_id = p_high and circle_id is not distinct from p_circle_id;

  if t_id is null then
    -- El `insert` sigue disparando `app.check_thread_rate_limit`.
    insert into public.threads (org_low_id, org_high_id, created_by_org_id, circle_id)
    values (p_low, p_high, app.current_org_id(), p_circle_id)
    on conflict do nothing
    returning id into t_id;

    if t_id is null then
      select id into t_id from public.threads
       where org_low_id = p_low and org_high_id = p_high and circle_id is not distinct from p_circle_id;
    end if;
  end if;

  return t_id;
end;
$FN$;

revoke execute on function app.resolve_thread(uuid, uuid, uuid) from public, anon;
grant  execute on function app.resolve_thread(uuid, uuid, uuid) to authenticated;

-- Mismo texto que la 0085b; solo cuenta y solo para los hilos de mercado.
create or replace function app.check_thread_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  n integer;
begin
  if new.circle_id is not null then
    return new;
  end if;

  select count(*) into n
  from public.threads
  where created_by_org_id = new.created_by_org_id
    and circle_id is null
    and created_at >= date_trunc('day', now())
    and created_at <  date_trunc('day', now()) + interval '1 day';

  if n >= 25 then
    raise exception
      'Límite diario alcanzado: 25 hilos nuevos por día natural (thread-rate-limiting). Los hilos ya existentes no se ven afectados.';
  end if;
  return new;
end;
$$;

-- -----------------------------------------------------------------------------
-- 5 · ¿Se ve esta línea en este ámbito? (D-7, circle-thread-scope#3, decisión 4)
-- -----------------------------------------------------------------------------
-- Mercado: publicada, no «solo socios», de una empresa con mercado que no se oculta al mercado.
-- Círculo: publicada, de una empresa ACTIVA y al día en ese círculo ACTIVO que le deja ver todo su
-- inventario (`inventory_scope = TODO`). La rama TARIFA llega con la 0088. No mira quién pregunta: eso lo
-- hace quien la llama (RLS en la entrada de mercado, la escritura del hilo en la de círculo).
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
                          and w.inventory_scope = 'TODO')
           end
  );
$$;

revoke execute on function app.line_visible_in_scope(uuid, uuid) from public, anon;
grant  execute on function app.line_visible_in_scope(uuid, uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 6 · Las entradas de mercado, con su firma de siempre (decisión 1)
-- -----------------------------------------------------------------------------
-- `create_inquiry`: igual que la 0060, con el rechazo de la decisión 4 y el ámbito de mercado explícito.
create or replace function public.create_inquiry(
  p_line_id    uuid,
  p_ciphertext text,
  p_iv         text,
  p_keys       jsonb,
  p_quantity   integer default null
)
returns table (thread_id uuid, item_id uuid)
language plpgsql
volatile
security invoker
set search_path = public, pg_temp
as $$
declare
  linea  record;
  t_low  uuid;
  t_high uuid;
  t_id   uuid;
  nuevo  uuid;
begin
  select id, org_id, part_number, brand into linea
    from public.inventory_lines
   where id = p_line_id and status = 'PUBLISHED';

  -- 0086 · decisión 4: la que solo se ve por un círculo no se consulta por el mercado, con el mismo
  -- error que la que no existe.
  if not found or not app.line_visible_in_scope(p_line_id, null) then
    raise exception 'Esta línea de inventario ya no está publicada o no existe.';
  end if;

  if linea.org_id = app.current_org_id() then
    raise exception 'No puedes consultar tu propio inventario.';
  end if;

  if app.org_has_pending_inquiry(linea.id, app.current_org_id()) then   -- F-249
    raise exception 'Ya tienes una consulta pendiente para esta referencia con este distribuidor.';
  end if;

  if coalesce(jsonb_array_length(p_keys), 0) = 0 then
    raise exception
      'Un elemento sin ninguna CEK envuelta seria ilegible para siempre, incluido para quien lo escribe.';
  end if;

  if p_quantity is not null and p_quantity < 0 then
    raise exception 'La cantidad de la consulta no puede ser negativa.';
  end if;

  perform app.guard_cek_recipients(app.current_org_id(), linea.org_id, p_keys, null);

  t_low  := least(app.current_org_id(), linea.org_id);
  t_high := greatest(app.current_org_id(), linea.org_id);

  t_id := app.resolve_thread(t_low, t_high, null);

  nuevo := gen_random_uuid();

  insert into public.thread_items
    (id, thread_id, sender_org_id, sender_member_id, item_type,
     part_number, brand, inventory_line_id, estado_consulta, quantity,
     content_ciphertext, content_iv)
  values
    (nuevo, t_id, app.current_org_id(), auth.uid(), 'CONSULTA',
     linea.part_number, linea.brand, linea.id, 'Pendiente', p_quantity,
     decode(p_ciphertext, 'hex'), decode(p_iv, 'hex'));

  insert into public.thread_item_keys
    (item_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select nuevo,
         (k->>'member_id')::uuid,
         decode(k->>'wrapped_cek', 'hex'),
         decode(k->>'wrap_iv', 'hex'),
         decode(k->>'ephemeral_pubkey', 'hex')
    from jsonb_array_elements(p_keys) k;

  return query select t_id, nuevo;
end;
$$;

revoke execute on function public.create_inquiry(uuid, text, text, jsonb, integer) from public, anon;
grant  execute on function public.create_inquiry(uuid, text, text, jsonb, integer) to authenticated, service_role;

-- `open_thread`: igual que la 0083; `resolve_thread` con ámbito de mercado.
create or replace function public.open_thread(
  p_org_id      uuid,
  p_ciphertext  text,
  p_iv          text,
  p_keys        jsonb,
  p_part_number text default null,
  p_brand       text default null
)
  returns uuid
  language plpgsql
  set search_path to 'public', 'pg_temp'
as $function$
declare
  t_low  uuid;
  t_high uuid;
  t_id   uuid;
  nuevo  uuid;
begin
  if p_org_id is null then
    raise exception 'Falta la organización con la que contactar.';
  end if;

  if p_org_id = app.current_org_id() then
    raise exception 'No puedes abrir un hilo con tu propia organización.';
  end if;

  if not exists (
    select 1 from public.organizations o
     where o.id = p_org_id and o.status = 'APPROVED'
  ) then
    raise exception 'Esa organización no existe o no está disponible.';
  end if;

  if coalesce(jsonb_array_length(p_keys), 0) = 0 then
    raise exception
      'Un elemento sin ninguna CEK envuelta seria ilegible para siempre, incluido para quien lo escribe.';
  end if;

  perform app.guard_cek_recipients(app.current_org_id(), p_org_id, p_keys, null);

  t_low  := least(app.current_org_id(), p_org_id);
  t_high := greatest(app.current_org_id(), p_org_id);

  t_id := app.resolve_thread(t_low, t_high, null);

  nuevo := gen_random_uuid();      -- F-148, 0023 §4bis

  insert into public.thread_items
    (id, thread_id, sender_org_id, sender_member_id, item_type,
     content_ciphertext, content_iv, part_number, brand)
  values
    (nuevo, t_id, app.current_org_id(), auth.uid(), 'MENSAJE',
     decode(p_ciphertext, 'hex'), decode(p_iv, 'hex'), p_part_number, p_brand);

  insert into public.thread_item_keys
    (item_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select nuevo,
         (k->>'member_id')::uuid,
         decode(k->>'wrapped_cek', 'hex'),
         decode(k->>'wrap_iv', 'hex'),
         decode(k->>'ephemeral_pubkey', 'hex')
    from jsonb_array_elements(p_keys) k;

  return t_id;
end;
$function$;

revoke execute on function public.open_thread(uuid, text, text, jsonb, text, text) from public, anon;
grant  execute on function public.open_thread(uuid, text, text, jsonb, text, text) to authenticated;

-- -----------------------------------------------------------------------------
-- 7 · Las entradas de círculo (decisiones 1 y 5)
-- -----------------------------------------------------------------------------
-- Primer mensaje (o uno más) a una socia en un círculo. `invoker`: busca-o-crea el hilo con
-- `resolve_thread` y escribe con `create_thread_item`, bajo la política de inserción de siempre. El
-- cuerpo no nombra tablas: no lee nada bajo RLS (F-155).
create or replace function public.open_circle_thread(
  p_circle_id   uuid,
  p_org_id      uuid,
  p_ciphertext  text,
  p_iv          text,
  p_keys        jsonb,
  p_part_number text default null,
  p_brand       text default null
)
  returns uuid
  language plpgsql
  set search_path to 'public', 'pg_temp'
as $function$
declare
  t_id uuid;
begin
  if p_circle_id is null then
    raise exception 'Falta el círculo: para escribir en el mercado se usa open_thread.';
  end if;
  if p_org_id is null or p_org_id = app.current_org_id() then
    raise exception 'Falta la otra empresa del círculo, o es la tuya.';
  end if;

  t_id := app.resolve_thread(least(app.current_org_id(), p_org_id),
                             greatest(app.current_org_id(), p_org_id),
                             p_circle_id);

  perform public.create_thread_item(t_id, 'MENSAJE', p_ciphertext, p_iv, p_keys, p_part_number, p_brand);

  return t_id;
end;
$function$;

revoke execute on function public.open_circle_thread(uuid, uuid, text, text, jsonb, text, text) from public, anon;
grant  execute on function public.open_circle_thread(uuid, uuid, text, text, jsonb, text, text) to authenticated;

-- Consulta en un círculo. `definer` porque la línea tiene que verse en ESE círculo, y la lectura de
-- quien llama no sirve para decirlo: la puede ver por el mercado o por otro círculo (decisión 5).
create or replace function public.create_circle_inquiry(
  p_circle_id  uuid,
  p_line_id    uuid,
  p_ciphertext text,
  p_iv         text,
  p_keys       jsonb,
  p_quantity   integer default null
)
returns table (thread_id uuid, item_id uuid)
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  linea  record;
  t_low  uuid;
  t_high uuid;
  t_id   uuid;
  nuevo  uuid;
begin
  if not app.is_active_member() then
    raise exception 'Solo un miembro activo puede consultar.';
  end if;
  if p_circle_id is null then
    raise exception 'Falta el círculo: para consultar en el mercado se usa create_inquiry.';
  end if;

  select l.id, l.org_id, l.part_number, l.brand into linea
    from public.inventory_lines l
   where l.id = p_line_id;

  -- El mismo error para la que no existe, la que no se ve en ese círculo y la de un círculo ajeno.
  if not found
     or linea.org_id = app.current_org_id()
     or not app.line_visible_in_scope(p_line_id, p_circle_id)
     or not app.thread_scope_writable(p_circle_id, least(app.current_org_id(), linea.org_id),
                                      greatest(app.current_org_id(), linea.org_id)) then
    raise exception 'Esta línea de inventario ya no está publicada o no existe en ese círculo.';
  end if;

  if app.org_has_pending_inquiry(linea.id, app.current_org_id()) then   -- F-249
    raise exception 'Ya tienes una consulta pendiente para esta referencia con este distribuidor.';
  end if;

  if coalesce(jsonb_array_length(p_keys), 0) = 0 then
    raise exception
      'Un elemento sin ninguna CEK envuelta seria ilegible para siempre, incluido para quien lo escribe.';
  end if;

  if p_quantity is not null and p_quantity < 0 then
    raise exception 'La cantidad de la consulta no puede ser negativa.';
  end if;

  perform app.guard_cek_recipients(app.current_org_id(), linea.org_id, p_keys, null);

  t_low  := least(app.current_org_id(), linea.org_id);
  t_high := greatest(app.current_org_id(), linea.org_id);

  t_id := app.resolve_thread(t_low, t_high, p_circle_id);

  nuevo := gen_random_uuid();

  -- `definer` salta la política: lo que `thread_items_insert_own` exigiría lo fija esta función
  -- (remitente, empresa) o lo ha comprobado `resolve_thread` (miembro activo, escritura del ámbito).
  insert into public.thread_items
    (id, thread_id, sender_org_id, sender_member_id, item_type,
     part_number, brand, inventory_line_id, estado_consulta, quantity,
     content_ciphertext, content_iv)
  values
    (nuevo, t_id, app.current_org_id(), auth.uid(), 'CONSULTA',
     linea.part_number, linea.brand, linea.id, 'Pendiente', p_quantity,
     decode(p_ciphertext, 'hex'), decode(p_iv, 'hex'));

  insert into public.thread_item_keys
    (item_id, recipient_member_id, wrapped_cek, wrap_iv, ephemeral_pubkey)
  select nuevo,
         (k->>'member_id')::uuid,
         decode(k->>'wrapped_cek', 'hex'),
         decode(k->>'wrap_iv', 'hex'),
         decode(k->>'ephemeral_pubkey', 'hex')
    from jsonb_array_elements(p_keys) k;

  return query select t_id, nuevo;
end;
$$;

revoke execute on function public.create_circle_inquiry(uuid, uuid, text, text, jsonb, integer) from public, anon;
grant  execute on function public.create_circle_inquiry(uuid, uuid, text, text, jsonb, integer) to authenticated;

-- -----------------------------------------------------------------------------
-- 8 · La etiqueta mira el ámbito del hilo (D-7, I-C4; cierra la decisión 6 de la 0085)
-- -----------------------------------------------------------------------------
create or replace function app.validate_message_tag()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  hilo record;
  otra uuid;
begin
  if new.item_type <> 'MENSAJE' or new.part_number is null then
    return new;
  end if;

  if exists (
    select 1 from public.thread_items c
     where c.thread_id = new.thread_id
       and c.id is distinct from new.id
       and c.part_number = new.part_number
       and c.brand = new.brand
  ) then
    return new;
  end if;

  select t.org_low_id, t.org_high_id, t.circle_id into hilo
    from public.threads t
   where t.id = new.thread_id;

  -- Quien no es del hilo no aprende nada: mismo error (la política lo rechazaría después).
  if found and new.sender_org_id in (hilo.org_low_id, hilo.org_high_id) then
    otra := case when hilo.org_low_id = new.sender_org_id then hilo.org_high_id else hilo.org_low_id end;

    if exists (
      select 1
        from public.inventory_lines l
       where l.org_id = otra
         and l.status = 'PUBLISHED'
         and l.part_number = new.part_number
         and l.brand = new.brand
         and app.line_visible_in_scope(l.id, hilo.circle_id)
         -- En un círculo, además, quien escribe tiene que ser de él (ACTIVA y al día).
         and (hilo.circle_id is null
              or exists (select 1 from public.circle_members s
                          where s.circle_id = hilo.circle_id
                            and s.org_id = new.sender_org_id
                            and s.status = 'ACTIVA'
                            and s.suspended_since is null))
    ) then
      return new;
    end if;
  end if;

  -- El mismo error para la que no existe y para la que no se ve en este ámbito (I-C4).
  raise exception
    'La etiqueta de un mensaje tiene que ser una referencia de este hilo o una línea publicada de la otra empresa: % · % no es ninguna de las dos (hilo %).',
    new.part_number, new.brand, new.thread_id;
end;
$$;

revoke execute on function app.validate_message_tag() from public, anon, authenticated;

-- -----------------------------------------------------------------------------
-- 9 · Directorio y claves públicas, con el ámbito (decisiones 3 y 4 de la 0085)
-- -----------------------------------------------------------------------------
-- Contrapartes de los hilos que puedo LEER (design §5): el ex-socio no conserva el nombre por un hilo
-- de círculo que ya no ve.
create or replace function app.directory_org_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select x from app.market_visible_org_ids() x
  union
  select x from app.partner_org_ids() x
  union
  select case when t.org_low_id = me.org then t.org_high_id else t.org_low_id end
    from public.threads t
    cross join (select app.current_org_id() as org) me
   where me.org in (t.org_low_id, t.org_high_id)
     and (t.circle_id is null or t.circle_id = any (app.circle_read_ids()))
     and app.is_active_member();
$$;

revoke execute on function app.directory_org_ids() from public, anon;
grant  execute on function app.directory_org_ids() to authenticated;

-- Igual que la 0085 salvo `contacto`: la otra empresa recibe solo si el hilo se puede escribir en su
-- ámbito. Para un hilo de mercado es la misma regla de antes (las dos con permiso).
create or replace function public.thread_public_keys(t_id uuid)
returns table (member_id uuid, org_id uuid, public_key bytea)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with hilo as (
    select t.org_low_id, t.org_high_id, t.circle_id
      from public.threads t
     where t.id = t_id
       and app.can_access_thread(t_id)
  ),
  yo as (select auth.uid() as id, app.current_org_id() as org),
  otra as (
    select case when (select org from yo) = h.org_low_id
                then h.org_high_id else h.org_low_id end as org
      from hilo h
  ),
  contacto as (
    select coalesce((select app.thread_scope_writable(h.circle_id, h.org_low_id, h.org_high_id)
                       from hilo h), false) as ok
  ),
  mios as (
    select ti.sender_member_id, ti.sender_org_id
      from public.thread_items ti
      join public.thread_item_keys k
        on k.item_id = ti.id and k.recipient_member_id = (select id from yo)
     where ti.thread_id = t_id
  ),
  participa_otra as (
    select distinct m.sender_member_id as id
      from mios m
     where m.sender_org_id = (select org from otra)
       and m.sender_member_id is not null
  ),
  destinatarios as (
    select mm.id
      from public.members mm, yo
     where mm.org_id = yo.org
       and (not app.org_scope_on(yo.org)
            or mm.id = yo.id
            or mm.visibility_scope = 'ORG_METADATA')
    union
    select mm.id
      from public.members mm, otra
     where mm.org_id = otra.org
       and (select ok from contacto)
       and (not app.org_scope_on(otra.org)
            or mm.visibility_scope = 'ORG_METADATA'
            or mm.id in (select id from participa_otra)
            or not exists (select 1 from participa_otra))
  )
  select m.id, m.org_id, m.public_key
    from public.members m
   where m.id in (select id from destinatarios)
     and m.state = 'ACTIVE'                                    -- 0055 · F-243
     and exists (select 1 from hilo)
   order by m.org_id, m.id;
$$;

revoke execute on function public.thread_public_keys(uuid) from public, anon;
grant  execute on function public.thread_public_keys(uuid) to authenticated;
