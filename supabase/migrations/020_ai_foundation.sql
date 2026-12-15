-- 020 AI foundation (Prompt 20). No AI feature for people yet.
--
-- ai_proposals: what a model suggested, waiting for a person. AI never
-- changes a record itself: a person accepts, edits or rejects the proposal,
-- and only then does a later feature change the real record. The same text
-- for the same kind of change on the same record is stored once, so a
-- proposal cannot be applied twice.
--
-- ai_usage: one row per AI call: who, which feature, which model, when, how
-- long, and how it ended. Never the text.
--
-- ai_start(feature): the only way to begin an AI call. In one step it checks
-- that AI is on, that the caller is on the list, and that neither daily limit
-- is reached; then it records the call and returns the provider and model
-- from settings. ai_finish() records how the call ended. Days run from 00:00
-- UTC, when Cloudflare's free daily allowance resets.
--
-- Everyone sees their own proposals and calls; management sees all. Every
-- call runs with the person's own login, never the service role key.

-- ---------- Settings ----------
-- ai_enabled exists since migration 002 (false).
insert into public.settings (key, value, description) values
  ('ai_provider', '"cloudflare"', 'Where AI calls go: cloudflare (live), ollama (development only) or gemini-public (public text only)'),
  ('ai_model', '"@cf/google/gemma-4-26b-a4b-it"', 'The model name, exactly as the provider spells it'),
  ('ai_daily_limit_per_user', '30', 'AI calls one person may make each day (days start 00:00 UTC)'),
  ('ai_daily_limit_total', '300', 'AI calls everyone together may make each day (days start 00:00 UTC)'),
  ('ai_ollama_url', '"http://localhost:11434"', 'Address of Ollama on a developer''s laptop; used only when the app runs locally');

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
  if new.key in ('stale_days', 'ageing_days', 'due_soon_days', 'meeting_notes_days', 'contact_review_months', 'snapshot_stale_days',
                 'ai_daily_limit_per_user', 'ai_daily_limit_total') then
    if jsonb_typeof(v) <> 'number' then
      raise exception 'ECUBE_SETTING_VALUE' using errcode = 'check_violation';
    end if;
    n := (v #>> '{}')::numeric;
    if new.key = 'contact_review_months' then
      biggest := 60;
    elsif new.key = 'ai_daily_limit_per_user' then
      biggest := 1000;
    elsif new.key = 'ai_daily_limit_total' then
      biggest := 10000;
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
  elsif new.key = 'ai_provider' then
    if jsonb_typeof(v) <> 'string' or (v #>> '{}') not in ('cloudflare', 'ollama', 'gemini-public') then
      raise exception 'ECUBE_SETTING_VALUE' using errcode = 'check_violation';
    end if;
  elsif new.key = 'ai_model' then
    if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^[A-Za-z0-9@/_.:-]{1,120}$' then
      raise exception 'ECUBE_SETTING_VALUE' using errcode = 'check_violation';
    end if;
  elsif new.key = 'ai_ollama_url' then
    if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^https?://[A-Za-z0-9.-]+(:[0-9]{1,5})?/?$' then
      raise exception 'ECUBE_SETTING_VALUE' using errcode = 'check_violation';
    end if;
  end if;
  return new;
end;
$$;

-- ---------- Proposals ----------

create table public.ai_proposals (
  id uuid primary key default gen_random_uuid(),
  type text not null,
  target_record uuid,
  payload jsonb not null,
  source_text text not null,
  source_hash text not null,
  model text not null,
  status text not null default 'pending',
  created_by uuid not null default auth.uid() references public.profiles (id),
  reviewed_by uuid references public.profiles (id),
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint ai_proposals_type check (type ~ '^[a-z][a-z0-9_]{0,39}$'),
  constraint ai_proposals_status check (status in ('pending', 'accepted', 'edited', 'rejected')),
  constraint ai_proposals_payload check (jsonb_typeof(payload) = 'object'),
  constraint ai_proposals_source check (char_length(source_text) between 1 and 20000),
  constraint ai_proposals_hash check (source_hash ~ '^[0-9a-f]{64}$'),
  constraint ai_proposals_model check (char_length(model) between 1 and 120),
  constraint ai_proposals_review check ((status = 'pending') = (reviewed_at is null) and (status = 'pending') = (reviewed_by is null))
);
comment on table public.ai_proposals is 'Changes a model suggested, waiting for a person to accept, edit or reject. AI never changes a record itself.';
-- One proposal per change, record and text: the same note cannot be applied twice.
create unique index ai_proposals_once on public.ai_proposals (type, coalesce(target_record, '00000000-0000-0000-0000-000000000000'::uuid), source_hash)
  where deleted_at is null;
create index ai_proposals_created_by on public.ai_proposals (created_by);
create index ai_proposals_reviewed_by on public.ai_proposals (reviewed_by);
create index ai_proposals_pending on public.ai_proposals (created_at) where status = 'pending' and deleted_at is null;
select public.add_standard_triggers('public.ai_proposals');

-- A proposal's content never changes; only its review does, once, by its
-- author or management. The reviewer and time are filled in here.
create or replace function public.ai_proposals_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' or new.reviewed_by is not null or new.reviewed_at is not null then
      raise exception 'ECUBE_AI_PROPOSAL_NEW' using errcode = 'check_violation';
    end if;
    return new;
  end if;
  if new.type is distinct from old.type or new.target_record is distinct from old.target_record
     or new.payload is distinct from old.payload or new.source_text is distinct from old.source_text
     or new.source_hash is distinct from old.source_hash or new.model is distinct from old.model
     or new.created_by is distinct from old.created_by or new.created_at is distinct from old.created_at then
    raise exception 'ECUBE_AI_PROPOSAL_FIXED' using errcode = 'check_violation';
  end if;
  if new.status is distinct from old.status then
    if old.status <> 'pending' then
      raise exception 'ECUBE_AI_PROPOSAL_REVIEWED' using errcode = 'check_violation';
    end if;
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  else
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
  end if;
  return new;
end;
$$;
create trigger ai_proposals_guard before insert or update on public.ai_proposals
  for each row execute function public.ai_proposals_guard();

alter table public.ai_proposals enable row level security;
create policy ai_proposals_select on public.ai_proposals for select to authenticated
  using ((select public.is_member()) and (created_by = (select auth.uid()) or (select public.is_management())));
create policy ai_proposals_insert on public.ai_proposals for insert to authenticated
  with check ((select public.is_member()) and created_by = (select auth.uid()) and deleted_at is null);
create policy ai_proposals_update on public.ai_proposals for update to authenticated
  using ((select public.is_member()) and (created_by = (select auth.uid()) or (select public.is_management())))
  with check ((select public.is_member()) and (created_by = (select auth.uid()) or (select public.is_management())));
revoke all on public.ai_proposals from anon;
revoke delete, truncate on public.ai_proposals from authenticated;
grant select, insert, update on public.ai_proposals to authenticated;

-- ---------- Usage ----------

create table public.ai_usage (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id),
  feature text not null,
  model text not null,
  started_at timestamptz not null default now(),
  duration_ms integer,
  attempts smallint,
  outcome text not null default 'started',
  created_at timestamptz not null default now(),
  deleted_at timestamptz,
  constraint ai_usage_feature check (feature ~ '^[a-z][a-z0-9_]{0,39}$'),
  constraint ai_usage_model check (char_length(model) between 1 and 120),
  constraint ai_usage_outcome check (outcome in ('started', 'ok', 'invalid_reply', 'timeout', 'failed')),
  constraint ai_usage_duration check (duration_ms is null or duration_ms between 0 and 600000),
  constraint ai_usage_attempts check (attempts is null or attempts between 1 and 5)
);
comment on table public.ai_usage is 'One row per AI call: who, feature, model, when, how long and how it ended. Never the text.';
create index ai_usage_user_day on public.ai_usage (user_id, started_at);
create index ai_usage_day on public.ai_usage (started_at);

alter table public.ai_usage enable row level security;
-- Rows are added and finished only through ai_start() and ai_finish().
create policy ai_usage_select on public.ai_usage for select to authenticated
  using ((select public.is_member()) and (user_id = (select auth.uid()) or (select public.is_management())));
revoke all on public.ai_usage from anon;
revoke insert, update, delete, truncate on public.ai_usage from authenticated;
grant select on public.ai_usage to authenticated;

-- The start of today's AI allowance (00:00 UTC).
create or replace function public.ai_day_start()
returns timestamptz
language sql
stable
set search_path = ''
as $$ select date_trunc('day', now() at time zone 'UTC') at time zone 'UTC' $$;

create or replace function public.ai_start(feature text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  enabled boolean;
  provider text;
  model text;
  ollama_url text;
  per_user int;
  total int;
  used_mine int;
  used_all int;
  new_id uuid;
begin
  if not coalesce(public.is_member(), false) then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  if feature is null or feature !~ '^[a-z][a-z0-9_]{0,39}$' then
    raise exception 'ECUBE_AI_FEATURE' using errcode = 'check_violation';
  end if;
  select coalesce((value #>> '{}')::boolean, false) into enabled from public.settings where key = 'ai_enabled' and deleted_at is null;
  if not coalesce(enabled, false) then
    raise exception 'ECUBE_AI_OFF' using errcode = 'check_violation';
  end if;
  select value #>> '{}' into provider from public.settings where key = 'ai_provider' and deleted_at is null;
  select value #>> '{}' into model from public.settings where key = 'ai_model' and deleted_at is null;
  select value #>> '{}' into ollama_url from public.settings where key = 'ai_ollama_url' and deleted_at is null;
  select (value #>> '{}')::int into per_user from public.settings where key = 'ai_daily_limit_per_user' and deleted_at is null;
  select (value #>> '{}')::int into total from public.settings where key = 'ai_daily_limit_total' and deleted_at is null;
  if provider is null or model is null or per_user is null or total is null then
    raise exception 'ECUBE_AI_SETTINGS' using errcode = 'check_violation';
  end if;

  -- One start at a time, so two calls at once cannot both take the last place.
  perform pg_advisory_xact_lock(hashtext('ecube_ai_usage'));
  select count(*) filter (where u.user_id = me), count(*) into used_mine, used_all
  from public.ai_usage u where u.started_at >= public.ai_day_start() and u.deleted_at is null;
  if used_all >= total then
    raise exception 'ECUBE_AI_LIMIT_TOTAL' using errcode = 'check_violation';
  end if;
  if used_mine >= per_user then
    raise exception 'ECUBE_AI_LIMIT_USER' using errcode = 'check_violation';
  end if;

  insert into public.ai_usage (user_id, feature, model) values (me, ai_start.feature, model) returning id into new_id;
  return jsonb_build_object('id', new_id, 'provider', provider, 'model', model, 'ollama_url', ollama_url,
    'left_today', least(per_user - used_mine, total - used_all) - 1);
end;
$$;
revoke execute on function public.ai_start(text) from public, anon;
grant execute on function public.ai_start(text) to authenticated;

create or replace function public.ai_finish(usage_id uuid, duration_ms integer, outcome text, attempts integer)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_member(), false) then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  if outcome not in ('ok', 'invalid_reply', 'timeout', 'failed') then
    raise exception 'ECUBE_AI_OUTCOME' using errcode = 'check_violation';
  end if;
  update public.ai_usage u
  set outcome = ai_finish.outcome,
      duration_ms = greatest(0, least(ai_finish.duration_ms, 600000)),
      attempts = greatest(1, least(ai_finish.attempts, 5))
  where u.id = usage_id and u.user_id = auth.uid() and u.outcome = 'started';
  if not found then
    raise exception 'ECUBE_AI_USAGE_NOT_FOUND' using errcode = 'check_violation';
  end if;
end;
$$;
revoke execute on function public.ai_finish(uuid, integer, text, integer) from public, anon;
grant execute on function public.ai_finish(uuid, integer, text, integer) to authenticated;
