-- =============================================================================
-- 0097 · El foro solo existe en el MERCADO
-- =============================================================================
-- Decisión del PO del 9-dic-2026 (`DECISIONES-V1.md`): «No quiero foro para un circulo. los foros se apagan para
-- todos menos para MERCADO». Coincide con Q-1 de `add-trade-circles` (aceptada el 1-dic): una empresa sin permiso de
-- mercado no entra en el foro, porque el foro nombra a la empresa autora y escribir la haría visible a todo el
-- mercado. Hasta aquí ninguna política del foro miraba `organizations.market_access` (0084).
--
-- Cada política del foro cambia `app.is_active_member()` por `app.is_market_member()`: miembro ACTIVE de una
-- organización APPROVED **y con permiso de mercado**. Las vistas del foro son `security_invoker` y
-- `forum_create_thread` no es definer, así que todas pasan por estas políticas. Retirar el permiso (lo hace solo el
-- operador, `set_org_market_access`; el cliente no puede: `guard_organization_columns`) apaga el foro en el acto.
-- Lo ya publicado por una empresa a la que se le retira el permiso sigue visible para el mercado con su nombre.
--
-- Banco: `supabase/tests/24_foro_solo_mercado.sql`. Escrito por Claude Code (Opus 5.5), a mano (`CLAUDE.md` §3).
-- =============================================================================

create or replace function app.is_market_member()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.members m
      join public.organizations o on o.id = m.org_id
     where m.id = auth.uid() and m.state = 'ACTIVE' and o.status = 'APPROVED' and o.market_access
  );
$$;

revoke execute on function app.is_market_member() from public, anon;
grant execute on function app.is_market_member() to authenticated;

-- -----------------------------------------------------------------------------
-- Las políticas del foro, con el permiso de mercado
-- -----------------------------------------------------------------------------
drop policy if exists forum_categories_select_member on public.forum_categories;
create policy forum_categories_select_member on public.forum_categories
  for select to authenticated
  using ((select app.is_market_member()));

drop policy if exists forum_threads_select_member on public.forum_threads;
create policy forum_threads_select_member on public.forum_threads
  for select to authenticated
  using ((select app.is_market_member()));

drop policy if exists forum_threads_insert_member on public.forum_threads;
create policy forum_threads_insert_member on public.forum_threads
  for insert to authenticated
  with check ((select app.is_market_member())
              and author_member_id = (select auth.uid())
              and author_org_id = (select app.current_org_id()));

drop policy if exists forum_posts_select_member on public.forum_posts;
create policy forum_posts_select_member on public.forum_posts
  for select to authenticated
  using ((select app.is_market_member()));

drop policy if exists forum_posts_insert_member on public.forum_posts;
create policy forum_posts_insert_member on public.forum_posts
  for insert to authenticated
  with check ((select app.is_market_member())
              and author_member_id = (select auth.uid())
              and author_org_id = (select app.current_org_id()));

drop policy if exists forum_posts_update_own_org on public.forum_posts;
create policy forum_posts_update_own_org on public.forum_posts
  for update to authenticated
  using ((select app.is_market_member()) and author_org_id = (select app.current_org_id()))
  with check ((select app.is_market_member()) and author_org_id = (select app.current_org_id()));

drop policy if exists forum_posts_delete_own_org on public.forum_posts;
create policy forum_posts_delete_own_org on public.forum_posts
  for delete to authenticated
  using ((select app.is_market_member()) and author_org_id = (select app.current_org_id()));

drop policy if exists forum_reactions_select_member on public.forum_reactions;
create policy forum_reactions_select_member on public.forum_reactions
  for select to authenticated
  using ((select app.is_market_member()));

drop policy if exists forum_reactions_insert_own on public.forum_reactions;
create policy forum_reactions_insert_own on public.forum_reactions
  for insert to authenticated
  with check ((select app.is_market_member()) and member_id = (select auth.uid()));

drop policy if exists forum_reactions_delete_own on public.forum_reactions;
create policy forum_reactions_delete_own on public.forum_reactions
  for delete to authenticated
  using ((select app.is_market_member()) and member_id = (select auth.uid()));
