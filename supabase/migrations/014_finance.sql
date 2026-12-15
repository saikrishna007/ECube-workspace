-- 014 Finance: sheet snapshots, Financials, Statement of accounts and exchange rates.
--
-- Finance figures come from the finance owner's Google Sheets. Management
-- uploads a CSV export of a sheet; each upload is saved as a dated snapshot
-- and older snapshots are kept. Screens use the newest live snapshot of each
-- sheet. Nothing here is real data: the layouts follow the SPOC's demo until
-- the finance owner shares the real sheets (docs/PROGRESS.md).
--
-- Access (agreed with the user, Prompt 12):
--   * Financials snapshots: every member reads them.
--   * Statement of accounts snapshots: management only, from the table and
--     from every view (each repeats the management check).
--   * Only management uploads, and an upload is never edited: it can only be
--     archived (taken out of use) or brought back.
--   * Exchange rates: every member reads them; management adds and archives.
--
-- Totals (gross profit, EBITDA, year to date, variance) are worked out in the
-- views below and never stored. Costs are entered as positive numbers and
-- are subtracted (shown in brackets). Variance is actual minus budget on
-- these signed figures, so a negative variance is always unfavourable.

-- ---------- Setting: when a snapshot counts as old ----------

insert into public.settings (key, value, description) values
  ('snapshot_stale_days', '35', 'Finance figures older than this many days show a warning banner');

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
  if new.key in ('stale_days', 'ageing_days', 'due_soon_days', 'meeting_notes_days', 'contact_review_months', 'snapshot_stale_days') then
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

-- ---------- Exchange rates ----------
-- Entered by hand on Admin, Settings for now; a daily fetch comes later.

create table public.fx_rates (
  id uuid primary key default gen_random_uuid(),
  rate_date date not null,
  base text not null default 'USD',
  quote text not null default 'INR',
  rate numeric(12, 4) not null,
  source text not null default 'Entered by hand',
  fetched_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint fx_rates_pair check (base = 'USD' and quote = 'INR'),
  constraint fx_rates_rate check (rate > 0 and rate < 1000),
  constraint fx_rates_source check (btrim(source) <> '' and char_length(source) <= 120)
);
create unique index fx_rates_one_per_day on public.fx_rates (base, quote, rate_date) where deleted_at is null;
create index fx_rates_created_by on public.fx_rates (created_by);
select public.add_standard_triggers('public.fx_rates');
create trigger audit after insert or update on public.fx_rates
  for each row execute function public.audit_row();

-- A rate cannot be dated in the future, and a saved rate is never edited:
-- archive it and add the right one.
create or replace function public.fx_rates_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') and not (select public.is_management()) then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'INSERT' then
    if new.rate_date > public.today_ist() then
      raise exception 'ECUBE_RATE_FUTURE' using errcode = 'check_violation';
    end if;
    new.fetched_at := now();
  elsif (new.rate_date, new.base, new.quote, new.rate, new.source, new.fetched_at)
        is distinct from (old.rate_date, old.base, old.quote, old.rate, old.source, old.fetched_at) then
    raise exception 'ECUBE_RATE_FIXED' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger fx_rates_guard before insert or update on public.fx_rates
  for each row execute function public.fx_rates_guard();

alter table public.fx_rates enable row level security;
create policy "members read exchange rates"
  on public.fx_rates for select to authenticated
  using ((select public.is_member()));
create policy "management adds exchange rates"
  on public.fx_rates for insert to authenticated
  with check ((select public.is_management()));
create policy "management archives exchange rates"
  on public.fx_rates for update to authenticated
  using ((select public.is_management()))
  with check ((select public.is_management()));

