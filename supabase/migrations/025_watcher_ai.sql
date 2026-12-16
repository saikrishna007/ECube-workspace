-- 025 Outside watcher: AI summary and proposals (Prompt 24c).
--
-- The watcher (its own job account) may now ask the AI model about the items
-- it keeps, through the same door as everyone else: ai_start() and
-- ai_finish(), the on/off switch and the daily limits, one ai_usage row per
-- call. It gets its own daily limit (ai_daily_limit_watcher), which also
-- counts towards the total for everyone.
--   * Settings: ai_daily_limit_watcher (50), ai_watcher_triage_model (the
--     cheap model that sorts items first) and ai_watcher_mode (two_stage:
--     cheap model first, then the main model for relevant items; single: the
--     main model only). The evaluation decides the starting mode.
--   * ai_usage rows of the watcher have no person (user_id empty) and job
--     'watcher'. Management sees them; the watcher reads nothing back.
--   * watcher_ai_mode(): which mode to use (the watcher cannot read settings).
--   * watcher_mark_item(): the watcher may set "relevant" once, on an item it
--     added in the last day. Nothing else about an item changes.
--   * Items are matched to ECube records by rules in the database when they
--     are added, never by the model and never by the watcher, which still
--     cannot read compliance, companies or engagements: a compliance item
--     whose short name (GST, TDS) or authority appears in the item, else a
--     live engagement or company whose name appears.

-- ---------- Settings ----------

insert into public.settings (key, value, description) values
  ('ai_daily_limit_watcher', '50', 'AI calls the outside watcher may make each day (days start 00:00 UTC); they also count towards the total'),
  ('ai_watcher_triage_model', '"@cf/meta/llama-3.1-8b-instruct-fp8-fast"', 'The cheap model that sorts outside items first (two-stage mode)'),
  ('ai_watcher_mode', '"single"', 'two_stage: cheap model sorts, main model summarises relevant items; single: main model only')
