-- 015 Monday dashboard: one view per widget, management only.
--
-- Every total is worked out here when it is read; nothing is stored. Each view
-- returns last_updated (the newest change to the records behind it) so the
-- screen can say how fresh each widget is. Views that follow the financial
-- year selector have fy_start (the April it starts in).
--
-- Widgets that show the position today (pipeline, deals needing action,
-- overdue tasks, compliance) ignore the year. Revenue, cash and EI follow it.
-- The outside-changes widget has no view until the watcher exists.

-- ---------- Pipeline by stage ----------
-- Every stage of both tracks, with the number of live deals and their value in
-- rupees. US dollar amounts are converted at the rate in use (fx_current); the
-- view says which rate, where it came from and how many amounts it converted,
-- and counts deals with no amount or no rate, so the screen never hides them.
create view public.dash_pipeline_by_stage
with (security_invoker = true)
as
with rate as (select rate, source, as_of from public.fx_current),
live as (select * from public.engagement_list where deleted_at is null),
touched as (select max(updated_at) as last_updated from public.engagements)
select
  s.track::text as track,
  s.id as stage_id,
  s.name as stage_name,
  s.position as stage_position,
  s.is_terminal,
  count(l.id) as deal_count,
  coalesce(sum(l.amount_inr), 0) as value_inr,
  count(l.id) filter (where l.amount is null) as no_amount_count,
  count(l.id) filter (where l.amount is not null and l.amount_inr is null) as no_rate_count,
  count(l.id) filter (where l.amount is not null and l.currency = 'USD') as usd_count,
  coalesce(sum(l.amount) filter (where l.currency = 'USD'), 0) as usd_amount,
  coalesce(sum(l.amount_inr) filter (where l.currency = 'USD'), 0) as usd_value_inr,
  -- Open stages only (not Completed), per track and for both tracks.
  sum(count(l.id)) filter (where not s.is_terminal) over (partition by s.track) as track_open_count,
  sum(coalesce(sum(l.amount_inr), 0)) filter (where not s.is_terminal) over (partition by s.track) as track_open_value_inr,
  -- Conversion and gaps across every stage of both tracks.
  sum(count(l.id) filter (where l.amount is not null and l.currency = 'USD')) over () as all_usd_count,
  sum(coalesce(sum(l.amount) filter (where l.currency = 'USD'), 0)) over () as all_usd_amount,
  sum(coalesce(sum(l.amount_inr) filter (where l.currency = 'USD'), 0)) over () as all_usd_value_inr,
  sum(count(l.id) filter (where l.amount is not null and l.amount_inr is null)) over () as all_no_rate_count,
  sum(count(l.id) filter (where l.amount is null)) over () as all_no_amount_count,
  r.rate as usd_inr,
  r.source as rate_source,
  r.as_of as rate_as_of,
  t.last_updated
from public.stages s
cross join rate r
cross join touched t
left join live l on l.stage_id = s.id
where s.deleted_at is null and (select public.is_management())
group by s.track, s.id, s.name, s.position, s.is_terminal, r.rate, r.source, r.as_of, t.last_updated;

-- ---------- Deals needing action ----------
-- Live deals in an open stage that are stale (no touch for stale_days, not
-- snoozed) or whose next-action date has passed. One row per deal.
create view public.dash_deals_needing_action
with (security_invoker = true)
as
with d as (select public.today_ist() as today),
touched as (select max(updated_at) as last_updated from public.engagements)
select
  l.id,
  l.track::text as track,
  l.company_name,
  l.name,
  l.owner_id,
  l.owner_name,
  l.stage_id,
  l.stage_name,
  l.freshness,
  l.days_since_touch,
  l.next_action,
  l.next_action_date,
  l.freshness = 'stale' as is_stale,
  coalesce(l.next_action_date < d.today, false) as is_overdue,
  case when l.next_action_date < d.today then d.today - l.next_action_date end as days_overdue,
  l.amount_inr,
  count(*) filter (where l.freshness = 'stale') over (partition by l.track) as track_stale_count,
  count(*) filter (where l.next_action_date < d.today) over (partition by l.track) as track_overdue_count,
  t.last_updated
from public.engagement_list l
cross join d
cross join touched t
where l.deleted_at is null
  and not l.stage_is_terminal
  and (l.freshness = 'stale' or l.next_action_date < d.today)
  and (select public.is_management());

