-- 016 Search, saved views and export.
--
-- Search: one function, search_all(q), that runs with the signed-in user's own
-- access (security invoker), so every table's row level security decides what
-- comes back. A team user never sees investor conversations, candidates,
-- compliance items, investor-type activities or unlinked activities, because
-- those tables' own rules hide them. Matching: case-insensitive "contains"
-- (ilike) on names, titles and notes, plus trigram word similarity on names
-- and titles for near misses ("solr" finds "Sample Solar Co").
--
-- Saved views: each person's named filter sets for a list page. Private.
--
-- Export: export_rows() hands back the rows of a list for a CSV or Excel
-- file, for management only, and records each export in the history. Team
-- users are refused by the database, not only by hidden buttons.

-- ---------- Search ----------

-- Trigram indexes for the "contains" and near-miss matching.
create index companies_name_search_trgm on public.companies using gin (name extensions.gin_trgm_ops);
create index contacts_name_trgm on public.contacts using gin (name extensions.gin_trgm_ops);
create index engagements_name_trgm on public.engagements using gin (name extensions.gin_trgm_ops);
create index engagements_summary_trgm on public.engagements using gin (summary extensions.gin_trgm_ops);
create index activities_title_trgm on public.activities using gin (title extensions.gin_trgm_ops);
create index activities_note_trgm on public.activities using gin (note extensions.gin_trgm_ops);
create index investor_conversations_name_trgm on public.investor_conversations using gin (name extensions.gin_trgm_ops);
create index candidates_name_trgm on public.candidates using gin (name extensions.gin_trgm_ops);
create index compliance_items_title_trgm on public.compliance_items using gin (title extensions.gin_trgm_ops);

