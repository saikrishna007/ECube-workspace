-- Speed check data: 3,000 sample rows each of companies, contacts,
-- engagements and activities, plus 600 tasks. Sample names only.
-- For a local or test database ONLY, never the live project. Run after the
-- normal seed files, once at least one person has signed in.
-- Remove with: update ... set deleted_at = now() where name like 'Speed Sample%'
-- (or recreate the test database).

do $$
declare
  people uuid[] := array(select id from public.profiles where deleted_at is null order by id);
  n_people int := cardinality(people);
begin
  if n_people = 0 then
    raise exception 'Sign in at least once before running the speed check data.';
  end if;

  insert into public.companies (name, sector, owner_id)
  select 'Speed Sample Company ' || g,
         (array['Energy', 'Textiles', 'Finance', 'Logistics', 'Food', 'Cement'])[1 + g % 6],
         people[1 + g % n_people]
  from generate_series(1, 3000) g;

  insert into public.contacts (company_id, name, role, email, last_contacted_at)
  select c.id, 'Speed Sample Person ' || c.n, 'Sample role',
         'speed.sample.' || c.n || '@example.com',
         case when c.n % 3 = 0 then null else now() - (c.n % 400) * interval '1 day' end
  from (select id, row_number() over (order by name) as n from public.companies where name like 'Speed Sample Company %') c;

  insert into public.engagements (company_id, track, name, type, stage_id, owner_id, amount, currency, next_action, next_action_date, country, instrument)
  select c.id,
         case when c.n % 5 = 0 then 'sem'::public.engagement_track else 'cb'::public.engagement_track end,
         'Speed sample ' || c.n,
         case when c.n % 5 = 0 then null else (array['bespoke', 'e_learning', 'training', 'partnership'])[1 + c.n % 4] end,
         (select s.id from public.stages s
           where s.track = case when c.n % 5 = 0 then 'sem'::public.engagement_track else 'cb'::public.engagement_track end
             and s.active and s.deleted_at is null
           order by s.position offset (c.n % 3) limit 1),
         people[1 + c.n % n_people],
         case when c.n % 4 = 0 then null else 100000 + (c.n % 50) * 25000 end,
         case when c.n % 4 = 0 then null else 'INR' end,
         'Sample next step ' || c.n,
         current_date + (c.n % 60 - 20)::int,
         case when c.n % 5 = 0 then 'India' else null end,
         case when c.n % 5 = 0 then 'debt' else null end
  from (select id, row_number() over (order by name) as n from public.companies where name like 'Speed Sample Company %') c;

  insert into public.activities (engagement_id, type, date, title, note)
  select e.id, (array['call', 'meeting', 'email', 'note'])[1 + e.n % 4],
         current_date - (e.n % 45)::int, 'Sample activity ' || e.n, 'Sample note'
  from (select id, row_number() over (order by name) as n from public.engagements where name like 'Speed sample %') e;

  insert into public.tasks (owner_id, title, priority, status, due_date)
  select people[1 + g % n_people], 'Speed sample task ' || g,
         (array['low', 'medium', 'high'])[1 + g % 3], (array['todo', 'in_progress', 'done'])[1 + g % 3],
         current_date + (g % 30 - 10)
  from generate_series(1, 600) g;
end $$;
