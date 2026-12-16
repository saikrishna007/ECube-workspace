-- 023 Outside watcher: tables, the watcher's job account and the source list.
--
-- Structure only: nothing is fetched and no AI runs yet (Prompts 24b to 24d).
--   * external_sources: the official feeds to watch. Management only. A source
--     can be switched on only once someone has checked its terms.
--   * source_status: one line per source per run (append only); the
--     source_health view gives the newest line for each source.
--   * watch_topics: what ECube cares about, with keywords. Management only.
--   * external_items: each outside item, stored once (the link is unique).
--     Only the link, title, date and a short extract; never whole articles.
--   * external_proposals: suggested changes that wait for a person.
--     Management reads and decides them; nothing is applied automatically.
--
-- The watcher signs in as its own job account (agent_accounts, job
-- 'watcher', as in 022). It may read sources and topics, and add items,
-- proposals and status lines. It reads nothing back, changes nothing, and
-- reads no engagements, investors, finance or compliance records. The team
-- has no access to any of these tables.
--
-- Clean-up keeps the no-delete rule: watcher_housekeeping() archives items
-- marked not relevant after 30 days and decided proposals after 90, and
-- empties their text. Links and dates stay, so an item is still recognised.

-- ---------- Jobs: the watcher joins the exchange rate job ----------

alter table public.agent_accounts drop constraint agent_accounts_job;
alter table public.agent_accounts add constraint agent_accounts_job check (job in ('fx_rates', 'watcher'));
alter table public.job_runs drop constraint job_runs_job;
alter table public.job_runs add constraint job_runs_job check (job in ('fx_rates', 'watcher'));

-- ---------- Sources ----------

create table public.external_sources (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  area text not null,
  url text not null,
  kind text not null default 'rss',
  frequency text not null default 'daily',
  enabled boolean not null default false,
  terms_checked_on date,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint external_sources_name check (btrim(name) <> '' and char_length(name) <= 120),
  constraint external_sources_area check (area in ('regulation', 'finance', 'companies', 'funding')),
  constraint external_sources_url check (url ~ '^https://[^\s]+$' and char_length(url) <= 500),
  constraint external_sources_kind check (kind in ('rss', 'api')),
  constraint external_sources_frequency check (frequency in ('daily', 'weekly')),
  constraint external_sources_notes check (notes is null or char_length(notes) <= 1000),
  constraint external_sources_terms_first check (not enabled or terms_checked_on is not null)
);
comment on table public.external_sources is
  'Official feeds the outside watcher reads. Switched on only after someone has checked the source''s terms (terms_checked_on).';
create unique index external_sources_one_url on public.external_sources (lower(url)) where deleted_at is null;
create unique index external_sources_one_name on public.external_sources (lower(btrim(name))) where deleted_at is null;
create index external_sources_created_by on public.external_sources (created_by);
select public.add_standard_triggers('public.external_sources');
create trigger audit after insert or update on public.external_sources
  for each row execute function public.audit_row();

-- An archived source is switched off; the terms date cannot be in the future.
create or replace function public.external_sources_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.deleted_at is not null then
    new.enabled := false;
  end if;
  if new.terms_checked_on is not null and new.terms_checked_on > public.today_ist() then
    raise exception 'ECUBE_TERMS_FUTURE' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.external_sources_guard() from public, anon, authenticated;
create trigger external_sources_guard before insert or update on public.external_sources
  for each row execute function public.external_sources_guard();

alter table public.external_sources enable row level security;
create policy "management reads sources"
  on public.external_sources for select to authenticated
  using ((select public.is_management()));
create policy "watcher reads live sources"
  on public.external_sources for select to authenticated
  using ((select public.is_agent_for('watcher')) and deleted_at is null);
create policy "management adds sources"
  on public.external_sources for insert to authenticated
  with check ((select public.is_management()));
create policy "management changes sources"
  on public.external_sources for update to authenticated
  using ((select public.is_management()))
  with check ((select public.is_management()));
revoke all on public.external_sources from anon;
revoke delete, truncate on public.external_sources from authenticated;

-- ---------- Source status (one line per source per run) ----------

