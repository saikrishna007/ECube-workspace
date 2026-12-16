-- 024 Outside watcher: fetch results and source health (Prompt 24b).
--
-- The watcher job (scripts/watcher, src/lib/watcherJob.ts) now reads each
-- switched-on source once a day and writes one source_status line per source.
-- This adds what that line records, and makes source_health say plainly how
-- each source is doing:
--   * entries_seen: how many entries the feed held;
--   * newest_entry_at: the date of the newest entry;
--   * robots_blocked: the site blocked its robots rules file, so the
--     published feed was read without rules (decision of 16 Dec 2026);
--   * outcome: ok, quiet, blocked (robots rules forbid it), fetch_failed or
--     bad_feed (malformed, nothing saved).
--
-- source_health adds, for management:
--   * last_success_at is now the latest success over all runs, so one failed
--     run does not hide when the source last worked;
--   * newest_entry_at over all runs;
--   * quiet: nothing new for longer than the frequency allows (daily 4 days,
--     weekly 10), judged on every run so far, so an empty feed counts too;
--   * late: switched on but no run for more than 26 hours (the job stopped);
--   * state: off, not_run, failing, quiet or working.
--
-- No new access: the watcher still only adds status lines and reads nothing
-- back; management reads; the team sees nothing.

alter table public.source_status
  add column entries_seen integer not null default 0,
  add column newest_entry_at timestamptz,
  add column robots_blocked boolean not null default false,
  add column outcome text;

alter table public.source_status
  add constraint source_status_entries check (entries_seen between 0 and 10000),
  add constraint source_status_outcome check (outcome is null or outcome in ('ok', 'quiet', 'blocked', 'fetch_failed', 'bad_feed')),
  add constraint source_status_outcome_error check (
    outcome is null
    or (outcome = 'ok' and last_error is null)
    or (outcome <> 'ok' and last_error is not null));

comment on column public.source_status.entries_seen is 'How many entries the feed held on this run.';
comment on column public.source_status.newest_entry_at is 'Date of the newest entry in the feed on this run.';
comment on column public.source_status.robots_blocked is 'The site blocked its robots rules file; the published feed was read without rules.';
comment on column public.source_status.outcome is 'ok, quiet, blocked (robots rules forbid it), fetch_failed or bad_feed.';

-- A feed cannot report an entry dated in the future (beyond a day of clock
-- slack). ran_at now uses the wall clock, so lines added one after another
-- in one transaction still have an order.
create or replace function public.source_status_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.ran_at := clock_timestamp();
  new.created_at := now();
  new.created_by := auth.uid();
  new.deleted_at := null;
  if new.last_success_at is not null and new.last_success_at > now() then
    new.last_success_at := now();
  end if;
  if new.newest_entry_at is not null and new.newest_entry_at > now() + interval '1 day' then
    new.newest_entry_at := null;
  end if;
  return new;
end;
$$;
revoke execute on function public.source_status_stamp() from public, anon, authenticated;

-- How long a source may be silent before it is quiet.
create or replace function public.source_quiet_allowance(p_frequency text)
returns interval
language sql
immutable
set search_path = ''
as $$
  select case p_frequency when 'weekly' then interval '10 days' else interval '4 days' end;
$$;
comment on function public.source_quiet_allowance(text) is
  'How long a source may give nothing new before it is quiet: daily 4 days, weekly 10 days.';

create or replace view public.source_health
with (security_invoker = true)
as
select
  s.id as source_id, s.name, s.area, s.url, s.kind, s.frequency, s.enabled, s.terms_checked_on,
  st.ran_at, hist.last_success_at, st.last_error, st.items_last_run,
  st.entries_seen, hist.newest_entry_at, st.robots_blocked, st.outcome,
  q.quiet, l.late,
  case
    when not s.enabled then 'off'
    when st.ran_at is null then 'not_run'
    when l.late then 'failing'
    when st.outcome in ('blocked', 'fetch_failed', 'bad_feed') then 'failing'
    when st.outcome is null and st.last_error is not null then 'failing'
    when q.quiet then 'quiet'
    else 'working'
  end as state
from public.external_sources s
left join lateral (
  select x.ran_at, x.last_error, x.items_last_run, x.entries_seen, x.robots_blocked, x.outcome
  from public.source_status x
  where x.source_id = s.id and x.deleted_at is null
  order by x.ran_at desc
  limit 1
) st on true
left join lateral (
  select max(x.last_success_at) as last_success_at,
         max(x.newest_entry_at) as newest_entry_at,
         min(x.ran_at) as first_run_at
  from public.source_status x
  where x.source_id = s.id and x.deleted_at is null
) hist on true
cross join lateral (
  select (s.enabled and st.ran_at is not null
          and coalesce(hist.newest_entry_at, hist.first_run_at) < now() - public.source_quiet_allowance(s.frequency)) as quiet
) q
cross join lateral (
  select (s.enabled and st.ran_at is not null and st.ran_at < now() - interval '26 hours') as late
) l
where s.deleted_at is null;
comment on view public.source_health is
  'Each live source with its newest run, when it last worked, its newest entry, and a plain state: off, not_run, failing, quiet or working. Management only (rows follow external_sources).';
grant select on public.source_health to authenticated;
