-- 009 Change history, admin area, reassign owner and feedback.
--
-- Access (project brief):
--   audit_log / audit_list: management only (unchanged).
--   admin functions:        management only, checked inside each function.
--   feedback:               every member sends feedback and can read their
--                           own; management reads all and marks it done.
-- Every admin action leaves a row in audit_log: user and setting changes,
-- restores (through each table's audit trigger) and reassignments (one row
-- per record moved, plus one summary row).
-- No DELETE policies: archive with deleted_at.

-- ---------- History, readable ----------

alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('insert', 'update', 'archive', 'restore', 'reassign'));

-- History rows with the name of whoever made the change.
create view public.audit_list
with (security_invoker = true)
as
select l.*, p.name as changed_by_name
from public.audit_log l
left join public.profiles p on p.id = l.changed_by;

grant select on public.audit_list to authenticated;

-- ---------- Users ----------

-- An email is fixed once added: to change it, archive the row and add the
-- new address, so the old account cannot keep access by accident.
-- At least one live management user must remain, so nobody locks ECube out.
create or replace function public.allowed_users_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.email <> old.email then
    raise exception 'ECUBE_EMAIL_FIXED' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger allowed_users_guard before update on public.allowed_users
  for each row execute function public.allowed_users_guard();

create or replace function public.keep_one_manager()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.allowed_users where role = 'management' and deleted_at is null) then
    raise exception 'ECUBE_LAST_MANAGER' using errcode = 'check_violation';
  end if;
  return null;
end;
$$;
revoke execute on function public.keep_one_manager() from public, anon, authenticated;
create constraint trigger keep_one_manager after update on public.allowed_users
  deferrable initially immediate
  for each row execute function public.keep_one_manager();

-- A name changed by management is shown everywhere (owners, people pickers).
create or replace function public.sync_profile_name()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.profiles set name = new.name where lower(email) = new.email and name <> new.name;
  return null;
end;
$$;
revoke execute on function public.sync_profile_name() from public, anon, authenticated;
create trigger sync_profile_name after update of name on public.allowed_users
  for each row when (new.name is distinct from old.name)
  execute function public.sync_profile_name();

alter table public.allowed_users
  add constraint allowed_users_name check (btrim(name) <> '' and char_length(name) <= 100);

-- ---------- Settings: values are checked ----------

create or replace function public.settings_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v jsonb := new.value;
  n numeric;
  other numeric;
  biggest numeric := 365;
