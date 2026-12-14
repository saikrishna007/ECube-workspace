-- Sample weekly log entries, meetings and personal tasks for the TEST project
-- only. Never run on live. Every name here is made up.
--
-- Run in the Supabase SQL editor of the test project after migration 008 and
-- 007_sample_engagements.sql. Dates are set relative to today, so the weekly
-- log, the meetings list and the Today panel always have something to show.
-- Safe to run twice: if the sample entries are already there, nothing is added.

do $$
declare
  people uuid[];
  today date := public.today_ist();
  monday date := public.today_ist() - (extract(isodow from public.today_ist())::int - 1);
begin
  select array_agg(id order by name) into people from public.profiles where deleted_at is null;
  if people is null then
    raise notice 'No one has signed in yet. Sign in once, then run this file again.';
    return;
  end if;

  if exists (select 1 from public.activities where title = 'Sample team stand-up') then
    raise notice 'Sample weekly log entries are already there; nothing added.';
  else
    -- Planned meetings are dated in the past but were "logged" earlier, so the
    -- engagement touch dates from 007 are put back afterwards.
    create temp table kept_touch on commit drop as
      select id, last_touched_at from public.engagements;

    insert into public.activities (engagement_id, type, date, start_time, end_time, title, note, after_note, people, module_tag, created_at)
    select
      (select e.id from public.engagements e join public.companies c on c.id = e.company_id
        where c.name = s.company and e.name = s.engagement),
      s.type, s.day, s.start_time, s.end_time, s.title, s.note, s.after_note, s.people, s.module_tag,
      now() - make_interval(days => s.logged_days_ago)
    from (values
      -- Not linked to an engagement: management only.
      (null, null, 'meeting', monday, time '10:00', time '10:30', 'Sample team stand-up',
       'Sample: who is doing what this week.', 'Sample: two proposals due Friday.', array['Mgmt Sample', 'Team Sample'], 'general', 7),
      (null, null, 'planning', monday + 1, null, null, 'Sample quarterly plan',
       'Sample: targets for the next quarter.', null, array[]::text[], 'general', 0),
      (null, null, 'investor', monday + 2, null, null, 'Sample investor update',
       'Sample: update sent to a made-up investor.', null, array[]::text[], 'investors', 0),
      (null, null, 'review', monday - 7, null, null, 'Sample Monday review',
       'Sample: pipeline review, three stale deals.', null, array['Mgmt Sample'], 'general', 0),
      (null, null, 'internal', monday - 4, null, null, 'Sample website refresh',
       'Sample: new case study page.', null, array[]::text[], 'general', 0),
      -- Linked to engagements: part of their trail.
      ('Test Agritech', 'E-learning pilot', 'meeting', today - 1, time '11:00', time '12:00', 'Sample pilot planning meeting',
       'Sample agenda: pilot size and dates.', null, array['Team Sample'], 'cb', 4),
      ('Mock Mobility', 'New engagement', 'bd_call', today - 2, time '18:00', null, 'Sample call with HR head',
       'Sample agenda: course outline.', null, array[]::text[], 'cb', 5),
      ('Placeholder Foods', 'Human rights', 'call', today - 2, time '16:00', time '16:30', 'Sample proposal walk-through',
       'Sample agenda: go through the proposal.', 'Sample: client wants a smaller first phase.', array[]::text[], 'cb', 6),
      ('Demo Water Ltd', 'Leadership', 'meeting', today + 1, time '23:00', time '23:30', 'Sample late call with overseas board',
       'Sample: a late meeting to check dates stay put.', null, array['Mgmt Sample'], 'cb', 0),
      ('Trial Energy', 'Green bond', 'meeting', today + 3, time '15:00', time '16:00', 'Sample listing timetable meeting',
       'Sample agenda: listing timetable.', null, array[]::text[], 'sem', 0)
    ) as s(company, engagement, type, day, start_time, end_time, title, note, after_note, people, module_tag, logged_days_ago);

    perform set_config('ecube.touching', 'on', true);
    update public.engagements e set last_touched_at = k.last_touched_at
      from kept_touch k where k.id = e.id and e.last_touched_at is distinct from k.last_touched_at;
    perform set_config('ecube.touching', 'off', true);
  end if;

  if exists (select 1 from public.tasks where title like 'Sample:%') then
    raise notice 'Sample tasks are already there; nothing added.';
  else
    insert into public.tasks (owner_id, title, priority, status, due_date, tag)
    select people[1 + (s.n % array_length(people, 1))], s.title, s.priority, s.status, today + s.due_in, s.tag
    from (values
      (0, 'Sample: send pilot dates to Test Agritech', 'high', 'todo', -2, 'bd'),
      (0, 'Sample: update the case study page', 'medium', 'in_progress', 0, 'marketing'),
      (0, 'Sample: book travel for the workshop', 'low', 'todo', 6, null),
      (0, 'Sample: file last week''s expenses', 'low', 'done', -1, 'admin'),
      (1, 'Sample: draft proposal for Placeholder Foods', 'high', 'in_progress', 0, 'bd'),
      (1, 'Sample: check SEM listing rules', 'medium', 'todo', -5, 'sem'),
      (1, 'Sample: read the new reporting guidance', 'low', 'todo', null, 'learning'),
      (2, 'Sample: prepare the Monday review', 'high', 'todo', 0, 'review'),
      (2, 'Sample: call back Demo Water Ltd', 'medium', 'todo', -1, 'bd'),
      (2, 'Sample: tidy the shared drive', 'low', 'todo', 9, 'admin')
    ) as s(n, title, priority, status, due_in, tag);
  end if;
end;
$$;
