-- Monday dashboard: every widget view against a hand count of the sample data.
--
-- How to run:
--   * Locally: scripts/db-test.sh runs it after rls_checks.sql, against a
--     throwaway Postgres with every migration applied.
--   * It loads the sample files in supabase/seed with two made-up people,
--     checks, and ends in ROLLBACK, so nothing is left behind.
--
-- The sample data sets dates relative to today, so the counts below hold on
-- any day. Where a figure depends on the month (EI, revenue, cash), the
-- expected value is worked out here from the amounts written in the sample
-- files, not from the views.
--
-- People, ordered by name as the sample files do: Mgmt Sample (management)
-- comes first, Team Sample (team) second.

begin;

-- The helper functions below are temporary and are run as each role. Since
-- migration 019, new functions are closed to everyone by default, so open
-- this session's temporary ones (undone by the rollback at the end).
create temp table helpers_open (x int);
do $$ begin
  execute format('alter default privileges in schema %I grant execute on functions to public', pg_my_temp_schema()::regnamespace);
end $$;

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end $$;

create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

insert into public.allowed_users (email, name, role) values
  ('mgmt.sample@gmail.com', 'Mgmt Sample', 'management'),
  ('team.sample@gmail.com', 'Team Sample', 'team');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'mgmt.sample@gmail.com'),
  ('00000000-0000-0000-0000-00000000000b', 'team.sample@gmail.com');

\ir ../seed/006_sample_companies.sql
\ir ../seed/007_sample_engagements.sql
\ir ../seed/008_sample_log_and_tasks.sql
\ir ../seed/013_sample_management.sql
\ir ../seed/014_sample_finance.sql

select pg_temp.check('sample data loaded',
  (select count(*) from public.engagements) = 12 and (select count(*) from public.tasks) = 10
  and (select count(*) from public.compliance_items) = 6 and (select count(*) from public.ei_disbursements) = 7
  and (select count(*) from public.sheet_snapshots) = 2);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');

-- ---------- Pipeline by stage ----------
-- CB: Prospect = Sample Solar Co 4,50,000 + Example Health 3,00,000 + Demo Water (no amount);
-- Discussion = Test Agritech 6,00,000 + Mock Mobility (no amount); Proposal = Placeholder
-- Foods 12,00,000 + Fictional Cement 20,00,000; Active = Dummy Textiles 2,80,000;
-- Completed = Trial Energy 5,50,000. SEM: Prospect and Discussion have no amount;
-- Active = Trial Energy green bond 6,80,000. All in rupees.
create temp table expected_pipeline (track text, stage text, deals int, value numeric, no_amount int);
insert into expected_pipeline values
  ('cb', 'Prospect', 3, 750000, 1), ('cb', 'Discussion', 2, 600000, 1), ('cb', 'Proposal', 2, 3200000, 0),
  ('cb', 'Active', 1, 280000, 0), ('cb', 'Completed', 1, 550000, 0),
  ('sem', 'Prospect', 1, 0, 1), ('sem', 'Discussion', 1, 0, 1), ('sem', 'Active', 1, 680000, 0);
grant select on expected_pipeline to authenticated;

select pg_temp.check(format('pipeline: %s %s has %s deals worth %s', e.track, e.stage, e.deals, e.value),
  exists (select 1 from public.dash_pipeline_by_stage p
          where p.track = e.track and p.stage_name = e.stage
            and p.deal_count = e.deals and p.value_inr = e.value and p.no_amount_count = e.no_amount
            and p.usd_count = 0 and p.no_rate_count = 0))
from expected_pipeline e;
select pg_temp.check('pipeline: eight stages, twelve deals, nothing else',
  (select count(*) from public.dash_pipeline_by_stage) = 8
  and (select sum(deal_count) from public.dash_pipeline_by_stage) = 12);
select pg_temp.check('pipeline: open stages total CB 8 deals worth 48,30,000 and SEM 3 worth 6,80,000; nothing converted',
  (select bool_and(track_open_count = 8 and track_open_value_inr = 4830000) from public.dash_pipeline_by_stage where track = 'cb')
  and (select bool_and(track_open_count = 3 and track_open_value_inr = 680000) from public.dash_pipeline_by_stage where track = 'sem')
  and (select bool_and(all_usd_count = 0 and all_no_rate_count = 0 and all_no_amount_count = 4) from public.dash_pipeline_by_stage));
select pg_temp.check('pipeline: says when the deals last changed',
  (select bool_and(last_updated = (select max(updated_at) from public.engagements)) from public.dash_pipeline_by_stage));

-- ---------- Deals needing action ----------
-- Stale (no touch for 14 days, not snoozed, open stage): Example Health (20 days),
-- Mock Mobility (16), Sample Solar Co SEM equity listing (30). Fictional Cement
-- (25 days) is snoozed; Trial Energy CB (60) is Completed. Next action overdue:
-- Example Health only (2 days).
select pg_temp.check('deals needing action: three deals',
  (select array_agg(company_name || '/' || track order by company_name, track) from public.dash_deals_needing_action)
  = array['Example Health/cb', 'Mock Mobility/cb', 'Sample Solar Co/sem']);
