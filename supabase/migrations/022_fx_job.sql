-- 022 Daily exchange rate job.
--
-- A GitHub Actions job fetches US dollar and euro to rupee rates once a day
-- from Frankfurter (frankfurter.dev, European Central Bank reference rates)
-- and adds them to fx_rates. It signs in as its own job account, which:
--   * is listed in agent_accounts, not in allowed_users, so it has no role,
--     no profile and reads nothing (it is not a member);
--   * may add one kind of row to fx_rates: today's date (India time), source
--     'Frankfurter (frankfurter.dev)', and the bank's own date;
--   * may add a line to job_runs, the job's log.
-- It cannot read, change or archive anything. The service role key is never
-- used.
--
-- Rupee values use the newest US dollar rate only while it is at most two
-- days old. Older than that, fx_current falls back to the usd_inr setting
-- and says the rate is stale.

-- ---------- Job accounts ----------

create table public.agent_accounts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  job text not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint agent_accounts_email check (email = lower(btrim(email)) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' and char_length(email) <= 254),
  constraint agent_accounts_job check (job in ('fx_rates')),
  constraint agent_accounts_note check (note is null or char_length(note) <= 200)
);
comment on table public.agent_accounts is
  'Sign-in accounts for scheduled jobs. Not people: no role, no profile. Each may do one job only.';
create unique index agent_accounts_one_email on public.agent_accounts (email);
create index agent_accounts_created_by on public.agent_accounts (created_by);
select public.add_standard_triggers('public.agent_accounts');
create trigger audit after insert or update on public.agent_accounts
  for each row execute function public.audit_row();

-- A job account's email is never also a person's, and the email never changes
-- (archive the row and add a new one).
create or replace function public.agent_accounts_guard()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and (new.email, new.job) is distinct from (old.email, old.job) then
    raise exception 'ECUBE_AGENT_FIXED' using errcode = 'check_violation';
  end if;
  if new.deleted_at is null and exists (select 1 from public.allowed_users a where a.email = new.email) then
    raise exception 'ECUBE_AGENT_IS_PERSON' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.agent_accounts_guard() from public, anon, authenticated;
create trigger agent_accounts_guard before insert or update on public.agent_accounts
  for each row execute function public.agent_accounts_guard();

alter table public.agent_accounts enable row level security;
create policy "management reads job accounts"
  on public.agent_accounts for select to authenticated
  using ((select public.is_management()));
create policy "management adds job accounts"
  on public.agent_accounts for insert to authenticated
  with check ((select public.is_management()));
create policy "management archives job accounts"
  on public.agent_accounts for update to authenticated
  using ((select public.is_management()))
  with check ((select public.is_management()));
revoke all on public.agent_accounts from anon;
revoke delete, truncate on public.agent_accounts from authenticated;

-- True when the caller is a live job account for this job. Never true for a
-- person: a job account has no profile, so it is never a member.
create or replace function public.is_agent_for(job text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from auth.users u
    join public.agent_accounts a on a.email = lower(btrim(u.email)) and a.deleted_at is null
    where u.id = auth.uid() and a.job = is_agent_for.job
  ) and not public.is_member()
$$;
revoke execute on function public.is_agent_for(text) from public, anon;
grant execute on function public.is_agent_for(text) to authenticated;

-- The sign-in gate from 005, plus: an email on agent_accounts gets an account
-- (so the job can sign in with a password) but no profile and no role.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  listed public.allowed_users%rowtype;
begin
  select * into listed
  from public.allowed_users
  where email = lower(btrim(new.email))
    and deleted_at is null;

  if not found then
    if exists (select 1 from public.agent_accounts a where a.email = lower(btrim(new.email)) and a.deleted_at is null) then
      return new;
    end if;
    -- The app recognises this text and shows a plain message instead.
    raise exception 'ECUBE_EMAIL_NOT_ALLOWED'
      using hint = 'This email is not on the ECube Workspace allowed list.';
  end if;

  insert into public.profiles (id, email, name)
  values (new.id, listed.email, listed.name)
  on conflict (id) do nothing;

  return new;
end;
$$;
revoke execute on function public.handle_new_user() from public, anon, authenticated;

-- ---------- Exchange rates: euro too, and the bank's own date ----------

alter table public.fx_rates drop constraint fx_rates_pair;
alter table public.fx_rates
  add constraint fx_rates_pair check (base in ('USD', 'EUR') and quote = 'INR'),
  add column reference_date date,
  add constraint fx_rates_reference check (reference_date is null or reference_date <= rate_date);
comment on column public.fx_rates.reference_date is
  'The date the bank published the rate (for the daily job: the European Central Bank date). Null for rates typed by hand.';

-- The text the job writes as its source; screens show it next to rupee values.
create or replace function public.fx_job_source()
returns text
language sql
immutable
set search_path = ''
as $$ select 'Frankfurter (frankfurter.dev)'::text $$;