create table public.source_status (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.external_sources (id),
  ran_at timestamptz not null default now(),
  last_success_at timestamptz,
  last_error text,
  items_last_run integer not null default 0,
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint source_status_error check (last_error is null or (btrim(last_error) <> '' and char_length(last_error) <= 500)),
  constraint source_status_items check (items_last_run between 0 and 1000)
);
comment on table public.source_status is
  'One line per source per watcher run: when, the last successful fetch, the error if any, and how many items. Added by the watcher only; never changed.';
create index source_status_source_time on public.source_status (source_id, ran_at desc);
create index source_status_created_by on public.source_status (created_by);

-- Time and author come from the database; a success cannot be dated later than the run.
create or replace function public.source_status_stamp()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.ran_at := now();
  new.created_at := now();
  new.created_by := auth.uid();
  new.deleted_at := null;
  if new.last_success_at is not null and new.last_success_at > now() then
    new.last_success_at := now();
  end if;
  return new;
end;
$$;
revoke execute on function public.source_status_stamp() from public, anon, authenticated;
create trigger source_status_stamp before insert on public.source_status
  for each row execute function public.source_status_stamp();

alter table public.source_status enable row level security;
create policy "management reads source status"
  on public.source_status for select to authenticated
  using ((select public.is_management()));
create policy "watcher adds source status"
  on public.source_status for insert to authenticated
  with check ((select public.is_agent_for('watcher')));
revoke all on public.source_status from anon;
revoke update, delete, truncate on public.source_status from authenticated;
grant select, insert on public.source_status to authenticated;

-- Each live source with its newest status line (empty before the first run).
create view public.source_health
with (security_invoker = true)
as
select
  s.id as source_id, s.name, s.area, s.url, s.kind, s.frequency, s.enabled, s.terms_checked_on,
  st.ran_at, st.last_success_at, st.last_error, st.items_last_run
from public.external_sources s
left join lateral (
  select x.ran_at, x.last_success_at, x.last_error, x.items_last_run
  from public.source_status x
  where x.source_id = s.id and x.deleted_at is null
  order by x.ran_at desc
  limit 1
) st on true
where s.deleted_at is null;
grant select on public.source_health to authenticated;

-- ---------- Watch topics ----------

create table public.watch_topics (
  id uuid primary key default gen_random_uuid(),
  topic text not null,
  keywords text[] not null,
  area text not null,
  owner_id uuid references public.profiles (id),
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint watch_topics_topic check (btrim(topic) <> '' and char_length(topic) <= 120),
  constraint watch_topics_keywords check (cardinality(keywords) between 1 and 30),
  constraint watch_topics_area check (area in ('regulation', 'finance', 'companies', 'funding')),
  constraint watch_topics_notes check (notes is null or char_length(notes) <= 1000)
);
comment on table public.watch_topics is 'What ECube cares about outside: a topic and the keywords the watcher keeps items for.';
create unique index watch_topics_one_topic on public.watch_topics (lower(btrim(topic))) where deleted_at is null;
create index watch_topics_owner_id on public.watch_topics (owner_id);
create index watch_topics_created_by on public.watch_topics (created_by);
select public.add_standard_triggers('public.watch_topics');
create trigger audit after insert or update on public.watch_topics
  for each row execute function public.audit_row();

-- Keywords are kept trimmed, lower case, without blanks or repeats, each 2 to 60 characters.
create or replace function public.watch_topics_clean()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.keywords := array(
    select distinct k from (select lower(btrim(regexp_replace(x, '\s+', ' ', 'g'))) as k from unnest(new.keywords) x) y
    where k <> '' order by k);
  if exists (select 1 from unnest(new.keywords) k where char_length(k) < 2 or char_length(k) > 60) then
    raise exception 'ECUBE_TOPIC_KEYWORD' using errcode = 'check_violation';
  end if;
  return new;
end;
$$;
revoke execute on function public.watch_topics_clean() from public, anon, authenticated;
create trigger watch_topics_clean before insert or update on public.watch_topics
  for each row execute function public.watch_topics_clean();

alter table public.watch_topics enable row level security;
create policy "management reads topics"
  on public.watch_topics for select to authenticated
  using ((select public.is_management()));
create policy "watcher reads live topics"
  on public.watch_topics for select to authenticated
  using ((select public.is_agent_for('watcher')) and deleted_at is null);
create policy "management adds topics"
  on public.watch_topics for insert to authenticated
  with check ((select public.is_management()));
create policy "management changes topics"
  on public.watch_topics for update to authenticated
  using ((select public.is_management()))
  with check ((select public.is_management()));
