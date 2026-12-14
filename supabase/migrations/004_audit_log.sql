-- 004 Change history.
-- A generic trigger writes who changed what, when, and the old and new values.
-- Rows are written only by the trigger (security definer); no one can insert,
-- edit or delete history through the API. Management can read it.

create table public.audit_log (
  id bigint generated always as identity primary key,
  table_name text not null,
  record_id uuid not null,
  action text not null check (action in ('insert', 'update', 'archive', 'restore')),
  changed_by uuid references auth.users (id),
  changed_at timestamptz not null default now(),
  changed_fields text[] not null default '{}',
  old_values jsonb,
  new_values jsonb
);
create index audit_log_record on public.audit_log (table_name, record_id, changed_at desc);
create index audit_log_changed_by on public.audit_log (changed_by);

alter table public.audit_log enable row level security;

create policy "management reads history"
  on public.audit_log for select to authenticated
  using (public.is_management());

-- Attach with: create trigger audit after insert or update on <table>
--   for each row execute function public.audit_row();
-- For updates only the fields that changed are stored, with their old and new values.
-- Bookkeeping columns are left out so the history shows real changes only.
create or replace function public.audit_row()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_j jsonb;
  new_j jsonb;
  keys text[];
  act text;
  ignored constant text[] := array['updated_at', 'created_at', 'created_by'];
begin
  new_j := to_jsonb(new);

  if tg_op = 'INSERT' then
    insert into public.audit_log (table_name, record_id, action, changed_by, changed_fields, old_values, new_values)
    values (tg_table_name, new.id, 'insert', auth.uid(), '{}', null, new_j - ignored);
    return new;
  end if;

  old_j := to_jsonb(old);
  select coalesce(array_agg(k order by k), '{}')
    into keys
    from jsonb_object_keys(new_j) as k
   where not (k = any (ignored))
     and new_j -> k is distinct from old_j -> k;

  if cardinality(keys) = 0 then
    return new;  -- nothing meaningful changed
  end if;

  act := case
    when old.deleted_at is null and new.deleted_at is not null then 'archive'
    when old.deleted_at is not null and new.deleted_at is null then 'restore'
    else 'update'
  end;

  insert into public.audit_log (table_name, record_id, action, changed_by, changed_fields, old_values, new_values)
  values (
    tg_table_name, new.id, act, auth.uid(), keys,
    (select jsonb_object_agg(k, old_j -> k) from unnest(keys) as k),
    (select jsonb_object_agg(k, new_j -> k) from unnest(keys) as k)
  );
  return new;
end;
$$;

revoke execute on function public.audit_row() from public, anon, authenticated;

-- Admin changes are part of the history too.
create trigger audit after insert or update on public.allowed_users
  for each row execute function public.audit_row();
create trigger audit after insert or update on public.stages
  for each row execute function public.audit_row();

-- settings uses key as its primary key, so it gets its own small audit trigger.
create or replace function public.audit_setting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.value is not distinct from old.value and new.deleted_at is not distinct from old.deleted_at then
    return new;
  end if;
  insert into public.audit_log (table_name, record_id, action, changed_by, changed_fields, old_values, new_values)
  values (
    'settings',
    -- A stable id per key so a setting's history can be listed.
    md5('settings:' || new.key)::uuid,
    case when tg_op = 'INSERT' then 'insert' else 'update' end,
    auth.uid(),
    array['value'],
    case when tg_op = 'UPDATE' then jsonb_build_object('key', old.key, 'value', old.value) end,
    jsonb_build_object('key', new.key, 'value', new.value)
  );
  return new;
end;
$$;
revoke execute on function public.audit_setting() from public, anon, authenticated;

create trigger audit after insert or update on public.settings
  for each row execute function public.audit_setting();