-- ---------- Overdue tasks by person ----------
-- Open tasks due before today, counted for each owner. People with none are left out.
create view public.dash_overdue_tasks
with (security_invoker = true)
as
with d as (select public.today_ist() as today),
touched as (select max(updated_at) as last_updated from public.tasks)
select
  k.owner_id as person_id,
  p.name as person_name,
  count(*) as overdue_count,
  count(*) filter (where k.priority = 'high') as high_count,
  min(k.due_date) as oldest_due_date,
  d.today - min(k.due_date) as most_days_overdue,
  sum(count(*)) over () as total_overdue,
  t.last_updated
from public.tasks k
join public.profiles p on p.id = k.owner_id
cross join d
cross join touched t
where k.deleted_at is null
  and k.status <> 'done'
  and k.due_date < d.today
  and (select public.is_management())
group by k.owner_id, p.name, d.today, t.last_updated;

-- ---------- Revenue against budget ----------
-- For each financial year with a Financials sheet: its newest live snapshot,
-- month by month, April first. through_no is the last month with an actual
-- figure; year-to-date totals run to that month.
create view public.dash_revenue_budget
with (security_invoker = true)
as
with snap as (
  select distinct on (s.fy_start) s.id, s.fy_start, s.as_of, s.fetched_at, s.is_sample, s.file_name, s.rows
  from public.sheet_snapshots s
  where s.source = 'financials' and s.deleted_at is null
  order by s.fy_start, s.as_of desc, s.fetched_at desc
),
cells as (
  select sn.id, m.n::integer as month_no, e.v ->> 'type' as type, (m.v #>> '{}')::numeric as amount
  from snap sn
  cross join lateral jsonb_array_elements(sn.rows) e(v)
  cross join lateral jsonb_array_elements(e.v -> 'months') with ordinality m(v, n)
  where e.v ->> 'group' = 'revenue' and jsonb_typeof(m.v) = 'number'
),
totals as (
  select
    sn.id,
    (select max(c.month_no) from cells c where c.id = sn.id and c.type = 'actual') as through_no
  from snap sn
)
select
  sn.fy_start,
  g as month_no,
  (make_date(sn.fy_start, 4, 1) + make_interval(months => g - 1))::date as month,
  (select sum(c.amount) from cells c where c.id = sn.id and c.type = 'actual' and c.month_no = g) as revenue_actual,
  (select sum(c.amount) from cells c where c.id = sn.id and c.type = 'budget' and c.month_no = g) as revenue_budget,
  t.through_no,
  (select sum(c.amount) from cells c where c.id = sn.id and c.type = 'actual' and c.month_no <= t.through_no) as ytd_actual,
  (select sum(c.amount) from cells c where c.id = sn.id and c.type = 'budget' and c.month_no <= t.through_no) as ytd_budget,
  (select sum(c.amount) from cells c where c.id = sn.id and c.type = 'budget') as full_year_budget,
  -- Actual minus budget to date; null when the sheet has no budget to date.
  (select case when sum(c.amount) filter (where c.type = 'budget') is null then null
               else coalesce(sum(c.amount) filter (where c.type = 'actual'), 0) - sum(c.amount) filter (where c.type = 'budget') end
   from cells c where c.id = sn.id and c.month_no <= t.through_no) as ytd_variance,
  sn.id as snapshot_id,
  sn.as_of,
  sn.is_sample,
  sn.file_name,
  sn.fetched_at as last_updated
from snap sn
join totals t on t.id = sn.id
cross join generate_series(1, 12) g
where (select public.is_management());

-- ---------- Cash balance ----------
-- For each financial year with a Financials sheet: the latest month-end cash
-- balance in its newest live snapshot.
create view public.dash_cash
with (security_invoker = true)
as
with snap as (
  select distinct on (s.fy_start) s.id, s.fy_start, s.as_of, s.fetched_at, s.is_sample, s.file_name, s.rows
  from public.sheet_snapshots s
  where s.source = 'financials' and s.deleted_at is null
  order by s.fy_start, s.as_of desc, s.fetched_at desc
),
latest as (
  select distinct on (sn.id) sn.id, m.n::integer as month_no, (m.v #>> '{}')::numeric as amount
  from snap sn
  cross join lateral jsonb_array_elements(sn.rows) e(v)
  cross join lateral jsonb_array_elements(e.v -> 'months') with ordinality m(v, n)
  where e.v ->> 'group' = 'cash_balance' and jsonb_typeof(m.v) = 'number'
  order by sn.id, m.n desc
)
select
  sn.fy_start,
  l.amount as cash_balance,
  case when l.month_no is not null then (make_date(sn.fy_start, 4, 1) + make_interval(months => l.month_no - 1))::date end as cash_month,
  sn.id as snapshot_id,
  sn.as_of,
  sn.is_sample,
  sn.file_name,
  sn.fetched_at as last_updated
from snap sn
left join latest l on l.id = sn.id
where (select public.is_management());

-- ---------- EI disbursed against plan ----------
-- Each month of every financial year from last year (or the first payment, if
-- earlier) to this one (or the last payment, if later), so every year the
-- selector offers has its twelve months:
-- paid (Actual) and planned, in rupees, with the annual commitment and the
-- rate used for any US dollar amounts.
create view public.dash_ei_plan
with (security_invoker = true)
as
with live as (select * from public.ei_list where deleted_at is null),
fys as (
  select generate_series(
    least(public.fy_start_year(public.today_ist()) - 1, (select min(fy_start) from live)),
    greatest(public.fy_start_year(public.today_ist()), (select max(fy_start) from live))) as fy_start
),
months as (
  select f.fy_start, g as month_no, (make_date(f.fy_start, 4, 1) + make_interval(months => g - 1))::date as month
  from fys f cross join generate_series(1, 12) g
),
commitment as (
  select (select (value #>> '{}')::numeric from public.settings
          where key = 'ei_annual_commitment' and jsonb_typeof(value) = 'number') as amount
),
rate as (select rate, source, as_of from public.fx_current),
touched as (select max(updated_at) as last_updated from public.ei_disbursements)
select
  m.fy_start,
  m.month_no,
  m.month,
  coalesce(sum(e.amount_inr) filter (where e.kind = 'actual'), 0) as actual,
  coalesce(sum(e.amount_inr) filter (where e.kind = 'planned'), 0) as planned,
  count(e.id) filter (where e.amount_inr is null) as no_rate_count,
  count(e.id) filter (where e.currency = 'USD') as usd_count,
  sum(coalesce(sum(e.amount_inr) filter (where e.kind = 'actual'), 0)) over (partition by m.fy_start) as fy_actual,
  sum(coalesce(sum(e.amount_inr) filter (where e.kind = 'planned'), 0)) over (partition by m.fy_start) as fy_planned,
  sum(count(e.id) filter (where e.amount_inr is null)) over (partition by m.fy_start) as fy_no_rate_count,
  sum(count(e.id) filter (where e.currency = 'USD')) over (partition by m.fy_start) as fy_usd_count,
  c.amount as commitment,
  case when c.amount > 0 then round(100 * sum(coalesce(sum(e.amount_inr) filter (where e.kind = 'actual'), 0))
    over (partition by m.fy_start) / c.amount, 1) end as fy_percent_paid,
  r.rate as usd_inr,
  r.source as rate_source,
  r.as_of as rate_as_of,
  t.last_updated
from months m
cross join commitment c
cross join rate r
cross join touched t
left join live e on date_trunc('month', e.month)::date = m.month
where (select public.is_management())
group by m.fy_start, m.month_no, m.month, c.amount, r.rate, r.source, r.as_of, t.last_updated;

-- ---------- Compliance due and overdue ----------
-- For each authority with something overdue or due soon (within
-- due_soon_days): how many of each and the earliest such date.
create view public.dash_compliance
with (security_invoker = true)
as
with lim as (
  select coalesce((select (value #>> '{}')::integer from public.settings where key = 'due_soon_days'), 14) as soon_days
),
touched as (select max(updated_at) as last_updated from public.compliance_items)
select
  c.authority,
  count(*) filter (where c.due_state = 'overdue') as overdue_count,
  count(*) filter (where c.due_state = 'due_soon') as due_soon_count,
  min(c.due_date) as first_due_date,
  sum(count(*) filter (where c.due_state = 'overdue')) over () as total_overdue,
  sum(count(*) filter (where c.due_state = 'due_soon')) over () as total_due_soon,
  l.soon_days,
  t.last_updated
from public.compliance_list c
cross join lim l
cross join touched t
where c.deleted_at is null
  and c.due_state in ('overdue', 'due_soon')
  and (select public.is_management())
group by c.authority, l.soon_days, t.last_updated;

grant select on public.dash_pipeline_by_stage, public.dash_deals_needing_action, public.dash_overdue_tasks,
  public.dash_revenue_budget, public.dash_cash, public.dash_ei_plan, public.dash_compliance to authenticated;