revoke all on public.watch_topics from anon;
revoke delete, truncate on public.watch_topics from authenticated;

-- ---------- Outside items ----------

create table public.external_items (
  id uuid primary key default gen_random_uuid(),
  source_id uuid not null references public.external_sources (id),
  link text not null,
  title text,
  published_at timestamptz,
  fetched_at timestamptz not null default now(),
  summary text,
  relevant boolean,
  matched_record jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint external_items_link check (link ~ '^https?://[^\s]+$' and char_length(link) <= 1000),
  constraint external_items_title check (title is null or (btrim(title) <> '' and char_length(title) <= 500)),
  constraint external_items_summary check (summary is null or char_length(summary) <= 1000),
  constraint external_items_match check (matched_record is null or (
    jsonb_typeof(matched_record) = 'object'
    and matched_record ->> 'table' in ('compliance_items', 'companies', 'engagements', 'investor_conversations')
    and (matched_record ->> 'id') ~ '^[0-9a-f-]{36}$'))
);
comment on table public.external_items is
  'Each outside item once (the link is unique, archived rows included, so it is never fetched twice). Link, title, date and a short extract only.';
-- Unique across archived rows too: an archived item is still recognised.
create unique index external_items_one_link on public.external_items (link);
create index external_items_source_time on public.external_items (source_id, fetched_at desc);
create index external_items_created_by on public.external_items (created_by);

-- Added by the watcher only; changed only by the clean-up.
create or replace function public.external_items_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.fetched_at := now();
    new.created_at := now();
    new.updated_at := now();
    new.created_by := auth.uid();
    new.deleted_at := null;
    if new.published_at is not null and new.published_at > now() + interval '1 day' then
      new.published_at := null;
    end if;
    return new;
  end if;
  if coalesce(current_setting('ecube.housekeeping', true), '') <> 'on' then
    raise exception 'ECUBE_ITEM_FIXED' using errcode = 'check_violation';
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.external_items_guard() from public, anon, authenticated;
create trigger external_items_guard before insert or update on public.external_items
  for each row execute function public.external_items_guard();

alter table public.external_items enable row level security;
create policy "management reads items"
  on public.external_items for select to authenticated
  using ((select public.is_management()));
create policy "watcher adds items"
  on public.external_items for insert to authenticated
  with check ((select public.is_agent_for('watcher')));
revoke all on public.external_items from anon;
revoke update, delete, truncate on public.external_items from authenticated;
grant select, insert on public.external_items to authenticated;

-- ---------- Proposals ----------

create table public.external_proposals (
  id uuid primary key default gen_random_uuid(),
  item_id uuid not null references public.external_items (id),
  kind text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending',
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint external_proposals_kind check (kind in ('note', 'task', 'date_change', 'rate_change')),
  constraint external_proposals_payload check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 20000),
  constraint external_proposals_status check (status in ('pending', 'accepted', 'edited', 'rejected')),
  constraint external_proposals_review check ((status = 'pending') = (reviewed_by is null and reviewed_at is null))
);
comment on table public.external_proposals is
  'Suggested changes from outside items. Pending until management accepts, edits or rejects; nothing is applied automatically.';
create index external_proposals_item_id on public.external_proposals (item_id);
create index external_proposals_status on public.external_proposals (status) where deleted_at is null;
create index external_proposals_reviewed_by on public.external_proposals (reviewed_by);
create index external_proposals_created_by on public.external_proposals (created_by);
create trigger audit_update after update on public.external_proposals
  for each row execute function public.audit_row();

