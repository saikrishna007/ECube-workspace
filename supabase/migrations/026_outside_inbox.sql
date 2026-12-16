-- Prompt 24d: the Outside changes inbox and the weekly compliance check.
--
--   * decide_outside_proposal(): the only way to accept, edit or reject a
--     suggestion. Management only. It applies the change in the same step
--     (a note on the matched record, a new task, or a compliance due date)
--     and records what it changed. Every change is in audit_log (the
--     tables' audit triggers). Nothing is ever applied without it.
--   * compliance_source_checks: one line per weekly look at a compliance
--     item's source page (the dates found on it). When the dates change, the
--     watcher saves a pending "due date change" suggestion; it never changes
--     the item itself, and it cannot read compliance titles or dates.
--   * outside_changes_by_week: counts for the dashboard and the weekly digest.
--
-- Rate changes are left out for now (decision of 16 Dec 2026).

-- ---------- Outside items from a compliance source page ----------

-- A compliance check's item has no feed source; it names its compliance item.
alter table public.external_items alter column source_id drop not null;
alter table public.external_items add column compliance_item_id uuid references public.compliance_items (id);
alter table public.external_items add constraint external_items_origin
  check (source_id is not null or compliance_item_id is not null);
create index external_items_compliance_item_id on public.external_items (compliance_item_id);

-- The match comes from the rules; an item from a compliance check is matched to its compliance item.
create or replace function public.external_items_match()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.compliance_item_id is not null then
    new.matched_record := jsonb_build_object('table', 'compliance_items', 'id', new.compliance_item_id);
  else
    new.matched_record := public.watcher_match_text(concat_ws(' ', new.title, new.summary));
  end if;
  return new;
end;
$$;
revoke execute on function public.external_items_match() from public, anon, authenticated;

-- The watcher may add only feed items directly; compliance-check items come
-- through watcher_record_compliance_check().
drop policy "watcher adds items" on public.external_items;
create policy "watcher adds items"
  on public.external_items for insert to authenticated
  with check ((select public.is_agent_for('watcher')) and compliance_item_id is null);

-- ---------- What a decision did ----------

alter table public.external_proposals add column applied_record jsonb;
alter table public.external_proposals add column decision_note text;
alter table public.external_proposals add constraint external_proposals_applied check (applied_record is null or (
  jsonb_typeof(applied_record) = 'object'
  and applied_record ->> 'table' in ('compliance_items', 'companies', 'engagements', 'investor_conversations', 'activities', 'tasks')
  and (applied_record ->> 'id') ~ '^[0-9a-f-]{36}$'));
alter table public.external_proposals add constraint external_proposals_decision_note
  check (decision_note is null or char_length(decision_note) <= 500);

-- As in 023, plus: a decision is made only through decide_outside_proposal(),
-- and what it applied is fixed once made.
create or replace function public.external_proposals_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  cleaning boolean := coalesce(current_setting('ecube.housekeeping', true), '') = 'on';
  deciding boolean := coalesce(current_setting('ecube.deciding', true), '') = 'on';
begin
  if tg_op = 'INSERT' then
    new.status := 'pending';
    new.reviewed_by := null;
    new.reviewed_at := null;
    new.applied_record := null;
    new.decision_note := null;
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
    if not deciding then
      raise exception 'ECUBE_PROPOSAL_USE_DECIDE' using errcode = 'check_violation';
    end if;
    new.reviewed_by := auth.uid();
    new.reviewed_at := now();
  else
    new.reviewed_by := old.reviewed_by;
    new.reviewed_at := old.reviewed_at;
    new.applied_record := old.applied_record;
    new.decision_note := old.decision_note;
  end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke execute on function public.external_proposals_guard() from public, anon, authenticated;

-- ---------- Deciding a suggestion ----------

-- Adds a dated line to a record's notes. Refuses rather than cut old notes.
create or replace function public.outside_note_line(old_notes text, line text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  out text := case when coalesce(btrim(old_notes), '') = '' then line else old_notes || E'\n\n' || line end;
begin
  if char_length(out) > 5000 then
    raise exception 'ECUBE_NOTES_FULL' using errcode = 'check_violation';
  end if;
  return out;
end;
$$;
revoke execute on function public.outside_note_line(text, text) from public, anon, authenticated;

-- decision: 'accept', 'edit' or 'reject'.
-- details (accept and edit):
--   apply_as: 'note' | 'task' | 'date_change' (default: the suggestion's kind;
--             a due date change cannot be made from a note or task suggestion)
--   note:     text (1 to 2,000 characters); target {table, id} (default: the matched record)
--   task:     title (1 to 200), owner_id (default: the person deciding; an active member),
--             due_date (optional), priority (default medium)
--   date_change: due_date (required; typed by the person), note (optional)
-- details (reject): reason (optional, up to 500 characters).
create or replace function public.decide_outside_proposal(proposal_id uuid, decision text, details jsonb default '{}'::jsonb)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  p public.external_proposals%rowtype;
  item public.external_items%rowtype;
  d jsonb := coalesce(details, '{}'::jsonb);
  apply_as text;
  target jsonb;
  t_table text;
  t_id uuid;
  body text;
  line text;
  stamp text := to_char(public.today_ist(), 'DD Mon YYYY');
  new_id uuid;
  applied jsonb;
  owner uuid;
  due date;
  old_due date;
  reason text;
begin
  if not coalesce(public.is_management(), false) then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  if decision is null or decision not in ('accept', 'edit', 'reject') then
    raise exception 'ECUBE_DECISION' using errcode = 'check_violation';
  end if;
  select * into p from public.external_proposals where id = proposal_id and deleted_at is null for update;
  if not found then
    raise exception 'ECUBE_PROPOSAL_NOT_FOUND' using errcode = 'no_data_found';
  end if;
  if p.status <> 'pending' then
    raise exception 'ECUBE_PROPOSAL_DECIDED' using errcode = 'check_violation';
  end if;
  select * into item from public.external_items where id = p.item_id;

  perform set_config('ecube.deciding', 'on', true);

  if decision = 'reject' then
    reason := nullif(btrim(coalesce(d ->> 'reason', '')), '');
    if reason is not null and char_length(reason) > 500 then
      raise exception 'ECUBE_REASON_LENGTH' using errcode = 'check_violation';
    end if;
    update public.external_proposals set status = 'rejected', decision_note = reason where id = p.id;
    perform set_config('ecube.deciding', 'off', true);
    return jsonb_build_object('status', 'rejected');
  end if;

  apply_as := coalesce(d ->> 'apply_as', p.kind);
  if apply_as not in ('note', 'task', 'date_change') then
    raise exception 'ECUBE_APPLY_AS' using errcode = 'check_violation';
  end if;
  if apply_as = 'date_change' and p.kind <> 'date_change' then
    raise exception 'ECUBE_APPLY_AS' using errcode = 'check_violation';
  end if;

  if apply_as = 'note' then
    body := btrim(coalesce(d ->> 'note', ''));
    if body = '' or char_length(body) > 2000 then
      raise exception 'ECUBE_NOTE_TEXT' using errcode = 'check_violation';
    end if;
    target := coalesce(d -> 'target', item.matched_record);
    t_table := target ->> 'table';
    if t_table is null or (target ->> 'id') !~ '^[0-9a-f-]{36}$' then
      raise exception 'ECUBE_PICK_RECORD' using errcode = 'check_violation';
    end if;
    t_id := (target ->> 'id')::uuid;
    line := stamp || ', outside change: ' || body || ' Source: ' || item.link;
    if t_table = 'compliance_items' then
      update public.compliance_items set notes = public.outside_note_line(notes, line) where id = t_id and deleted_at is null;
    elsif t_table = 'companies' then
      update public.companies set notes = public.outside_note_line(notes, line) where id = t_id and deleted_at is null;
    elsif t_table = 'investor_conversations' then
      update public.investor_conversations set notes = public.outside_note_line(notes, line) where id = t_id and deleted_at is null;
    elsif t_table = 'engagements' then
      if not exists (select 1 from public.engagements where id = t_id and deleted_at is null) then
        raise exception 'ECUBE_PICK_RECORD' using errcode = 'check_violation';
      end if;
      insert into public.activities (engagement_id, type, title, note, module_tag, created_by)
      values (t_id, 'note', left('Outside change: ' || coalesce(item.title, 'see source'), 200), left(body || E'\n\nSource: ' || item.link, 5000), 'outside', auth.uid())
      returning id into new_id;
    else
      raise exception 'ECUBE_PICK_RECORD' using errcode = 'check_violation';
    end if;
    if t_table <> 'engagements' and not found then
      raise exception 'ECUBE_PICK_RECORD' using errcode = 'check_violation';
    end if;
    applied := case when new_id is not null then jsonb_build_object('table', 'activities', 'id', new_id)
                    else jsonb_build_object('table', t_table, 'id', t_id) end;

  elsif apply_as = 'task' then
    body := btrim(coalesce(d ->> 'title', ''));
    if body = '' or char_length(body) > 200 then
      raise exception 'ECUBE_TASK_TITLE' using errcode = 'check_violation';
    end if;
    owner := coalesce(nullif(d ->> 'owner_id', '')::uuid, auth.uid());
    if not exists (
      select 1 from public.profiles pr
      join public.allowed_users a on a.email = lower(pr.email) and a.deleted_at is null
      where pr.id = owner and pr.deleted_at is null
    ) then
      raise exception 'ECUBE_TASK_OWNER' using errcode = 'check_violation';
    end if;
    due := nullif(d ->> 'due_date', '')::date;
    if coalesce(d ->> 'priority', 'medium') not in ('high', 'medium', 'low') then
      raise exception 'ECUBE_TASK_PRIORITY' using errcode = 'check_violation';
    end if;
    insert into public.tasks (owner_id, title, priority, due_date, tag, created_by)
    values (owner, body, coalesce(d ->> 'priority', 'medium'), due, 'outside', auth.uid())
    returning id into new_id;
    applied := jsonb_build_object('table', 'tasks', 'id', new_id);

  else -- date_change
    t_id := coalesce(nullif(p.payload ->> 'compliance_item_id', ''), case when item.matched_record ->> 'table' = 'compliance_items' then item.matched_record ->> 'id' end)::uuid;
    due := nullif(d ->> 'due_date', '')::date;
    if t_id is null then
      raise exception 'ECUBE_PICK_RECORD' using errcode = 'check_violation';
    end if;
    if due is null then
      raise exception 'ECUBE_DUE_DATE' using errcode = 'check_violation';
    end if;
    body := nullif(btrim(coalesce(d ->> 'note', '')), '');
    if body is not null and char_length(body) > 2000 then
      raise exception 'ECUBE_NOTE_TEXT' using errcode = 'check_violation';
    end if;
    select due_date into old_due from public.compliance_items where id = t_id and deleted_at is null for update;
    if not found then
      raise exception 'ECUBE_PICK_RECORD' using errcode = 'check_violation';
    end if;
    line := stamp || ', due date changed from ' || coalesce(to_char(old_due, 'DD Mon YYYY'), 'none') || ' to ' || to_char(due, 'DD Mon YYYY')
      || ' after checking the source.' || coalesce(' ' || body, '') || ' Source: ' || item.link;
    -- Setting last_verified_at makes the database record who verified, and when.
    update public.compliance_items
       set due_date = due, notes = public.outside_note_line(notes, line), last_verified_at = now()
     where id = t_id;
    applied := jsonb_build_object('table', 'compliance_items', 'id', t_id);
  end if;

  update public.external_proposals
     set status = case when decision = 'edit' then 'edited' else 'accepted' end,
         applied_record = applied
   where id = p.id;
  perform set_config('ecube.deciding', 'off', true);
  return jsonb_build_object('status', case when decision = 'edit' then 'edited' else 'accepted' end, 'applied', applied);
end;
$$;
revoke execute on function public.decide_outside_proposal(uuid, text, jsonb) from public, anon;
grant execute on function public.decide_outside_proposal(uuid, text, jsonb) to authenticated;

-- ---------- The weekly compliance check ----------

create table public.compliance_source_checks (
  id uuid primary key default gen_random_uuid(),
  compliance_item_id uuid not null references public.compliance_items (id),
  checked_at timestamptz not null default now(),
  outcome text not null,
  dates_found text[] not null default '{}',
  error text,
  proposal_id uuid references public.external_proposals (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint compliance_source_checks_outcome check (outcome in ('first', 'same', 'changed', 'blocked', 'failed')),
  constraint compliance_source_checks_dates check (cardinality(dates_found) <= 60),
  constraint compliance_source_checks_error check (error is null or char_length(error) <= 300),
  constraint compliance_source_checks_error_when check ((outcome in ('blocked', 'failed')) = (error is not null))
);
comment on table public.compliance_source_checks is
  'One line per weekly look at a compliance item''s source page: the date words found on it. Added by the watcher through watcher_record_compliance_check(); read by management.';
create index compliance_source_checks_item_time on public.compliance_source_checks (compliance_item_id, checked_at desc);
create index compliance_source_checks_created_by on public.compliance_source_checks (created_by);
create index compliance_source_checks_proposal_id on public.compliance_source_checks (proposal_id);

alter table public.compliance_source_checks enable row level security;
create policy "management reads compliance checks"
  on public.compliance_source_checks for select to authenticated
  using ((select public.is_management()));
revoke all on public.compliance_source_checks from anon;
revoke insert, update, delete, truncate on public.compliance_source_checks from authenticated;
grant select on public.compliance_source_checks to authenticated;

-- What the watcher may know about compliance items: the id, the source link
-- and the dates found last time. No titles, due dates or notes.
create or replace function public.watcher_compliance_sources()
returns table (id uuid, source_url text, last_dates text[], last_outcome text)
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not coalesce(public.is_agent_for('watcher'), false) then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  return query
    select c.id, c.source_url, l.dates_found, l.outcome
      from public.compliance_items c
      left join lateral (
        select x.dates_found, x.outcome from public.compliance_source_checks x
         where x.compliance_item_id = c.id and x.outcome in ('first', 'same', 'changed')
         order by x.checked_at desc limit 1
      ) l on true
     where c.deleted_at is null and c.status <> 'filed' and c.source_url is not null
     order by c.id;
end;
$$;
revoke execute on function public.watcher_compliance_sources() from public, anon;
grant execute on function public.watcher_compliance_sources() to authenticated;

-- Records one look at a source page. The outcome is worked out here from the
-- last good look: first, same or changed. A change saves one pending "due
-- date change" suggestion; the compliance item itself is never touched.
create or replace function public.watcher_record_compliance_check(compliance_item uuid, dates text[], problem text default null, blocked boolean default false)
returns text
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  link text;
  prev text[];
  clean text[];
  result text;
  added text[];
  removed text[];
  new_item uuid;
  new_proposal uuid;
begin
  if not coalesce(public.is_agent_for('watcher'), false) then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  select c.source_url into link from public.compliance_items c
   where c.id = compliance_item and c.deleted_at is null and c.status <> 'filed' and c.source_url is not null;
  if link is null then
    raise exception 'ECUBE_CHECK_ITEM' using errcode = 'no_data_found';
  end if;
  if exists (select 1 from public.compliance_source_checks x where x.compliance_item_id = compliance_item and x.checked_at > now() - interval '1 hour') then
    raise exception 'ECUBE_CHECK_TOO_SOON' using errcode = 'check_violation';
  end if;

  if problem is not null then
    insert into public.compliance_source_checks (compliance_item_id, outcome, error, created_by)
    values (compliance_item, case when blocked then 'blocked' else 'failed' end, left(problem, 300), auth.uid());
    return case when blocked then 'blocked' else 'failed' end;
  end if;

  clean := array(select distinct left(btrim(regexp_replace(x, '\s+', ' ', 'g')), 40) from unnest(coalesce(dates, '{}')) x
                  where btrim(coalesce(x, '')) <> '' order by 1);
  if cardinality(clean) > 60 then
    clean := clean[1:60];
  end if;
  select x.dates_found into prev from public.compliance_source_checks x
   where x.compliance_item_id = compliance_item and x.outcome in ('first', 'same', 'changed')
   order by x.checked_at desc limit 1;

  if prev is null then
    result := 'first';
  else
    added := array(select unnest(clean) except select unnest(prev) order by 1);
    removed := array(select unnest(prev) except select unnest(clean) order by 1);
    result := case when cardinality(added) = 0 and cardinality(removed) = 0 then 'same' else 'changed' end;
  end if;

  if result = 'changed' then
    insert into public.external_items (source_id, compliance_item_id, link, title, published_at, created_by)
    values (null, compliance_item,
            link || case when link like '%#%' then '' else '#' end || 'checked-' || to_char(now() at time zone 'Asia/Kolkata', 'YYYY-MM-DD-HH24MI'),
            'Dates changed on a compliance source page', null, auth.uid())
    returning id into new_item;
    insert into public.external_proposals (item_id, kind, payload)
    values (new_item, 'date_change', jsonb_build_object(
      'label', 'Dates on the source page changed: check the source.',
      'compliance_item_id', compliance_item,
      'source_url', link,
      'dates_added', to_jsonb(added),
      'dates_removed', to_jsonb(removed)))
    returning id into new_proposal;
  end if;

  insert into public.compliance_source_checks (compliance_item_id, outcome, dates_found, proposal_id, created_by)
  values (compliance_item, result, clean, new_proposal, auth.uid());
  return result;
end;
$$;
revoke execute on function public.watcher_record_compliance_check(uuid, text[], text, boolean) from public, anon;
grant execute on function public.watcher_record_compliance_check(uuid, text[], text, boolean) to authenticated;

-- Latest weekly check per compliance item, for the compliance screen.
create view public.compliance_check_latest
with (security_invoker = true) as
select distinct on (x.compliance_item_id)
  x.compliance_item_id, x.checked_at, x.outcome, x.error, x.proposal_id, cardinality(x.dates_found) as dates_count
from public.compliance_source_checks x
where x.deleted_at is null
order by x.compliance_item_id, x.checked_at desc;
grant select on public.compliance_check_latest to authenticated;

-- ---------- Weekly counts ----------

-- Monday-to-Sunday weeks, India time. Verified = accepted or edited.
create view public.outside_changes_by_week
with (security_invoker = true) as
select
  (date_trunc('week', p.reviewed_at at time zone 'Asia/Kolkata'))::date as week_start,
  p.kind,
  p.status,
  count(*)::integer as proposals
from public.external_proposals p
where p.deleted_at is null and p.status <> 'pending'
group by 1, 2, 3;
grant select on public.outside_changes_by_week to authenticated;
