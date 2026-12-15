-- 010 CSV import for companies, contacts and engagements.
--
-- How it works (docs/DATA_LOADING.md):
--   The import screen reads the CSV in the browser, checks its shape (required
--   fields, formats, repeats inside the file) and sends the cleaned rows to
--   import_rows(). That function runs as the signed-in person, so every table
--   rule still applies, and is management only.
--   dry_run = true  checks the rows against the database (companies, stages,
--                   owners, duplicates, close names) and changes nothing.
--   dry_run = false runs the same checks, refuses if any row has a blocking
--                   problem, and otherwise adds every row in one transaction,
--                   with an entry in import_batches (the import log).
--   undo_import() archives everything a load added. Nothing is hard-deleted.
--
-- Access:
--   import_batches / import_list: management only.
--   import_rows, undo_import:     management only, checked inside each.
--   import_id on companies, contacts and engagements is set only by
--   import_rows() and never changes afterwards.

-- ---------- Import log ----------

create table public.import_batches (
  id uuid primary key default gen_random_uuid(),
  kind text not null,
  file_name text not null,
  row_count integer not null,
  status text not null default 'loaded',
  undone_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint import_batches_kind check (kind in ('companies', 'contacts', 'cb_engagements', 'sem_engagements')),
  constraint import_batches_file_name check (char_length(file_name) between 1 and 255),
  constraint import_batches_row_count check (row_count > 0),
  constraint import_batches_status check (status in ('loaded', 'undone')),
  constraint import_batches_undone check ((status = 'undone') = (undone_at is not null))
);
create index import_batches_created_at on public.import_batches (created_at desc);
select public.add_standard_triggers('public.import_batches');
create trigger audit after insert or update on public.import_batches
  for each row execute function public.audit_row();

-- What was loaded stays as it was; only the status moves, from loaded to undone.
create or replace function public.import_batches_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.kind <> old.kind or new.file_name <> old.file_name or new.row_count <> old.row_count
     or (old.status = 'undone' and new.status <> 'undone') then
    raise exception 'ECUBE_IMPORT_FIXED' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger import_batches_guard before update on public.import_batches
  for each row execute function public.import_batches_guard();

alter table public.import_batches enable row level security;

create policy "management reads imports"
  on public.import_batches for select to authenticated
  using (public.is_management());

create policy "management adds imports"
  on public.import_batches for insert to authenticated
  with check (public.is_management() and status = 'loaded' and deleted_at is null);

create policy "management updates imports"
  on public.import_batches for update to authenticated
  using (public.is_management())
  with check (public.is_management());

-- ---------- Which import added a record ----------

alter table public.companies add column import_id uuid references public.import_batches (id);
alter table public.contacts add column import_id uuid references public.import_batches (id);
alter table public.engagements add column import_id uuid references public.import_batches (id);
create index companies_import_id on public.companies (import_id) where import_id is not null;
create index contacts_import_id on public.contacts (import_id) where import_id is not null;
create index engagements_import_id on public.engagements (import_id) where import_id is not null;

-- Only import_rows() may set import_id (it turns ecube.importing on for its
-- own transaction), and nobody may change it later.
create or replace function public.import_id_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.import_id is not null and coalesce(current_setting('ecube.importing', true), '') <> 'on' then
      raise exception 'ECUBE_IMPORT_ID_FIXED' using errcode = 'check_violation';
    end if;
  elsif new.import_id is distinct from old.import_id then
    raise exception 'ECUBE_IMPORT_ID_FIXED' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger import_id_guard before insert or update on public.companies
  for each row execute function public.import_id_guard();
create trigger import_id_guard before insert or update on public.contacts
  for each row execute function public.import_id_guard();
create trigger import_id_guard before insert or update on public.engagements
  for each row execute function public.import_id_guard();

-- ---------- Import log, readable ----------

-- Each load with who ran it and how many of its records are still live.
create view public.import_list
with (security_invoker = true)
as
select
  b.*,
  p.name as created_by_name,
  case b.kind
    when 'companies' then (select count(*) from public.companies c where c.import_id = b.id)
    when 'contacts' then (select count(*) from public.contacts c where c.import_id = b.id)
    else (select count(*) from public.engagements e where e.import_id = b.id)
  end::integer as added_count,
  case b.kind
    when 'companies' then (select count(*) from public.companies c where c.import_id = b.id and c.deleted_at is null)
    when 'contacts' then (select count(*) from public.contacts c where c.import_id = b.id and c.deleted_at is null)
    else (select count(*) from public.engagements e where e.import_id = b.id and e.deleted_at is null)
  end::integer as live_count