begin
  if new.key in ('stale_days', 'ageing_days', 'due_soon_days', 'meeting_notes_days', 'contact_review_months') then
    if jsonb_typeof(v) <> 'number' then
      raise exception 'ECUBE_SETTING_VALUE' using errcode = 'check_violation';
    end if;
    n := (v #>> '{}')::numeric;
    if new.key = 'contact_review_months' then
      biggest := 60;
    end if;
    if n <> trunc(n) or n < 1 or n > biggest then
      raise exception 'ECUBE_SETTING_VALUE' using errcode = 'check_violation';
    end if;
    -- Ageing must come before Stale.
    if new.key = 'ageing_days' then
      select (value #>> '{}')::numeric into other from public.settings where key = 'stale_days';
      if other is not null and n >= other then
        raise exception 'ECUBE_SETTING_AGEING_STALE' using errcode = 'check_violation';
      end if;
    elsif new.key = 'stale_days' then
      select (value #>> '{}')::numeric into other from public.settings where key = 'ageing_days';
      if other is not null and n <= other then
        raise exception 'ECUBE_SETTING_AGEING_STALE' using errcode = 'check_violation';
      end if;
    end if;
  elsif new.key = 'usd_inr' then
    if jsonb_typeof(v) <> 'null' and (jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric <= 0 or (v #>> '{}')::numeric >= 1000) then
      raise exception 'ECUBE_SETTING_VALUE' using errcode = 'check_violation';
    end if;
  elsif new.key = 'ei_annual_commitment' then
    if jsonb_typeof(v) <> 'null' and (jsonb_typeof(v) <> 'number' or (v #>> '{}')::numeric < 0) then
      raise exception 'ECUBE_SETTING_VALUE' using errcode = 'check_violation';
    end if;
  elsif new.key = 'ai_enabled' then
    if jsonb_typeof(v) <> 'boolean' then
      raise exception 'ECUBE_SETTING_VALUE' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;
create trigger settings_guard before insert or update on public.settings
  for each row execute function public.settings_guard();

-- ---------- Archived records ----------

-- Everything archived that management can bring back, with who archived it
-- and when. Users are handled on their own screen; personal tasks stay with
-- their owner.
create view public.archived_records
with (security_invoker = true)
as
with items as (
  select 'companies'::text as table_name, c.id, c.name as label, c.sector as detail, c.deleted_at
  from public.companies c where c.deleted_at is not null
  union all
  select 'contacts', ct.id, ct.name, co.name, ct.deleted_at
  from public.contacts ct join public.companies co on co.id = ct.company_id
  where ct.deleted_at is not null
  union all
  select 'engagements', e.id, co.name || coalesce(' · ' || e.name, ''), upper(e.track::text), e.deleted_at
  from public.engagements e join public.companies co on co.id = e.company_id
  where e.deleted_at is not null
  union all
  select 'activities', a.id, a.title, a.type || ' · ' || to_char(a.date, 'DD Mon YYYY'), a.deleted_at
  from public.activities a
  where a.deleted_at is not null and a.type <> 'stage_change'
)
select
  i.*,
  who.changed_by as archived_by,
  p.name as archived_by_name
from items i
left join lateral (
  select l.changed_by from public.audit_log l
  where l.table_name = i.table_name and l.record_id = i.id and l.action = 'archive'
  order by l.changed_at desc limit 1
) who on true
left join public.profiles p on p.id = who.changed_by;

grant select on public.archived_records to authenticated;

-- ---------- Reassign owner ----------

-- How many records a person owns, archived ones included.
create or replace function public.reassign_counts(person uuid)
returns table (companies bigint, engagements bigint)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not public.is_management() then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  return query select
    (select count(*) from public.companies where owner_id = person),
    (select count(*) from public.engagements where owner_id = person);
end;
$$;
revoke execute on function public.reassign_counts(uuid) from public, anon;
grant execute on function public.reassign_counts(uuid) to authenticated;

-- Moves every company and engagement of one person to another, in one go.
-- expected_total is the number the person confirmed on screen; if the real
-- number has changed since, nothing is moved. Contacts follow their company.
-- Personal tasks are not moved. Each record's own history shows the owner
-- change, and one summary row records the whole action.
create or replace function public.reassign_owner(from_person uuid, to_person uuid, expected_total integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n_companies integer;
  n_engagements integer;
begin
  if not public.is_management() then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  if from_person is null or to_person is null or from_person = to_person then
    raise exception 'ECUBE_REASSIGN_PEOPLE' using errcode = 'check_violation';
  end if;
  if not exists (select 1 from public.profiles where id = from_person) then
    raise exception 'ECUBE_REASSIGN_PEOPLE' using errcode = 'check_violation';
  end if;
  -- The new owner must still be on the allowed list.
  if not exists (
    select 1 from public.profiles p
    join public.allowed_users a on a.email = lower(p.email) and a.deleted_at is null
    where p.id = to_person and p.deleted_at is null
  ) then
    raise exception 'ECUBE_REASSIGN_TARGET' using errcode = 'check_violation';
  end if;

  perform 1 from public.companies where owner_id = from_person for update;
  perform 1 from public.engagements where owner_id = from_person for update;
  select count(*) into n_companies from public.companies where owner_id = from_person;
  select count(*) into n_engagements from public.engagements where owner_id = from_person;

  if n_companies + n_engagements = 0 then
    raise exception 'ECUBE_REASSIGN_NOTHING' using errcode = 'check_violation';
  end if;
  if expected_total is distinct from n_companies + n_engagements then
    raise exception 'ECUBE_REASSIGN_COUNT_CHANGED' using errcode = 'check_violation';
  end if;

  update public.companies set owner_id = to_person where owner_id = from_person;
  update public.engagements set owner_id = to_person where owner_id = from_person;

  insert into public.audit_log (table_name, record_id, action, changed_by, changed_fields, old_values, new_values)
  values (
    'reassign', from_person, 'reassign', auth.uid(), array['owner_id'],
    jsonb_build_object('owner_id', from_person),
    jsonb_build_object('owner_id', to_person, 'companies', n_companies, 'engagements', n_engagements)
  );
  return n_companies + n_engagements;
end;
$$;
revoke execute on function public.reassign_owner(uuid, uuid, integer) from public, anon;
grant execute on function public.reassign_owner(uuid, uuid, integer) to authenticated;

-- ---------- Feedback ----------

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  page text not null,
  message text not null,
  status text not null default 'new',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint feedback_page check (char_length(page) between 1 and 500),
  constraint feedback_message check (btrim(message) <> '' and char_length(message) <= 2000),
  constraint feedback_status check (status in ('new', 'done'))
);
create index feedback_created_at on public.feedback (created_at desc);
select public.add_standard_triggers('public.feedback');
create trigger audit after insert or update on public.feedback
  for each row execute function public.audit_row();

-- Management may only mark feedback done or archive it; the words stay as sent.
create or replace function public.feedback_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.page <> old.page or new.message <> old.message then
    raise exception 'ECUBE_FEEDBACK_FIXED' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger feedback_guard before update on public.feedback
  for each row execute function public.feedback_guard();

alter table public.feedback enable row level security;

create policy "members send feedback"
  on public.feedback for insert to authenticated
  with check (public.is_member() and status = 'new' and deleted_at is null);

create policy "members read their own feedback; management reads all"
  on public.feedback for select to authenticated
  using (public.is_management() or (public.is_member() and created_by = auth.uid()));

create policy "management marks feedback done or archives it"
  on public.feedback for update to authenticated
  using (public.is_management())
  with check (public.is_management());

-- Feedback with the sender's name.
create view public.feedback_list
with (security_invoker = true)
as
select f.*, p.name as sent_by_name
from public.feedback f
left join public.profiles p on p.id = f.created_by;

grant select on public.feedback_list to authenticated;
