-- 001 Foundation: extensions, the role type and shared trigger helpers.
-- Conventions used by every later migration:
--   * every table has id, created_at, updated_at, created_by and deleted_at;
--   * row level security is enabled on every table, with policies written in
--     the same migration;
--   * no hard deletes: rows are archived by setting deleted_at, and no table
--     gets a DELETE policy;
--   * functions use an empty search_path and fully qualified names.

create extension if not exists pg_trgm with schema extensions;

-- The two roles from the project brief.
create type public.user_role as enum ('management', 'team');

-- Keeps updated_at current on every UPDATE.
create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- Fills created_by from the signed-in user and stops anyone changing it later.
create or replace function public.set_created_by()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.created_by := coalesce(auth.uid(), new.created_by);
  else
    new.created_by := old.created_by;
    new.created_at := old.created_at;
  end if;
  return new;
end;
$$;

-- Adds the two standard triggers to a table. Called by later migrations.
create or replace function public.add_standard_triggers(target regclass)
returns void
language plpgsql
set search_path = ''
as $$
begin
  execute format(
    'create trigger set_updated_at before update on %s for each row execute function public.set_updated_at()',
    target);
  execute format(
    'create trigger set_created_by before insert or update on %s for each row execute function public.set_created_by()',
    target);
end;
$$;

-- Only the migration owner needs add_standard_triggers.
revoke execute on function public.add_standard_triggers(regclass) from public, anon, authenticated;
