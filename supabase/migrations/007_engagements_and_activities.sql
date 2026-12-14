-- 007 Engagements (CB and SEM on one table) and activities (the conversation
-- trail now, the weekly log later).
--
-- Access (project brief):
--   engagements: every member reads; team members add and edit their own;
--                management adds and edits all.
--   activities:  decided per row. Linked to an engagement and not of type
--                Investor: readable by every member. No engagement, or type
--                Investor: management only. Team members add and edit
--                activities only on engagements they own.
-- No DELETE policies: archive with deleted_at.
--
-- Rules enforced here, not only on screen:
--   * the stage must belong to the engagement's track;
--   * moving a stage backwards needs a one-line reason (use change_engagement_stage);
--   * every stage change is written to the trail and counts as a touch;
--   * adding an activity dated today or earlier counts as a touch;
--   * a snooze needs a reason and an end date between tomorrow and 90 days ahead.
-- Freshness (Fresh, Ageing, Stale) is worked out in Indian time in the
-- engagement_freshness view, never stored.

-- ---------- Engagements ----------

create table public.engagements (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  track public.engagement_track not null,
  -- Short label shown under the company name on cards, e.g. "Ethics module".
  name text,
  -- CB only: Bespoke, E-learning, Training, Partnership.
  type text,
  stage_id uuid not null references public.stages (id),
  owner_id uuid not null references public.profiles (id) default auth.uid(),
  -- ECube's fee or value. Empty means not known yet (TBD).
  amount numeric(16, 2),
  currency text,
  summary text,
  next_action text not null,
  next_action_date date,
  -- CB only.
  delivery_date date,
  payment_status text,
  -- SEM only. size is the mandate size (e.g. a $30M bond), in size_currency.
  country text,
  instrument text,
  size numeric(18, 2),
  size_currency text,
  exchange text,
  -- A list of {"label": "...", "url": "https://..."}.
  links jsonb not null default '[]'::jsonb,
  last_touched_at timestamptz not null default now(),
  snoozed_until date,
  snooze_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint engagements_name_length check (name is null or char_length(name) <= 120),
  constraint engagements_type check (type is null or (track = 'cb' and type in ('bespoke', 'e_learning', 'training', 'partnership'))),
  constraint engagements_amount check (amount is null or amount >= 0),
  constraint engagements_currency check (currency is null or currency in ('INR', 'USD')),
  constraint engagements_amount_has_currency check ((amount is null) = (currency is null)),
  constraint engagements_summary_length check (summary is null or char_length(summary) <= 2000),
  constraint engagements_next_action check (btrim(next_action) <> '' and char_length(next_action) <= 300),
  constraint engagements_payment_status check (payment_status is null or (track = 'cb' and payment_status in ('pending', 'part_paid', 'paid'))),
  constraint engagements_delivery_cb_only check (delivery_date is null or track = 'cb'),
  constraint engagements_sem_fields check (track = 'sem' or (country is null and instrument is null and size is null and exchange is null)),
  constraint engagements_instrument check (instrument is null or instrument in ('debt', 'equity', 'debt_equity')),
  constraint engagements_country_length check (country is null or char_length(country) <= 80),
  constraint engagements_exchange_length check (exchange is null or char_length(exchange) <= 120),
  constraint engagements_size check (size is null or size >= 0),
  constraint engagements_size_currency check (size_currency is null or size_currency in ('INR', 'USD')),
  constraint engagements_size_has_currency check ((size is null) = (size_currency is null)),
  constraint engagements_links_array check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 20),
  constraint engagements_snooze_pair check ((snoozed_until is null) = (snooze_reason is null)),
  constraint engagements_snooze_reason check (snooze_reason is null or (btrim(snooze_reason) <> '' and char_length(snooze_reason) <= 200))
);
create index engagements_company_id on public.engagements (company_id);
create index engagements_stage_id on public.engagements (stage_id);
create index engagements_owner_id on public.engagements (owner_id);
create index engagements_track on public.engagements (track) where deleted_at is null;
select public.add_standard_triggers('public.engagements');

-- History: record real changes, not the automatic last_touched_at bumps.
create trigger audit_insert after insert on public.engagements
  for each row execute function public.audit_row();
create trigger audit_update after update on public.engagements
  for each row
  when ((to_jsonb(old) - 'last_touched_at' - 'updated_at') is distinct from (to_jsonb(new) - 'last_touched_at' - 'updated_at'))
  execute function public.audit_row();

-- Today's date in India.
create or replace function public.today_ist()
returns date
language sql
stable
set search_path = ''
as $$
  select (now() at time zone 'Asia/Kolkata')::date
$$;

-- Checks the stage, the stage-back rule and the snooze rule, and counts a
-- stage change as a touch. The reason for a backwards move comes from
-- change_engagement_stage(), which passes it in the ecube.stage_reason
-- setting for this transaction only.
create or replace function public.engagement_rules()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  new_stage record;
  old_stage record;
  reason text := btrim(coalesce(current_setting('ecube.stage_reason', true), ''));
