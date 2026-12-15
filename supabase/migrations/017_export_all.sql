-- 017 Export all: a complete copy of every table, for management only.
--
-- Admin → Backup → Export all saves every table to one Excel file. A normal
-- read could not do that: management cannot read other people's saved views,
-- and lists hide archived rows. These two functions read each table whole,
-- archived rows included, so the file is complete. They refuse anyone but
-- management, and the export is recorded in the history (log_export, 016).
--
-- backup_tables(): every table in the public schema, its row count and its columns in order.
-- backup_rows(table, from, size): one page of a table's rows, in primary key order.

create or replace function public.backup_tables()
returns table (table_name text, row_count bigint, columns text[])
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  t oid;
begin
  if not (select public.is_management()) then
    raise exception 'ECUBE_EXPORT_MANAGEMENT_ONLY' using errcode = 'insufficient_privilege';
  end if;
  for t in
    select c.oid from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
    order by c.relname
  loop
    select c.relname into table_name from pg_class c where c.oid = t;
    select array_agg(a.attname::text order by a.attnum) into columns
    from pg_attribute a where a.attrelid = t and a.attnum > 0 and not a.attisdropped;
    execute format('select count(*) from public.%I', table_name) into row_count;
    return next;
  end loop;
end;
$$;
revoke execute on function public.backup_tables() from public, anon;
grant execute on function public.backup_tables() to authenticated;

create or replace function public.backup_rows(table_name text, page_from integer, page_size integer)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  rel oid;
  key_order text;
  result jsonb;
begin
  if not (select public.is_management()) then
    raise exception 'ECUBE_EXPORT_MANAGEMENT_ONLY' using errcode = 'insufficient_privilege';
  end if;
  select c.oid into rel from pg_class c
  where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname = backup_rows.table_name;
  if rel is null then
    raise exception 'ECUBE_EXPORT_UNKNOWN_TABLE' using errcode = 'invalid_parameter_value';
  end if;
  if page_from is null or page_from < 0 or page_size is null or page_size < 1 or page_size > 1000 then
    raise exception 'ECUBE_EXPORT_BAD_PAGE' using errcode = 'invalid_parameter_value';
  end if;
  -- Primary key order, so pages never overlap or skip; every table has one.
  select string_agg(format('t.%I', a.attname), ', ' order by k.ord) into key_order
  from pg_index i
  cross join lateral unnest(i.indkey) with ordinality k(attnum, ord)
  join pg_attribute a on a.attrelid = i.indrelid and a.attnum = k.attnum
  where i.indrelid = rel and i.indisprimary;
  if key_order is null then
    raise exception 'ECUBE_EXPORT_NO_KEY' using errcode = 'invalid_parameter_value';
  end if;
  execute format(
    'select coalesce(jsonb_agg(to_jsonb(t) order by %s), ''[]''::jsonb)
       from (select * from public.%I t order by %s offset %s limit %s) t',
    key_order, backup_rows.table_name, key_order, page_from, page_size)
  into result;
  return result;
end;
$$;
revoke execute on function public.backup_rows(text, integer, integer) from public, anon;
grant execute on function public.backup_rows(text, integer, integer) to authenticated;