-- A short piece of text around the first place the words appear, on one line.
create or replace function public.search_snippet(txt text, q text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  with t as (select regexp_replace(coalesce(txt, ''), '\s+', ' ', 'g') as s),
  p as (select s, strpos(lower(s), lower(btrim(q))) as at from t)
  select case
    when s = '' then null
    when at = 0 then case when char_length(s) > 120 then left(s, 120) || '…' else s end
    else
      case when at > 50 then '…' else '' end
      || substr(s, greatest(1, at - 50), 120)
      || case when char_length(s) > at - 50 + 120 then '…' else '' end
  end
  from p
$$;

-- The search text made safe for ilike: % and _ match themselves.
create or replace function public.search_escape(q text)
returns text
language sql
immutable
parallel safe
set search_path = ''
as $$
  select replace(replace(replace(btrim(q), '\', '\\'), '%', '\%'), '_', '\_')
$$;

-- Everything the signed-in user may see whose name, title or notes contain
-- the words, grouped by kind, best matches first, at most 25 of each kind.
-- Fewer than 2 characters (or more than 100) returns nothing.
-- kind: company, contact, engagement, activity, investor, candidate, compliance.
-- link_id and track say where to open it; on_date is an activity's date.
create or replace function public.search_all(q text)
returns table (
  kind text,
  id uuid,
  title text,
  detail text,
  snippet text,
  track text,
  link_id uuid,
  on_date date,
  rank real
)
language sql
stable
security invoker
set search_path = ''
as $$
  with input as (
    select btrim(q) as q, '%' || public.search_escape(q) || '%' as pat, public.search_escape(q) || '%' as pre
    where char_length(btrim(coalesce(q, ''))) between 2 and 100
  ),
  hits as (
    -- Companies: name, sector, notes.
    select 'company'::text as kind, c.id, c.name as title, c.sector as detail,
      case when c.name ilike i.pat then null else public.search_snippet(coalesce(nullif(c.notes, ''), c.sector), i.q) end as snippet,
      null::text as track, c.id as link_id, null::date as on_date,
      c.name as name_field,
      (c.name ilike i.pat) as name_hit,
      (coalesce(c.sector, '') ilike i.pat or coalesce(c.notes, '') ilike i.pat) as other_hit
    from public.companies c, input i
    where c.deleted_at is null
    union all
    -- Contacts: name, role, email; opened on their company.
    select 'contact', ct.id, ct.name, co.name || coalesce(' · ' || nullif(ct.role, ''), ''),
      case when ct.name ilike i.pat then null else public.search_snippet(concat_ws(' · ', ct.role, ct.email), i.q) end,
      null, ct.company_id, null,
      ct.name,
      ct.name ilike i.pat,
      coalesce(ct.role, '') ilike i.pat or coalesce(ct.email, '') ilike i.pat
    from public.contacts ct
    join public.companies co on co.id = ct.company_id
    cross join input i
    where ct.deleted_at is null and co.deleted_at is null
    union all
    -- Engagements: company and engagement name, summary, next step, country.
    select 'engagement', e.id, co.name || coalesce(' · ' || nullif(e.name, ''), ''),
      upper(e.track::text) || ' · ' || s.name,
      case when co.name ilike i.pat or coalesce(e.name, '') ilike i.pat then null
           else public.search_snippet(concat_ws(' · ', e.summary, e.next_action), i.q) end,
      e.track::text, e.id, null,
      co.name || ' ' || coalesce(e.name, ''),
      co.name ilike i.pat or coalesce(e.name, '') ilike i.pat,
      coalesce(e.summary, '') ilike i.pat or coalesce(e.next_action, '') ilike i.pat
        or coalesce(e.country, '') ilike i.pat or coalesce(e.instrument, '') ilike i.pat
    from public.engagements e
    join public.companies co on co.id = e.company_id
    join public.stages s on s.id = e.stage_id
    cross join input i
    where e.deleted_at is null
    union all
    -- Activities and their notes (stage changes are left out). Opened on the
    -- engagement, or on the weekly log for unlinked ones.
    select 'activity', a.id, a.title, a.type,
      public.search_snippet(concat_ws(' · ', a.note, a.after_note, array_to_string(a.people, ', ')), i.q),
      e.track::text, a.engagement_id, a.date,
      a.title,
      a.title ilike i.pat,
      coalesce(a.note, '') ilike i.pat or coalesce(a.after_note, '') ilike i.pat
        or array_to_string(a.people, ' ') ilike i.pat
    from public.activities a
    left join public.engagements e on e.id = a.engagement_id
    cross join input i
    where a.deleted_at is null and a.type <> 'stage_change'
    union all
    -- Management records. Their tables' rules return nothing to anyone else.
    select 'investor', v.id, v.name, concat_ws(' · ', v.type, v.status),
      case when v.name ilike i.pat then null else public.search_snippet(coalesce(v.notes, v.type), i.q) end,
      null, v.id, null,
      v.name,
      v.name ilike i.pat,
      coalesce(v.type, '') ilike i.pat or coalesce(v.notes, '') ilike i.pat
    from public.investor_conversations v, input i
    where v.deleted_at is null
    union all
    select 'candidate', d.id, d.name, d.role,
      case when d.name ilike i.pat then null else public.search_snippet(concat_ws(' · ', d.role, d.source, d.notes), i.q) end,
      null, d.id, null,
      d.name,
      d.name ilike i.pat,
      coalesce(d.role, '') ilike i.pat or coalesce(d.source, '') ilike i.pat or coalesce(d.notes, '') ilike i.pat
    from public.candidates d, input i
    where d.deleted_at is null
    union all
    select 'compliance', m.id, m.title, m.authority,
      case when m.title ilike i.pat then null else public.search_snippet(concat_ws(' · ', m.authority, m.period, m.notes), i.q) end,
      null, m.id, m.due_date,
      m.title,
      m.title ilike i.pat,
      coalesce(m.authority, '') ilike i.pat or coalesce(m.period, '') ilike i.pat or coalesce(m.notes, '') ilike i.pat
    from public.compliance_items m, input i
    where m.deleted_at is null
  ),
  scored as (
    select h.*,
      case
        when lower(h.title) = lower(i.q) then 1.0
        when h.title ilike i.pre then 0.95
        when h.name_hit then 0.9
        when h.other_hit then 0.6
        when char_length(i.q) >= 3 then extensions.word_similarity(i.q, h.name_field)
        else 0
      end::real as score
    from hits h, input i
  ),
  ranked as (
    select s.*, row_number() over (partition by s.kind order by s.score desc, s.title) as n
    from scored s
    where s.name_hit or s.other_hit or s.score >= 0.5
  )
  select r.kind, r.id, r.title, r.detail, r.snippet, r.track, r.link_id, r.on_date, r.score
  from ranked r
  where r.n <= 25
  order by r.kind, r.score desc, r.title
$$;

revoke execute on function public.search_all(text) from public, anon;
grant execute on function public.search_all(text) to authenticated;

-- ---------- Saved views ----------

create table public.saved_views (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id),
  page text not null,
  name text not null,
  query text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint saved_views_page check (page ~ '^/[a-z/]{1,40}$'),
  constraint saved_views_name check (btrim(name) <> '' and char_length(name) <= 60),
  constraint saved_views_query check (char_length(query) <= 1000 and query !~ '^\?')
);
create unique index saved_views_unique_name on public.saved_views (user_id, page, lower(btrim(name))) where deleted_at is null;
create index saved_views_created_by on public.saved_views (created_by);
select public.add_standard_triggers('public.saved_views');

alter table public.saved_views enable row level security;

create policy "members read their own saved views"
  on public.saved_views for select to authenticated
  using ((select public.is_member()) and user_id = (select auth.uid()));

create policy "members add their own saved views"
  on public.saved_views for insert to authenticated
  with check ((select public.is_member()) and user_id = (select auth.uid()));

create policy "members change their own saved views"
  on public.saved_views for update to authenticated
  using ((select public.is_member()) and user_id = (select auth.uid()))
  with check ((select public.is_member()) and user_id = (select auth.uid()));

-- ---------- Export (management only) ----------

alter table public.audit_log drop constraint audit_log_action_check;
alter table public.audit_log add constraint audit_log_action_check
  check (action in ('insert', 'update', 'archive', 'restore', 'reassign', 'export'));

-- Records one export in the history. Only management; called by export_rows.
create or replace function public.log_export(list text, file_format text, row_count integer, filters text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not (select public.is_management()) then
    raise exception 'ECUBE_EXPORT_MANAGEMENT_ONLY' using errcode = 'insufficient_privilege';
  end if;
  insert into public.audit_log (table_name, record_id, action, changed_by, changed_fields, old_values, new_values)
  values ('export', gen_random_uuid(), 'export', auth.uid(), array['rows'], null,
          jsonb_build_object('list', list, 'format', file_format, 'rows', row_count, 'filters', left(coalesce(filters, ''), 1000)));
end;
$$;
revoke execute on function public.log_export(text, text, integer, text) from public, anon;
grant execute on function public.log_export(text, text, integer, text) to authenticated;

-- The rows of a list, in the order given, for a CSV or Excel file. Reads with
-- the caller's own access; refuses anyone but management; records the export.
-- list: companies, cb, sem, tasks, activities, investors, candidates,
-- compliance or ei. ids: the rows shown on screen after filtering (at most 20,000).
create or replace function public.export_rows(list text, ids uuid[], file_format text, filters text default '')
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  source_view text;
  extra text := '';
  result jsonb;
begin
  if not coalesce((select public.is_management()), false) then
    raise exception 'ECUBE_EXPORT_MANAGEMENT_ONLY' using errcode = 'insufficient_privilege';
  end if;
  if file_format not in ('csv', 'xlsx') then
    raise exception 'ECUBE_EXPORT_FORMAT' using errcode = 'check_violation';
  end if;
  if ids is null or cardinality(ids) > 20000 then
    raise exception 'ECUBE_EXPORT_TOO_MANY' using errcode = 'check_violation';
  end if;
  case list
    when 'companies' then source_view := 'company_summary';
    when 'cb' then source_view := 'engagement_list'; extra := ' and v.track = ''cb''';
    when 'sem' then source_view := 'engagement_list'; extra := ' and v.track = ''sem''';
    when 'tasks' then source_view := 'task_list';
    when 'activities' then source_view := 'activity_list';
    when 'investors' then source_view := 'investor_list';
    when 'candidates' then source_view := 'candidate_list';
    when 'compliance' then source_view := 'compliance_list';
    when 'ei' then source_view := 'ei_list';
    else raise exception 'ECUBE_EXPORT_LIST' using errcode = 'check_violation';
  end case;

  execute format(
    'select coalesce(jsonb_agg(to_jsonb(v) order by array_position($1, v.id)), ''[]''::jsonb)
     from public.%I v where v.id = any($1)%s', source_view, extra)
    into result using ids;

  perform public.log_export(list, file_format, jsonb_array_length(result), filters);
  return result;
end;
$$;
revoke execute on function public.export_rows(text, uuid[], text, text) from public, anon;
grant execute on function public.export_rows(text, uuid[], text, text) to authenticated;