from public.import_batches b
left join public.profiles p on p.id = b.created_by
where b.deleted_at is null;

grant select on public.import_list to authenticated;

-- ---------- Helpers ----------

-- The person a CSV names by email: must have signed in at least once (so they
-- have a profile) and still have access.
create or replace function public.import_owner(owner_email text)
returns uuid
language sql
stable
security invoker
set search_path = ''
as $$
  select p.id
  from public.profiles p
  join public.allowed_users a on a.email = lower(p.email) and a.deleted_at is null
  where lower(p.email) = lower(btrim(owner_email)) and p.deleted_at is null
  limit 1
$$;

-- A date from a CSV row counts from the end of that day, India time, as for
-- activities dated in the past.
create or replace function public.import_touch_time(d date)
returns timestamptz
language sql
immutable
set search_path = ''
as $$
  select ((d + 1)::timestamp at time zone 'Asia/Kolkata') - interval '1 second'
$$;

-- One problem for the report.
create or replace function public.import_issue(rn integer, field text, code text, detail text default null)
returns jsonb
language sql
immutable
set search_path = ''
as $$
  select jsonb_build_object('row', rn, 'field', field, 'code', code, 'detail', detail)
$$;

-- ---------- Checks against the database ----------

-- Returns {"errors": [...], "warnings": [...]}. Errors block the load;
-- warnings (close company names) only ask the person to look.
create or replace function public.import_check(kind text, rows jsonb)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  errors jsonb := '[]'::jsonb;
  warnings jsonb := '[]'::jsonb;
  trk public.engagement_track;
begin
  if not public.is_management() then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;

  if kind = 'companies' then
    -- Already in the workspace, archived ones included.
    errors := errors || coalesce((
      select jsonb_agg(public.import_issue((e ->> 'row')::int, 'name',
               case when c.deleted_at is null then 'company_exists' else 'company_archived' end, c.name)
             order by (e ->> 'row')::int)
      from jsonb_array_elements(rows) e
      join public.companies c on c.name_key = public.company_name_key(e ->> 'name')
    ), '[]'::jsonb);
    -- Named owners must be able to sign in.
    errors := errors || coalesce((
      select jsonb_agg(public.import_issue((e ->> 'row')::int, 'owner_email', 'owner_unknown', e ->> 'owner_email')
             order by (e ->> 'row')::int)
      from jsonb_array_elements(rows) e
      where coalesce(e ->> 'owner_email', '') <> '' and public.import_owner(e ->> 'owner_email') is null
    ), '[]'::jsonb);
    -- Close, but not equal, to a company already there.
    warnings := warnings || coalesce((
      select jsonb_agg(public.import_issue((e ->> 'row')::int, 'name', 'company_similar', s.names)
             order by (e ->> 'row')::int)
      from jsonb_array_elements(rows) e
      cross join lateral (
        select string_agg(sc.name, ', ' order by sc.score desc) as names
        from public.similar_companies(e ->> 'name') sc
        where not sc.exact
      ) s
      where s.names is not null
        and not exists (select 1 from public.companies c where c.name_key = public.company_name_key(e ->> 'name'))
    ), '[]'::jsonb);

  elsif kind = 'contacts' then
    errors := errors || coalesce((
      select jsonb_agg(x.issue order by x.rn)
      from (
        select (e ->> 'row')::int as rn,
               case
                 when c.id is null then public.import_issue((e ->> 'row')::int, 'company_name', 'company_missing', e ->> 'company_name')
                 when c.deleted_at is not null then public.import_issue((e ->> 'row')::int, 'company_name', 'company_is_archived', c.name)
                 when exists (
                   select 1 from public.contacts ct
                   where ct.company_id = c.id and ct.deleted_at is null
                     and (lower(ct.name) = lower(e ->> 'name')
                          or (ct.email is not null and ct.email = e ->> 'email'))
                 ) then public.import_issue((e ->> 'row')::int, 'name', 'contact_exists', e ->> 'name')
               end as issue
        from jsonb_array_elements(rows) e
        left join public.companies c on c.name_key = public.company_name_key(e ->> 'company_name')
      ) x
      where x.issue is not null
    ), '[]'::jsonb);

  elsif kind in ('cb_engagements', 'sem_engagements') then
    trk := case kind when 'cb_engagements' then 'cb' else 'sem' end;
    errors := errors || coalesce((
      select jsonb_agg(x.issue order by x.rn, x.ord)
      from (
        select (e ->> 'row')::int as rn, 1 as ord,
               case
                 when c.id is null then public.import_issue((e ->> 'row')::int, 'company_name', 'company_missing', e ->> 'company_name')
                 when c.deleted_at is not null then public.import_issue((e ->> 'row')::int, 'company_name', 'company_is_archived', c.name)
                 when exists (
                   select 1 from public.engagements en
                   where en.company_id = c.id and en.track = trk and en.deleted_at is null
                     and lower(coalesce(en.name, '')) = lower(coalesce(e ->> 'name', ''))
                 ) then public.import_issue((e ->> 'row')::int, 'name', 'engagement_exists', coalesce(e ->> 'name', c.name))
               end as issue
        from jsonb_array_elements(rows) e
        left join public.companies c on c.name_key = public.company_name_key(e ->> 'company_name')
        union all
        select (e ->> 'row')::int, 2,
               public.import_issue((e ->> 'row')::int, 'stage', 'stage_unknown', e ->> 'stage')
        from jsonb_array_elements(rows) e
        where not exists (
          select 1 from public.stages s
          where s.track = trk and s.active and s.deleted_at is null and lower(s.name) = lower(btrim(e ->> 'stage'))
        )
        union all
        select (e ->> 'row')::int, 3,
               public.import_issue((e ->> 'row')::int, 'owner_email', 'owner_unknown', e ->> 'owner_email')
        from jsonb_array_elements(rows) e
        where public.import_owner(coalesce(e ->> 'owner_email', '')) is null
      ) x
      where x.issue is not null
    ), '[]'::jsonb);
  else
    raise exception 'ECUBE_IMPORT_KIND' using errcode = 'check_violation';
  end if;

  return jsonb_build_object('errors', errors, 'warnings', warnings);
