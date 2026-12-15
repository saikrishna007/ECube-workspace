-- 018 Health check, module visits and the monthly check.
--
-- health_check(): anyone may call it, signed in or not. It proves the
-- database answers and returns nothing else. Used by /api/health (the
-- Cloudflare Pages Function an uptime monitor calls) and the /health page.
--
-- module_visits: which modules each person opened, at most one row per
-- person, module and day (India time). Only person, module and day are kept,
-- never what was looked at. Each person can add only their own visit for
-- today; only management can read visits. Rows are never changed or removed.
--
-- usage_weekly: people and visits per module per week (weeks start Monday).
-- monthly_check(): database size against the free limit, the largest tables,
-- and each person's last sign-in and last visit. Management only.

create or replace function public.health_check()
returns boolean
language sql
stable
set search_path = ''
as $$ select true $$;
revoke execute on function public.health_check() from public;
grant execute on function public.health_check() to anon, authenticated;

create table public.module_visits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id),
  module text not null check (module in (
    'today', 'search', 'admin', 'cb', 'sem', 'companies', 'financials', 'dashboard', 'weekly',
    'meetings', 'accounts', 'investors', 'compliance', 'candidates', 'ei', 'tasks')),
  day date not null default public.today_ist(),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
comment on table public.module_visits is 'Which modules each person opened, one row per person, module and day. Person, module and day only.';
create unique index module_visits_once_a_day on public.module_visits (user_id, module, day);
create index module_visits_day on public.module_visits (day);

alter table public.module_visits enable row level security;

create policy module_visits_insert on public.module_visits for insert to authenticated
  with check ((select public.is_member()) and user_id = (select auth.uid()) and day = public.today_ist() and deleted_at is null);
create policy module_visits_select on public.module_visits for select to authenticated
  using ((select public.is_management()));

revoke all on public.module_visits from anon;
grant select, insert on public.module_visits to authenticated;
revoke update, delete, truncate on public.module_visits from authenticated;

-- Notes today's visit to one module for the person calling. A second call the
-- same day changes nothing. It runs with the owner's rights only because
-- "insert, or do nothing if already there" needs to see the existing row,
-- which only management may read; it always writes the caller and today.
create or replace function public.note_visit(module_name text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.is_member()) then
    raise exception 'ECUBE_MEMBERS_ONLY' using errcode = 'insufficient_privilege';
  end if;
  insert into public.module_visits (user_id, module, day)
  values (auth.uid(), module_name, public.today_ist())
  on conflict (user_id, module, day) do nothing;
end;
$$;
revoke execute on function public.note_visit(text) from public, anon;
grant execute on function public.note_visit(text) to authenticated;

create view public.usage_weekly with (security_invoker = true) as
select
  (v.day - ((extract(isodow from v.day)::int - 1)))::date as week_start,
  v.module,
  count(distinct v.user_id) as people,
  count(*) as visits
from public.module_visits v
where v.deleted_at is null
group by 1, 2;
grant select on public.usage_weekly to authenticated;

create or replace function public.monthly_check()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not (select public.is_management()) then
    raise exception 'ECUBE_MANAGEMENT_ONLY' using errcode = 'insufficient_privilege';
  end if;
  return jsonb_build_object(
    'database_bytes', pg_database_size(current_database()),
    'limit_bytes', 500 * 1024 * 1024,
    'largest_tables', (
      select coalesce(jsonb_agg(jsonb_build_object('table', t.relname, 'bytes', t.bytes) order by t.bytes desc), '[]'::jsonb)
      from (
        select c.relname, pg_total_relation_size(c.oid) as bytes
        from pg_class c
        where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
        order by 2 desc
        limit 5
      ) t),
    'people', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', a.name,
        'role', a.role,
        'active', a.deleted_at is null,
        'last_sign_in', u.last_sign_in_at,
        'last_visit', (select max(v.day) from public.module_visits v where v.user_id = p.id)
      ) order by a.deleted_at is not null, a.name), '[]'::jsonb)
      from public.allowed_users a
      left join public.profiles p on lower(p.email) = lower(a.email)
      left join auth.users u on u.id = p.id)
  );
end;
$$;
revoke execute on function public.monthly_check() from public, anon;
grant execute on function public.monthly_check() to authenticated;
