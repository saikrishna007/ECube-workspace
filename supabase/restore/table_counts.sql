-- Row count and a fingerprint of every Workspace table, plus signed-in users.
-- Read-only. Run on the database you restored into, and compare the counts
-- with scripts/backup-counts.sh on the backup's data.sql (docs/BACKUP_RESTORE.md).
-- Two databases with the same rows give the same fingerprint.
--   psql "<connection string>" -X -A -F ' ' -t -f supabase/restore/table_counts.sql

create temp table if not exists restore_counts (table_name text, row_count bigint, fingerprint text);
truncate restore_counts;
do $$
declare
  t record;
  keys text;
begin
  for t in select c.oid, c.relname from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' order by c.relname loop
    select string_agg(format('x.%I', a.attname), ', ' order by k.ord) into keys
    from pg_index i
    cross join lateral unnest(i.indkey) with ordinality k(attnum, ord)
    join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
    where i.indrelid = t.oid and i.indisprimary;
    execute format('insert into restore_counts select %L, count(*), md5(coalesce(string_agg(x::text, %L order by %s), %L)) from public.%I x',
                   t.relname, E'\n', coalesce(keys, 'x::text'), '', t.relname);
  end loop;
  insert into restore_counts select 'auth.users', count(*), md5(coalesce(string_agg(id::text || email, E'\n' order by id), '')) from auth.users;
end;
$$;
select table_name, row_count, fingerprint from restore_counts order by table_name;
