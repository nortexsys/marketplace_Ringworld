-- =============================================================================
-- 0129 · Generar claves nuevas pide la contraseña y deja un aviso (PO, 25-dic-2026)
-- =============================================================================
-- «He perdido mi frase» no tiene vuelta atrás: lo cifrado para la clave anterior deja de poder leerse. Desde aquí
-- pide haber escrito la contraseña en los últimos 10 minutos, igual que las integraciones (`app.password_recent`,
-- 0115), y queda anotado para que la persona lo vea al entrar.
--
-- No hay proveedor de correo (F-212): el aviso es una banda dentro de la web. «Entendido» la oculta en ese navegador
-- y en ninguno más, así que se ve en cada dispositivo desde el que entre la persona.
--
-- Escrita por Claude Code (Opus 5.6); no pasa por el arnés. Banco: `50_claves_nuevas_con_contrasena.sql`.
-- =============================================================================

create table public.member_key_resets (
  id        bigint generated always as identity primary key,
  member_id uuid not null references public.members (id) on delete cascade,
  reset_at  timestamptz not null default now()
);

create index member_key_resets_member_idx on public.member_key_resets (member_id, reset_at desc);

comment on table public.member_key_resets is
  'Cada vez que un miembro descarta el backup de su clave y empieza con claves nuevas (0129). La escribe solo discard_key_backup; la lee solo su miembro.';

alter table public.member_key_resets enable row level security;

create policy member_key_resets_select_own on public.member_key_resets
  for select to authenticated
  using (member_id = (select auth.uid()));

revoke all on public.member_key_resets from anon, authenticated;
grant select on public.member_key_resets to authenticated;

-- La de 0053, con la contraseña reciente delante y la anotación detrás.
create or replace function public.discard_key_backup()
returns void
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
declare
  m public.members%rowtype;
begin
  select * into m from public.members where id = auth.uid() for update;
  if not found then
    raise exception 'No eres miembro de ninguna organización.';
  end if;
  if m.state not in ('KEY_ACTIVE', 'ACTIVE') then
    raise exception 'Solo un miembro activo puede generar claves nuevas.';
  end if;
  if not app.password_recent() then
    raise exception 'Escribe tu contraseña para generar claves nuevas.'
      using errcode = '42501', hint = 'password_required';
  end if;

  update public.members
     set state              = 'REGISTERED',
         public_key         = null,
         encrypted_key_blob = null,
         key_iv             = null,
         argon2_salt        = null,
         kdf_params         = null,
         key_verifier       = null
   where id = m.id;
  delete from public.key_recovery_attempts where member_id = m.id;
  insert into public.member_key_resets (member_id) values (m.id);
end;
$$;