select pg_temp.check('deals needing action: three stale, one with the next action two days overdue',
  (select count(*) filter (where is_stale) from public.dash_deals_needing_action) = 3
  and (select count(*) filter (where is_overdue) from public.dash_deals_needing_action) = 1
  and (select days_overdue from public.dash_deals_needing_action where is_overdue) = 2
  and (select company_name from public.dash_deals_needing_action where is_overdue) = 'Example Health'
  and (select bool_and(track_stale_count = 2 and track_overdue_count = 1) from public.dash_deals_needing_action where track = 'cb')
  and (select bool_and(track_stale_count = 1 and track_overdue_count = 0) from public.dash_deals_needing_action where track = 'sem'));

-- ---------- Overdue tasks by person ----------
-- Mgmt Sample: "send pilot dates" (high, 2 days) and "call back Demo Water Ltd"
-- (1 day). Team Sample: "check SEM listing rules" (5 days). The done task is left out.
select pg_temp.check('overdue tasks: Mgmt Sample 2 (1 high, oldest 2 days), Team Sample 1 (5 days)',
  (select overdue_count = 2 and high_count = 1 and most_days_overdue = 2
   from public.dash_overdue_tasks where person_name = 'Mgmt Sample')
  and (select overdue_count = 1 and high_count = 0 and most_days_overdue = 5
   from public.dash_overdue_tasks where person_name = 'Team Sample')
  and (select count(*) from public.dash_overdue_tasks) = 2
  and (select bool_and(total_overdue = 3) from public.dash_overdue_tasks));

-- ---------- Compliance due and overdue ----------
-- Overdue: annual company filing (Registrar of Companies, 3 days ago). Due soon
-- (within 14 days): GST return (6 days), professional tax (14 days). The audit
-- (40 days), the filed TDS return and the undated minutes are left out.
select pg_temp.check('compliance: 1 overdue, 2 due soon, across three authorities',
  (select sum(overdue_count) from public.dash_compliance) = 1
  and (select sum(due_soon_count) from public.dash_compliance) = 2
  and (select overdue_count from public.dash_compliance where authority = 'Registrar of Companies') = 1
  and (select due_soon_count from public.dash_compliance where authority = 'GST Network') = 1
  and (select due_soon_count from public.dash_compliance where authority = 'State tax office') = 1
  and (select count(*) from public.dash_compliance) = 3
  and (select bool_and(soon_days = 14 and total_overdue = 1 and total_due_soon = 2) from public.dash_compliance));

-- ---------- EI disbursed against plan ----------
-- The sample payments, by month of this financial year (0 = April): each month
-- up to this one is Actual, later ones Planned. Commitment 60,00,000.
create temp table ei_sample (month_offset int, amount numeric);
insert into ei_sample values (0, 60000), (1, 500000), (3, 600000), (4, 800000), (6, 400000), (8, 750000), (10, 900000);
grant select on ei_sample to authenticated;
create temp view ei_expected as
  select
    (make_date(public.fy_start_year(public.today_ist()), 4, 1) + make_interval(months => month_offset))::date as month,
    amount
  from ei_sample;
grant select on ei_expected to authenticated;

select pg_temp.check('EI: last year and this year, twelve months each, so the year selector always has figures',
  (select array_agg(distinct fy_start order by fy_start) from public.dash_ei_plan)
    = array[public.fy_start_year(public.today_ist()) - 1, public.fy_start_year(public.today_ist())]
  and (select count(*) from public.dash_ei_plan) = 24
  and (select bool_and(fy_actual = 0 and fy_planned = 0) from public.dash_ei_plan
       where fy_start = public.fy_start_year(public.today_ist()) - 1));
select pg_temp.check('EI: this year has twelve months, April first, and the commitment',
  (select count(*) from public.dash_ei_plan where fy_start = public.fy_start_year(public.today_ist())) = 12
  and (select month from public.dash_ei_plan where fy_start = public.fy_start_year(public.today_ist()) and month_no = 1)
    = make_date(public.fy_start_year(public.today_ist()), 4, 1)
  and (select bool_and(commitment = 6000000) from public.dash_ei_plan));
select pg_temp.check('EI: paid and planned totals match the sample payments',
  (select sum(actual) from public.dash_ei_plan where fy_start = public.fy_start_year(public.today_ist()))
    = (select sum(amount) from ei_expected where month <= date_trunc('month', public.today_ist())::date)
  and (select sum(planned) from public.dash_ei_plan where fy_start = public.fy_start_year(public.today_ist()))
    = (select coalesce(sum(amount), 0) from ei_expected where month > date_trunc('month', public.today_ist())::date)
  and (select sum(actual) + sum(planned) from public.dash_ei_plan) = 4010000
  and (select bool_and(fy_actual = (select sum(actual) from public.dash_ei_plan where fy_start = public.fy_start_year(public.today_ist()))
                   and fy_actual + fy_planned = 4010000 and fy_no_rate_count = 0
                   and fy_percent_paid = round(100 * fy_actual / 6000000, 1))
       from public.dash_ei_plan where fy_start = public.fy_start_year(public.today_ist())));
