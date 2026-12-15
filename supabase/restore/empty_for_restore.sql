-- Empties a database so a weekly backup's data.sql can be loaded into it.
-- FOR ecube-test, OR A BRAND-NEW PROJECT replacing a lost ecube-live. It
-- deletes every row in the Workspace's tables and every signed-in user.
-- Never run it on a live project that is still in use.
--
-- It refuses to run unless you name the target on the command line:
--   psql "<connection string>" -v target=ecube-test ...     (the monthly test)
--   psql "<connection string>" -v target=new-project ...    (rebuilding a lost live project)
-- Steps and the full command: docs/BACKUP_RESTORE.md.
--
-- This is not a migration: it changes no tables, only removes rows.

\set ON_ERROR_STOP on
\if :{?target}
\else
  \set target ''
\endif
select :'target' in ('ecube-test', 'new-project') as target_ok \gset
\if :target_ok
\else
  \echo 'Refused: add -v target=ecube-test (or -v target=new-project), and check the connection string is not the live project.'
  \quit
\endif

do $$
declare
  tables text;
begin
  select string_agg(format('public.%I', c.relname), ', ' order by c.relname) into tables
  from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r';
  execute 'truncate ' || tables || ', auth.users cascade';
  raise notice 'Emptied % Workspace tables and the signed-in users.', (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r');
end;
$$;
