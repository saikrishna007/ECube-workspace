-- 027: tighten table rights (final review, Prompt 26: R4 and R8).
--
-- 1. Supabase gives signed-in people every table right by default, including
--    TRUNCATE (empty a whole table), DELETE, REFERENCES and TRIGGER. Row level
--    security already stops deletes, but TRUNCATE ignores row level security.
--    The app never deletes (it archives with deleted_at), so these rights are
--    taken away on every table and view in public, for signed-in and
--    signed-out people alike. Functions that run with owner rights are not
--    affected. Tables made later start without them too.
-- 2. job_runs: everyone still reads the daily exchange rate job's lines (the
--    dashboard warning needs them); any other job's lines are for management
--    only, so a future job that writes more cannot show it to the team.
--
-- Nothing else changes. Checks: supabase/tests/rls_checks.sql, section 027.

-- ---------- 1. No truncate, delete, references or trigger rights ----------

revoke truncate, delete, references, trigger on all tables in schema public from authenticated, anon;

alter default privileges in schema public revoke truncate, delete, references, trigger on tables from authenticated, anon;

-- ---------- 2. job_runs: other jobs' lines for management only ----------

drop policy "members read job runs" on public.job_runs;
create policy "members read the rate job, management reads all"
  on public.job_runs for select to authenticated
  using (
    (job = 'fx_rates' and (select public.is_member()))
    or (select public.is_management())
  );