on conflict (key) do nothing;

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
                 'ai_daily_limit_per_user', 'ai_daily_limit_total', 'ai_daily_limit_watcher') then
    if jsonb_typeof(v) <> 'number' then
      raise exception 'ECUBE_SETTING_VALUE' using errcode = 'check_violation';
    end if;
    n := (v #>> '{}')::numeric;
    if new.key = 'contact_review_months' then
      biggest := 60;
    elsif new.key in ('ai_daily_limit_per_user', 'ai_daily_limit_watcher') then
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
  elsif new.key in ('ai_model', 'ai_watcher_triage_model') then
    if jsonb_typeof(v) <> 'string' or (v #>> '{}') !~ '^[A-Za-z0-9@/_.:-]{1,120}$' then
      raise exception 'ECUBE_SETTING_VALUE' using errcode = 'check_violation';
    end if;
  elsif new.key = 'ai_watcher_mode' then
    if jsonb_typeof(v) <> 'string' or (v #>> '{}') not in ('two_stage', 'single') then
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

-- ---------- Usage rows for the watcher ----------

alter table public.ai_usage alter column user_id drop not null;
alter table public.ai_usage add column job text;
alter table public.ai_usage add constraint ai_usage_who check (
  (user_id is not null and job is null) or (user_id is null and job = 'watcher'));
comment on column public.ai_usage.job is 'Set for calls made by a job account (watcher); then user_id is empty.';
create index ai_usage_job_day on public.ai_usage (job, started_at) where job is not null;

-- Watcher features, and which model each uses.
create or replace function public.ai_start(feature text)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  me uuid := auth.uid();
  watcher boolean := false;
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
    if coalesce(public.is_agent_for('watcher'), false) and feature in ('watcher_triage', 'watcher_summary') then
      watcher := true;
    else
      raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
    end if;
  end if;
  if feature is null or feature !~ '^[a-z][a-z0-9_]{0,39}$' then
    raise exception 'ECUBE_AI_FEATURE' using errcode = 'check_violation';
  end if;
  select coalesce((value #>> '{}')::boolean, false) into enabled from public.settings where key = 'ai_enabled' and deleted_at is null;
  if not coalesce(enabled, false) then
    raise exception 'ECUBE_AI_OFF' using errcode = 'check_violation';
  end if;
  select value #>> '{}' into provider from public.settings where key = 'ai_provider' and deleted_at is null;
  select value #>> '{}' into model from public.settings
    where key = case when watcher and feature = 'watcher_triage' then 'ai_watcher_triage_model' else 'ai_model' end and deleted_at is null;
  select value #>> '{}' into ollama_url from public.settings where key = 'ai_ollama_url' and deleted_at is null;
  select (value #>> '{}')::int into per_user from public.settings
    where key = case when watcher then 'ai_daily_limit_watcher' else 'ai_daily_limit_per_user' end and deleted_at is null;
  select (value #>> '{}')::int into total from public.settings where key = 'ai_daily_limit_total' and deleted_at is null;
  if provider is null or model is null or per_user is null or total is null then
    raise exception 'ECUBE_AI_SETTINGS' using errcode = 'check_violation';
  end if;

  -- One start at a time, so two calls at once cannot both take the last place.
  perform pg_advisory_xact_lock(hashtext('ecube_ai_usage'));
  select count(*) filter (where (watcher and u.job = 'watcher') or (not watcher and u.user_id = me)), count(*)
    into used_mine, used_all
  from public.ai_usage u where u.started_at >= public.ai_day_start() and u.deleted_at is null;
  if used_all >= total then
    raise exception 'ECUBE_AI_LIMIT_TOTAL' using errcode = 'check_violation';
  end if;
  if used_mine >= per_user then
    raise exception 'ECUBE_AI_LIMIT_USER' using errcode = 'check_violation';
  end if;

  if watcher then
    insert into public.ai_usage (user_id, job, feature, model) values (null, 'watcher', ai_start.feature, model) returning id into new_id;
  else
    insert into public.ai_usage (user_id, feature, model) values (me, ai_start.feature, model) returning id into new_id;
  end if;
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
declare
  watcher boolean := false;
begin
  if not coalesce(public.is_member(), false) then
    if coalesce(public.is_agent_for('watcher'), false) then
      watcher := true;
    else
      raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
    end if;
  end if;
  if outcome not in ('ok', 'invalid_reply', 'timeout', 'failed') then
    raise exception 'ECUBE_AI_OUTCOME' using errcode = 'check_violation';
  end if;
  update public.ai_usage u
  set outcome = ai_finish.outcome,
      duration_ms = greatest(0, least(ai_finish.duration_ms, 600000)),
      attempts = greatest(1, least(ai_finish.attempts, 5))
  where u.id = usage_id and u.outcome = 'started'
    and ((watcher and u.job = 'watcher') or (not watcher and u.user_id = auth.uid()));
  if not found then
    raise exception 'ECUBE_AI_USAGE_NOT_FOUND' using errcode = 'check_violation';
  end if;
end;
$$;
revoke execute on function public.ai_finish(uuid, integer, text, integer) from public, anon;
grant execute on function public.ai_finish(uuid, integer, text, integer) to authenticated;

-- Which mode the watcher uses. Management and the watcher only.
create or replace function public.watcher_ai_mode()
returns text
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  mode text;
begin
  if not (coalesce(public.is_management(), false) or coalesce(public.is_agent_for('watcher'), false)) then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  select value #>> '{}' into mode from public.settings where key = 'ai_watcher_mode' and deleted_at is null;
  return coalesce(mode, 'single');
end;
$$;
revoke execute on function public.watcher_ai_mode() from public, anon;
grant execute on function public.watcher_ai_mode() to authenticated;

-- ---------- Marking an item relevant (once) ----------

create or replace function public.watcher_mark_item(item_id uuid, is_relevant boolean)
returns boolean
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  done boolean;
begin
  if not coalesce(public.is_agent_for('watcher'), false) then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  if is_relevant is null then
    raise exception 'ECUBE_ITEM_RELEVANT' using errcode = 'check_violation';
  end if;
  perform set_config('ecube.housekeeping', 'on', true);
  update public.external_items i
  set relevant = is_relevant
  where i.id = item_id and i.created_by = auth.uid() and i.relevant is null
    and i.deleted_at is null and i.fetched_at > now() - interval '1 day';
  done := found;
  perform set_config('ecube.housekeeping', 'off', true);
  return done;
end;
$$;
revoke execute on function public.watcher_mark_item(uuid, boolean) from public, anon;
grant execute on function public.watcher_mark_item(uuid, boolean) to authenticated;

-- ---------- Matching items to ECube records, by rules ----------

-- Escapes text for use inside a regular expression.
create or replace function public.regex_quote(t text)
returns text
language sql
immutable
set search_path = ''
as $$ select regexp_replace(t, '([.\\+*?\[\]^$(){}=!<>|:#/-])', '\\\1', 'g') $$;

-- The record an outside item is about, or null: {"table": ..., "id": ...}.
-- Called only by the insert trigger below; nobody signed in may call it.
create or replace function public.watcher_match_text(item_text text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  hit uuid;
begin
  if item_text is null or btrim(item_text) = '' then
    return null;
  end if;
  -- 1. A compliance item: one of its short names in capitals (GST, TDS, ROC)
  --    or its authority, as whole words. Open items first, then the nearest due date.
  select c.id into hit
  from public.compliance_items c
  where c.deleted_at is null
    and (
      exists (
        select 1 from regexp_matches(c.title, '\m[A-Z]{2,6}\M', 'g') m(code)
        where item_text ~* ('\m' || public.regex_quote(m.code[1]) || '\M'))
      or (c.authority is not null and char_length(btrim(c.authority)) >= 4
          and item_text ~* ('\m' || public.regex_quote(btrim(c.authority)) || '\M')))
  order by (c.status = 'filed'), c.due_date nulls last, c.created_at
  limit 1;
  if hit is not null then
    return jsonb_build_object('table', 'compliance_items', 'id', hit);
  end if;

  -- 2. A company named in the item (whole words, at least 4 letters).
  select co.id into hit
  from public.companies co
  where co.deleted_at is null and char_length(btrim(co.name)) >= 4
    and item_text ~* ('\m' || public.regex_quote(btrim(co.name)) || '\M')
  order by char_length(co.name) desc
  limit 1;
  if hit is null then
    return null;
  end if;

  -- 3. Its newest live engagement (mandate), else the company itself.
  return coalesce(
    (select jsonb_build_object('table', 'engagements', 'id', e.id)
     from public.engagements e
     where e.company_id = hit and e.deleted_at is null
     order by e.updated_at desc
     limit 1),
    jsonb_build_object('table', 'companies', 'id', hit));
end;
$$;
revoke execute on function public.watcher_match_text(text) from public, anon, authenticated;

create or replace function public.external_items_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- Whatever the watcher sent, the match comes from the rules.
  new.matched_record := public.watcher_match_text(concat_ws(' ', new.title, new.summary));
  return new;
end;
$$;
revoke execute on function public.external_items_match() from public, anon, authenticated;
create trigger external_items_match before insert on public.external_items
  for each row execute function public.external_items_match();
