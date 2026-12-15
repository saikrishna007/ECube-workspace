-- Sample engagements and trail entries for the TEST project only. Never run on live.
-- Every name and figure here is made up.
--
-- Run in the Supabase SQL editor of the test project after migration 007 and
-- 006_sample_companies.sql, and after at least one person has signed in (owners
-- must be real profiles). Owners are spread across whoever has signed in.
-- Safe to run twice: engagements that already exist are skipped.

do $$
declare
  people uuid[];
begin
  select array_agg(id order by name) into people from public.profiles where deleted_at is null;
  if people is null then
    raise notice 'No one has signed in yet, so there are no owners. Sign in once, then run this file again.';
    return;
  end if;

  -- Last-touched dates below are set by hand, which the app never allows.
  perform set_config('ecube.touching', 'on', true);

  create temp table sample_engagements (
    n int, company text, track public.engagement_track, name text, type text, stage text,
    amount numeric, currency text, summary text, next_action text, next_in int,
    delivery_in int, payment text, country text, instrument text, size numeric, size_currency text,
    exchange text, touched_days int, snooze_days int, snooze_reason text
  ) on commit drop;

  insert into sample_engagements values
    (1, 'Sample Solar Co', 'cb', 'Green products', 'bespoke', 'Prospect', 450000, 'INR',
     'Sample: ESG product claims review for a rooftop solar range.', 'Send intro deck', 3,
     null, null, null, null, null, null, null, 2, null, null),
    (2, 'Demo Water Ltd', 'cb', 'Leadership', 'bespoke', 'Prospect', null, null,
     'Sample: leadership session on water stewardship.', 'Find the right contact', 5,
     null, null, null, null, null, null, null, 9, null, null),
    (3, 'Example Health', 'cb', 'Training', 'training', 'Prospect', 300000, 'INR',
     'Sample: ESG basics training for clinic managers.', 'Share training outline', -2,
     null, null, null, null, null, null, null, 20, null, null),
    (4, 'Test Agritech', 'cb', 'E-learning pilot', 'e_learning', 'Discussion', 600000, 'INR',
     'Sample: pilot of the e-learning course for field staff.', 'Agree pilot size', 7,
     null, null, null, null, null, null, null, 3, null, null),
    (5, 'Mock Mobility', 'cb', 'New engagement', 'e_learning', 'Discussion', null, null,
     'Sample: e-learning for the operations team.', 'Second call with HR', 1,
     null, null, null, null, null, null, null, 16, null, null),
    (6, 'Placeholder Foods', 'cb', 'Human rights', 'bespoke', 'Proposal', 1200000, 'INR',
     'Sample: human rights due diligence across suppliers.', 'Follow up on proposal', 4,
     null, null, null, null, null, null, null, 5, null, null),
    (7, 'Fictional Cement', 'cb', 'ESG 1.0', 'partnership', 'Proposal', 2000000, 'INR',
     'Sample: joint ESG programme for small suppliers.', 'Wait for board approval', 14,
     null, null, null, null, null, null, null, 25, 10, 'Board meets after the holidays'),
    (8, 'Dummy Textiles', 'cb', 'Ethics module', 'e_learning', 'Active', 280000, 'INR',
     'Sample: ethics e-learning module for 400 staff.', 'Send second invoice', 6,
     20, 'part_paid', null, null, null, null, null, 8, null, null),
    (9, 'Trial Energy', 'cb', 'Skill development', 'e_learning', 'Completed', 550000, 'INR',
     'Sample: skills course delivered and paid.', 'Ask for a testimonial', 30,
     -40, 'paid', null, null, null, null, null, 60, null, null),
    (10, 'Trial Energy', 'sem', 'Green bond', null, 'Active', 680000, 'INR',
     'Sample: green bond listing on the SEM route.', 'Draft the listing document', 10,
     null, null, 'Kenya', 'debt', 30000000, 'USD', 'SEM, Mauritius', 4, null, null),
    (11, 'Specimen Fintech', 'sem', 'Green lending', null, 'Discussion', null, null,
     'Sample: green lending portfolio, debt raise.', 'Get loan book data', 8,
     null, null, 'India', 'debt', null, null, 'SEM, Mauritius', 12, null, null),
    (12, 'Sample Solar Co', 'sem', 'Equity listing', null, 'Prospect', null, null,
     'Sample: equity listing for a regional solar platform.', 'Intro call with the exchange', 2,
     null, null, 'Multi', 'equity', 15000000, 'USD', null, 30, null, null);

  insert into public.engagements (
    company_id, track, name, type, stage_id, owner_id, amount, currency, summary, next_action,
    next_action_date, delivery_date, payment_status, country, instrument, size, size_currency, exchange,
    snoozed_until, snooze_reason)
  select c.id, v.track, v.name, v.type, s.id, people[1 + (v.n % array_length(people, 1))], v.amount, v.currency,
         v.summary, v.next_action, public.today_ist() + v.next_in,
         case when v.delivery_in is null then null else public.today_ist() + v.delivery_in end,
         v.payment, v.country, v.instrument, v.size, v.size_currency, v.exchange,
         case when v.snooze_days is null then null else public.today_ist() + v.snooze_days end, v.snooze_reason
  from sample_engagements v
  join public.companies c on c.name = v.company and c.deleted_at is null
  join public.stages s on s.track = v.track and s.name = v.stage and s.deleted_at is null
  where not exists (
    select 1 from public.engagements e where e.company_id = c.id and e.track = v.track and e.name = v.name);

  -- A short trail for each engagement, dated on or before its last touch.
  insert into public.activities (engagement_id, type, date, title, note, people, module_tag)
  select e.id, t.type, public.today_ist() - v.touched_days - t.extra_days, t.title, t.note, '{}', v.track::text
  from sample_engagements v
  join public.companies c on c.name = v.company
  join public.engagements e on e.company_id = c.id and e.track = v.track and e.name = v.name
  cross join (values
    ('call', 0, 'Sample call', 'Sample note: discussed scope and timing.'),
    ('email', 6, 'Sample email', 'Sample note: shared background material.'),
    ('meeting', 21, 'First meeting', 'Sample note: introductions.')
  ) as t(type, extra_days, title, note)
  where not exists (select 1 from public.activities a where a.engagement_id = e.id and a.title = t.title);

  -- Adding the trail above switches the flag off again (the activity trigger
  -- clears it), so switch it back on just before setting the dates. Without
  -- this, the first run left every sample deal looking touched today.
  perform set_config('ecube.touching', 'on', true);
  update public.engagements e
     set last_touched_at = ((public.today_ist() - v.touched_days)::timestamp + time '11:00') at time zone 'Asia/Kolkata'
  from sample_engagements v
  join public.companies c on c.name = v.company
  where e.company_id = c.id and e.track = v.track and e.name = v.name;

  perform set_config('ecube.touching', '', true);
end $$;