end;
$$;
revoke execute on function public.import_check(text, jsonb) from public, anon;
grant execute on function public.import_check(text, jsonb) to authenticated;

-- ---------- Dry run and load ----------

create or replace function public.import_rows(kind text, file_name text, rows jsonb, dry_run boolean default true)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  report jsonb;
  batch uuid;
  added integer := 0;
  trk public.engagement_track;
begin
  if not public.is_management() then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  if rows is null or jsonb_typeof(rows) <> 'array' or jsonb_array_length(rows) = 0 then
    raise exception 'ECUBE_IMPORT_EMPTY' using errcode = 'check_violation';
  end if;
  if jsonb_array_length(rows) > 2000 then
    raise exception 'ECUBE_IMPORT_TOO_MANY' using errcode = 'check_violation';
  end if;

  report := public.import_check(kind, rows);
  if dry_run then
    return report || jsonb_build_object('dry_run', true, 'rows', jsonb_array_length(rows));
  end if;
  if jsonb_array_length(report -> 'errors') > 0 then
    raise exception 'ECUBE_IMPORT_HAS_ERRORS' using errcode = 'check_violation';
  end if;

  insert into public.import_batches (kind, file_name, row_count)
  values (kind, btrim(file_name), jsonb_array_length(rows))
  returning id into batch;

  perform set_config('ecube.importing', 'on', true);

  if kind = 'companies' then
    insert into public.companies (name, sector, notes, owner_id, import_id)
    select e ->> 'name', nullif(e ->> 'sector', ''), nullif(e ->> 'notes', ''),
           case when coalesce(e ->> 'owner_email', '') = '' then null else public.import_owner(e ->> 'owner_email') end,
           batch
    from jsonb_array_elements(rows) e
    order by (e ->> 'row')::int;
    get diagnostics added = row_count;

  elsif kind = 'contacts' then
    insert into public.contacts (company_id, name, role, email, phone, last_contacted_at, import_id)
    select c.id, e ->> 'name', nullif(e ->> 'role', ''), nullif(e ->> 'email', ''), nullif(e ->> 'phone', ''),
           -- A date only: stored as noon India time, as on the contact form.
           case when coalesce(e ->> 'last_contacted', '') = '' then null
                else ((e ->> 'last_contacted')::date + time '12:00') at time zone 'Asia/Kolkata' end,
           batch
    from jsonb_array_elements(rows) e
    join public.companies c on c.name_key = public.company_name_key(e ->> 'company_name') and c.deleted_at is null
    order by (e ->> 'row')::int;
    get diagnostics added = row_count;

  else
    trk := case kind when 'cb_engagements' then 'cb' else 'sem' end;
    insert into public.engagements (
      company_id, track, name, type, stage_id, owner_id, amount, currency, summary,
      next_action, next_action_date, delivery_date, payment_status,
      country, instrument, size, size_currency, exchange, import_id
    )
    select c.id, trk, nullif(e ->> 'name', ''), nullif(e ->> 'type', ''), s.id,
           public.import_owner(e ->> 'owner_email'),
           (nullif(e ->> 'amount', ''))::numeric, nullif(e ->> 'currency', ''), nullif(e ->> 'summary', ''),
           e ->> 'next_action', (nullif(e ->> 'next_action_date', ''))::date, (nullif(e ->> 'delivery_date', ''))::date,
           nullif(e ->> 'payment_status', ''),
           nullif(e ->> 'country', ''), nullif(e ->> 'instrument', ''), (nullif(e ->> 'size', ''))::numeric,
           nullif(e ->> 'size_currency', ''), nullif(e ->> 'exchange', ''),
           batch
    from jsonb_array_elements(rows) e
    join public.companies c on c.name_key = public.company_name_key(e ->> 'company_name') and c.deleted_at is null
    join public.stages s on s.track = trk and s.active and s.deleted_at is null and lower(s.name) = lower(btrim(e ->> 'stage'))
    order by (e ->> 'row')::int;
    get diagnostics added = row_count;

    -- Freshness follows the tracker's last activity date, when given.
    perform set_config('ecube.touching', 'on', true);
    update public.engagements en
       set last_touched_at = public.import_touch_time((e ->> 'last_activity_date')::date)
      from jsonb_array_elements(rows) e
      join public.companies c on c.name_key = public.company_name_key(e ->> 'company_name') and c.deleted_at is null
     where en.import_id = batch and en.company_id = c.id
       and lower(coalesce(en.name, '')) = lower(coalesce(e ->> 'name', ''))
       and coalesce(e ->> 'last_activity_date', '') <> '';
    perform set_config('ecube.touching', 'off', true);
  end if;

  perform set_config('ecube.importing', 'off', true);

  -- Every row must have gone in; anything less means a check was missed.
  if added <> jsonb_array_length(rows) then
    raise exception 'ECUBE_IMPORT_INCOMPLETE' using errcode = 'check_violation';
  end if;

  return report || jsonb_build_object('dry_run', false, 'rows', jsonb_array_length(rows), 'added', added, 'batch_id', batch);
