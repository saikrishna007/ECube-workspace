-- A fingerprint of the Workspace's database structure: tables and columns,
-- views, functions (with their code and who may call them), access policies,
-- triggers and indexes. Data is ignored. Read-only.
--
-- Run it in the SQL editor of ecube-test and of ecube-live (docs/DEPLOYMENT.md).
-- Both have the same migrations exactly when every line matches.

with parts as (
  select 'tables' as part, md5(coalesce(string_agg(format('%s.%s %s %s', c.table_name, c.column_name, c.data_type, c.is_nullable), ',' order by c.table_name, c.ordinal_position), '')) as fp,
         count(distinct c.table_name) as items
  from information_schema.columns c
  join pg_class r on r.relname = c.table_name and r.relnamespace = 'public'::regnamespace and r.relkind = 'r'
  where c.table_schema = 'public'
  union all
  select 'views', md5(coalesce(string_agg(format('%s %s', v.relname, md5(pg_get_viewdef(v.oid))), ',' order by v.relname), '')), count(*)
  from pg_class v where v.relnamespace = 'public'::regnamespace and v.relkind = 'v'
  union all
  select 'functions', md5(coalesce(string_agg(format('%s %s %s %s', p.oid::regprocedure, md5(p.prosrc), p.prosecdef, coalesce(array_to_string(p.proacl, ' '), '')), ',' order by p.oid::regprocedure::text), '')), count(*)
  from pg_proc p where p.pronamespace = 'public'::regnamespace
  union all
  select 'policies', md5(coalesce(string_agg(format('%s %s %s %s %s', tablename, policyname, cmd, coalesce(qual, ''), coalesce(with_check, '')), ',' order by tablename, policyname), '')), count(*)
  from pg_policies where schemaname = 'public'
  union all
  select 'triggers', md5(coalesce(string_agg(format('%s %s', t.tgrelid::regclass, t.tgname), ',' order by t.tgrelid::regclass::text, t.tgname), '')), count(*)
  from pg_trigger t join pg_class c on c.oid = t.tgrelid
  where not t.tgisinternal and (c.relnamespace = 'public'::regnamespace or t.tgrelid = 'auth.users'::regclass)
  union all
  select 'indexes', md5(coalesce(string_agg(pg_get_indexdef(i.indexrelid), ',' order by pg_get_indexdef(i.indexrelid)), '')), count(*)
  from pg_index i join pg_class c on c.oid = i.indrelid where c.relnamespace = 'public'::regnamespace
)
select part, items, fingerprint from (
  select part, items, left(fp, 12) as fingerprint, 0 as sort from parts
  union all
  select 'ALL', null, left(md5(string_agg(fp, '' order by part)), 12), 1 from parts
) x
order by sort, part;