-- The guard from 014, plus: the job account may add today's Frankfurter rows
-- only; the bank date is part of a saved rate and is never edited.
create or replace function public.fx_rates_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  agent boolean := current_user in ('authenticated', 'anon') and (select public.is_agent_for('fx_rates'));
begin
  if current_user in ('authenticated', 'anon') and not (select public.is_management()) and not (agent and tg_op = 'INSERT') then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'INSERT' then
    if new.rate_date > public.today_ist() then
      raise exception 'ECUBE_RATE_FUTURE' using errcode = 'check_violation';
    end if;
    if agent and not coalesce(public.is_management(), false) then
      if new.rate_date <> public.today_ist() or new.source <> public.fx_job_source()
         or new.reference_date is null or new.reference_date < public.today_ist() - 10
         or new.deleted_at is not null then
        raise exception 'ECUBE_RATE_JOB_ROW' using errcode = 'check_violation';
      end if;
    end if;
    new.fetched_at := now();
  elsif (new.rate_date, new.base, new.quote, new.rate, new.source, new.fetched_at, new.reference_date)
        is distinct from (old.rate_date, old.base, old.quote, old.rate, old.source, old.fetched_at, old.reference_date) then
    raise exception 'ECUBE_RATE_FIXED' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;

create policy "rate job adds today's rates"
  on public.fx_rates for insert to authenticated
  with check (
    (select public.is_agent_for('fx_rates'))
    and rate_date = (select public.today_ist())
    and source = (select public.fx_job_source())
    and reference_date is not null
    and deleted_at is null);

-- ---------- Job runs ----------

create table public.job_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null,
  ran_at timestamptz not null default now(),
  ok boolean not null,
  message text not null,
  reference_date date,
  rows_added smallint not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint job_runs_job check (job in ('fx_rates')),
  constraint job_runs_message check (btrim(message) <> '' and char_length(message) <= 500),
  constraint job_runs_rows check (rows_added between 0 and 10)
);
comment on table public.job_runs is
  'One line per run of a scheduled job: when, whether it worked, and what it said. Added only by the job account; never changed.';
create index job_runs_job_time on public.job_runs (job, ran_at desc);
create index job_runs_created_by on public.job_runs (created_by);

-- The time and the author come from the database, not the job.
create or replace function public.job_runs_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.ran_at := now();
  new.created_at := now();
  new.created_by := auth.uid();
  new.deleted_at := null;
  return new;
end;
$$;
revoke execute on function public.job_runs_stamp() from public, anon, authenticated;
create trigger job_runs_stamp before insert on public.job_runs
  for each row execute function public.job_runs_stamp();

alter table public.job_runs enable row level security;
create policy "members read job runs"
  on public.job_runs for select to authenticated
  using ((select public.is_member()));
create policy "job accounts add their own runs"
  on public.job_runs for insert to authenticated
  with check ((select public.is_agent_for(job)));
revoke all on public.job_runs from anon;
revoke update, delete, truncate on public.job_runs from authenticated;
grant select, insert on public.job_runs to authenticated;

-- ---------- The rate in use ----------

-- As in 014, with three changes: the newest US dollar row is used only while
-- it is at most two days old (else the usd_inr setting, else the old row);
-- stale says the newest row is older than that; and the newest row's date,
-- source and bank date are given. The first three columns are unchanged.
create or replace view public.fx_current
with (security_invoker = true)
as
with latest as (
  select r.rate, r.rate_date, r.source, r.reference_date
  from public.fx_rates r
  where r.base = 'USD' and r.quote = 'INR' and r.deleted_at is null
  order by r.rate_date desc, r.fetched_at desc
  limit 1
),
setting as (
  select (s.value #>> '{}')::numeric as rate, (s.updated_at at time zone 'Asia/Kolkata')::date as as_of
  from public.settings s
  where s.key = 'usd_inr' and jsonb_typeof(s.value) = 'number'
),
pick as (
  select l.*, s.rate as setting_rate, s.as_of as setting_as_of,
    l.rate is not null and l.rate_date >= public.today_ist() - 2 as fresh,
    l.rate is not null and l.rate_date < public.today_ist() - 2 as stale
  from (select 1) one
  left join latest l on true
  left join setting s on true
)
select
  case when p.fresh then p.rate else coalesce(p.setting_rate, p.rate) end as rate,
  case when p.fresh then 'rates' when p.setting_rate is not null then 'setting' when p.rate is not null then 'rates' end as source,
  case when p.fresh then p.rate_date when p.setting_rate is not null then p.setting_as_of else p.rate_date end as as_of,
  coalesce(p.stale, false) as stale,
  p.rate_date as latest_date,
  p.source as latest_source,
  p.reference_date as latest_reference_date
from pick p;
grant select on public.fx_current to authenticated;
