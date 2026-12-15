-- 021: Paste to update and Do requests.
--
-- A pasted note (or a sentence Quick add could not read) becomes one
-- ai_proposals row of type 'paste_update'. Its payload holds groups: the log
-- entry, the next action, the stage change and each new contact. A person
-- accepts, edits or rejects each group on its own; only then is the real
-- table written, by ai_apply_group(), with the person's own rights.
--
-- Each group is applied once only: the proposal row is locked and the
-- group's decision is recorded in the same transaction as the write, so a
-- double click or two tabs save one entry.

alter table public.ai_proposals
  add column decisions jsonb not null default '{}'::jsonb,
  add constraint ai_proposals_decisions check (jsonb_typeof(decisions) = 'object');
comment on column public.ai_proposals.decisions is
  'One entry per decided group: {"outcome": accepted|edited|rejected, "by": uuid, "at": time, "record": uuid}. Written only by ai_apply_group() and ai_reject_group().';

-- The guard from 020, plus: decisions only grow, and only through the two
-- functions below (they mark the transaction with ecube.ai_deciding).
create or replace function public.ai_proposals_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  k text;
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' or new.reviewed_by is not null or new.reviewed_at is not null
       or new.decisions <> '{}'::jsonb then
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
  if new.decisions is distinct from old.decisions then
    if coalesce(current_setting('ecube.ai_deciding', true), '') <> new.id::text then
      raise exception 'ECUBE_AI_PROPOSAL_FIXED' using errcode = 'check_violation';
    end if;
    for k in select jsonb_object_keys(old.decisions) loop
      if new.decisions -> k is distinct from old.decisions -> k then
        raise exception 'ECUBE_AI_GROUP_DONE' using errcode = 'check_violation';
      end if;
    end loop;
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

-- Who accepted or rejected what goes into the history. Only changes are
-- recorded: the pasted text itself is not copied into the history.
create trigger audit_update after update on public.ai_proposals
  for each row execute function public.audit_row();

-- The decisions after one more group is decided (pure; writes nothing).
create or replace function public.ai_decided(decisions jsonb, grp text, outcome text, record uuid)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select decisions || jsonb_build_object(grp, jsonb_build_object(
    'outcome', outcome, 'by', auth.uid(), 'at', now(), 'record', record))
$$;

-- The proposal's status once every group is decided, else null (pure).
create or replace function public.ai_final_status(payload jsonb, decisions jsonb)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when (select count(*) from jsonb_object_keys(decisions)) < (select count(*) from jsonb_object_keys(coalesce(payload -> 'groups', '{}'::jsonb))) then null
    when not exists (select 1 from jsonb_each(decisions) d where d.value ->> 'outcome' <> 'rejected') then 'rejected'
    when exists (select 1 from jsonb_each(decisions) d where d.value ->> 'outcome' = 'edited') then 'edited'
    else 'accepted'
  end
$$;

-- Locks and returns a pending paste_update proposal the caller may review.
-- Row level security limits it to the author's own, or all for management.
create or replace function public.ai_lock_proposal(proposal uuid)
returns public.ai_proposals
language plpgsql
security invoker
set search_path = ''
as $$
declare
  p public.ai_proposals;
begin
  if not coalesce(public.is_member(), false) then
    raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
  end if;
  select * into p from public.ai_proposals
   where id = proposal and type = 'paste_update' and deleted_at is null
   for update;
  if not found then
    raise exception 'ECUBE_AI_PROPOSAL_NOT_FOUND' using errcode = 'check_violation';
  end if;
  if p.status <> 'pending' then
    raise exception 'ECUBE_AI_GROUP_DONE' using errcode = 'check_violation';
  end if;
  return p;
end;
$$;

-- Applies one group, as the person who clicked Accept. vals holds the
-- fields as the person confirmed them; edited says whether they changed
-- anything. The usual access rules apply to every write.
--   activity:     {type, date, title, note, people}  (engagement needed except investor entries)
--   next_action:  {text, date}                        (engagement needed)
--   stage_change: {stage_id, reason}                  (engagement needed)
--   contact_N:    {name, role, email, phone}          (company needed)
create or replace function public.ai_apply_group(
  proposal uuid,
  grp text,
  vals jsonb,
  edited boolean default false,
  engagement uuid default null,
  company uuid default null
)
returns uuid
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  p public.ai_proposals := public.ai_lock_proposal(proposal);
  e record;
  record_id uuid;
  kind text;
  area text;
  decided jsonb;
