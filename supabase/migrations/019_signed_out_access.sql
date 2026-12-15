-- 019: Signed-out visitors get nothing but the health check.
--
-- Supabase gives the signed-out role (anon) read and write grants on every
-- table, view and function in the public schema, and the same for anything
-- made later. Row level security already returns nothing to a signed-out
-- visitor, but the grants are a second lock that should not be open: if a
-- future table or view ever shipped without its policy, a signed-out visitor
-- could read it. The app makes no database call before sign-in except the
-- health check (migration 018).
--
-- No table, view or function changes. Signed-in people keep every grant they
-- had.

-- First, give signed-in people their own grant on every function they can
-- run today, so taking the grant away from "public" below changes nothing
-- for them.
do $$
declare f regprocedure;
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and has_function_privilege('authenticated', p.oid, 'execute')
  loop
    execute format('grant execute on function %s to authenticated', f);
  end loop;
end $$;

revoke all on all tables in schema public from anon;
revoke all on all sequences in schema public from anon;
revoke execute on all functions in schema public from anon, public;

-- Things made later start closed to signed-out visitors too, and open to
-- signed-in people as before (each function checks its own rules inside).
-- This covers objects created by the role that runs migrations.
alter default privileges in schema public revoke all on tables from anon;
alter default privileges in schema public revoke all on sequences from anon;
alter default privileges in schema public revoke execute on functions from anon, public;
-- Postgres lets every function be run by everyone unless told otherwise, and a
-- per-schema rule cannot take that away: it needs this database-wide one.
alter default privileges revoke execute on functions from public;
alter default privileges in schema public grant execute on functions to authenticated;

-- The one thing a signed-out visitor may do: ask whether the database answers.
grant execute on function public.health_check() to anon;