begin
  if tg_op = 'INSERT' or new.stage_id is distinct from old.stage_id or new.track is distinct from old.track then
    select s.track, s.position, s.deleted_at, s.active into new_stage from public.stages s where s.id = new.stage_id;
    if new_stage.track is distinct from new.track then
      raise exception 'ECUBE_STAGE_WRONG_TRACK' using errcode = 'check_violation';
    end if;
    if new_stage.deleted_at is not null or not new_stage.active then
      raise exception 'ECUBE_STAGE_INACTIVE' using errcode = 'check_violation';
    end if;
  end if;

  if tg_op = 'UPDATE' then
    if new.track is distinct from old.track then
      raise exception 'ECUBE_TRACK_FIXED' using errcode = 'check_violation';
    end if;
    if new.stage_id is distinct from old.stage_id then
      select s.position into old_stage from public.stages s where s.id = old.stage_id;
      if new_stage.position < old_stage.position and reason = '' then
        raise exception 'ECUBE_STAGE_BACK_NEEDS_REASON' using errcode = 'check_violation';
      end if;
      new.last_touched_at := now();
    end if;
    -- Nobody sets last_touched_at by hand; only stage changes and activities move it.
    if new.stage_id is not distinct from old.stage_id
       and new.last_touched_at is distinct from old.last_touched_at
       and coalesce(current_setting('ecube.touching', true), '') <> 'on' then
      new.last_touched_at := old.last_touched_at;
    end if;
  else
    new.last_touched_at := now();
  end if;

  if new.snoozed_until is not null
     and (tg_op = 'INSERT' or new.snoozed_until is distinct from old.snoozed_until) then
    if new.snoozed_until <= public.today_ist() or new.snoozed_until > public.today_ist() + 90 then
      raise exception 'ECUBE_SNOOZE_DATE' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

create trigger engagement_rules before insert or update on public.engagements
  for each row execute function public.engagement_rules();

alter table public.engagements enable row level security;

create policy "members read engagements"
  on public.engagements for select to authenticated
  using (public.is_member());

create policy "members add engagements they own; management adds any"
  on public.engagements for insert to authenticated
  with check (public.is_management() or (public.is_member() and owner_id = auth.uid()));

create policy "owner or management edits engagements"
  on public.engagements for update to authenticated
  using (public.is_management() or (public.is_member() and owner_id = auth.uid()))
  with check (public.is_management() or (public.is_member() and owner_id = auth.uid()));

-- ---------- Activities ----------

create table public.activities (
  id uuid primary key default gen_random_uuid(),
  engagement_id uuid references public.engagements (id),
  type text not null,
  date date not null default public.today_ist(),
  title text not null,
  note text,
  people text[] not null default '{}',
  module_tag text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint activities_type check (type in (
    'meeting', 'call', 'bd_call', 'email', 'note', 'investor', 'review', 'planning', 'internal', 'stage_change')),
  constraint activities_title check (btrim(title) <> '' and char_length(title) <= 200),
  constraint activities_note_length check (note is null or char_length(note) <= 5000),
  constraint activities_people_count check (cardinality(people) <= 30),
  constraint activities_module_tag check (module_tag is null or module_tag ~ '^[a-z][a-z0-9_]{0,30}$')
);
create index activities_engagement_id on public.activities (engagement_id, date desc);
create index activities_date on public.activities (date);
select public.add_standard_triggers('public.activities');
create trigger audit after insert or update on public.activities
  for each row execute function public.audit_row();

