-- 012 Faster access checks. No change to who can do what.
--
-- 1. Every access rule now asks "is this person a member / in management /
--    who are they" once per query instead of once per row, by wrapping the
--    checks in (select ...), the form Supabase recommends. Without it, a list
--    of a few thousand rows could run the check millions of times when the
--    database had not yet gathered statistics (found with 3,000 sample rows:
--    the CB list took over two minutes straight after a bulk load, and half a
--    second once statistics existed). The rules themselves are unchanged.
-- 2. engagement_list works out freshness itself instead of joining the
--    engagements table to itself through engagement_freshness. Same columns
--    and values, plus import_id at the end.
-- The access matrix in supabase/tests/rls_checks.sql checks every rule for
-- every role after this change.

alter policy "engagement owner or management adds activities" on public.activities
  with check (((select public.is_management()) OR ((engagement_id IS NOT NULL) AND (type <> 'investor'::text) AND public.can_edit_engagement(engagement_id))));

alter policy "engagement owner or management edits activities" on public.activities
  using (((select public.is_management()) OR ((engagement_id IS NOT NULL) AND (type <> 'investor'::text) AND public.can_edit_engagement(engagement_id))))
  with check (((select public.is_management()) OR ((engagement_id IS NOT NULL) AND (type <> 'investor'::text) AND public.can_edit_engagement(engagement_id))));

alter policy "engagement trail is read by members; the rest by management" on public.activities
  using (((select public.is_management()) OR ((select public.is_member()) AND (engagement_id IS NOT NULL) AND (type <> 'investor'::text))));

alter policy "management adds allowed users" on public.allowed_users
  with check ((select public.is_management()));

alter policy "management edits allowed users" on public.allowed_users
  using ((select public.is_management()))
  with check ((select public.is_management()));

alter policy "management reads allowed users" on public.allowed_users
  using ((select public.is_management()));

alter policy "management reads history" on public.audit_log
  using ((select public.is_management()));

alter policy "members add companies they own; management adds any" on public.companies
  with check (((select public.is_management()) OR ((select public.is_member()) AND (owner_id = (select auth.uid())))));

alter policy "members read companies" on public.companies
  using ((select public.is_member()));

alter policy "owner or management edits companies" on public.companies
  using (((select public.is_management()) OR ((select public.is_member()) AND (owner_id = (select auth.uid())))))
  with check (((select public.is_management()) OR ((select public.is_member()) AND (owner_id = (select auth.uid())))));

alter policy "company owner or management adds contacts" on public.contacts
  with check (public.can_edit_company(company_id));

alter policy "company owner or management edits contacts" on public.contacts
  using (public.can_edit_company(company_id))
  with check (public.can_edit_company(company_id));

alter policy "members read contacts" on public.contacts
  using ((select public.is_member()));

alter policy "members add engagements they own; management adds any" on public.engagements
  with check (((select public.is_management()) OR ((select public.is_member()) AND (owner_id = (select auth.uid())))));

alter policy "members read engagements" on public.engagements
  using ((select public.is_member()));

alter policy "owner or management edits engagements" on public.engagements
  using (((select public.is_management()) OR ((select public.is_member()) AND (owner_id = (select auth.uid())))))
  with check (((select public.is_management()) OR ((select public.is_member()) AND (owner_id = (select auth.uid())))));

alter policy "management marks feedback done or archives it" on public.feedback
  using ((select public.is_management()))
  with check ((select public.is_management()));

alter policy "members read their own feedback; management reads all" on public.feedback
  using (((select public.is_management()) OR ((select public.is_member()) AND (created_by = (select auth.uid())))));

alter policy "members send feedback" on public.feedback
  with check (((select public.is_member()) AND (status = 'new'::text) AND (deleted_at IS NULL)));

alter policy "management adds imports" on public.import_batches
  with check (((select public.is_management()) AND (status = 'loaded'::text) AND (deleted_at IS NULL)));

alter policy "management reads imports" on public.import_batches
  using ((select public.is_management()));

alter policy "management updates imports" on public.import_batches
  using ((select public.is_management()))
  with check ((select public.is_management()));

alter policy "members read profiles" on public.profiles
  using ((select public.is_member()));

alter policy "users edit own profile, management edits all" on public.profiles
  using (((select public.is_member()) AND ((id = (select auth.uid())) OR (select public.is_management()))))
  with check (((select public.is_member()) AND ((id = (select auth.uid())) OR (select public.is_management()))));

alter policy "management adds settings" on public.settings
  with check ((select public.is_management()));

alter policy "management edits settings" on public.settings
  using ((select public.is_management()))
  with check ((select public.is_management()));

alter policy "members read settings" on public.settings
  using ((select public.is_member()));

alter policy "management adds stages" on public.stages
  with check ((select public.is_management()));

alter policy "management edits stages" on public.stages
  using ((select public.is_management()))
  with check ((select public.is_management()));

alter policy "members read stages" on public.stages
  using ((select public.is_member()));

alter policy "members add their own tasks" on public.tasks
  with check (((select public.is_member()) AND (owner_id = (select auth.uid()))));

alter policy "members edit their own tasks" on public.tasks
  using (((select public.is_member()) AND (owner_id = (select auth.uid()))))
  with check (((select public.is_member()) AND (owner_id = (select auth.uid()))));

alter policy "members read their own tasks; management reads all" on public.tasks
  using (((select public.is_member()) AND ((owner_id = (select auth.uid())) OR (select public.is_management()))));

-- ---------- engagement_list without the self-join ----------

create or replace view public.engagement_list
with (security_invoker = true)
as
with limits as (
  select
    coalesce((select (value #>> '{}')::integer from public.settings where key = 'ageing_days'), 7) as ageing_days,
    coalesce((select (value #>> '{}')::integer from public.settings where key = 'stale_days'), 14) as stale_days,
    (select (value #>> '{}')::numeric from public.settings where key = 'usd_inr') as usd_inr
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