select pg_temp.check('EI: each month matches',
  not exists (
    select 1 from public.dash_ei_plan d
    left join ei_expected e on e.month = d.month
    where d.fy_start = public.fy_start_year(public.today_ist())
      and d.actual + d.planned <> coalesce(e.amount, 0)));

-- ---------- Revenue against budget, and cash ----------
-- The sample Financials sheet runs to the end of last month (month n of the
-- year, at least April). Revenue in month g: 2,10,000 + 15,000 × (g mod 4)
-- training plus 60,000 × (g mod 3) advisory; budget 3,10,000 a month. Cash at the
-- end of month g: 9,00,000 + 15,00,000 (from May) − 20,000 × g.
create temp table fin_expected as
with s as (
  select greatest(make_date(public.fy_start_year(public.today_ist()), 4, 1),
                  date_trunc('month', public.today_ist())::date - 1) as as_of,
         public.fy_start_year(public.today_ist()) as fy
),
n as (select fy, as_of, (extract(year from as_of)::int - fy) * 12 + extract(month from as_of)::int - 3 as n from s)
select
  n.fy, n.n,
  (select sum(210000 + 15000 * (g % 4) + 60000 * (g % 3)) from generate_series(1, n.n) g) as ytd_actual,
  310000 * n.n as ytd_budget,
  310000 * 12 as full_year_budget,
  900000 + case when n.n >= 2 then 1500000 else 0 end - 20000 * n.n as cash
from n;
grant select on fin_expected to authenticated;

select pg_temp.check('revenue: year to date actual and budget, and the full-year budget',
  (select r.through_no = e.n and r.ytd_actual = e.ytd_actual and r.ytd_budget = e.ytd_budget
          and r.full_year_budget = e.full_year_budget and r.is_sample
          and r.ytd_variance = e.ytd_actual - e.ytd_budget
   from public.dash_revenue_budget r cross join fin_expected e
   where r.fy_start = e.fy and r.month_no = 1));
select pg_temp.check('revenue: twelve months; months after the sheet have budget but no actual',
  (select count(*) from public.dash_revenue_budget) = 12
  and not exists (select 1 from public.dash_revenue_budget r, fin_expected e where r.month_no > e.n and r.revenue_actual is not null)
  and not exists (select 1 from public.dash_revenue_budget where revenue_budget <> 310000));
select pg_temp.check('revenue: matches the Financials page',
  (select r.ytd_actual = f.revenue_ytd_actual and r.ytd_budget = f.revenue_ytd_budget
   from public.dash_revenue_budget r, public.financials_summary f where r.month_no = 1));
select pg_temp.check('cash: the latest month-end balance in the sheet',
  (select c.cash_balance = e.cash
          and c.cash_month = (make_date(e.fy, 4, 1) + make_interval(months => e.n - 1))::date
          and c.last_updated = (select fetched_at from public.sheet_snapshots where source = 'financials')
   from public.dash_cash c cross join fin_expected e where c.fy_start = e.fy));

-- A later year's sheet does not change this year's figures, and an archived
-- sheet is never used.
reset role;
insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name, is_sample)
select 'financials', fy_start - 1, make_date(fy_start, 3, 31), rows, 'last_year.csv', true
from public.sheet_snapshots where source = 'financials';
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('a second year: each year reads its own sheet',
  (select count(distinct fy_start) from public.dash_revenue_budget) = 2
  and (select count(*) from public.dash_cash) = 2
  and (select file_name from public.dash_cash where fy_start = (select fy from fin_expected)) = 'sample_financials.csv');
update public.sheet_snapshots set deleted_at = now() where file_name = 'last_year.csv';
select pg_temp.check('management: archived last year''s sample sheet',
  (select count(*) from public.sheet_snapshots where file_name = 'last_year.csv' and deleted_at is not null) = 1);
select pg_temp.check('an archived sheet is not used',
  (select count(*) from public.dash_cash) = 1);
reset role;

-- ---------- Team ----------
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: every dashboard view is empty, even with sample data',
  (select count(*) from public.dash_pipeline_by_stage) = 0
  and (select count(*) from public.dash_deals_needing_action) = 0
  and (select count(*) from public.dash_overdue_tasks) = 0
  and (select count(*) from public.dash_revenue_budget) = 0
  and (select count(*) from public.dash_cash) = 0
  and (select count(*) from public.dash_ei_plan) = 0
  and (select count(*) from public.dash_compliance) = 0);
reset role;

rollback;
