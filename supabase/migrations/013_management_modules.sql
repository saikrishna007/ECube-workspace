-- 013 Management modules: investor conversations, candidates, compliance and
-- the Earth Inherited (EI) disbursement log.
--
-- Access (project brief): management only, for all four tables, with no
-- exceptions. The team can read, add, change and archive none of them, and
-- every view below repeats the management check, so no view can show the
-- team what a table hides. The EI commitment setting becomes management only
-- for the same reason.
--
-- No DELETE policies: archive with deleted_at. Access rules use the
-- once-per-query form from migration 012.

-- ---------- The EI commitment is management only ----------

alter policy "members read settings" on public.settings
  using ((select public.is_member()) and (key <> 'ei_annual_commitment' or (select public.is_management())));

-- ---------- Investor conversations ----------

create table public.investor_conversations (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  type text,
  status text not null default 'in_progress',
  notes text,
  owner_id uuid references public.profiles (id) default auth.uid(),
  last_contacted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint investor_conversations_name check (btrim(name) <> '' and char_length(name) <= 200),
  constraint investor_conversations_type check (type is null or char_length(type) <= 100),
  constraint investor_conversations_status check (status in ('in_progress', 'onboard', 'stalled', 'closed')),
  constraint investor_conversations_notes check (notes is null or char_length(notes) <= 5000)
);
create index investor_conversations_owner_id on public.investor_conversations (owner_id);
create index investor_conversations_created_by on public.investor_conversations (created_by);
select public.add_standard_triggers('public.investor_conversations');
create trigger audit after insert or update on public.investor_conversations
  for each row execute function public.audit_row();
alter table public.investor_conversations enable row level security;

create policy "management reads investor conversations"
  on public.investor_conversations for select to authenticated
  using ((select public.is_management()));
create policy "management adds investor conversations"
  on public.investor_conversations for insert to authenticated
  with check ((select public.is_management()));
create policy "management edits investor conversations"
  on public.investor_conversations for update to authenticated
  using ((select public.is_management()))
  with check ((select public.is_management()));

-- ---------- Candidates ----------

create table public.candidates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  role text,
  source text,
  stage text not null default 'review',
  notes text,
  owner_id uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint candidates_name check (btrim(name) <> '' and char_length(name) <= 200),
  constraint candidates_role check (role is null or char_length(role) <= 200),
  constraint candidates_source check (source is null or char_length(source) <= 200),
  constraint candidates_stage check (stage in ('review', 'assessment', 'interview', 'offer', 'joined', 'rejected')),
  constraint candidates_notes check (notes is null or char_length(notes) <= 5000)
);
create index candidates_owner_id on public.candidates (owner_id);
create index candidates_created_by on public.candidates (created_by);
select public.add_standard_triggers('public.candidates');
create trigger audit after insert or update on public.candidates
  for each row execute function public.audit_row();
alter table public.candidates enable row level security;

create policy "management reads candidates"
  on public.candidates for select to authenticated
  using ((select public.is_management()));
create policy "management adds candidates"
  on public.candidates for insert to authenticated
  with check ((select public.is_management()));
create policy "management edits candidates"
  on public.candidates for update to authenticated
  using ((select public.is_management()))
  with check ((select public.is_management()));

-- ---------- Compliance ----------

