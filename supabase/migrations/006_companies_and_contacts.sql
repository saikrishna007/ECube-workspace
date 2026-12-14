-- 006 Companies and the people we talk to there.
--
-- Access (project brief): every member reads companies and contacts.
-- The company's owner and management add and edit; team members can only add
-- companies they own. Contacts follow their company: whoever may edit the
-- company may edit its contacts. No DELETE policies: archive with deleted_at.
--
-- Duplicates: name_key is the name in lower case with every space removed, so
-- "Sample  Solar", "sample solar" and "SampleSolar" are the same company. It is
-- unique across all rows, archived ones included: an archived company is
-- restored, not added again.

-- ---------- Name helpers ----------

-- Key used for the unique check: lower case, no spaces of any kind.
create or replace function public.company_name_key(name text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(regexp_replace(name, '\s+', '', 'g'))
$$;

-- Form used for "close match" scoring: lower case, single spaces, trimmed.
create or replace function public.company_name_plain(name text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select lower(btrim(regexp_replace(name, '\s+', ' ', 'g')))
$$;

-- ---------- Companies ----------

create table public.companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  name_key text generated always as (public.company_name_key(name)) stored,
  sector text,
  notes text,
  owner_id uuid references public.profiles (id) default auth.uid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint companies_name_not_blank check (btrim(name) <> ''),
  constraint companies_name_length check (char_length(name) <= 200),
  constraint companies_name_trimmed check (name = btrim(regexp_replace(name, '\s+', ' ', 'g'))),
  constraint companies_sector_length check (sector is null or char_length(sector) <= 100),
  constraint companies_notes_length check (notes is null or char_length(notes) <= 5000)
);
create unique index companies_name_key on public.companies (name_key);
create index companies_owner_id on public.companies (owner_id);
create index companies_name_trgm on public.companies
  using gin (public.company_name_plain(name) extensions.gin_trgm_ops);
select public.add_standard_triggers('public.companies');
create trigger audit after insert or update on public.companies
  for each row execute function public.audit_row();

alter table public.companies enable row level security;

create policy "members read companies"
  on public.companies for select to authenticated
  using (public.is_member());

create policy "members add companies they own; management adds any"
  on public.companies for insert to authenticated
  with check (public.is_management() or (public.is_member() and owner_id = auth.uid()));

create policy "owner or management edits companies"
  on public.companies for update to authenticated
  using (public.is_management() or (public.is_member() and owner_id = auth.uid()))
  with check (public.is_management() or (public.is_member() and owner_id = auth.uid()));

-- ---------- Contacts ----------

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  company_id uuid not null references public.companies (id),
  name text not null,
  role text,
  email text,
  phone text,
  last_contacted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint contacts_name_not_blank check (btrim(name) <> ''),
  constraint contacts_name_length check (char_length(name) <= 200),
  constraint contacts_role_length check (role is null or char_length(role) <= 200),
  constraint contacts_email_shape check (email is null or (email = lower(email) and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$')),
  constraint contacts_phone_shape check (phone is null or phone ~ '^[0-9+()\- ]{6,25}$')
);
create index contacts_company_id on public.contacts (company_id);
create index contacts_last_contacted_at on public.contacts (last_contacted_at);
select public.add_standard_triggers('public.contacts');
create trigger audit after insert or update on public.contacts
  for each row execute function public.audit_row();

alter table public.contacts enable row level security;

-- True when the caller may edit the given company (and so its contacts).
create or replace function public.can_edit_company(company uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_management()
    or (public.is_member() and exists (
      select 1 from public.companies c where c.id = company and c.owner_id = auth.uid()))
$$;
revoke execute on function public.can_edit_company(uuid) from public, anon;
grant execute on function public.can_edit_company(uuid) to authenticated;

create policy "members read contacts"
  on public.contacts for select to authenticated
  using (public.is_member());

create policy "company owner or management adds contacts"
  on public.contacts for insert to authenticated
  with check (public.can_edit_company(company_id));

create policy "company owner or management edits contacts"
  on public.contacts for update to authenticated
  using (public.can_edit_company(company_id))
  with check (public.can_edit_company(company_id));

-- ---------- Company list with counts ----------
-- Counts are worked out here, never stored. security_invoker makes the view
-- obey the caller's row level security.

create view public.company_summary
with (security_invoker = true)
as
select
  c.id,
  c.name,
  c.sector,
  c.notes,
  c.owner_id,
  p.name as owner_name,
  c.created_at,
  c.updated_at,
  c.deleted_at,
  (select count(*) from public.contacts k where k.company_id = c.id and k.deleted_at is null) as contact_count,
  (select max(k.last_contacted_at) from public.contacts k where k.company_id = c.id and k.deleted_at is null) as last_contacted_at
from public.companies c
left join public.profiles p on p.id = c.owner_id;

grant select on public.company_summary to authenticated;

-- ---------- Close matches while typing a new name ----------
-- Runs as the caller, so it sees only what the caller may read. Returns up to
-- five companies, archived ones included, so the user can restore instead of
-- adding a copy.

create or replace function public.similar_companies(search text, exclude uuid default null)
returns table (id uuid, name text, archived boolean, exact boolean, score real)
language sql
stable
security invoker
set search_path = ''
as $$
  select c.id,
         c.name,
         c.deleted_at is not null,
         c.name_key = public.company_name_key(search),
         extensions.similarity(public.company_name_plain(c.name), public.company_name_plain(search))
  from public.companies c
  where char_length(btrim(search)) >= 3
    and (exclude is null or c.id <> exclude)
    and (
      c.name_key = public.company_name_key(search)
      or extensions.similarity(public.company_name_plain(c.name), public.company_name_plain(search)) >= 0.3
      or strpos(c.name_key, public.company_name_key(search)) > 0
    )
  order by 4 desc, 5 desc, c.name
  limit 5
$$;
revoke execute on function public.similar_companies(text, uuid) from public, anon;
grant execute on function public.similar_companies(text, uuid) to authenticated;

-- ---------- Settings ----------

insert into public.settings (key, value, description) values
  ('contact_review_months', '6', 'A contact not touched for this many months appears in Review contacts');
