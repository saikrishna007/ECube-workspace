-- Speed checks: every list query the screens make, on 3,000 sample rows, as
-- management and as a team member, straight after loading (before the
-- database has gathered statistics, the worst case). Each must finish in
-- under 2 seconds. Run with: npm run test:speed (local Postgres only).
-- Everything happens in one transaction that is rolled back.

\set ON_ERROR_STOP on
begin;

-- The helper functions below are temporary and are run as each role. Since
-- migration 019, new functions are closed to everyone by default, so open
-- this session's temporary ones (undone by the rollback at the end).
create temp table helpers_open (x int);
do $$ begin
  execute format('alter default privileges in schema %I grant execute on functions to public', pg_my_temp_schema()::regnamespace);
end $$;

insert into public.allowed_users (email, name, role) values
  ('mgmt.sample@gmail.com', 'Mgmt Sample', 'management'),
  ('team.sample@gmail.com', 'Team Sample', 'team');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'mgmt.sample@gmail.com'),
  ('00000000-0000-0000-0000-00000000000b', 'team.sample@gmail.com');

\ir perf_seed.sql

create function pg_temp.timed(who text, label text, q text) returns void language plpgsql as $$
declare t0 timestamptz := clock_timestamp(); n bigint; chars bigint; ms numeric;
begin
  -- Turning each row into text makes the database work out every column,
  -- as the screens need, rather than only counting rows.
  execute format('select count(*), coalesce(sum(length(s::text)), 0) from (%s) s', q) into n, chars;
  ms := round(extract(epoch from clock_timestamp() - t0) * 1000, 1);
  if ms >= 2000 then raise exception 'SLOW: % % took % ms (% rows)', who, label, ms, n; end if;
  raise notice 'FAST: % % % ms (% rows)', who, label, ms, n;
end $$;

create temp table speed_queries (label text, q text);
grant select on speed_queries to public;
insert into speed_queries values
  ('CB board and list', $q$select * from public.engagement_list where track = 'cb' and deleted_at is null order by company_name$q$),
  ('SEM list', $q$select * from public.engagement_list where track = 'sem' and deleted_at is null order by company_name$q$),
  ('Companies', $q$select * from public.company_summary where deleted_at is null order by name$q$),
  ('Review contacts', $q$select * from public.contacts where deleted_at is null and (last_contacted_at is null or last_contacted_at < now() - interval '6 months')$q$),
  ('Engagement trail', $q$select * from public.activities where engagement_id = (select id from public.engagements where name = 'Speed sample 7') order by date desc$q$),
  ('Weekly log', $q$select * from public.activity_list where date between current_date - 7 and current_date + 7$q$),
  ('Meetings', $q$select * from public.activity_list where type in ('meeting', 'call', 'bd_call') order by date desc$q$),
  ('Personal tasks', $q$select * from public.task_list where deleted_at is null$q$),
  ('Today: tasks', $q$select * from public.today_tasks$q$),
  ('Today: stale engagements', $q$select * from public.today_stale_engagements$q$),
  ('Today: meetings without notes', $q$select * from public.today_meetings_without_notes$q$),
  ('Archived records', $q$select * from public.archived_records$q$),
  ('Admin history', $q$select * from public.audit_list where table_name in ('allowed_users', 'settings', 'reassign', 'import_batches') order by changed_at desc limit 200$q$),
  ('Import log', $q$select * from public.import_list$q$),
  ('Monday review: pipeline by stage', $q$select * from public.dash_pipeline_by_stage$q$),
  ('Monday review: deals needing action', $q$select * from public.dash_deals_needing_action$q$),
  ('Monday review: overdue tasks', $q$select * from public.dash_overdue_tasks$q$),
  ('Monday review: revenue', $q$select * from public.dash_revenue_budget where fy_start = public.fy_start_year(current_date)$q$),
  ('Monday review: cash', $q$select * from public.dash_cash$q$),
  ('Monday review: EI', $q$select * from public.dash_ei_plan where fy_start = public.fy_start_year(current_date)$q$),
  ('Monday review: compliance', $q$select * from public.dash_compliance$q$),
  ('Search: a common word', $q$select * from public.search_all('sample')$q$),
  ('Search: a misspelt name', $q$select * from public.search_all('Samplle Compny')$q$),
  ('Search: one company', $q$select * from public.search_all('Speed Sample Company 2999')$q$),
  ('Search: an email address', $q$select * from public.search_all('speed.sample.1500@example.com')$q$),
  ('Search: a word that matches nothing', $q$select * from public.search_all('Zzyzx')$q$),
  ('Close match while adding a company', $q$select * from public.similar_companies('Speed Sample Compny 12', null)$q$),
  ('Monday review: every tile at once', $q$select 1 from public.dash_pipeline_by_stage union all select 1 from public.dash_deals_needing_action
     union all select 1 from public.dash_overdue_tasks union all select 1 from public.dash_revenue_budget union all select 1 from public.dash_cash
     union all select 1 from public.dash_ei_plan union all select 1 from public.dash_compliance$q$),
  ('Financials summary', $q$select * from public.financials_summary$q$),
  ('Monthly check: weekly use', $q$select * from public.usage_weekly$q$),
  ('Saved views on a list', $q$select * from public.saved_views where page = '/cb' and deleted_at is null$q$);

create function pg_temp.run_as(uid uuid, who text) returns void language plpgsql as $$
declare r record;
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
  for r in select * from speed_queries loop
    perform pg_temp.timed(who, r.label, r.q);
  end loop;
  execute 'reset role';
end $$;

set local statement_timeout = '10s';
select pg_temp.run_as('00000000-0000-0000-0000-00000000000a', 'management');
select pg_temp.run_as('00000000-0000-0000-0000-00000000000b', 'team');

rollback;