create table public.compliance_items (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  authority text,
  period text,
  due_date date,
  status text not null default 'pending',
  owner_id uuid references public.profiles (id) default auth.uid(),
  source_url text,
  notes text,
  -- When the source was last looked at. Set by "Mark as verified" now; an
  -- automatic checker (roadmap) would update only this field.
  last_checked_at timestamptz,
  -- Who confirmed the details against the source, and when. Stamped by the
  -- database: the person cannot choose another name or time.
  last_verified_by uuid references public.profiles (id),
  last_verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint compliance_items_title check (btrim(title) <> '' and char_length(title) <= 200),
  constraint compliance_items_authority check (authority is null or char_length(authority) <= 200),
  constraint compliance_items_period check (period is null or char_length(period) <= 100),
  constraint compliance_items_status check (status in ('pending', 'in_progress', 'filed')),
  constraint compliance_items_source_url check (source_url is null or (source_url ~ '^https?://[^\s]+$' and char_length(source_url) <= 500)),
  constraint compliance_items_notes check (notes is null or char_length(notes) <= 5000)
);
create index compliance_items_owner_id on public.compliance_items (owner_id);
create index compliance_items_created_by on public.compliance_items (created_by);
create index compliance_items_last_verified_by on public.compliance_items (last_verified_by);
create index compliance_items_due_date on public.compliance_items (due_date) where deleted_at is null;
select public.add_standard_triggers('public.compliance_items');

-- Any change to last_verified_at means "I have just verified this": the
-- database records who and when. Otherwise the verification cannot change.
create or replace function public.compliance_verify_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.last_verified_at is not null then
      new.last_verified_at := now();
      new.last_verified_by := auth.uid();
      new.last_checked_at := now();
    else
      new.last_verified_by := null;
    end if;
  elsif new.last_verified_at is distinct from old.last_verified_at and new.last_verified_at is not null then
    new.last_verified_at := now();
    new.last_verified_by := auth.uid();
    new.last_checked_at := now();
  else
    new.last_verified_at := old.last_verified_at;
    new.last_verified_by := old.last_verified_by;
  end if;
  return new;
end;
$$;
create trigger compliance_verify_stamp before insert or update on public.compliance_items
  for each row execute function public.compliance_verify_stamp();
create trigger audit after insert or update on public.compliance_items
  for each row execute function public.audit_row();
alter table public.compliance_items enable row level security;

create policy "management reads compliance items"
  on public.compliance_items for select to authenticated
  using ((select public.is_management()));
create policy "management adds compliance items"
  on public.compliance_items for insert to authenticated
  with check ((select public.is_management()));
create policy "management edits compliance items"
  on public.compliance_items for update to authenticated
  using ((select public.is_management()))
  with check ((select public.is_management()));

-- Where an item stands on a given day. Filed items are never late.
--   overdue:  the due date has passed;
--   due_soon: due today or within soon_days;
--   later, no_date, filed.
create or replace function public.compliance_due_state(due date, status text, today date, soon_days integer)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case
    when status = 'filed' then 'filed'
    when due is null then 'no_date'
    when due < today then 'overdue'
    when due <= today + soon_days then 'due_soon'
    else 'later'
  end
$$;

-- ---------- EI disbursements ----------

create table public.ei_disbursements (
  id uuid primary key default gen_random_uuid(),
  investee text not null,
  month date not null,
  amount numeric(14, 2) not null,
  currency text not null default 'INR',
  kind text not null default 'actual',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint ei_disbursements_investee check (btrim(investee) <> '' and char_length(investee) <= 200),
  constraint ei_disbursements_month check (month = date_trunc('month', month)::date),
  constraint ei_disbursements_amount check (amount > 0),
  constraint ei_disbursements_currency check (currency in ('INR', 'USD')),
  constraint ei_disbursements_kind check (kind in ('actual', 'planned')),
  constraint ei_disbursements_notes check (notes is null or char_length(notes) <= 2000)
);
create index ei_disbursements_created_by on public.ei_disbursements (created_by);
create index ei_disbursements_month on public.ei_disbursements (month) where deleted_at is null;
select public.add_standard_triggers('public.ei_disbursements');
create trigger audit after insert or update on public.ei_disbursements
  for each row execute function public.audit_row();
alter table public.ei_disbursements enable row level security;

create policy "management reads EI disbursements"
  on public.ei_disbursements for select to authenticated
  using ((select public.is_management()));
create policy "management adds EI disbursements"
  on public.ei_disbursements for insert to authenticated
  with check ((select public.is_management()));
