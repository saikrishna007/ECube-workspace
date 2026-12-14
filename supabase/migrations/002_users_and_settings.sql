-- 002 Users, roles and settings.
--
-- allowed_users is the single source of truth for who may use the app and in
-- which role. ECube uses personal Gmail accounts, so this list is the only gate.
-- Access checks read allowed_users on every request. Archiving a user's row
-- (deleted_at) therefore cuts off their data access at once, even while an
-- old session token is still valid.

create table public.allowed_users (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  name text not null,
  role public.user_role not null default 'team',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint allowed_users_email_normalised check (email = lower(btrim(email))),
  constraint allowed_users_email_shape check (email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')
);
-- One live row per email. An archived row does not block re-adding the person.
create unique index allowed_users_email_live on public.allowed_users (email) where deleted_at is null;
select public.add_standard_triggers('public.allowed_users');

-- One row per person who has signed in. Created by the sign-in trigger (migration 005).
-- The role is not stored here, so it cannot drift from allowed_users.
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  name text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz
);
create index profiles_email on public.profiles (lower(email));
select public.add_standard_triggers('public.profiles');

-- ---------- Access helpers ----------
-- security definer so they can read allowed_users and profiles without the
-- caller needing direct access; they only ever answer about the caller.

create or replace function public.my_role()
returns public.user_role
language sql
stable
security definer
set search_path = ''
as $$
  select a.role
  from public.profiles p
  join public.allowed_users a on a.email = lower(p.email) and a.deleted_at is null
  where p.id = auth.uid()
    and p.deleted_at is null
$$;

-- True for any signed-in user who is still on the allowed list.
create or replace function public.is_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.my_role() is not null
$$;

create or replace function public.is_management()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(public.my_role() = 'management', false)
$$;

revoke execute on function public.my_role(), public.is_member(), public.is_management() from public, anon;
grant execute on function public.my_role(), public.is_member(), public.is_management() to authenticated;

-- ---------- Policies: allowed_users ----------
alter table public.allowed_users enable row level security;

create policy "management reads allowed users"
  on public.allowed_users for select to authenticated
  using (public.is_management());

create policy "management adds allowed users"
  on public.allowed_users for insert to authenticated
  with check (public.is_management());

create policy "management edits allowed users"
  on public.allowed_users for update to authenticated
  using (public.is_management())
  with check (public.is_management());

-- ---------- Policies: profiles ----------
alter table public.profiles enable row level security;

-- Every member can see colleagues' names (owners, people pickers).
create policy "members read profiles"
  on public.profiles for select to authenticated
  using (public.is_member());

create policy "users edit own profile, management edits all"
  on public.profiles for update to authenticated
  using (public.is_member() and (id = auth.uid() or public.is_management()))
  with check (public.is_member() and (id = auth.uid() or public.is_management()));

-- A user may change only their own display name. Email and id are fixed.
create or replace function public.profiles_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.id <> old.id or new.email <> old.email then
    raise exception 'Profile id and email cannot be changed';
  end if;
  return new;
end;
$$;
create trigger profiles_guard before update on public.profiles
  for each row execute function public.profiles_guard();

-- ---------- Settings ----------
-- Values management controls. value is JSON so numbers, text and null fit.
create table public.settings (
  key text primary key,
  value jsonb,
  description text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint settings_key_shape check (key ~ '^[a-z][a-z0-9_]*$')
);
select public.add_standard_triggers('public.settings');

alter table public.settings enable row level security;

create policy "members read settings"
  on public.settings for select to authenticated
  using (public.is_member());

create policy "management adds settings"
  on public.settings for insert to authenticated
  with check (public.is_management());

create policy "management edits settings"
  on public.settings for update to authenticated
  using (public.is_management())
  with check (public.is_management());

-- Real values (rate, EI commitment) are entered by management later; null means not set.
insert into public.settings (key, value, description) values
  ('stale_days', '14', 'An engagement with no activity for this many days is Stale (confirm with the SPOC)'),
  ('ageing_days', '7', 'An engagement with no activity for this many days is Ageing (confirm with the SPOC)'),
  ('due_soon_days', '14', 'A compliance item due within this many days is Due soon (confirm with the SPOC)'),
  ('usd_inr', 'null', 'Fallback USD to INR rate when no recent rate is stored. Set by management'),
  ('ei_annual_commitment', 'null', 'Earth Inherited annual commitment in rupees for the current financial year. Set by management'),
  ('ai_enabled', 'false', 'Master switch for AI features. Off until AI is approved');