-- The US dollar to rupee rate in use: the newest stored rate, else the usd_inr
-- setting. Always one row; rate is null when neither is set. source says
-- which one ('rates' or 'setting') and as_of its date.
create view public.fx_current
with (security_invoker = true)
as
with latest as (
  select r.rate, r.rate_date
  from public.fx_rates r
  where r.base = 'USD' and r.quote = 'INR' and r.deleted_at is null
  order by r.rate_date desc, r.fetched_at desc
  limit 1
),
setting as (
  select (s.value #>> '{}')::numeric as rate, (s.updated_at at time zone 'Asia/Kolkata')::date as as_of
  from public.settings s
  where s.key = 'usd_inr' and jsonb_typeof(s.value) = 'number'
)
select
  coalesce(l.rate, s.rate) as rate,
  case when l.rate is not null then 'rates' when s.rate is not null then 'setting' end as source,
  case when l.rate is not null then l.rate_date else s.as_of end as as_of
from (select 1) one
left join latest l on true
left join setting s on true;

-- Rupee figures in CB, SEM and EI now use that rate. Same columns as before.
create or replace view public.engagement_list
with (security_invoker = true)
as
with limits as (
  select
    coalesce((select (value #>> '{}')::integer from public.settings where key = 'ageing_days'), 7) as ageing_days,
    coalesce((select (value #>> '{}')::integer from public.settings where key = 'stale_days'), 14) as stale_days,
    (select rate from public.fx_current) as usd_inr
)
select
  e.id, e.company_id, e.track, e.name, e.type, e.stage_id, e.owner_id, e.amount, e.currency, e.summary,
  e.next_action, e.next_action_date, e.delivery_date, e.payment_status, e.country, e.instrument, e.size,
  e.size_currency, e.exchange, e.links, e.last_touched_at, e.snoozed_until, e.snooze_reason,
  e.created_at, e.updated_at, e.created_by, e.deleted_at,
  c.name as company_name,
  p.name as owner_name,
  s.name as stage_name,
  s.position as stage_position,
  s.is_terminal as stage_is_terminal,
  (now() at time zone 'Asia/Kolkata')::date - (e.last_touched_at at time zone 'Asia/Kolkata')::date as days_since_touch,
  public.freshness_of(e.last_touched_at, e.snoozed_until, s.is_terminal, now(), l.ageing_days, l.stale_days) as freshness,
  (e.snoozed_until is not null and e.snoozed_until >= public.today_ist()) as is_snoozed,
  case
    when e.amount is null then null
    when e.currency = 'INR' then e.amount
    else e.amount * l.usd_inr
  end as amount_inr,
  e.import_id
from public.engagements e
join public.companies c on c.id = e.company_id
join public.profiles p on p.id = e.owner_id
join public.stages s on s.id = e.stage_id
cross join limits l;

create or replace view public.ei_list
with (security_invoker = true)
as
with rate as (
  select (select rate from public.fx_current) as usd_inr
)
select
  d.*,
  public.fy_start_year(d.month) as fy_start,
  case when d.currency = 'INR' then d.amount else d.amount * r.usd_inr end as amount_inr
from public.ei_disbursements d
cross join rate r
where (select public.is_management());

grant select on public.fx_current to authenticated;

-- ---------- Sheet snapshots ----------
-- rows holds the sheet, checked and tidied by the upload screen and checked
-- again here. One object per sheet row:
--   {"group": ..., "name": ..., "type": ..., "value": number|null,
--    "months": [12 numbers or nulls, April first]}
-- Statement of accounts groups: revenue, cost_of_delivery, operating_expenses
--   (type actual or budget, amounts zero or more), and bank (name
--   opening_balance, equity_raised or closing_balance, type actual).
-- Financials groups: revenue (by business unit), ebitda, cash_balance
--   (month-end), confirmed_pipeline (one figure, in value) and deal
--   (a confirmed deal: name = company, type = engagement name or empty,
--   value = rupees).

create table public.sheet_snapshots (
  id uuid primary key default gen_random_uuid(),
  source text not null,
  fy_start integer not null,
  as_of date not null,
  rows jsonb not null,
  file_name text not null,
  is_sample boolean not null default false,
  fetched_at timestamptz not null default now(),
  uploaded_by uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint sheet_snapshots_source check (source in ('financials', 'statement_of_accounts')),
  constraint sheet_snapshots_fy check (fy_start between 2000 and 2100),
  constraint sheet_snapshots_as_of check (as_of >= make_date(fy_start, 4, 1)),
  constraint sheet_snapshots_file check (btrim(file_name) <> '' and char_length(file_name) <= 200)
);
create index sheet_snapshots_uploaded_by on public.sheet_snapshots (uploaded_by);
create index sheet_snapshots_created_by on public.sheet_snapshots (created_by);
create index sheet_snapshots_current on public.sheet_snapshots (source, fy_start desc, as_of desc, fetched_at desc) where deleted_at is null;
select public.add_standard_triggers('public.sheet_snapshots');
-- Only archive and restore are recorded: the upload itself records who and when,
-- and copying every figure into the history would double the data.
create trigger audit after update on public.sheet_snapshots
  for each row execute function public.audit_row();

-- What is wrong with a snapshot's rows, or null when they are fine. Pure: it
-- reads no table. The upload screen runs the same rules first and names the
-- CSV column; this is the lock.
create or replace function public.snapshot_rows_problem(src text, data jsonb, fy integer, as_of date)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  e jsonb;
  m jsonb;
  i integer := 0;
  g text;
  nm text;
  tp text;
  last_month integer;
  k integer;
  seen text[] := '{}';
  key text;
  pipelines integer := 0;
begin
  if jsonb_typeof(data) <> 'array' or jsonb_array_length(data) = 0 then
    return 'no rows';
  end if;
  if jsonb_array_length(data) > 500 then
    return 'too many rows';
  end if;
  -- Months after the snapshot date cannot have actual figures.
  last_month := (extract(year from as_of)::integer - fy) * 12 + extract(month from as_of)::integer - 3;

  for e in select value from jsonb_array_elements(data) loop
    i := i + 1;
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'months') is distinct from 'array'
       or jsonb_array_length(e -> 'months') <> 12 then
      return format('row %s: not in the agreed shape', i);
    end if;
    if exists (select 1 from jsonb_object_keys(e) x where x not in ('group', 'name', 'type', 'value', 'months')) then
      return format('row %s: unknown field', i);
    end if;
    g := e ->> 'group';
    nm := nullif(btrim(coalesce(e ->> 'name', '')), '');
    tp := nullif(btrim(coalesce(e ->> 'type', '')), '');
    if coalesce(char_length(nm), 0) > 200 or coalesce(char_length(tp), 0) > 200 then
      return format('row %s: text too long', i);
    end if;
    if jsonb_typeof(e -> 'value') not in ('number', 'null') and e ? 'value' then
      return format('row %s: value is not a number', i);
    end if;
    k := 0;
    for m in select value from jsonb_array_elements(e -> 'months') loop
      k := k + 1;
      if jsonb_typeof(m) not in ('number', 'null') then
        return format('row %s: month %s is not a number', i, k);
      end if;
      if jsonb_typeof(m) = 'number' and tp = 'actual' and k > last_month then
        return format('row %s: actual figure after the snapshot date', i);
      end if;
    end loop;

    if src = 'statement_of_accounts' then
      if g not in ('revenue', 'cost_of_delivery', 'operating_expenses', 'bank') then
        return format('row %s: unknown section', i);
      end if;
      if nm is null then return format('row %s: line needed', i); end if;
      if g = 'bank' then
        if nm not in ('opening_balance', 'equity_raised', 'closing_balance') or tp is distinct from 'actual' then
          return format('row %s: bank lines are opening_balance, equity_raised or closing_balance, actual', i);
        end if;
      elsif tp is null or tp not in ('actual', 'budget') then
        return format('row %s: type must be actual or budget', i);
      end if;
      if lower(nm) ~ '^(total|gross profit|ebitda|net )' then
        return format('row %s: totals are worked out, not uploaded', i);
      end if;
      if jsonb_typeof(e -> 'value') = 'number' then
        return format('row %s: value is not used in this sheet', i);
      end if;
      if (g <> 'bank' or nm = 'equity_raised')
         and exists (select 1 from jsonb_array_elements(e -> 'months') x where jsonb_typeof(x) = 'number' and (x #>> '{}')::numeric < 0) then
        return format('row %s: amounts must be zero or more', i);
      end if;
    elsif src = 'financials' then
      if g not in ('revenue', 'ebitda', 'cash_balance', 'confirmed_pipeline', 'deal') then
        return format('row %s: unknown measure', i);
      end if;
      if g in ('revenue', 'ebitda', 'cash_balance') then
        if jsonb_typeof(e -> 'value') = 'number' then
          return format('row %s: value is only for pipeline and deals', i);
        end if;
        if g = 'revenue' and nm is null then return format('row %s: business unit needed', i); end if;
        if g <> 'revenue' and nm is not null then return format('row %s: name is not used for this measure', i); end if;
        if g = 'cash_balance' and tp is distinct from 'actual' then return format('row %s: cash balance is actual only', i); end if;
        if g <> 'cash_balance' and (tp is null or tp not in ('actual', 'budget')) then
          return format('row %s: type must be actual or budget', i);
        end if;
        if g = 'revenue' and exists (select 1 from jsonb_array_elements(e -> 'months') x where jsonb_typeof(x) = 'number' and (x #>> '{}')::numeric < 0) then
          return format('row %s: amounts must be zero or more', i);
        end if;
      else
        if nm is null then return format('row %s: name needed', i); end if;
        if jsonb_typeof(e -> 'value') is distinct from 'number' or (e ->> 'value')::numeric < 0 then
          return format('row %s: value needed, zero or more', i);
        end if;
        if exists (select 1 from jsonb_array_elements(e -> 'months') x where jsonb_typeof(x) = 'number') then
          return format('row %s: months are not used for this measure', i);
        end if;
        if g = 'confirmed_pipeline' then
          if tp is not null then return format('row %s: type is not used for this measure', i); end if;
          pipelines := pipelines + 1;
          if pipelines > 1 then return format('row %s: only one confirmed pipeline row', i); end if;
        end if;
      end if;
    else
      return 'unknown sheet';
    end if;

    key := lower(g || '|' || coalesce(nm, '') || '|' || coalesce(tp, ''));
    if key = any (seen) then
      return format('row %s: repeated', i);
    end if;
    seen := seen || key;
  end loop;
  return null;
end;
$$;

-- An upload is checked, stamped with who and when, and then never edited:
-- only deleted_at may change (archive or bring back).
create or replace function public.sheet_snapshots_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  problem text;
begin
  -- Refuse anyone signed in who is not management before any other check, so
  -- nobody else learns why figures would be refused. (The table rules refuse
  -- them too; the project owner running a seed script is not affected.)
  if current_user in ('authenticated', 'anon') and not (select public.is_management()) then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  if tg_op = 'INSERT' then
    if new.as_of > public.today_ist() then
      raise exception 'ECUBE_SNAPSHOT_FUTURE' using errcode = 'check_violation';
    end if;
    if new.as_of > make_date(new.fy_start + 1, 3, 31) + 366 then
      raise exception 'ECUBE_SNAPSHOT_DATE' using errcode = 'check_violation';
    end if;
    problem := public.snapshot_rows_problem(new.source, new.rows, new.fy_start, new.as_of);
    if problem is not null then
      raise exception 'ECUBE_SNAPSHOT_ROWS' using errcode = 'check_violation', detail = problem;
    end if;
    new.uploaded_by := auth.uid();
    new.fetched_at := now();
  elsif (new.source, new.fy_start, new.as_of, new.rows, new.file_name, new.is_sample, new.fetched_at, new.uploaded_by)
        is distinct from (old.source, old.fy_start, old.as_of, old.rows, old.file_name, old.is_sample, old.fetched_at, old.uploaded_by) then
    raise exception 'ECUBE_SNAPSHOT_FIXED' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
create trigger sheet_snapshots_guard before insert or update on public.sheet_snapshots
  for each row execute function public.sheet_snapshots_guard();

alter table public.sheet_snapshots enable row level security;
create policy "members read Financials; management reads all snapshots"
  on public.sheet_snapshots for select to authenticated
  using ((select public.is_member()) and (source = 'financials' or (select public.is_management())));
create policy "management uploads snapshots"
  on public.sheet_snapshots for insert to authenticated
  with check ((select public.is_management()));
create policy "management archives snapshots"
  on public.sheet_snapshots for update to authenticated
  using ((select public.is_management()))
  with check ((select public.is_management()));

-- ---------- Rules used by the views ----------

-- Two figures disagree when they differ by a rupee or more once rounded to the
-- rupee. A missing figure is not a disagreement.
create or replace function public.figures_disagree(a numeric, b numeric)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select a is not null and b is not null and round(a) <> round(b);
$$;

-- ---------- Views: the newest snapshot of each sheet ----------
-- All views run as the person asking, so the table rules above apply; the
-- Statement of accounts views also repeat the management check.

-- through_no: the last month (1 = April) with an actual revenue or cost
-- figure. Year to date means April to that month, for actual and budget alike.
create view public.snapshot_current
with (security_invoker = true)
as
with live as (
  select distinct on (s.source) s.*
  from public.sheet_snapshots s
  where s.deleted_at is null
  order by s.source, s.fy_start desc, s.as_of desc, s.fetched_at desc
),
lim as (
  select coalesce((select (value #>> '{}')::integer from public.settings where key = 'snapshot_stale_days'), 35) as stale_days
)
select
  l.id, l.source, l.fy_start, l.as_of, l.fetched_at, l.file_name, l.is_sample, l.uploaded_by,
  p.name as uploaded_by_name,
  t.through_no,
  case when t.through_no is not null then (make_date(l.fy_start, 4, 1) + make_interval(months => t.through_no - 1))::date end as through_month,
  public.today_ist() - l.as_of as age_days,
  lim.stale_days,
  (public.today_ist() - l.as_of) > lim.stale_days as is_stale
from live l
cross join lim
left join public.profiles p on p.id = l.uploaded_by
cross join lateral (
  select max(m.n)::integer as through_no
  from jsonb_array_elements(l.rows) e
  cross join lateral jsonb_array_elements(e -> 'months') with ordinality m(v, n)
  where e ->> 'type' = 'actual'
    and e ->> 'group' in ('revenue', 'cost_of_delivery', 'operating_expenses')
    and jsonb_typeof(m.v) = 'number'
) t;

-- Every filled cell of the current snapshots, one row per line and month.
-- signed: costs negative, everything else as entered.
create view public.snapshot_values
with (security_invoker = true)
as
select
  c.id as snapshot_id, c.source, c.fy_start, c.through_no,
  e.n::integer as line_no,
  e.v ->> 'group' as grp,
  nullif(btrim(coalesce(e.v ->> 'name', '')), '') as name,
  nullif(btrim(coalesce(e.v ->> 'type', '')), '') as type,
  m.n::integer as month_no,
  (make_date(c.fy_start, 4, 1) + make_interval(months => m.n::integer - 1))::date as month,
  (m.v #>> '{}')::numeric as amount,
  case when e.v ->> 'group' in ('cost_of_delivery', 'operating_expenses')
    then -(m.v #>> '{}')::numeric else (m.v #>> '{}')::numeric end as signed
from public.snapshot_current c
join public.sheet_snapshots s on s.id = c.id
cross join lateral jsonb_array_elements(s.rows) with ordinality e(v, n)
cross join lateral jsonb_array_elements(e.v -> 'months') with ordinality m(v, n)
where jsonb_typeof(m.v) = 'number';

-- ---------- Statement of accounts (management only) ----------

-- One row per line: actual by month, year to date actual and budget,
-- the full-year budget and the variance, all signed.
create view public.soa_lines
with (security_invoker = true)
as
with c as (select through_no from public.snapshot_current where source = 'statement_of_accounts'),
v as (select * from public.snapshot_values where source = 'statement_of_accounts' and grp <> 'bank'),
keys as (select grp, name, min(line_no) as line_no from v group by grp, name),
figures as (
  select
    k.grp as section, k.name as line, k.line_no,
    array(select (select sum(x.signed) from v x where x.grp = k.grp and x.name = k.name and x.type = 'actual' and x.month_no = g)
          from generate_series(1, 12) g order by g) as actual_months,
    array(select (select sum(x.signed) from v x where x.grp = k.grp and x.name = k.name and x.type = 'budget' and x.month_no = g)
          from generate_series(1, 12) g order by g) as budget_months,
    (select sum(x.signed) from v x where x.grp = k.grp and x.name = k.name and x.type = 'actual' and x.month_no <= c.through_no) as ytd_actual,
    (select sum(x.signed) from v x where x.grp = k.grp and x.name = k.name and x.type = 'budget' and x.month_no <= c.through_no) as ytd_budget,
    (select sum(x.signed) from v x where x.grp = k.grp and x.name = k.name and x.type = 'budget') as full_year_budget
  from keys k cross join c
)
select f.*,
  case when f.ytd_budget is null then null else coalesce(f.ytd_actual, 0) - f.ytd_budget end as variance
from figures f
where (select public.is_management());

-- Totals, worked out from the lines: total revenue, total cost of delivery,
-- gross profit, total operating expenses and EBITDA.
create view public.soa_totals
with (security_invoker = true)
as
with c as (select through_no from public.snapshot_current where source = 'statement_of_accounts'),
v as (select * from public.snapshot_values where source = 'statement_of_accounts' and grp <> 'bank'),
defs (key, position, groups) as (values
  ('total_revenue', 1, array['revenue']),
  ('total_cost_of_delivery', 2, array['cost_of_delivery']),
  ('gross_profit', 3, array['revenue', 'cost_of_delivery']),
  ('total_operating_expenses', 4, array['operating_expenses']),
  ('ebitda', 5, array['revenue', 'cost_of_delivery', 'operating_expenses'])
),
figures as (
  select
    d.key, d.position,
    array(select (select sum(x.signed) from v x where x.grp = any (d.groups) and x.type = 'actual' and x.month_no = g)
          from generate_series(1, 12) g order by g) as actual_months,
    array(select (select sum(x.signed) from v x where x.grp = any (d.groups) and x.type = 'budget' and x.month_no = g)
          from generate_series(1, 12) g order by g) as budget_months,
    (select sum(x.signed) from v x where x.grp = any (d.groups) and x.type = 'actual' and x.month_no <= c.through_no) as ytd_actual,
    (select sum(x.signed) from v x where x.grp = any (d.groups) and x.type = 'budget' and x.month_no <= c.through_no) as ytd_budget,
    (select sum(x.signed) from v x where x.grp = any (d.groups) and x.type = 'budget') as full_year_budget
  from defs d cross join c
)
select f.*,
  case when f.ytd_budget is null then null else coalesce(f.ytd_actual, 0) - f.ytd_budget end as variance
from figures f
where (select public.is_management());

-- Bank position: opening balance, equity raised up to the latest closing
-- balance, that closing balance, and what is left over (other money in and out).
create view public.soa_bank
with (security_invoker = true)
as
with v as (select * from public.snapshot_values where source = 'statement_of_accounts' and grp = 'bank'),
opening as (select amount from v where name = 'opening_balance' order by month_no limit 1),
closing as (select amount, month_no, month from v where name = 'closing_balance' order by month_no desc limit 1),
figures as (
  select
    (select amount from opening) as opening_balance,
    (select coalesce(sum(amount), 0) from v
      where name = 'equity_raised' and month_no <= coalesce((select month_no from closing), 12)) as equity_raised,
    (select amount from closing) as closing_balance,
    (select month from closing) as closing_month
  where exists (select 1 from public.snapshot_current where source = 'statement_of_accounts')
)
select f.*,
  f.closing_balance - f.opening_balance - f.equity_raised as other_movement
from figures f
where (select public.is_management());

-- ---------- Financials (every member) ----------

create view public.financials_summary
with (security_invoker = true)
as
with c as (select * from public.snapshot_current where source = 'financials'),
v as (select * from public.snapshot_values where source = 'financials'),
figures as (
  select
    c.id as snapshot_id, c.fy_start, c.as_of, c.fetched_at, c.is_sample, c.through_no, c.through_month,
    c.age_days, c.stale_days, c.is_stale,
    (select sum(amount) from v where grp = 'revenue' and type = 'actual' and month_no <= c.through_no) as revenue_ytd_actual,
    (select sum(amount) from v where grp = 'revenue' and type = 'budget' and month_no <= c.through_no) as revenue_ytd_budget,
    (select sum(amount) from v where grp = 'revenue' and type = 'budget') as revenue_full_year_budget,
    (select sum(amount) from v where grp = 'ebitda' and type = 'actual' and month_no <= c.through_no) as ebitda_ytd_actual,
    (select sum(amount) from v where grp = 'ebitda' and type = 'budget' and month_no <= c.through_no) as ebitda_ytd_budget,
    (select amount from v where grp = 'cash_balance' order by month_no desc limit 1) as cash_balance,
    (select month from v where grp = 'cash_balance' order by month_no desc limit 1) as cash_month
  from c
)
select f.*,
  case when f.revenue_ytd_budget is null then null else coalesce(f.revenue_ytd_actual, 0) - f.revenue_ytd_budget end as revenue_variance,
  case when f.ebitda_ytd_budget is null then null else coalesce(f.ebitda_ytd_actual, 0) - f.ebitda_ytd_budget end as ebitda_variance,
  (select (e ->> 'value')::numeric from public.sheet_snapshots s, jsonb_array_elements(s.rows) e
    where s.id = f.snapshot_id and e ->> 'group' = 'confirmed_pipeline') as pipeline_value,
  (select e ->> 'name' from public.sheet_snapshots s, jsonb_array_elements(s.rows) e
    where s.id = f.snapshot_id and e ->> 'group' = 'confirmed_pipeline') as pipeline_name
from figures f;

-- Each month of the snapshot's year, April first: revenue and EBITDA, actual and budget.
create view public.financials_monthly
with (security_invoker = true)
as
with c as (select * from public.snapshot_current where source = 'financials'),
v as (select * from public.snapshot_values where source = 'financials')
select
  g as month_no,
  (make_date(c.fy_start, 4, 1) + make_interval(months => g - 1))::date as month,
  (select sum(amount) from v where grp = 'revenue' and type = 'actual' and month_no = g) as revenue_actual,
  (select sum(amount) from v where grp = 'revenue' and type = 'budget' and month_no = g) as revenue_budget,
  (select sum(amount) from v where grp = 'ebitda' and type = 'actual' and month_no = g) as ebitda_actual,
  (select sum(amount) from v where grp = 'ebitda' and type = 'budget' and month_no = g) as ebitda_budget
from c cross join generate_series(1, 12) g;

-- Revenue by business unit, year to date.
create view public.financials_units
with (security_invoker = true)
as
with c as (select * from public.snapshot_current where source = 'financials'),
v as (select * from public.snapshot_values where source = 'financials' and grp = 'revenue')
select
  k.name, k.line_no,
  (select sum(amount) from v where v.name = k.name and type = 'actual' and month_no <= c.through_no) as ytd_actual,
  (select sum(amount) from v where v.name = k.name and type = 'budget' and month_no <= c.through_no) as ytd_budget
from (select name, min(line_no) as line_no from v group by name) k
cross join c;

-- Confirmed deals listed in the Financials sheet.
create view public.financials_deals
with (security_invoker = true)
as
select
  e.n::integer as line_no,
  e.v ->> 'name' as company,
  nullif(btrim(coalesce(e.v ->> 'type', '')), '') as engagement,
  (e.v ->> 'value')::numeric as value
from public.snapshot_current c
join public.sheet_snapshots s on s.id = c.id
cross join lateral jsonb_array_elements(s.rows) with ordinality e(v, n)
where c.source = 'financials' and e.v ->> 'group' = 'deal';

-- ---------- Figures that disagree (management only) ----------
-- Financials against the Statement of accounts, month by month, when both
-- snapshots are for the same financial year: cash balance against the bank
-- closing balance, total revenue, and EBITDA (actual and budget). Financials
-- deals against the engagement amounts in the Workspace (in rupees).
create view public.finance_mismatches
with (security_invoker = true)
as
with f as (select * from public.snapshot_values where source = 'financials'),
s as (select * from public.snapshot_values where source = 'statement_of_accounts'),
same_year as (
  select a.fy_start from public.snapshot_current a join public.snapshot_current b on b.fy_start = a.fy_start
  where a.source = 'financials' and b.source = 'statement_of_accounts'
),
pairs as (
  select 'cash_balance'::text as kind, 'actual'::text as type, f.month_no, f.month, null::text as name,
    f.amount as financials_value, s.amount as other_value
  from f join s on s.month_no = f.month_no
  where f.grp = 'cash_balance' and s.grp = 'bank' and s.name = 'closing_balance'
  union all
  select 'revenue', t.type, g, (make_date(y.fy_start, 4, 1) + make_interval(months => g - 1))::date, null,
    (select sum(amount) from f where grp = 'revenue' and type = t.type and month_no = g),
    (select sum(signed) from s where grp = 'revenue' and type = t.type and month_no = g)
  from same_year y cross join generate_series(1, 12) g cross join (values ('actual'), ('budget')) t(type)
  union all
  select 'ebitda', t.type, g, (make_date(y.fy_start, 4, 1) + make_interval(months => g - 1))::date, null,
    (select sum(amount) from f where grp = 'ebitda' and type = t.type and month_no = g),
    (select sum(signed) from s where grp in ('revenue', 'cost_of_delivery', 'operating_expenses') and type = t.type and month_no = g)
  from same_year y cross join generate_series(1, 12) g cross join (values ('actual'), ('budget')) t(type)
),
deals as (
  select d.*,
    (select count(*) from public.engagement_list e
      where e.deleted_at is null
        and lower(regexp_replace(btrim(e.company_name), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(d.company), '\s+', ' ', 'g'))
        and (d.engagement is null or lower(btrim(coalesce(e.name, ''))) = lower(btrim(d.engagement)))) as matches,
    (select e.id from public.engagement_list e
      where e.deleted_at is null
        and lower(regexp_replace(btrim(e.company_name), '\s+', ' ', 'g')) = lower(regexp_replace(btrim(d.company), '\s+', ' ', 'g'))
        and (d.engagement is null or lower(btrim(coalesce(e.name, ''))) = lower(btrim(d.engagement)))
      limit 1) as engagement_id
  from public.financials_deals d
)
select p.kind, p.type, p.month, p.name, p.financials_value, p.other_value,
  p.financials_value - p.other_value as difference,
  'statement_of_accounts'::text as other_source, null::uuid as engagement_id, null::text as track
from pairs p
where exists (select 1 from same_year) and public.figures_disagree(p.financials_value, p.other_value)
  and (select public.is_management())
union all
select
  case when d.matches = 0 then 'deal_not_found' when d.matches > 1 then 'deal_many' when e.amount_inr is null then 'deal_no_amount' else 'deal' end,
  null, null,
  d.company || coalesce(', ' || d.engagement, ''),
  d.value, e.amount_inr, d.value - e.amount_inr,
  'workspace', case when d.matches = 1 then d.engagement_id end, case when d.matches = 1 then e.track::text end
from deals d
left join public.engagement_list e on d.matches = 1 and e.id = d.engagement_id
where (d.matches <> 1 or e.amount_inr is null or public.figures_disagree(d.value, e.amount_inr))
  and (select public.is_management());

grant select on public.snapshot_current, public.snapshot_values, public.soa_lines, public.soa_totals, public.soa_bank,
  public.financials_summary, public.financials_monthly, public.financials_units, public.financials_deals,
  public.finance_mismatches to authenticated;
