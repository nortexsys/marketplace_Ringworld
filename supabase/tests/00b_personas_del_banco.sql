-- Solo para el banco. En Supabase una persona llega por PostgREST, que abre la conexión como `authenticator`; aquí las
-- personas se simulan con `set role authenticated` sobre una conexión de `postgres`. Se sustituye la función que
-- responde «¿esta conexión es la de una persona?», y nada más: los disparadores de 0111 quedan como están.
-- `35_persona_para_aceptar.sql` repone la definición de verdad para probarla.
create or replace function app.person_session()
returns boolean
language sql
stable
as $$
  select session_user = 'authenticator'
      or (session_user = 'postgres' and current_setting('role', true) = 'authenticated');
$$;