end;
$$;
revoke execute on function public.import_rows(text, text, jsonb, boolean) from public, anon;
grant execute on function public.import_rows(text, text, jsonb, boolean) to authenticated;

-- ---------- Undo a load ----------

-- Archives every record a load added that is still live, and marks the load
-- undone. expected_total is the number the person confirmed on screen.
-- Records can be brought back one by one from Archived records.
create or replace function public.undo_import(batch uuid, expected_total integer)
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  b record;
  live integer;
begin
  if not public.is_management() then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  select * into b from public.import_batches where id = batch and deleted_at is null for update;
  if not found then
    raise exception 'ECUBE_IMPORT_NOT_FOUND' using errcode = 'check_violation';
  end if;
  if b.status = 'undone' then
    raise exception 'ECUBE_IMPORT_ALREADY_UNDONE' using errcode = 'check_violation';
  end if;

  select live_count into live from public.import_list where id = batch;
  if expected_total is distinct from live then
    raise exception 'ECUBE_IMPORT_COUNT_CHANGED' using errcode = 'check_violation';
  end if;

  -- Contacts and engagements under these companies must be undone first, so
  -- nothing is left live under an archived company.
  if b.kind = 'companies' and (
    exists (select 1 from public.contacts ct join public.companies c on c.id = ct.company_id
            where c.import_id = batch and c.deleted_at is null and ct.deleted_at is null)
    or exists (select 1 from public.engagements en join public.companies c on c.id = en.company_id
               where c.import_id = batch and c.deleted_at is null and en.deleted_at is null)
  ) then
    raise exception 'ECUBE_IMPORT_HAS_CHILDREN' using errcode = 'check_violation';
  end if;

  if b.kind = 'companies' then
    update public.companies set deleted_at = now() where import_id = batch and deleted_at is null;
  elsif b.kind = 'contacts' then
    update public.contacts set deleted_at = now() where import_id = batch and deleted_at is null;
  else
    update public.engagements set deleted_at = now() where import_id = batch and deleted_at is null;
  end if;

  update public.import_batches set status = 'undone', undone_at = now() where id = batch;
  return live;
end;
$$;
revoke execute on function public.undo_import(uuid, integer) from public, anon;
grant execute on function public.undo_import(uuid, integer) to authenticated;