create policy "management edits EI disbursements"
  on public.ei_disbursements for update to authenticated
  using ((select public.is_management()))
  with check ((select public.is_management()));

-- First year of the April-to-March financial year a day falls in (2026 for FY 2026-27).
create or replace function public.fy_start_year(d date)
returns integer
language sql
immutable
parallel safe
set search_path = ''
as $$
  select case when extract(month from d) >= 4 then extract(year from d)::integer else extract(year from d)::integer - 1 end
$$;

-- ---------- Views (management only, like their tables) ----------

create view public.investor_list
with (security_invoker = true)
as
select i.*, p.name as owner_name
from public.investor_conversations i
left join public.profiles p on p.id = i.owner_id
where (select public.is_management());

create view public.candidate_list
with (security_invoker = true)
as
select c.*, p.name as owner_name
from public.candidates c
left join public.profiles p on p.id = c.owner_id
where (select public.is_management());

create view public.compliance_list
with (security_invoker = true)
as
with limits as (
  select
    public.today_ist() as today,
    coalesce((select (value #>> '{}')::integer from public.settings where key = 'due_soon_days'), 14) as soon_days
)
select
  ci.*,
  p.name as owner_name,
  v.name as verified_by_name,
  ci.due_date - l.today as days_left,
  public.compliance_due_state(ci.due_date, ci.status, l.today, l.soon_days) as due_state
from public.compliance_items ci
cross join limits l
left join public.profiles p on p.id = ci.owner_id
left join public.profiles v on v.id = ci.last_verified_by
where (select public.is_management());

create view public.ei_list
with (security_invoker = true)
as
with rate as (
  select (select (value #>> '{}')::numeric from public.settings where key = 'usd_inr') as usd_inr
)
select
  d.*,
  public.fy_start_year(d.month) as fy_start,
  case when d.currency = 'INR' then d.amount else d.amount * r.usd_inr end as amount_inr
from public.ei_disbursements d
cross join rate r
where (select public.is_management());

-- This financial year: the commitment, what has been paid (Actual), what is
-- planned, and the share of the commitment paid. One row, management only.
create view public.ei_summary
with (security_invoker = true)
as
with fy as (select public.fy_start_year(public.today_ist()) as start_year),
commitment as (
  select (select (value #>> '{}')::numeric from public.settings where key = 'ei_annual_commitment') as amount
),
live as (
  select e.* from public.ei_list e, fy where e.deleted_at is null and e.fy_start = fy.start_year
)
select
  fy.start_year as fy_start,
  c.amount as commitment,
  coalesce((select sum(amount_inr) from live where kind = 'actual'), 0) as disbursed,
  coalesce((select sum(amount_inr) from live where kind = 'planned'), 0) as planned,
  case when c.amount > 0
    then round(100 * coalesce((select sum(amount_inr) from live where kind = 'actual'), 0) / c.amount, 1)
  end as percent_disbursed,
  (select count(*) from live where amount_inr is null) as missing_rate,
  (select count(*) from live where kind = 'actual') as actual_count
from fy cross join commitment c
where (select public.is_management());

-- Each month of this financial year, April first, with Actual and Planned totals.
create view public.ei_monthly
with (security_invoker = true)
as
with fy as (select public.fy_start_year(public.today_ist()) as start_year),
months as (
  select (make_date(fy.start_year, 4, 1) + make_interval(months => g))::date as month
  from fy, generate_series(0, 11) g
)
select
  m.month,
  coalesce(sum(e.amount_inr) filter (where e.kind = 'actual'), 0) as actual,
  coalesce(sum(e.amount_inr) filter (where e.kind = 'planned'), 0) as planned
from months m
left join public.ei_list e on e.month = m.month and e.deleted_at is null
where (select public.is_management())
group by m.month;

grant select on public.investor_list, public.candidate_list, public.compliance_list,
  public.ei_list, public.ei_summary, public.ei_monthly to authenticated;

-- ---------- Archived records: the four new kinds ----------

create or replace view public.archived_records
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
  union all
  select 'investor_conversations', i.id, i.name, i.type, i.deleted_at
  from public.investor_conversations i where i.deleted_at is not null
  union all
  select 'candidates', c.id, c.name, c.role, c.deleted_at
  from public.candidates c where c.deleted_at is not null
  union all
  select 'compliance_items', ci.id, ci.title, ci.authority, ci.deleted_at
  from public.compliance_items ci where ci.deleted_at is not null
  union all
  select 'ei_disbursements', d.id, d.investee, to_char(d.month, 'Mon YYYY'), d.deleted_at
  from public.ei_disbursements d where d.deleted_at is not null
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

-- ---------- Reassign owner: the three kinds that have an owner ----------

drop function public.reassign_counts(uuid);
create function public.reassign_counts(person uuid)
returns table (companies bigint, engagements bigint, investors bigint, candidates bigint, compliance bigint)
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
    (select count(*) from public.engagements where owner_id = person),
    (select count(*) from public.investor_conversations where owner_id = person),
    (select count(*) from public.candidates where owner_id = person),
    (select count(*) from public.compliance_items where owner_id = person);
end;
$$;
revoke execute on function public.reassign_counts(uuid) from public, anon;
grant execute on function public.reassign_counts(uuid) to authenticated;

create or replace function public.reassign_owner(from_person uuid, to_person uuid, expected_total integer)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  n_companies integer;
  n_engagements integer;
  n_investors integer;
  n_candidates integer;
  n_compliance integer;
  total integer;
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
  if not exists (
    select 1 from public.profiles p
    join public.allowed_users a on a.email = lower(p.email) and a.deleted_at is null
    where p.id = to_person and p.deleted_at is null
  ) then
    raise exception 'ECUBE_REASSIGN_TARGET' using errcode = 'check_violation';
  end if;

  perform 1 from public.companies where owner_id = from_person for update;
  perform 1 from public.engagements where owner_id = from_person for update;
  perform 1 from public.investor_conversations where owner_id = from_person for update;
  perform 1 from public.candidates where owner_id = from_person for update;
  perform 1 from public.compliance_items where owner_id = from_person for update;
  select count(*) into n_companies from public.companies where owner_id = from_person;
  select count(*) into n_engagements from public.engagements where owner_id = from_person;
  select count(*) into n_investors from public.investor_conversations where owner_id = from_person;
  select count(*) into n_candidates from public.candidates where owner_id = from_person;
  select count(*) into n_compliance from public.compliance_items where owner_id = from_person;
  total := n_companies + n_engagements + n_investors + n_candidates + n_compliance;

  if total = 0 then
    raise exception 'ECUBE_REASSIGN_NOTHING' using errcode = 'check_violation';
  end if;
  if expected_total is distinct from total then
    raise exception 'ECUBE_REASSIGN_COUNT_CHANGED' using errcode = 'check_violation';
  end if;

  update public.companies set owner_id = to_person where owner_id = from_person;
  update public.engagements set owner_id = to_person where owner_id = from_person;
  update public.investor_conversations set owner_id = to_person where owner_id = from_person;
  update public.candidates set owner_id = to_person where owner_id = from_person;
  update public.compliance_items set owner_id = to_person where owner_id = from_person;

  insert into public.audit_log (table_name, record_id, action, changed_by, changed_fields, old_values, new_values)
  values (
    'reassign', from_person, 'reassign', auth.uid(), array['owner_id'],
    jsonb_build_object('owner_id', from_person),
    jsonb_build_object('owner_id', to_person, 'companies', n_companies, 'engagements', n_engagements,
      'investors', n_investors, 'candidates', n_candidates, 'compliance', n_compliance)
  );
  return total;
end;
$$;