-- True when the caller may write activities on this engagement.
create or replace function public.can_edit_engagement(engagement uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_management()
    or (public.is_member() and exists (
      select 1 from public.engagements e where e.id = engagement and e.owner_id = auth.uid()))
$$;
revoke execute on function public.can_edit_engagement(uuid) from public, anon;
grant execute on function public.can_edit_engagement(uuid) to authenticated;

alter table public.activities enable row level security;

create policy "engagement trail is read by members; the rest by management"
  on public.activities for select to authenticated
  using (
    public.is_management()
    or (public.is_member() and engagement_id is not null and type <> 'investor')
  );

create policy "engagement owner or management adds activities"
  on public.activities for insert to authenticated
  with check (
    public.is_management()
    or (engagement_id is not null and type <> 'investor' and public.can_edit_engagement(engagement_id))
  );

create policy "engagement owner or management edits activities"
  on public.activities for update to authenticated
  using (
    public.is_management()
    or (engagement_id is not null and type <> 'investor' and public.can_edit_engagement(engagement_id))
  )
  with check (
    public.is_management()
    or (engagement_id is not null and type <> 'investor' and public.can_edit_engagement(engagement_id))
  );

-- An activity dated today or earlier is a touch on its engagement. A past
-- activity counts from the end of its day (India time), so logging an old
-- meeting does not make a deal look freshly worked. Future-dated (planned)
-- activities do not count. Runs with the owner's rights so that the touch
-- applies whoever logs the activity; the insert itself was already checked.
create or replace function public.touch_engagement_from_activity()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  touched timestamptz;
begin
  if new.engagement_id is null or new.deleted_at is not null or new.date > public.today_ist() then
    return null;
  end if;
  touched := least(now(), ((new.date + 1)::timestamp at time zone 'Asia/Kolkata'));
  perform set_config('ecube.touching', 'on', true);
  update public.engagements
     set last_touched_at = touched
   where id = new.engagement_id
     and last_touched_at < touched;
  perform set_config('ecube.touching', '', true);
  return null;
end;
$$;
revoke execute on function public.touch_engagement_from_activity() from public, anon, authenticated;

create trigger touch_engagement after insert or update of date, engagement_id, deleted_at on public.activities
  for each row execute function public.touch_engagement_from_activity();

-- Writes each stage change into the trail, with the reason if one was given.
create or replace function public.log_stage_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  from_name text;
  to_name text;
  reason text := nullif(btrim(coalesce(current_setting('ecube.stage_reason', true), '')), '');
begin
  select name into from_name from public.stages where id = old.stage_id;
  select name into to_name from public.stages where id = new.stage_id;
  insert into public.activities (engagement_id, type, date, title, note, module_tag)
  values (new.id, 'stage_change', public.today_ist(), 'Stage: ' || from_name || ' → ' || to_name, reason, new.track::text);
  return null;
end;
$$;

create trigger log_stage_change after update of stage_id on public.engagements
  for each row
  when (old.stage_id is distinct from new.stage_id)
  execute function public.log_stage_change();

-- The way the app changes a stage. A backwards move needs a reason of one
-- line (up to 200 characters). Runs as the caller, so the usual rules apply.
create or replace function public.change_engagement_stage(engagement uuid, stage uuid, reason text default null)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  clean text := btrim(coalesce(reason, ''));
begin
  if clean ~ '[\r\n]' or char_length(clean) > 200 then
    raise exception 'ECUBE_REASON_ONE_LINE' using errcode = 'check_violation';
  end if;
  perform set_config('ecube.stage_reason', clean, true);
  update public.engagements set stage_id = stage where id = engagement and deleted_at is null;
  if not found then
    perform set_config('ecube.stage_reason', '', true);
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  perform set_config('ecube.stage_reason', '', true);
end;
$$;
revoke execute on function public.change_engagement_stage(uuid, uuid, text) from public, anon;
grant execute on function public.change_engagement_stage(uuid, uuid, text) to authenticated;

-- ---------- Freshness ----------

-- Fresh, Ageing or Stale for one engagement at a given moment, in Indian time.
-- Finished stages are 'closed'. A snoozed engagement is Fresh up to and
-- including its snoozed_until date.
create or replace function public.freshness_of(
  touched timestamptz,
  snoozed_until date,
  finished boolean,
  as_of timestamptz,
  ageing_days integer,
  stale_days integer)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when finished then 'closed'
    when snoozed_until is not null and snoozed_until >= (as_of at time zone 'Asia/Kolkata')::date then 'fresh'
    when (as_of at time zone 'Asia/Kolkata')::date - (touched at time zone 'Asia/Kolkata')::date >= stale_days then 'stale'
    when (as_of at time zone 'Asia/Kolkata')::date - (touched at time zone 'Asia/Kolkata')::date >= ageing_days then 'ageing'
    else 'fresh'
  end
$$;

create view public.engagement_freshness
with (security_invoker = true)
as
with limits as (
  select
    coalesce((select (value #>> '{}')::integer from public.settings where key = 'ageing_days'), 7) as ageing_days,
    coalesce((select (value #>> '{}')::integer from public.settings where key = 'stale_days'), 14) as stale_days
)
select
  e.id,
  (now() at time zone 'Asia/Kolkata')::date - (e.last_touched_at at time zone 'Asia/Kolkata')::date as days_since_touch,
  public.freshness_of(e.last_touched_at, e.snoozed_until, s.is_terminal, now(), l.ageing_days, l.stale_days) as freshness,
  (e.snoozed_until is not null and e.snoozed_until >= public.today_ist()) as is_snoozed
from public.engagements e
join public.stages s on s.id = e.stage_id
cross join limits l;

grant select on public.engagement_freshness to authenticated;

-- Everything a list, board or detail page needs in one read. The rupee
-- equivalent uses the usd_inr setting until the exchange-rate table arrives.
create view public.engagement_list
with (security_invoker = true)
as
select
  e.*,
  c.name as company_name,
  p.name as owner_name,
  s.name as stage_name,
  s.position as stage_position,
  s.is_terminal as stage_is_terminal,
  f.days_since_touch,
  f.freshness,
  f.is_snoozed,
  case
    when e.amount is null then null
    when e.currency = 'INR' then e.amount
    else e.amount * (select (value #>> '{}')::numeric from public.settings where key = 'usd_inr')
  end as amount_inr
from public.engagements e
join public.companies c on c.id = e.company_id
join public.profiles p on p.id = e.owner_id
join public.stages s on s.id = e.stage_id
join public.engagement_freshness f on f.id = e.id;

grant select on public.engagement_list to authenticated;