-- New proposals are pending. A proposal's content never changes (the clean-up
-- may empty it). It is decided once, by a management user, and the database
-- records who and when.
create or replace function public.external_proposals_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  cleaning boolean := coalesce(current_setting('ecube.housekeeping', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.created_at := now();
    new.updated_at := now();
    new.created_by := auth.uid();
    new.deleted_at := null;
    return new;
  end if;
  if (new.item_id, new.kind, new.created_by, new.created_at) is distinct from (old.item_id, old.kind, old.created_by, old.created_at)
     or (new.payload is distinct from old.payload and not (cleaning and new.payload = '{}'::jsonb)) then
    raise exception 'ECUBE_PROPOSAL_FIXED' using errcode = 'check_violation';
  end if;
  if new.status is distinct from old.status then
    if old.status <> 'pending' then
      raise exception 'ECUBE_PROPOSAL_DECIDED' using errcode = 'check_violation';
    end if;
    if not coalesce(public.is_management(), false) then
      raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
    end if;
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  else
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.external_proposals_guard() from public, anon, authenticated;
create trigger external_proposals_guard before insert or update on public.external_proposals
  for each row execute function public.external_proposals_guard();

alter table public.external_proposals enable row level security;
create policy "management reads proposals"
  on public.external_proposals for select to authenticated
  using ((select public.is_management()));
create policy "management decides proposals"
  on public.external_proposals for update to authenticated
  using ((select public.is_management()))
  with check ((select public.is_management()));
create policy "watcher adds proposals"
  on public.external_proposals for insert to authenticated
  with check ((select public.is_agent_for('watcher')));
revoke all on public.external_proposals from anon;
revoke delete, truncate on public.external_proposals from authenticated;

-- ---------- Clean-up ----------

-- Archives items marked not relevant after 30 days and decided proposals
-- after 90 days, and empties their text. Links, dates and decisions stay.
-- Management (a button in Admin) and the watcher (each run) may call it.
create or replace function public.watcher_housekeeping()
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  items integer;
  proposals integer;
begin
  if not (coalesce(public.is_management(), false) or coalesce(public.is_agent_for('watcher'), false)) then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  perform set_config('ecube.housekeeping', 'on', true);
  update public.external_items
     set deleted_at = now(), title = null, summary = null, matched_record = null
   where deleted_at is null and relevant is false and fetched_at < now() - interval '30 days';
  get diagnostics items = row_count;
  update public.external_proposals
     set deleted_at = now(), payload = '{}'::jsonb
   where deleted_at is null and status <> 'pending' and reviewed_at < now() - interval '90 days';
  get diagnostics proposals = row_count;
  perform set_config('ecube.housekeeping', '', true);
  return jsonb_build_object('items', items, 'proposals', proposals);
end;
$$;
revoke execute on function public.watcher_housekeeping() from public, anon;
grant execute on function public.watcher_housekeeping() to authenticated;

-- ---------- Starting list ----------

-- Official feeds whose addresses were checked on 16 Dec 2026 (each answered
-- with an RSS feed). Off until someone records that the terms were checked.
-- MCA's feed page refused automated requests and NSE's feeds could not be
-- reached, so neither is listed: add them in Admin once an address is confirmed.
insert into public.external_sources (name, area, url, kind, frequency, notes) values
  ('SEBI: circulars, orders and press releases', 'regulation', 'https://www.sebi.gov.in/sebirss.xml', 'rss', 'daily',
   'Listed on sebi.gov.in/rss.html. Address checked 16 Dec 2026. Terms not yet checked.'),
  ('RBI: notifications', 'regulation', 'https://rbi.org.in/notifications_rss.xml', 'rss', 'daily',
   'Listed on rbi.org.in, RSS page. Address checked 16 Dec 2026. Terms not yet checked.'),
  ('RBI: press releases', 'finance', 'https://rbi.org.in/pressreleases_rss.xml', 'rss', 'daily',
   'Listed on rbi.org.in, RSS page. Address checked 16 Dec 2026. Terms not yet checked.');

-- Starter topics from the AI plan; management edits them.
insert into public.watch_topics (topic, keywords, area) values
  ('BRSR and ESG disclosure', array['brsr', 'business responsibility', 'sustainability report', 'esg disclosure', 'esg rating'], 'regulation'),
  ('SEBI ESG and green finance rules', array['esg', 'green debt', 'sustainable finance', 'climate', 'transition finance'], 'regulation'),
  ('Green bonds', array['green bond', 'sovereign green', 'social bond', 'sustainability-linked'], 'funding'),
  ('GST, TDS and ROC due dates', array['gst', 'tds', 'due date', 'return filing', 'annual return', 'extension of time'], 'regulation'),
  ('FEMA and overseas investment', array['fema', 'overseas direct investment', 'odi', 'foreign investment', 'external commercial borrowing'], 'regulation'),
  ('CSR', array['csr', 'corporate social responsibility'], 'regulation'),
  ('RBI rates and lending', array['repo rate', 'monetary policy', 'priority sector', 'lending rate'], 'finance'),
  ('Mauritius and SEM', array['mauritius', 'sem', 'stock exchange of mauritius', 'fsc'], 'companies');
