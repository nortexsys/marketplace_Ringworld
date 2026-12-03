-- =============================================================================
-- 0085 · Guardias de visibilidad de los círculos: inventario, Directorio, claves, favoritos
-- =============================================================================
-- `add-trade-circles` tarea 1.3. Diseño: `openspec/changes/add-trade-circles/design.md` §4 y §5; specs
-- `trade-circles` (partner-visibility, partners-only-lines, circle-inventory-scope, market-access#3) y
-- `organization-directory` (directory-table#4). Banco: `supabase/tests/15_circulos.sql` §11-§20.
--
-- La 0084 dejó el embudo (`app.partner_circle_scopes()`, `app.partner_org_ids()`,
-- `app.market_visible_org_ids()`) y las columnas `inventory_scope` y `market_inventory_hidden` sin que
-- nadie las leyera. Esta migración las pone a trabajar:
--
--   · inventario: una línea ajena se ve si su dueña es mi socia en un círculo con `inventory_scope = TODO`,
--     o si no es «solo socios» y su dueña está en mi mercado visible, no se oculta al mercado y no me
--     excluye por INV-07 (que solo vale en el mercado, Q-2);
--   · Directorio (`organizations_select_approved`): mi empresa, mi mercado visible, mis socias y las
--     contrapartes de mis hilos;
--   · claves públicas: solo de mi mercado visible o de mis socias (T-36, A-5);
--   · favoritos: solo se marca una empresa de mi mercado visible o una socia;
--   · etiqueta de mensaje: una línea «solo socios» u oculta al mercado no se confirma a quien no la ve (T-38).
--
-- Para las empresas heredadas no cambia nada (ADR-004 I-C6): todas son DISTRIBUIDOR con mercado, ninguna
-- se oculta y ninguna línea nace «solo socios», así que cada conjunto nuevo da lo mismo que el de antes.
--
-- Decisiones de esta migración que el diseño no fijaba a este nivel (se citan en el banco):
--   1. La rama TARIFA de `inventory_scope` falla cerrada hasta la 0088: un círculo en TARIFA no ve
--      ninguna línea, porque todavía no hay `circle_prices`. La 0088 añade la rama por línea.
--   2. Los watchers no se disparan desde la base (0035, cabecera: «Nada dispara un watcher»). No hay nada
--      que guardar todavía: cuando exista el disparador, tiene que filtrar por la visibilidad de la
--      empresa dueña del watcher, con las funciones de aquí.
--   3. El Directorio es el de la spec, estricto: no incluye a las empresas de mis círculos que no son
--      socias (propuestas, suspendidas, salidas). La pantalla Socios (tarea 4.1) tendrá que leer sus
--      nombres por una RPC propia, no por `organizations`.
--   4. Hilo de mercado = las dos empresas con permiso de mercado (ADR-004 D-6). Hasta la 0086 no hay
--      `threads.circle_id`: `thread_public_keys` da las claves de la otra empresa si el hilo se podría
--      escribir como de mercado o si es mi socia.
--   5. Favoritos: se guarda solo el INSERT. Leer y borrar los propios sigue igual (no revelan nada que la
--      persona no supiera).
--   6. Etiqueta: la línea «solo socios» se confirma a una socia con ámbito TODO en cualquier hilo; la
--      0086 la limita a los hilos del círculo (message-reference-tag#6 entero).
--   7. Abrir un hilo de mercado sin permiso (market-access#2) es de la 0086, con las seis entradas de
--      ADR-004 D-6.
--
-- Todas las funciones `security definer` fijan `search_path` (T-21); ninguna para `anon`.
--
-- Escrito por Claude Code (Opus 5.5), a mano (`CLAUDE.md` §3).
-- =============================================================================

-- -----------------------------------------------------------------------------
-- 1 · «Solo socios» por línea (ADR-003 §13.3)
-- -----------------------------------------------------------------------------
alter table public.inventory_lines
  add column if not exists partners_only boolean not null default false;
comment on column public.inventory_lines.partners_only is
  'add-trade-circles (0085): «solo socios». La línea no se ve en el mercado; la ven las socias de la dueña según el ámbito de cada círculo.';

-- -----------------------------------------------------------------------------
-- 2 · Los dos caminos del inventario, una vez por consulta (patrón 0064, F-253)
-- -----------------------------------------------------------------------------
-- Dueñas cuyo inventario de mercado veo: mi mercado visible, sin ocultarse al mercado y sin excluirme
-- por INV-07. No incluye la propia empresa.
create or replace function app.market_inventory_owner_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with viewer as (
    select o.id, o.country, o.continent
      from public.organizations o
     where o.id = app.current_org_id()
  )
  select o.id
    from public.organizations o
    cross join viewer v
   where o.id <> v.id
     and o.id in (select app.market_visible_org_ids())
     and not o.market_inventory_hidden
     and (o.inventory_visibility_mode = 'VISIBLE_TODOS'
          or not exists (
            select 1
              from public.inventory_exclusions e
             where e.owner_org_id = o.id
               and (e.excluded_org_id = v.id
                 or e.excluded_country = v.country
                 or e.excluded_continent = v.continent)));
$$;

-- Socias que me dejan ver todo su inventario en al menos un círculo (ámbito TODO). La rama TARIFA, por
-- línea, llega con la 0088 (decisión 1).
create or replace function app.partner_inventory_owner_ids()
returns setof uuid
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select distinct p.org_id
    from app.partner_circle_scopes() p
   where p.inventory_scope = 'TODO';
$$;

-- La unión, con la propia empresa: es el prefiltro de la búsqueda (`app.search_where`, 0076) y lo que el
-- banco compara con `app.can_view_inventory_of` (01_schema_smoke, 0064). «Solo socios» se mira por línea
-- en la política.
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
  select x from app.partner_inventory_owner_ids() x;
$$;

-- La versión por fila: misma regla, escrita aparte para que la comparación del banco signifique algo.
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

revoke execute on function app.market_inventory_owner_ids()  from public, anon;
revoke execute on function app.partner_inventory_owner_ids() from public, anon;
revoke execute on function app.visible_inventory_owner_ids() from public, anon;
revoke execute on function app.can_view_inventory_of(uuid)   from public, anon;
grant  execute on function app.market_inventory_owner_ids()  to authenticated;
grant  execute on function app.partner_inventory_owner_ids() to authenticated;
grant  execute on function app.visible_inventory_owner_ids() to authenticated;
grant  execute on function app.can_view_inventory_of(uuid)   to authenticated;

-- La política: socia con ámbito TODO, o mercado si la línea no es «solo socios».
drop policy if exists inventory_select_cross_org on public.inventory_lines;
create policy inventory_select_cross_org on public.inventory_lines
  for select to authenticated
  using (
    status = 'PUBLISHED'
    and org_id <> (select app.current_org_id())
    and (select app.is_active_member())
    and (org_id in (select app.partner_inventory_owner_ids())
         or (not partners_only and org_id in (select app.market_inventory_owner_ids())))
  );

-- -----------------------------------------------------------------------------
-- 3 · Directorio: mi empresa, mi mercado, mis socias y las contrapartes de mis hilos (design §5)
-- -----------------------------------------------------------------------------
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
     and app.is_active_member();
$$;

revoke execute on function app.directory_org_ids() from public, anon;
grant  execute on function app.directory_org_ids() to authenticated;

drop policy if exists organizations_select_approved on public.organizations;
create policy organizations_select_approved on public.organizations
  for select to authenticated
  using (
    id = (select app.current_org_id())
    or (status = 'APPROVED' and id in (select app.directory_org_ids()))
  );

-- -----------------------------------------------------------------------------
-- 4 · Claves públicas solo de quien puedo contactar (partner-visibility#4, T-36, A-5)
-- -----------------------------------------------------------------------------
create or replace function public.org_public_keys(p_org_id uuid)
returns table (member_id uuid, public_key bytea)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select m.id, m.public_key
    from public.members m
    join public.organizations o on o.id = m.org_id
   where m.org_id = p_org_id
     and m.state = 'ACTIVE'                                    -- 0055 · F-243
     and (o.status = 'APPROVED' or o.id = app.current_org_id())
     and (p_org_id = app.current_org_id()                      -- 0085 · T-36
          or p_org_id in (select app.market_visible_org_ids())
          or p_org_id in (select app.partner_org_ids()))
     and (
       p_org_id is distinct from app.current_org_id()
       or not app.org_scope_on(p_org_id)
       or m.id = auth.uid()
       or m.visibility_scope = 'ORG_METADATA'
     );
$$;

create or replace function public.thread_public_keys(t_id uuid)
returns table (member_id uuid, org_id uuid, public_key bytea)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with hilo as (
    select t.org_low_id, t.org_high_id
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
  -- 0085 · T-36: la otra empresa recibe solo si el hilo se puede escribir como de mercado (las dos con
  -- permiso, ADR-004 D-6) o si es mi socia (decisión 4).
  contacto as (
    select (exists (select 1
                      from public.organizations a, public.organizations b
                     where a.id = (select org from yo)
                       and b.id = (select org from otra)
                       and a.market_access and b.market_access)
            or (select org from otra) in (select app.partner_org_ids())) as ok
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

-- `create or replace` conserva los privilegios; se repiten para que el fichero diga lo que hay (F-146).
revoke execute on function public.org_public_keys(uuid)    from public, anon;
revoke execute on function public.thread_public_keys(uuid) from public, anon;
grant  execute on function public.org_public_keys(uuid)    to authenticated;
grant  execute on function public.thread_public_keys(uuid) to authenticated;

-- -----------------------------------------------------------------------------
-- 5 · Favoritos solo de empresas de mi mercado o socias (design §5, market-access)
-- -----------------------------------------------------------------------------
alter policy favorites_insert_own on public.favorite_distributors
  with check (
    member_id = (select auth.uid())
    and (select app.is_active_member())
    and (distributor_org_id in (select app.market_visible_org_ids())
         or distributor_org_id in (select app.partner_org_ids()))
  );

-- -----------------------------------------------------------------------------
-- 6 · La etiqueta no confirma líneas que el remitente no ve (T-38; decisión 6)
-- -----------------------------------------------------------------------------
create or replace function app.validate_message_tag()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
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

  select case when t.org_low_id = new.sender_org_id then t.org_high_id else t.org_low_id end
    into otra
    from public.threads t
   where t.id = new.thread_id;

  if exists (
    select 1
      from public.inventory_lines l
      join public.organizations o on o.id = l.org_id
     where l.org_id = otra
       and l.status = 'PUBLISHED'
       and l.part_number = new.part_number
       and l.brand = new.brand
       and ((not l.partners_only and not o.market_inventory_hidden)        -- 0085
            or exists (select 1
                         from public.circle_members s
                         join public.circles c        on c.id = s.circle_id and c.status = 'ACTIVO'
                         join public.circle_members w on w.circle_id = s.circle_id
                                                     and w.org_id = otra
                                                     and w.status = 'ACTIVA'
                                                     and w.suspended_since is null
                                                     and w.inventory_scope = 'TODO'
                        where s.org_id = new.sender_org_id
                          and s.status = 'ACTIVA'
                          and s.suspended_since is null))
  ) then
    return new;
  end if;

  -- El mismo error para la que no existe y para la que no se ve (I-C4).
  raise exception
    'La etiqueta de un mensaje tiene que ser una referencia de este hilo o una línea publicada de la otra empresa: % · % no es ninguna de las dos (hilo %).',
    new.part_number, new.brand, new.thread_id;
end;
$$;

revoke execute on function app.validate_message_tag() from public, anon, authenticated;
