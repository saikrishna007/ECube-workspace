-- 008 Weekly log, meetings, personal tasks and the Today panel.
--
-- Access (project brief):
--   activities: unchanged from 007 (decided per row). The Weekly log and
--               Meetings screens are management only; the team sees
--               activities only through engagement trails and Today.
--   tasks:      every member sees and edits only their own tasks.
--               Management can read everyone's tasks but not change them.
-- No DELETE policies: archive with deleted_at.
--
-- Times of day are stored as Indian local time next to the date, never as a
-- UTC instant, so a meeting at 11 pm stays on its own date.

-- ---------- Meetings on activities ----------

alter table public.activities
  add column start_time time,
  add column end_time time,
  add column after_note text,
  add constraint activities_times_need_meeting check (
    (start_time is null and end_time is null) or type in ('meeting', 'call', 'bd_call')),
  add constraint activities_end_after_start check (
    end_time is null or (start_time is not null and end_time > start_time)),
  add constraint activities_after_note check (
    after_note is null or (type in ('meeting', 'call', 'bd_call') and char_length(after_note) <= 5000));

-- When a meeting starts and ends, as an instant, reading the date and time as
-- Indian time. No time means the whole day.
create or replace function public.activity_starts_at(day date, start_time time)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (day + coalesce(start_time, time '00:00')) at time zone 'Asia/Kolkata'
$$;

create or replace function public.activity_ends_at(day date, start_time time, end_time time)
returns timestamptz
language sql
stable
set search_path = ''
as $$
  select (day + coalesce(end_time, start_time, time '24:00')) at time zone 'Asia/Kolkata'
$$;

-- Who should write up an activity: the engagement owner, or for an activity
-- with no engagement, whoever logged it.
-- A meeting needs notes when it was planned ahead (logged before it began),
-- it is over, it has no notes yet, and it is no older than the
-- meeting_notes_days setting. Activities logged after the event already are
-- the record and need nothing more.
insert into public.settings (key, value, description) values
  ('meeting_notes_days', '14', 'How many days back Today looks for meetings that still need notes.')
on conflict (key) do nothing;

-- Every activity with the names a list needs. Rows follow the per-row rules
-- on activities, because the view runs as the caller.
create view public.activity_list
with (security_invoker = true)
as
select
  a.id,
  a.engagement_id,
  a.type,
  a.date,
  a.start_time,
  a.end_time,
  a.title,
  a.note,
  a.after_note,
  a.people,
  a.module_tag,
  a.created_at,
  a.created_by,
  a.deleted_at,
  e.track,
  e.name as engagement_name,
  c.name as company_name,
  e.deleted_at as engagement_deleted_at,
  coalesce(e.owner_id, a.created_by) as responsible_id,
  rp.name as responsible_name,
  cp.name as created_by_name,
  a.type in ('meeting', 'call', 'bd_call') as is_meeting,
  public.activity_ends_at(a.date, a.start_time, a.end_time) <= now() as is_past,
  (a.type in ('meeting', 'call', 'bd_call')
    and a.created_at < public.activity_starts_at(a.date, a.start_time)
    and public.activity_ends_at(a.date, a.start_time, a.end_time) <= now()
    and nullif(btrim(coalesce(a.after_note, '')), '') is null
    and a.date >= public.today_ist() - coalesce(
      (select (value #>> '{}')::integer from public.settings where key = 'meeting_notes_days'), 14)
  ) as needs_notes
from public.activities a
left join public.engagements e on e.id = a.engagement_id
left join public.companies c on c.id = e.company_id
left join public.profiles rp on rp.id = coalesce(e.owner_id, a.created_by)
left join public.profiles cp on cp.id = a.created_by;

grant select on public.activity_list to authenticated;

-- ---------- Personal tasks ----------

create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) default auth.uid(),
  title text not null,
  priority text not null default 'medium',
  status text not null default 'todo',
  due_date date,
  tag text,
  done_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint tasks_title check (btrim(title) <> '' and char_length(title) <= 200),
  constraint tasks_priority check (priority in ('high', 'medium', 'low')),
  constraint tasks_status check (status in ('todo', 'in_progress', 'done')),
  constraint tasks_tag check (tag is null or (btrim(tag) <> '' and char_length(tag) <= 30))
);
create index tasks_owner_id on public.tasks (owner_id, status, due_date);
select public.add_standard_triggers('public.tasks');
create trigger audit after insert or update on public.tasks
  for each row execute function public.audit_row();

-- done_at follows the status; nobody sets it by hand.
create or replace function public.task_done_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'done' then
    if tg_op = 'INSERT' or old.status is distinct from 'done' then
      new.done_at := now();
    else
      new.done_at := old.done_at;
    end if;
  else
    new.done_at := null;
  end if;
  return new;
end;
$$;
create trigger task_done_at before insert or update on public.tasks
  for each row execute function public.task_done_at();

alter table public.tasks enable row level security;

create policy "members read their own tasks; management reads all"
  on public.tasks for select to authenticated
  using (public.is_member() and (owner_id = auth.uid() or public.is_management()));

create policy "members add their own tasks"
  on public.tasks for insert to authenticated
  with check (public.is_member() and owner_id = auth.uid());

create policy "members edit their own tasks"
  on public.tasks for update to authenticated
  using (public.is_member() and owner_id = auth.uid())
  with check (public.is_member() and owner_id = auth.uid());

-- Tasks with the owner's name and how they stand against today (Indian time).
create view public.task_list
with (security_invoker = true)
as
select
  t.*,
  p.name as owner_name,
  t.owner_id = auth.uid() as is_mine,
  case
    when t.status = 'done' or t.due_date is null then null
    when t.due_date < public.today_ist() then 'overdue'
    when t.due_date = public.today_ist() then 'today'
    else 'later'
  end as due_state,
  case when t.status <> 'done' and t.due_date < public.today_ist()
    then public.today_ist() - t.due_date end as days_overdue
from public.tasks t
join public.profiles p on p.id = t.owner_id;

grant select on public.task_list to authenticated;

-- ---------- Today panel ----------
-- Each view has person_id and is_mine. The screen shows is_mine rows; the
-- management Team view drops that filter. Rows still follow each table's rules.

create view public.today_tasks
with (security_invoker = true)
as
select id, owner_id as person_id, owner_name as person_name, is_mine, title, priority, status, due_date, tag, due_state, days_overdue
from public.task_list
where deleted_at is null and status <> 'done' and due_date <= public.today_ist();

grant select on public.today_tasks to authenticated;

create view public.today_stale_engagements
with (security_invoker = true)
as
select
  id, track, name, company_name, owner_id as person_id, owner_name as person_name,
  owner_id = auth.uid() as is_mine, stage_name, days_since_touch, next_action, next_action_date
from public.engagement_list
where deleted_at is null and freshness = 'stale';

grant select on public.today_stale_engagements to authenticated;

create view public.today_meetings_without_notes
with (security_invoker = true)
as
select
  id, engagement_id, track, engagement_name, company_name, type, date, start_time, end_time, title, note,
  responsible_id as person_id, responsible_name as person_name, responsible_id = auth.uid() as is_mine
from public.activity_list
where deleted_at is null and engagement_deleted_at is null and needs_notes;

grant select on public.today_meetings_without_notes to authenticated;