begin
  if grp is null or not (p.payload -> 'groups') ? grp then
    raise exception 'ECUBE_AI_GROUP' using errcode = 'check_violation';
  end if;
  if p.decisions ? grp then
    raise exception 'ECUBE_AI_GROUP_DONE' using errcode = 'check_violation';
  end if;
  if vals is null or jsonb_typeof(vals) <> 'object' then
    raise exception 'ECUBE_AI_VALUES' using errcode = 'check_violation';
  end if;

  if engagement is not null then
    select x.id, x.company_id, x.track::text as track into e
      from public.engagements x where x.id = engagement and x.deleted_at is null;
    if not found then
      raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
    end if;
    if company is not null and e.company_id <> company then
      raise exception 'ECUBE_AI_WRONG_DEAL' using errcode = 'check_violation';
    end if;
  end if;

  kind := case when grp ~ '^contact_[0-9]{1,2}$' then 'contact' else grp end;

  if kind = 'activity' then
    if vals ->> 'type' = 'investor' then
      if engagement is not null then
        raise exception 'ECUBE_AI_WRONG_DEAL' using errcode = 'check_violation';
      end if;
      area := 'investors';
    elsif engagement is null then
      raise exception 'ECUBE_AI_DEAL_NEEDED' using errcode = 'check_violation';
    else
      area := e.track;
    end if;
    insert into public.activities (engagement_id, type, date, title, note, people, module_tag)
    values (
      engagement,
      vals ->> 'type',
      (vals ->> 'date')::date,
      btrim(coalesce(vals ->> 'title', '')),
      nullif(btrim(coalesce(vals ->> 'note', '')), ''),
      coalesce((select array_agg(btrim(x)) from jsonb_array_elements_text(coalesce(vals -> 'people', '[]'::jsonb)) x where btrim(x) <> ''), '{}'),
      area
    )
    returning id into record_id;

  elsif kind = 'next_action' then
    if engagement is null then
      raise exception 'ECUBE_AI_DEAL_NEEDED' using errcode = 'check_violation';
    end if;
    update public.engagements
       set next_action = btrim(coalesce(vals ->> 'text', '')),
           next_action_date = nullif(vals ->> 'date', '')::date
     where id = engagement and deleted_at is null
    returning id into record_id;
    if record_id is null then
      raise exception 'NOT_PERMITTED' using errcode = 'insufficient_privilege';
    end if;

  elsif kind = 'stage_change' then
    if engagement is null then
      raise exception 'ECUBE_AI_DEAL_NEEDED' using errcode = 'check_violation';
    end if;
    perform public.change_engagement_stage(engagement, (vals ->> 'stage_id')::uuid, vals ->> 'reason');
    record_id := engagement;

  elsif kind = 'contact' then
    if company is null then
      raise exception 'ECUBE_AI_COMPANY_NEEDED' using errcode = 'check_violation';
    end if;
    insert into public.contacts (company_id, name, role, email, phone)
    values (
      company,
      btrim(coalesce(vals ->> 'name', '')),
      nullif(btrim(coalesce(vals ->> 'role', '')), ''),
      nullif(lower(btrim(coalesce(vals ->> 'email', ''))), ''),
      nullif(btrim(coalesce(vals ->> 'phone', '')), '')
    )
    returning id into record_id;

  else
    raise exception 'ECUBE_AI_GROUP' using errcode = 'check_violation';
  end if;

  decided := public.ai_decided(p.decisions, grp, case when edited then 'edited' else 'accepted' end, record_id);
  perform set_config('ecube.ai_deciding', p.id::text, true);
  update public.ai_proposals
     set decisions = decided, status = coalesce(public.ai_final_status(p.payload, decided), status)
   where id = p.id;
  perform set_config('ecube.ai_deciding', '', true);
  return record_id;
end;
$$;
revoke execute on function public.ai_apply_group(uuid, text, jsonb, boolean, uuid, uuid) from public, anon;
grant execute on function public.ai_apply_group(uuid, text, jsonb, boolean, uuid, uuid) to authenticated;

-- Rejects one group, or every group not yet decided when grp is null.
create or replace function public.ai_reject_group(proposal uuid, grp text default null)
returns void
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  p public.ai_proposals := public.ai_lock_proposal(proposal);
  k text;
  remaining text[];
  decided jsonb;
begin
  if grp is not null then
    if not (p.payload -> 'groups') ? grp then
      raise exception 'ECUBE_AI_GROUP' using errcode = 'check_violation';
    end if;
    if p.decisions ? grp then
      raise exception 'ECUBE_AI_GROUP_DONE' using errcode = 'check_violation';
    end if;
    remaining := array[grp];
  else
    select coalesce(array_agg(g), '{}') into remaining
      from jsonb_object_keys(p.payload -> 'groups') g where not p.decisions ? g;
  end if;
  decided := p.decisions;
  foreach k in array remaining loop
    decided := public.ai_decided(decided, k, 'rejected', null);
  end loop;
  perform set_config('ecube.ai_deciding', p.id::text, true);
  update public.ai_proposals
     -- A proposal with no groups is closed as rejected (ai_final_status says so).
     set decisions = decided, status = coalesce(public.ai_final_status(p.payload, decided), status)
   where id = p.id;
  perform set_config('ecube.ai_deciding', '', true);
end;
$$;
revoke execute on function public.ai_reject_group(uuid, text) from public, anon;
grant execute on function public.ai_reject_group(uuid, text) to authenticated;
