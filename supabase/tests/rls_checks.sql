-- Row level security checks.
--
-- How to run:
--   * Supabase: open the SQL editor on the ecube-test project (never live),
--     paste this whole file and run it. Everything is inside one transaction
--     that ends in ROLLBACK, so nothing is left behind.
--   * Locally: scripts/db-test.sh runs it against a throwaway Postgres.
-- Every check prints PASS in the messages. The first failure stops the run
-- with an error that starts with FAIL.
--
-- Each later migration adds its own section at the end of this file.

begin;

-- ---------- Helpers (temporary, gone after the session) ----------

create function pg_temp.check(label text, ok boolean) returns void language plpgsql as $$
begin
  if ok is distinct from true then raise exception 'FAIL: %', label; end if;
  raise notice 'PASS: %', label;
end $$;

-- Number of rows a query returns, as the current role.
create function pg_temp.rows_of(q text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute format('select count(*) from (%s) s', q) into n;
  return n;
end $$;

-- Number of rows a write statement touched, as the current role.
create function pg_temp.affected(q text) returns bigint language plpgsql as $$
declare n bigint;
begin
  execute q;
  get diagnostics n = row_count;
  return n;
end $$;

-- True when the statement is refused (permission or row level security error).
create function pg_temp.refused(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when insufficient_privilege or check_violation or raise_exception then
  return true;
end $$;

-- Act as a signed-in user. Call reset role before switching to another user.
create function pg_temp.act_as(uid uuid) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  execute 'set local role authenticated';
end $$;

create function pg_temp.act_as_anon() returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
  execute 'set local role anon';
end $$;


-- ---------- Fixtures (sample people only) ----------
-- Fixed ids so the checks can name them.
--   a = management, b = team, c = second team member,
--   d = archived (left the company), e = outsider (signed in, never on the list).
-- Profiles are created by the sign-in trigger from migration 005.

-- How many settings exist, counted before any role is assumed, so later
-- migrations can add settings without breaking these checks.
create temp table settings_total as select count(*) as n from public.settings;
grant select on settings_total to authenticated;

insert into public.allowed_users (email, name, role) values
  ('mgmt.sample@gmail.com', 'Mgmt Sample', 'management'),
  ('team.sample@gmail.com', 'Team Sample', 'team'),
  ('team2.sample@gmail.com', 'Team Two Sample', 'team'),
  ('leaver.sample@gmail.com', 'Leaver Sample', 'team');

insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'mgmt.sample@gmail.com'),
  ('00000000-0000-0000-0000-00000000000b', 'team.sample@gmail.com'),
  ('00000000-0000-0000-0000-00000000000c', 'team2.sample@gmail.com'),
  ('00000000-0000-0000-0000-00000000000d', 'leaver.sample@gmail.com');

-- The leaver signed in while employed, then was archived.
update public.allowed_users set deleted_at = now() where email = 'leaver.sample@gmail.com';

-- The outsider (id ...e) has a session token but no account row and is not on
-- the list: the state of anyone the sign-in gate would have refused.

-- ================= 002 users and settings =================

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: my_role is management', public.my_role() = 'management');
select pg_temp.check('management: reads all settings', pg_temp.rows_of('select * from public.settings') = (select n from settings_total));
select pg_temp.check('management: edits a setting',
  pg_temp.affected($q$update public.settings set value = '15' where key = 'stale_days'$q$) = 1);
select pg_temp.check('management: reads allowed users, archived included',
  pg_temp.rows_of('select * from public.allowed_users') = 4);
select pg_temp.check('management: adds an allowed user',
  pg_temp.affected($q$insert into public.allowed_users (email, name, role) values ('new.sample@gmail.com', 'New Sample', 'team')$q$) = 1);
select pg_temp.check('management: email must be lower case',
  pg_temp.refused($q$insert into public.allowed_users (email, name) values ('Upper.Sample@gmail.com', 'Upper')$q$));
select pg_temp.check('management: cannot hard delete settings',
  pg_temp.affected($q$delete from public.settings where key = 'ai_enabled'$q$) = 0);
select pg_temp.check('management: cannot hard delete allowed users',
  pg_temp.affected($q$delete from public.allowed_users$q$) = 0);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: my_role is team', public.my_role() = 'team');
select pg_temp.check('team: is not management', public.is_management() = false);
select pg_temp.check('team: reads settings', pg_temp.rows_of('select * from public.settings') = (select n from settings_total));
select pg_temp.check('team: cannot edit a setting',
  pg_temp.affected($q$update public.settings set value = '99' where key = 'stale_days'$q$) = 0);
select pg_temp.check('team: cannot add a setting',
  pg_temp.refused($q$insert into public.settings (key, value, description) values ('x', '1', 'x')$q$));
select pg_temp.check('team: cannot read the allowed list',
  pg_temp.rows_of('select * from public.allowed_users') = 0);
select pg_temp.check('team: cannot add to the allowed list',
  pg_temp.refused($q$insert into public.allowed_users (email, name, role) values ('evil.sample@gmail.com', 'Evil', 'management')$q$));
select pg_temp.check('team: cannot promote self',
  pg_temp.affected($q$update public.allowed_users set role = 'management' where email = 'team.sample@gmail.com'$q$) = 0);
select pg_temp.check('team: reads colleagues profiles', pg_temp.rows_of('select * from public.profiles') = 4);
select pg_temp.check('team: edits own display name',
  pg_temp.affected($q$update public.profiles set name = 'Renamed' where id = '00000000-0000-0000-0000-00000000000b'$q$) = 1);
select pg_temp.check('team: cannot edit someone else''s profile',
  pg_temp.affected($q$update public.profiles set name = 'Hacked' where id = '00000000-0000-0000-0000-00000000000a'$q$) = 0);
select pg_temp.check('team: cannot change own email',
  pg_temp.refused($q$update public.profiles set email = 'mgmt.sample@gmail.com' where id = '00000000-0000-0000-0000-00000000000b'$q$));
reset role;

-- A leaver whose row is archived loses access at once, even with a valid session.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: has no role', public.my_role() is null);
select pg_temp.check('archived user: reads no settings', pg_temp.rows_of('select * from public.settings') = 0);
select pg_temp.check('archived user: reads no profiles', pg_temp.rows_of('select * from public.profiles') = 0);
reset role;

-- Someone who signed in but was never on the list.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.check('outsider: has no role', public.my_role() is null);
select pg_temp.check('outsider: reads no settings', pg_temp.rows_of('select * from public.settings') = 0);
reset role;

-- Not signed in at all.
select pg_temp.act_as_anon();
select pg_temp.check('anonymous: reads no settings', pg_temp.rows_of('select * from public.settings') = 0);
select pg_temp.check('anonymous: reads no profiles', pg_temp.rows_of('select * from public.profiles') = 0);
select pg_temp.check('anonymous: cannot call my_role', pg_temp.refused('select public.my_role()'));
reset role;

-- ================= 003 stages =================

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: reads the 8 stages', pg_temp.rows_of('select * from public.stages') = 8);
select pg_temp.check('team: cannot add a stage',
  pg_temp.refused($q$insert into public.stages (track, name, position) values ('cb', 'Won', 9)$q$));
select pg_temp.check('team: cannot rename a stage',
  pg_temp.affected($q$update public.stages set name = 'X' where name = 'Proposal'$q$) = 0);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: renames a stage',
  pg_temp.affected($q$update public.stages set name = 'Proposal sent' where track = 'cb' and name = 'Proposal'$q$) = 1);
reset role;

do $$ begin
  begin
    insert into public.stages (track, name, position) values ('cb', 'PROSPECT', 9);
    raise exception 'FAIL: duplicate stage name was accepted';
  exception when unique_violation then
    raise notice 'PASS: duplicate stage name (any case) is refused';
  end;
end $$;

-- ================= 004 audit log =================

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: setting change is in history, by the right person',
  pg_temp.rows_of($q$select * from public.audit_log where table_name = 'settings'
    and changed_by = '00000000-0000-0000-0000-00000000000a'
    and new_values ->> 'key' = 'stale_days' and new_values -> 'value' = '15'::jsonb$q$) = 1);
select pg_temp.check('management: stage rename records only the name field',
  pg_temp.rows_of($q$select * from public.audit_log where table_name = 'stages' and action = 'update'
    and changed_fields = array['name'] and old_values ->> 'name' = 'Proposal' and new_values ->> 'name' = 'Proposal sent'$q$) = 1);
select pg_temp.check('management: cannot write history directly',
  pg_temp.refused($q$insert into public.audit_log (table_name, record_id, action) values ('x', gen_random_uuid(), 'update')$q$));
select pg_temp.check('management: cannot erase history',
  pg_temp.affected('delete from public.audit_log') = 0);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: cannot read history', pg_temp.rows_of('select * from public.audit_log') = 0);
reset role;

-- Archive and restore are recorded as such.
update public.allowed_users set deleted_at = now() where email = 'team2.sample@gmail.com';
update public.allowed_users set deleted_at = null where email = 'team2.sample@gmail.com';
select pg_temp.check('archive and restore are labelled in history',
  pg_temp.rows_of($q$select l.* from public.audit_log l join public.allowed_users u on u.id = l.record_id
    where l.table_name = 'allowed_users' and u.email = 'team2.sample@gmail.com' and l.action in ('archive', 'restore')$q$) = 2);

-- ================= 005 sign-in gate =================

select pg_temp.check('sign-in: profile is created with the name management entered',
  pg_temp.rows_of($q$select * from public.profiles where id = '00000000-0000-0000-0000-00000000000a' and name = 'Mgmt Sample'$q$) = 1);
select pg_temp.check('sign-in: an unlisted email is refused',
  pg_temp.refused($q$insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f1', 'stranger.sample@gmail.com')$q$));
select pg_temp.check('sign-in: a refused email leaves no account and no profile',
  pg_temp.rows_of($q$select * from auth.users where email = 'stranger.sample@gmail.com'$q$) = 0
  and pg_temp.rows_of($q$select * from public.profiles where email = 'stranger.sample@gmail.com'$q$) = 0);

insert into public.allowed_users (email, name, role, deleted_at) values ('gone.sample@gmail.com', 'Gone Sample', 'team', now());
select pg_temp.check('sign-in: an archived email is refused',
  pg_temp.refused($q$insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f2', 'gone.sample@gmail.com')$q$));

insert into public.allowed_users (email, name, role) values ('case.sample@gmail.com', 'Case Sample', 'team');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-0000000000f3', 'Case.Sample@Gmail.com');
select pg_temp.check('sign-in: email case does not matter; profile stores lower case',
  pg_temp.rows_of($q$select * from public.profiles where id = '00000000-0000-0000-0000-0000000000f3' and email = 'case.sample@gmail.com'$q$) = 1);

-- ================= 006 companies and contacts =================
-- b and c are team members (b was renamed 'Renamed' above); a is management;
-- d has left; e was never listed.

-- True when the statement fails because the company name already exists.
create function pg_temp.duplicate(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when unique_violation then
  return true;
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.companies (id, name, sector, owner_id) values
  ('00000000-0000-0000-0000-0000000c0001', 'Sample Solar Co', 'Energy', '00000000-0000-0000-0000-00000000000b'),
  ('00000000-0000-0000-0000-0000000c0002', 'Demo Water Ltd', 'Water', '00000000-0000-0000-0000-00000000000c');
insert into public.contacts (id, company_id, name, last_contacted_at) values
  ('00000000-0000-0000-0000-0000000d0001', '00000000-0000-0000-0000-0000000c0001', 'Contact One Sample', now() - interval '8 months'),
  ('00000000-0000-0000-0000-0000000d0002', '00000000-0000-0000-0000-0000000c0002', 'Contact Two Sample', now());
reset role;

-- Team member b
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: reads every company', pg_temp.rows_of('select * from public.companies') = 2);
select pg_temp.check('team: reads every contact', pg_temp.rows_of('select * from public.contacts') = 2);
select pg_temp.check('team: adds a company they own',
  pg_temp.affected($q$insert into public.companies (name) values ('Test Agritech')$q$) = 1);
select pg_temp.check('team: a new company is owned by its creator by default',
  pg_temp.rows_of($q$select * from public.companies where name = 'Test Agritech' and owner_id = '00000000-0000-0000-0000-00000000000b'$q$) = 1);
select pg_temp.check('team: cannot add a company owned by someone else',
  pg_temp.refused($q$insert into public.companies (name, owner_id) values ('Mock Mobility', '00000000-0000-0000-0000-00000000000c')$q$));
select pg_temp.check('team: edits a company they own',
  pg_temp.affected($q$update public.companies set notes = 'Sample note' where id = '00000000-0000-0000-0000-0000000c0001'$q$) = 1);
select pg_temp.check('team: cannot edit a company someone else owns',
  pg_temp.affected($q$update public.companies set notes = 'x' where id = '00000000-0000-0000-0000-0000000c0002'$q$) = 0);
select pg_temp.check('team: cannot archive a company someone else owns',
  pg_temp.affected($q$update public.companies set deleted_at = now() where id = '00000000-0000-0000-0000-0000000c0002'$q$) = 0);
select pg_temp.check('team: cannot hand their company to someone else',
  pg_temp.refused($q$update public.companies set owner_id = '00000000-0000-0000-0000-00000000000c' where id = '00000000-0000-0000-0000-0000000c0001'$q$));
select pg_temp.check('team: cannot hard-delete a company',
  pg_temp.affected($q$delete from public.companies where id = '00000000-0000-0000-0000-0000000c0001'$q$) = 0);
select pg_temp.check('team: adds a contact to their own company',
  pg_temp.affected($q$insert into public.contacts (company_id, name, email) values ('00000000-0000-0000-0000-0000000c0001', 'Contact Three Sample', 'three.sample@example.com')$q$) = 1);
select pg_temp.check('team: cannot add a contact to someone else''s company',
  pg_temp.refused($q$insert into public.contacts (company_id, name) values ('00000000-0000-0000-0000-0000000c0002', 'Contact Four Sample')$q$));
select pg_temp.check('team: cannot edit a contact at someone else''s company',
  pg_temp.affected($q$update public.contacts set role = 'x' where id = '00000000-0000-0000-0000-0000000d0002'$q$) = 0);
select pg_temp.check('team: cannot move their contact to someone else''s company',
  pg_temp.refused($q$update public.contacts set company_id = '00000000-0000-0000-0000-0000000c0002' where id = '00000000-0000-0000-0000-0000000d0001'$q$));
select pg_temp.check('team: cannot hard-delete a contact',
  pg_temp.affected($q$delete from public.contacts where id = '00000000-0000-0000-0000-0000000d0001'$q$) = 0);
select pg_temp.check('team: archives a contact at their own company',
  pg_temp.affected($q$update public.contacts set deleted_at = now() where name = 'Contact Three Sample'$q$) = 1);
select pg_temp.check('summary: contact count leaves out archived contacts',
  pg_temp.rows_of($q$select * from public.company_summary where id = '00000000-0000-0000-0000-0000000c0001' and contact_count = 1$q$) = 1);
select pg_temp.check('summary: shows the owner''s name',
  pg_temp.rows_of($q$select * from public.company_summary where id = '00000000-0000-0000-0000-0000000c0001' and owner_name = 'Renamed'$q$) = 1);

-- Duplicate names: case and spacing do not matter.
select pg_temp.check('duplicate: same name in another case is refused',
  pg_temp.duplicate($q$insert into public.companies (name) values ('SAMPLE SOLAR CO')$q$));
select pg_temp.check('duplicate: same name with spaces removed is refused',
  pg_temp.duplicate($q$insert into public.companies (name) values ('SampleSolar Co')$q$));
select pg_temp.check('names with extra spaces must be tidied first',
  pg_temp.refused($q$insert into public.companies (name) values ('  Sample   Solar Co ')$q$));
select pg_temp.check('close match: a misspelt name finds the company',
  pg_temp.rows_of($q$select * from public.similar_companies('Sampel Solar') where name = 'Sample Solar Co'$q$) = 1);
select pg_temp.check('close match: the same name is flagged as exact',
  pg_temp.rows_of($q$select * from public.similar_companies('sample  solar CO') where exact$q$) = 1);
select pg_temp.check('close match: the company being edited is left out',
  pg_temp.rows_of($q$select * from public.similar_companies('Sample Solar Co', '00000000-0000-0000-0000-0000000c0001')$q$) = 0);
select pg_temp.check('close match: an unrelated name finds nothing',
  pg_temp.rows_of($q$select * from public.similar_companies('Zebra Logistics')$q$) = 0);
reset role;

-- Management
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: edits any company',
  pg_temp.affected($q$update public.companies set sector = 'Water' where id = '00000000-0000-0000-0000-0000000c0002'$q$) = 1);
select pg_temp.check('management: reassigns the owner',
  pg_temp.affected($q$update public.companies set owner_id = '00000000-0000-0000-0000-00000000000b' where id = '00000000-0000-0000-0000-0000000c0002'$q$) = 1);
select pg_temp.check('management: edits any contact',
  pg_temp.affected($q$update public.contacts set role = 'Director' where id = '00000000-0000-0000-0000-0000000d0002'$q$) = 1);
select pg_temp.check('management: archives and restores a company',
  pg_temp.affected($q$update public.companies set deleted_at = now() where name = 'Test Agritech'$q$) = 1
  and pg_temp.affected($q$update public.companies set deleted_at = null where name = 'Test Agritech'$q$) = 1);
select pg_temp.check('duplicate: an archived company still blocks a copy',
  pg_temp.affected($q$update public.companies set deleted_at = now() where name = 'Test Agritech'$q$) = 1
  and pg_temp.duplicate($q$insert into public.companies (name) values ('test agritech')$q$));
select pg_temp.check('close match: archived companies are shown and marked',
  pg_temp.rows_of($q$select * from public.similar_companies('Test Agritech') where archived$q$) = 1);
reset role;

-- After management reassigned it, b now owns company 2 and c does not.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.check('team: loses edit rights when the company is reassigned',
  pg_temp.affected($q$update public.companies set notes = 'x' where id = '00000000-0000-0000-0000-0000000c0002'$q$) = 0);
reset role;

-- People without access
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: reads no companies', pg_temp.rows_of('select * from public.companies') = 0);
select pg_temp.check('archived user: reads no contacts', pg_temp.rows_of('select * from public.contacts') = 0);
select pg_temp.check('archived user: summary is empty', pg_temp.rows_of('select * from public.company_summary') = 0);
select pg_temp.check('archived user: cannot add a company',
  pg_temp.refused($q$insert into public.companies (name) values ('Leaver Co')$q$));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.check('outsider: reads no companies', pg_temp.rows_of('select * from public.companies') = 0);
select pg_temp.check('outsider: close match finds nothing', pg_temp.rows_of($q$select * from public.similar_companies('Sample Solar')$q$) = 0);
reset role;

select pg_temp.act_as_anon();
select pg_temp.check('anonymous: reads no companies',
  pg_temp.refused('select * from public.companies') or pg_temp.rows_of('select * from public.companies') = 0);
select pg_temp.check('anonymous: cannot call close match', pg_temp.refused($q$select * from public.similar_companies('Sample Solar')$q$));
reset role;

select pg_temp.check('history: company changes are recorded',
  pg_temp.rows_of($q$select * from public.audit_log where table_name = 'companies'$q$) >= 5);
select pg_temp.check('history: contact changes are recorded',
  pg_temp.rows_of($q$select * from public.audit_log where table_name = 'contacts' and action = 'archive'$q$) = 1);

-- ================= 007 engagements and activities =================
-- Company 1 is owned by b. E1 (CB) and E3 (SEM) are owned by b, E2 (CB) by c.

reset role;
-- The 003 checks renamed Proposal; put the seeded name back.
update public.stages set name = 'Proposal' where track = 'cb' and name = 'Proposal sent';
create temp table stage_ids as select track, name, id from public.stages;
grant select on stage_ids to authenticated;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.engagements (id, company_id, track, type, stage_id, owner_id, next_action) values
  ('00000000-0000-0000-0000-0000000e0001', '00000000-0000-0000-0000-0000000c0001', 'cb', 'bespoke',
   (select id from stage_ids where track = 'cb' and name = 'Prospect'), '00000000-0000-0000-0000-00000000000b', 'Send intro deck'),
  ('00000000-0000-0000-0000-0000000e0002', '00000000-0000-0000-0000-0000000c0002', 'cb', 'training',
   (select id from stage_ids where track = 'cb' and name = 'Proposal'), '00000000-0000-0000-0000-00000000000c', 'Follow up on price');
insert into public.engagements (id, company_id, track, instrument, country, stage_id, owner_id, next_action) values
  ('00000000-0000-0000-0000-0000000e0003', '00000000-0000-0000-0000-0000000c0001', 'sem', 'debt', 'Kenya',
   (select id from stage_ids where track = 'sem' and name = 'Prospect'), '00000000-0000-0000-0000-00000000000b', 'Check listing rules');
insert into public.activities (engagement_id, type, title) values
  ('00000000-0000-0000-0000-0000000e0002', 'call', 'Sample call on E2'),
  ('00000000-0000-0000-0000-0000000e0002', 'investor', 'Sample investor note on E2');
insert into public.activities (engagement_id, type, title) values (null, 'internal', 'Sample internal meeting');
select pg_temp.check('management: reads every activity, including investor and unlinked ones',
  pg_temp.rows_of('select * from public.activities') = 3);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: reads every CB and SEM engagement', pg_temp.rows_of('select * from public.engagements') = 3);
select pg_temp.check('team: list view shows company, owner and stage',
  pg_temp.rows_of($q$select * from public.engagement_list where company_name = 'Sample Solar Co' and owner_name is not null and stage_name = 'Prospect'$q$) = 2);
select pg_temp.check('team: adds an engagement they own',
  pg_temp.affected($q$insert into public.engagements (company_id, track, stage_id, next_action) values
    ('00000000-0000-0000-0000-0000000c0001', 'cb', (select id from stage_ids where track = 'cb' and name = 'Discussion'), 'Book a call')$q$) = 1);
select pg_temp.check('team: cannot add an engagement owned by someone else',
  pg_temp.refused($q$insert into public.engagements (company_id, track, stage_id, owner_id, next_action) values
    ('00000000-0000-0000-0000-0000000c0001', 'cb', (select id from stage_ids where track = 'cb' and name = 'Discussion'),
     '00000000-0000-0000-0000-00000000000c', 'x')$q$));
select pg_temp.check('rule: a SEM stage cannot be used on a CB engagement',
  pg_temp.refused($q$insert into public.engagements (company_id, track, stage_id, next_action) values
    ('00000000-0000-0000-0000-0000000c0001', 'cb', (select id from stage_ids where track = 'sem' and name = 'Active'), 'x')$q$));
select pg_temp.check('rule: next action is required',
  pg_temp.refused($q$insert into public.engagements (company_id, track, stage_id, next_action) values
    ('00000000-0000-0000-0000-0000000c0001', 'cb', (select id from stage_ids where track = 'cb' and name = 'Prospect'), '  ')$q$));
select pg_temp.check('rule: an amount needs a currency',
  pg_temp.refused($q$update public.engagements set amount = 500000 where id = '00000000-0000-0000-0000-0000000e0001'$q$));
select pg_temp.check('rule: SEM fields cannot be set on a CB engagement',
  pg_temp.refused($q$update public.engagements set instrument = 'debt' where id = '00000000-0000-0000-0000-0000000e0001'$q$));
select pg_temp.check('team: edits their own engagement',
  pg_temp.affected($q$update public.engagements set amount = 500000, currency = 'INR' where id = '00000000-0000-0000-0000-0000000e0001'$q$) = 1);
select pg_temp.check('team: cannot edit someone else''s engagement',
  pg_temp.affected($q$update public.engagements set summary = 'x' where id = '00000000-0000-0000-0000-0000000e0002'$q$) = 0);
select pg_temp.check('team: cannot hand their engagement to someone else',
  pg_temp.refused($q$update public.engagements set owner_id = '00000000-0000-0000-0000-00000000000c' where id = '00000000-0000-0000-0000-0000000e0001'$q$));
select pg_temp.check('team: cannot hard-delete an engagement',
  pg_temp.affected($q$delete from public.engagements where id = '00000000-0000-0000-0000-0000000e0001'$q$) = 0);

-- Stage changes
select public.change_engagement_stage('00000000-0000-0000-0000-0000000e0001', (select id from stage_ids where track = 'cb' and name = 'Proposal'));
select pg_temp.check('stage: moving forward needs no reason and is written to the trail',
  pg_temp.rows_of($q$select * from public.activities where engagement_id = '00000000-0000-0000-0000-0000000e0001'
    and type = 'stage_change' and title = 'Stage: Prospect → Proposal' and note is null$q$) = 1);
select pg_temp.check('stage: moving backwards without a reason is blocked',
  pg_temp.refused($q$select public.change_engagement_stage('00000000-0000-0000-0000-0000000e0001', (select id from stage_ids where track = 'cb' and name = 'Discussion'))$q$));
select pg_temp.check('stage: a blank reason does not count',
  pg_temp.refused($q$select public.change_engagement_stage('00000000-0000-0000-0000-0000000e0001', (select id from stage_ids where track = 'cb' and name = 'Discussion'), '   ')$q$));
select pg_temp.check('stage: a reason must be one line',
  pg_temp.refused($q$select public.change_engagement_stage('00000000-0000-0000-0000-0000000e0001', (select id from stage_ids where track = 'cb' and name = 'Discussion'), E'line one\nline two')$q$));
select pg_temp.check('stage: a direct backwards update is blocked too',
  pg_temp.refused($q$update public.engagements set stage_id = (select id from stage_ids where track = 'cb' and name = 'Prospect') where id = '00000000-0000-0000-0000-0000000e0001'$q$));
select public.change_engagement_stage('00000000-0000-0000-0000-0000000e0001', (select id from stage_ids where track = 'cb' and name = 'Discussion'), 'Client asked to rescope');
select pg_temp.check('stage: moving backwards with a reason saves the reason in the trail',
  pg_temp.rows_of($q$select * from public.activities where engagement_id = '00000000-0000-0000-0000-0000000e0001'
    and type = 'stage_change' and title = 'Stage: Proposal → Discussion' and note = 'Client asked to rescope'$q$) = 1);
select pg_temp.check('stage: cannot change the stage of someone else''s engagement',
  pg_temp.refused($q$select public.change_engagement_stage('00000000-0000-0000-0000-0000000e0002', (select id from stage_ids where track = 'cb' and name = 'Active'))$q$));
select pg_temp.check('rule: the track cannot change',
  pg_temp.refused($q$update public.engagements set track = 'sem' where id = '00000000-0000-0000-0000-0000000e0001'$q$));

-- last_touched_at cannot be set by hand
update public.engagements set last_touched_at = now() - interval '30 days' where id = '00000000-0000-0000-0000-0000000e0001';
select pg_temp.check('touch: last touched cannot be set by hand',
  pg_temp.rows_of($q$select * from public.engagements where id = '00000000-0000-0000-0000-0000000e0001' and last_touched_at > now() - interval '1 minute'$q$) = 1);

-- Snooze
select pg_temp.check('snooze: a reason is required',
  pg_temp.refused($q$update public.engagements set snoozed_until = public.today_ist() + 10 where id = '00000000-0000-0000-0000-0000000e0001'$q$));
select pg_temp.check('snooze: an end date is required',
  pg_temp.refused($q$update public.engagements set snooze_reason = 'Client on leave' where id = '00000000-0000-0000-0000-0000000e0001'$q$));
select pg_temp.check('snooze: the end date cannot be today or earlier',
  pg_temp.refused($q$update public.engagements set snoozed_until = public.today_ist(), snooze_reason = 'x' where id = '00000000-0000-0000-0000-0000000e0001'$q$));
select pg_temp.check('snooze: the end date cannot be more than 90 days ahead',
  pg_temp.refused($q$update public.engagements set snoozed_until = public.today_ist() + 91, snooze_reason = 'x' where id = '00000000-0000-0000-0000-0000000e0001'$q$));
select pg_temp.check('snooze: a reason and an end date within 90 days are accepted',
  pg_temp.affected($q$update public.engagements set snoozed_until = public.today_ist() + 90, snooze_reason = 'Client on leave' where id = '00000000-0000-0000-0000-0000000e0001'$q$) = 1);

-- Activities
select pg_temp.check('activities: team adds to their own engagement',
  pg_temp.affected($q$insert into public.activities (engagement_id, type, title) values ('00000000-0000-0000-0000-0000000e0003', 'call', 'Sample call')$q$) = 1);
select pg_temp.check('activities: team cannot add to someone else''s engagement',
  pg_temp.refused($q$insert into public.activities (engagement_id, type, title) values ('00000000-0000-0000-0000-0000000e0002', 'call', 'x')$q$));
select pg_temp.check('activities: team cannot add an investor activity',
  pg_temp.refused($q$insert into public.activities (engagement_id, type, title) values ('00000000-0000-0000-0000-0000000e0003', 'investor', 'x')$q$));
select pg_temp.check('activities: team cannot add an activity with no engagement',
  pg_temp.refused($q$insert into public.activities (engagement_id, type, title) values (null, 'internal', 'x')$q$));
select pg_temp.check('activities: team reads the trail of someone else''s engagement',
  pg_temp.rows_of($q$select * from public.activities where title = 'Sample call on E2'$q$) = 1);
select pg_temp.check('activities: team does not read investor activities',
  pg_temp.rows_of($q$select * from public.activities where type = 'investor'$q$) = 0);
select pg_temp.check('activities: team does not read activities with no engagement',
  pg_temp.rows_of($q$select * from public.activities where engagement_id is null$q$) = 0);
select pg_temp.check('activities: team cannot edit the trail of someone else''s engagement',
  pg_temp.affected($q$update public.activities set note = 'x' where title = 'Sample call on E2'$q$) = 0);
reset role;

-- Freshness at the Indian midnight boundary. Last touched at 00:00 IST on 1 Dec 2026.
select pg_temp.check('freshness: 13 days at 23:59:59 IST on 14 Dec is Ageing',
  public.freshness_of('2026-11-30 18:30:00+00', null, false, '2026-12-14 18:29:59+00', 7, 14) = 'ageing');
select pg_temp.check('freshness: 14 days at 00:00 IST on 15 Dec is Stale',
  public.freshness_of('2026-11-30 18:30:00+00', null, false, '2026-12-14 18:30:00+00', 7, 14) = 'stale');
select pg_temp.check('freshness: Indian days are counted, not UTC days (UTC would already say 14 days)',
  public.freshness_of('2026-11-30 18:30:00+00', null, false, '2026-12-14 10:00:00+00', 7, 14) = 'ageing');
select pg_temp.check('freshness: 6 days is Fresh, 7 days is Ageing',
  public.freshness_of('2026-12-08 06:00:00+00', null, false, '2026-12-14 06:00:00+00', 7, 14) = 'fresh'
  and public.freshness_of('2026-12-07 06:00:00+00', null, false, '2026-12-14 06:00:00+00', 7, 14) = 'ageing');
select pg_temp.check('freshness: snoozed counts as Fresh up to and including the end date',
  public.freshness_of('2026-10-01 06:00:00+00', '2026-12-14', false, '2026-12-14 18:29:59+00', 7, 14) = 'fresh');
select pg_temp.check('freshness: Stale again the day after the snooze ends',
  public.freshness_of('2026-10-01 06:00:00+00', '2026-12-14', false, '2026-12-14 18:30:00+00', 7, 14) = 'stale');
select pg_temp.check('freshness: a finished stage is Closed, never Stale',
  public.freshness_of('2026-01-01 06:00:00+00', null, true, '2026-12-14 06:00:00+00', 7, 14) = 'closed');

-- The view, end to end: make E3 stale, then touch it.
select set_config('ecube.touching', 'on', true);
update public.engagements set last_touched_at = now() - interval '20 days' where id = '00000000-0000-0000-0000-0000000e0003';
select set_config('ecube.touching', '', true);
select pg_temp.check('view: an engagement untouched for 20 days is Stale',
  (select freshness from public.engagement_freshness where id = '00000000-0000-0000-0000-0000000e0003') = 'stale');
create temp table audit_before as
  select count(*) as n from public.audit_log where record_id = '00000000-0000-0000-0000-0000000e0003' and table_name = 'engagements';

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
insert into public.activities (engagement_id, type, title, date) values ('00000000-0000-0000-0000-0000000e0003', 'call', 'Old call', public.today_ist() - 30);
insert into public.activities (engagement_id, type, title, date) values ('00000000-0000-0000-0000-0000000e0003', 'meeting', 'Planned meeting', public.today_ist() + 3);
reset role;
select pg_temp.check('view: logging an old activity does not make it Fresh',
  (select freshness from public.engagement_freshness where id = '00000000-0000-0000-0000-0000000e0003') = 'stale');
select pg_temp.check('view: a planned (future) activity does not make it Fresh',
  (select freshness from public.engagement_freshness where id = '00000000-0000-0000-0000-0000000e0003') = 'stale');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
insert into public.activities (engagement_id, type, title) values ('00000000-0000-0000-0000-0000000e0003', 'call', 'Call today');
reset role;
select pg_temp.check('view: an activity today makes a stale engagement Fresh',
  (select freshness from public.engagement_freshness where id = '00000000-0000-0000-0000-0000000e0003') = 'fresh');
select pg_temp.check('history: automatic touches are not recorded as edits',
  (select count(*) from public.audit_log where record_id = '00000000-0000-0000-0000-0000000e0003' and table_name = 'engagements')
  = (select n from audit_before));

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: edits any engagement',
  pg_temp.affected($q$update public.engagements set summary = 'Sample summary' where id = '00000000-0000-0000-0000-0000000e0002'$q$) = 1);
select public.change_engagement_stage('00000000-0000-0000-0000-0000000e0002', (select id from stage_ids where track = 'cb' and name = 'Discussion'), 'Budget cut');
select pg_temp.check('management: moves any stage backwards with a reason',
  pg_temp.rows_of($q$select * from public.activities where engagement_id = '00000000-0000-0000-0000-0000000e0002' and note = 'Budget cut'$q$) = 1);
select pg_temp.check('management: archives and restores an engagement',
  pg_temp.affected($q$update public.engagements set deleted_at = now() where id = '00000000-0000-0000-0000-0000000e0002'$q$) = 1
  and pg_temp.affected($q$update public.engagements set deleted_at = null where id = '00000000-0000-0000-0000-0000000e0002'$q$) = 1);
reset role;
select pg_temp.check('history: engagement edits are recorded',
  pg_temp.rows_of($q$select * from public.audit_log where table_name = 'engagements' and record_id = '00000000-0000-0000-0000-0000000e0002' and action in ('archive', 'restore')$q$) = 2);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: reads no engagements', pg_temp.rows_of('select * from public.engagements') = 0);
select pg_temp.check('archived user: reads no activities', pg_temp.rows_of('select * from public.activities') = 0);
select pg_temp.check('archived user: engagement list is empty', pg_temp.rows_of('select * from public.engagement_list') = 0);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.check('outsider: reads no engagements', pg_temp.rows_of('select * from public.engagements') = 0);
reset role;
select pg_temp.act_as_anon();
select pg_temp.check('anonymous: reads no engagements',
  pg_temp.refused('select * from public.engagements') or pg_temp.rows_of('select * from public.engagements') = 0);
select pg_temp.check('anonymous: cannot change a stage',
  pg_temp.refused($q$select public.change_engagement_stage('00000000-0000-0000-0000-0000000e0001', (select id from stage_ids where track = 'cb' and name = 'Active'))$q$));
reset role;

-- ================= 008 weekly log, meetings, tasks and Today =================
-- b and c are team members, a is management. E1 and E3 are owned by b, E2 by c.

-- Dates and times: a meeting at 11 pm stays on its own date.
select pg_temp.check('meetings: 11 pm India time is 5:30 pm UTC the same day',
  public.activity_starts_at('2026-12-14', '23:00') = '2026-12-14 17:30:00+00');
select pg_temp.check('meetings: 11 pm stays on its date in India time',
  (public.activity_starts_at('2026-12-14', '23:00') at time zone 'Asia/Kolkata')::date = '2026-12-14');
select pg_temp.check('meetings: with no times a meeting lasts the whole day',
  public.activity_ends_at('2026-12-14', null, null) = '2026-12-14 18:30:00+00');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: logs an 11 pm meeting with no engagement, and its date is kept',
  pg_temp.affected($q$insert into public.activities (type, date, start_time, end_time, title, module_tag)
    values ('meeting', public.today_ist(), '23:00', '23:45', 'Sample late meeting', 'general')$q$) = 1
  and pg_temp.rows_of($q$select * from public.activity_list where title = 'Sample late meeting' and date = public.today_ist() and start_time = '23:00'$q$) = 1);
select pg_temp.check('management: times are only for meetings and calls',
  pg_temp.refused($q$insert into public.activities (type, start_time, title) values ('note', '10:00', 'x')$q$));
select pg_temp.check('management: a meeting cannot end before it starts',
  pg_temp.refused($q$insert into public.activities (type, start_time, end_time, title) values ('meeting', '11:00', '10:00', 'x')$q$));
select pg_temp.check('management: an end time needs a start time',
  pg_temp.refused($q$insert into public.activities (type, end_time, title) values ('meeting', '10:00', 'x')$q$));
select pg_temp.check('management: notes after the meeting are only for meetings and calls',
  pg_temp.refused($q$insert into public.activities (type, title, after_note) values ('note', 'x', 'y')$q$));
select pg_temp.check('management: a weekly log entry on an engagement goes into its trail',
  pg_temp.affected($q$insert into public.activities (engagement_id, type, title, module_tag)
    values ('00000000-0000-0000-0000-0000000e0001', 'review', 'Sample weekly review of E1', 'cb')$q$) = 1);
select pg_temp.check('management: weekly log reads unlinked and investor entries',
  pg_temp.rows_of($q$select * from public.activity_list where engagement_id is null or type = 'investor'$q$) >= 3);
reset role;

-- Planned meetings: logged three days ago for yesterday on E1 (b's), and one
-- logged after the event (a record, needs nothing more), and one in future.
insert into public.activities (id, engagement_id, type, date, start_time, title, created_at, module_tag) values
  ('00000000-0000-0000-0000-0000000a0001', '00000000-0000-0000-0000-0000000e0001', 'meeting',
   public.today_ist() - 1, '10:00', 'Sample planned meeting', now() - interval '3 days', 'cb'),
  ('00000000-0000-0000-0000-0000000a0002', '00000000-0000-0000-0000-0000000e0001', 'call',
   public.today_ist() - 1, '15:00', 'Sample call logged afterwards', now(), 'cb'),
  ('00000000-0000-0000-0000-0000000a0003', '00000000-0000-0000-0000-0000000e0001', 'meeting',
   public.today_ist() + 2, '11:00', 'Sample future meeting', now(), 'cb'),
  ('00000000-0000-0000-0000-0000000a0004', '00000000-0000-0000-0000-0000000e0001', 'meeting',
   public.today_ist() - 40, '11:00', 'Sample old planned meeting', now() - interval '45 days', 'cb');
-- E1 has not been touched for 30 days and is no longer snoozed.
set local ecube.touching = 'on';
update public.engagements set last_touched_at = now() - interval '30 days', snoozed_until = null, snooze_reason = null where id = '00000000-0000-0000-0000-0000000e0001';
set local ecube.touching = 'off';

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: weekly log rule holds, no unlinked or investor entries',
  pg_temp.rows_of($q$select * from public.activity_list where engagement_id is null or type = 'investor'$q$) = 0);
select pg_temp.check('team: sees the weekly log entry in the trail of their engagement',
  pg_temp.rows_of($q$select * from public.activities where engagement_id = '00000000-0000-0000-0000-0000000e0001' and title = 'Sample weekly review of E1'$q$) = 1);
select pg_temp.check('Today: a planned meeting that is over and has no notes is listed for its owner',
  pg_temp.rows_of($q$select * from public.today_meetings_without_notes where is_mine$q$) = 1
  and pg_temp.rows_of($q$select * from public.today_meetings_without_notes where id = '00000000-0000-0000-0000-0000000a0001' and is_mine$q$) = 1);
select pg_temp.check('Today: a call logged after it happened is not listed',
  pg_temp.rows_of($q$select * from public.today_meetings_without_notes where id = '00000000-0000-0000-0000-0000000a0002'$q$) = 0);
select pg_temp.check('Today: a future meeting is not listed, and is not past',
  pg_temp.rows_of($q$select * from public.today_meetings_without_notes where id = '00000000-0000-0000-0000-0000000a0003'$q$) = 0
  and pg_temp.rows_of($q$select * from public.activity_list where id = '00000000-0000-0000-0000-0000000a0003' and not is_past$q$) = 1);
select pg_temp.check('Today: a planned meeting older than the notes window is not listed',
  pg_temp.rows_of($q$select * from public.today_meetings_without_notes where id = '00000000-0000-0000-0000-0000000a0004'$q$) = 0);
select pg_temp.check('Today: my stale engagement is listed',
  pg_temp.rows_of($q$select * from public.today_stale_engagements where id = '00000000-0000-0000-0000-0000000e0001' and is_mine$q$) = 1);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.check('Today: another member''s meeting is not marked as mine',
  pg_temp.rows_of($q$select * from public.today_meetings_without_notes where is_mine$q$) = 0);
select pg_temp.check('Today: another member''s stale engagement is not marked as mine',
  pg_temp.rows_of($q$select * from public.today_stale_engagements where id = '00000000-0000-0000-0000-0000000e0001' and is_mine$q$) = 0);
select pg_temp.check('team: cannot write notes on another member''s meeting',
  pg_temp.affected($q$update public.activities set after_note = 'x' where id = '00000000-0000-0000-0000-0000000a0001'$q$) = 0);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: writes notes after their own meeting',
  pg_temp.affected($q$update public.activities set after_note = 'Sample: agreed next steps' where id = '00000000-0000-0000-0000-0000000a0001'$q$) = 1);
select pg_temp.check('Today: a meeting with notes drops off the list',
  pg_temp.rows_of($q$select * from public.today_meetings_without_notes where id = '00000000-0000-0000-0000-0000000a0001'$q$) = 0);

-- Tasks
select pg_temp.check('team: adds their own task',
  pg_temp.affected($q$insert into public.tasks (id, title, priority, due_date, tag) values
    ('00000000-0000-0000-0000-0000000f0001', 'Sample overdue task', 'high', public.today_ist() - 2, 'bd'),
    ('00000000-0000-0000-0000-0000000f0002', 'Sample task due today', 'medium', public.today_ist(), null),
    ('00000000-0000-0000-0000-0000000f0003', 'Sample later task', 'low', public.today_ist() + 5, null)$q$) = 3);
select pg_temp.check('team: cannot add a task for someone else',
  pg_temp.refused($q$insert into public.tasks (owner_id, title) values ('00000000-0000-0000-0000-00000000000c', 'x')$q$));
select pg_temp.check('team: cannot hand a task to someone else',
  pg_temp.refused($q$update public.tasks set owner_id = '00000000-0000-0000-0000-00000000000c' where id = '00000000-0000-0000-0000-0000000f0001'$q$));
select pg_temp.check('team: a blank title is refused',
  pg_temp.refused($q$insert into public.tasks (title) values ('  ')$q$));
select pg_temp.check('team: priority must be High, Medium or Low',
  pg_temp.refused($q$insert into public.tasks (title, priority) values ('x', 'urgent')$q$));
select pg_temp.check('tasks: overdue and due today are worked out in India time',
  pg_temp.rows_of($q$select * from public.task_list where id = '00000000-0000-0000-0000-0000000f0001' and due_state = 'overdue' and days_overdue = 2$q$) = 1
  and pg_temp.rows_of($q$select * from public.task_list where id = '00000000-0000-0000-0000-0000000f0002' and due_state = 'today'$q$) = 1
  and pg_temp.rows_of($q$select * from public.task_list where id = '00000000-0000-0000-0000-0000000f0003' and due_state = 'later'$q$) = 1);
select pg_temp.check('Today: my overdue and due-today tasks are listed, later ones are not',
  pg_temp.rows_of($q$select * from public.today_tasks where is_mine$q$) = 2);
select pg_temp.check('tasks: marking done records when, and Today drops it',
  pg_temp.affected($q$update public.tasks set status = 'done' where id = '00000000-0000-0000-0000-0000000f0002'$q$) = 1
  and pg_temp.rows_of($q$select * from public.tasks where id = '00000000-0000-0000-0000-0000000f0002' and done_at is not null$q$) = 1
  and pg_temp.rows_of($q$select * from public.today_tasks where id = '00000000-0000-0000-0000-0000000f0002'$q$) = 0);
select pg_temp.check('tasks: moving back to To do clears the done time',
  pg_temp.affected($q$update public.tasks set status = 'todo' where id = '00000000-0000-0000-0000-0000000f0002'$q$) = 1
  and pg_temp.rows_of($q$select * from public.tasks where id = '00000000-0000-0000-0000-0000000f0002' and done_at is null$q$) = 1);
select pg_temp.check('tasks: the done time cannot be set by hand',
  pg_temp.affected($q$update public.tasks set done_at = now() where id = '00000000-0000-0000-0000-0000000f0003'$q$) = 1
  and pg_temp.rows_of($q$select * from public.tasks where id = '00000000-0000-0000-0000-0000000f0003' and done_at is null$q$) = 1);
select pg_temp.check('team: archives and restores a task',
  pg_temp.affected($q$update public.tasks set deleted_at = now() where id = '00000000-0000-0000-0000-0000000f0003'$q$) = 1
  and pg_temp.affected($q$update public.tasks set deleted_at = null where id = '00000000-0000-0000-0000-0000000f0003'$q$) = 1);
select pg_temp.check('team: cannot hard delete a task',
  pg_temp.affected($q$delete from public.tasks$q$) = 0);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.affected($q$insert into public.tasks (id, title, due_date) values ('00000000-0000-0000-0000-0000000f0004', 'Sample task of c', public.today_ist())$q$);
select pg_temp.check('team: cannot see another member''s tasks',
  pg_temp.rows_of('select * from public.tasks') = 1
  and pg_temp.rows_of('select * from public.task_list') = 1
  and pg_temp.rows_of('select * from public.today_tasks') = 1);
select pg_temp.check('team: cannot change another member''s task',
  pg_temp.affected($q$update public.tasks set title = 'Hacked' where id = '00000000-0000-0000-0000-0000000f0001'$q$) = 0);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: reads every task',
  pg_temp.rows_of('select * from public.tasks') = 4);
select pg_temp.check('management: Today team view shows others'' tasks, not marked as mine',
  pg_temp.rows_of($q$select * from public.today_tasks where not is_mine and person_name is not null$q$) = 3
  and pg_temp.rows_of($q$select * from public.today_tasks where is_mine$q$) = 0);
select pg_temp.check('management: cannot change someone else''s task',
  pg_temp.affected($q$update public.tasks set status = 'done' where id = '00000000-0000-0000-0000-0000000f0001'$q$) = 0);
select pg_temp.check('management: cannot add a task for someone else',
  pg_temp.refused($q$insert into public.tasks (owner_id, title) values ('00000000-0000-0000-0000-00000000000b', 'x')$q$));
select pg_temp.check('management: adds a task of their own',
  pg_temp.affected($q$insert into public.tasks (title) values ('Sample management task')$q$) = 1);
select pg_temp.check('management: Today team view shows all stale engagements',
  pg_temp.rows_of($q$select * from public.today_stale_engagements where id = '00000000-0000-0000-0000-0000000e0001' and not is_mine$q$) = 1);
reset role;

select pg_temp.check('history: task changes are recorded',
  pg_temp.rows_of($q$select * from public.audit_log where table_name = 'tasks' and record_id = '00000000-0000-0000-0000-0000000f0003' and action in ('archive', 'restore')$q$) = 2);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: reads no tasks', pg_temp.rows_of('select * from public.tasks') = 0);
select pg_temp.check('archived user: Today is empty',
  pg_temp.rows_of('select * from public.today_tasks') = 0
  and pg_temp.rows_of('select * from public.today_stale_engagements') = 0
  and pg_temp.rows_of('select * from public.today_meetings_without_notes') = 0);
select pg_temp.check('archived user: cannot add a task', pg_temp.refused($q$insert into public.tasks (title) values ('x')$q$));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.check('outsider: reads no tasks and no weekly log',
  pg_temp.rows_of('select * from public.tasks') = 0 and pg_temp.rows_of('select * from public.activity_list') = 0);
select pg_temp.check('outsider: cannot add a task', pg_temp.refused($q$insert into public.tasks (title) values ('x')$q$));
reset role;
select pg_temp.act_as_anon();
select pg_temp.check('anonymous: reads no tasks',
  pg_temp.refused('select * from public.tasks') or pg_temp.rows_of('select * from public.tasks') = 0);
select pg_temp.check('anonymous: reads no Today rows',
  pg_temp.refused('select * from public.today_tasks') or pg_temp.rows_of('select * from public.today_tasks') = 0);
reset role;

-- ================= 009 history, admin, reassign and feedback =================
-- a = management, b and c = team, d = left the company (archived), e = outsider.

-- Records still owned by d, who has left.
reset role;
insert into public.companies (id, name, owner_id) values
  ('00000000-0000-0000-0000-0000000c0009', 'Leaver Sample Co', '00000000-0000-0000-0000-00000000000d');
insert into public.engagements (id, company_id, track, type, stage_id, owner_id, next_action) values
  ('00000000-0000-0000-0000-0000000e0009', '00000000-0000-0000-0000-0000000c0009', 'cb', 'bespoke',
   (select id from stage_ids where track = 'cb' and name = 'Prospect'), '00000000-0000-0000-0000-00000000000d', 'Hand over');

-- Reassign
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: cannot count another person''s records',
  pg_temp.refused($q$select * from public.reassign_counts('00000000-0000-0000-0000-00000000000d')$q$));
select pg_temp.check('team: cannot reassign records',
  pg_temp.refused($q$select public.reassign_owner('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000b', 2)$q$));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('reassign: counts the leaver''s companies and engagements',
  pg_temp.rows_of($q$select * from public.reassign_counts('00000000-0000-0000-0000-00000000000d') where companies = 1 and engagements = 1$q$) = 1);
select pg_temp.check('reassign: cannot move records to the same person',
  pg_temp.refused($q$select public.reassign_owner('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000d', 2)$q$));
select pg_temp.check('reassign: cannot move records to someone not on the allowed list',
  pg_temp.refused($q$select public.reassign_owner('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000e', 2)$q$));
select pg_temp.check('reassign: a wrong confirmed number moves nothing',
  pg_temp.refused($q$select public.reassign_owner('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000b', 5)$q$)
  and pg_temp.rows_of($q$select * from public.companies where owner_id = '00000000-0000-0000-0000-00000000000d'$q$) = 1);
select pg_temp.check('reassign: moves every record when the number matches',
  (select public.reassign_owner('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000b', 2)) = 2);
select pg_temp.check('reassign: the leaver owns nothing now',
  pg_temp.rows_of($q$select * from public.companies where owner_id = '00000000-0000-0000-0000-00000000000d'$q$) = 0
  and pg_temp.rows_of($q$select * from public.engagements where owner_id = '00000000-0000-0000-0000-00000000000d'$q$) = 0);
select pg_temp.check('reassign: the new owner has them',
  pg_temp.rows_of($q$select * from public.engagement_list where id = '00000000-0000-0000-0000-0000000e0009' and owner_id = '00000000-0000-0000-0000-00000000000b'$q$) = 1);
select pg_temp.check('reassign: one summary row in the history, by management',
  pg_temp.rows_of($q$select * from public.audit_list where action = 'reassign' and changed_by_name = 'Mgmt Sample'
    and (new_values ->> 'companies')::int = 1 and (new_values ->> 'engagements')::int = 1$q$) = 1);
select pg_temp.check('reassign: each record''s own history shows the owner change',
  pg_temp.rows_of($q$select * from public.audit_list where table_name = 'engagements' and record_id = '00000000-0000-0000-0000-0000000e0009'
    and 'owner_id' = any (changed_fields) and changed_by = '00000000-0000-0000-0000-00000000000a'$q$) = 1);
select pg_temp.check('reassign: nothing left to move is refused',
  pg_temp.refused($q$select public.reassign_owner('00000000-0000-0000-0000-00000000000d', '00000000-0000-0000-0000-00000000000b', 0)$q$));

-- Change history
select pg_temp.check('history: an engagement edit shows the field, old and new values',
  pg_temp.affected($q$update public.engagements set next_action = 'Sample new step' where id = '00000000-0000-0000-0000-0000000e0009'$q$) = 1
  and pg_temp.rows_of($q$select * from public.audit_list where record_id = '00000000-0000-0000-0000-0000000e0009' and action = 'update'
    and changed_fields = array['next_action'] and old_values ->> 'next_action' = 'Hand over' and new_values ->> 'next_action' = 'Sample new step'$q$) = 1);

-- Users
select pg_temp.check('users: the last management user cannot be made team',
  pg_temp.refused($q$update public.allowed_users set role = 'team' where email = 'mgmt.sample@gmail.com'$q$));
select pg_temp.check('users: the last management user cannot be archived',
  pg_temp.refused($q$update public.allowed_users set deleted_at = now() where email = 'mgmt.sample@gmail.com'$q$));
select pg_temp.check('users: an email cannot be changed',
  pg_temp.refused($q$update public.allowed_users set email = 'other.sample@gmail.com' where email = 'team2.sample@gmail.com'$q$));
select pg_temp.check('users: a blank name is refused',
  pg_temp.refused($q$update public.allowed_users set name = '  ' where email = 'team2.sample@gmail.com'$q$));
select pg_temp.check('users: a new name shows on the profile too',
  pg_temp.affected($q$update public.allowed_users set name = 'Team Two Renamed' where email = 'team2.sample@gmail.com'$q$) = 1
  and pg_temp.rows_of($q$select * from public.profiles where id = '00000000-0000-0000-0000-00000000000c' and name = 'Team Two Renamed'$q$) = 1);
select pg_temp.check('users: a second manager can be added, and then the first can step down',
  pg_temp.affected($q$update public.allowed_users set role = 'management' where email = 'team2.sample@gmail.com'$q$) = 1
  and pg_temp.affected($q$update public.allowed_users set role = 'team' where email = 'team2.sample@gmail.com'$q$) = 1);
select pg_temp.check('history: user changes are recorded',
  pg_temp.rows_of($q$select * from public.audit_list where table_name = 'allowed_users' and 'role' = any (changed_fields)$q$) >= 2);

-- Settings
select pg_temp.check('settings: Stale days must be a whole number from 1',
  pg_temp.refused($q$update public.settings set value = '0' where key = 'stale_days'$q$)
  and pg_temp.refused($q$update public.settings set value = '2.5' where key = 'stale_days'$q$)
  and pg_temp.refused($q$update public.settings set value = '"ten"' where key = 'stale_days'$q$));
select pg_temp.check('settings: Ageing must be fewer days than Stale',
  pg_temp.refused($q$update public.settings set value = '30' where key = 'ageing_days'$q$));
select pg_temp.check('settings: the rate must be a positive number or empty',
  pg_temp.refused($q$update public.settings set value = '-1' where key = 'usd_inr'$q$)
  and pg_temp.affected($q$update public.settings set value = '84.5' where key = 'usd_inr'$q$) = 1
  and pg_temp.affected($q$update public.settings set value = 'null' where key = 'usd_inr'$q$) = 1);
select pg_temp.check('settings: the EI commitment cannot be negative',
  pg_temp.refused($q$update public.settings set value = '-5' where key = 'ei_annual_commitment'$q$)
  and pg_temp.affected($q$update public.settings set value = '2500000' where key = 'ei_annual_commitment'$q$) = 1);
select pg_temp.check('settings: review months are 1 to 60',
  pg_temp.refused($q$update public.settings set value = '61' where key = 'contact_review_months'$q$));
select pg_temp.check('history: setting changes are recorded with old and new values',
  pg_temp.rows_of($q$select * from public.audit_list where table_name = 'settings' and new_values ->> 'key' = 'ei_annual_commitment'
    and new_values -> 'value' = '2500000'::jsonb$q$) = 1);

-- Archived records
select pg_temp.check('archive list: an archived company shows with who archived it',
  pg_temp.affected($q$update public.companies set deleted_at = now() where id = '00000000-0000-0000-0000-0000000c0009'$q$) = 1
  and pg_temp.rows_of($q$select * from public.archived_records where id = '00000000-0000-0000-0000-0000000c0009' and archived_by_name = 'Mgmt Sample'$q$) = 1);
select pg_temp.check('archive list: restoring removes it from the list',
  pg_temp.affected($q$update public.companies set deleted_at = null where id = '00000000-0000-0000-0000-0000000c0009'$q$) = 1
  and pg_temp.rows_of($q$select * from public.archived_records where id = '00000000-0000-0000-0000-0000000c0009'$q$) = 0);
reset role;

-- Feedback
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('feedback: a team member sends feedback',
  pg_temp.affected($q$insert into public.feedback (id, page, message) values ('00000000-0000-0000-0000-0000000fb001', '/cb', 'Sample: the board is great')$q$) = 1);
select pg_temp.check('feedback: it is recorded as sent by them, whatever they claim',
  pg_temp.affected($q$insert into public.feedback (id, page, message, created_by) values ('00000000-0000-0000-0000-0000000fb002', '/', 'Sample', '00000000-0000-0000-0000-00000000000c')$q$) = 1
  and pg_temp.rows_of($q$select * from public.feedback where id = '00000000-0000-0000-0000-0000000fb002' and created_by = '00000000-0000-0000-0000-00000000000b'$q$) = 1);
select pg_temp.check('feedback: an empty message is refused',
  pg_temp.refused($q$insert into public.feedback (page, message) values ('/', '   ')$q$));
select pg_temp.check('feedback: a team member cannot send it as already done',
  pg_temp.refused($q$insert into public.feedback (page, message, status) values ('/', 'x', 'done')$q$));
select pg_temp.check('feedback: a team member cannot mark it done',
  pg_temp.affected($q$update public.feedback set status = 'done' where id = '00000000-0000-0000-0000-0000000fb001'$q$) = 0);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.affected($q$insert into public.feedback (page, message) values ('/tasks', 'Sample: add a due time')$q$);
select pg_temp.check('feedback: team members read only their own',
  pg_temp.rows_of('select * from public.feedback') = 1 and pg_temp.rows_of('select * from public.feedback_list') = 1);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('feedback: management reads all, with names',
  pg_temp.rows_of($q$select * from public.feedback_list where sent_by_name is not null$q$) = 3);
select pg_temp.check('feedback: management marks it done',
  pg_temp.affected($q$update public.feedback set status = 'done' where id = '00000000-0000-0000-0000-0000000fb001'$q$) = 1);
select pg_temp.check('feedback: the words cannot be changed',
  pg_temp.refused($q$update public.feedback set message = 'edited' where id = '00000000-0000-0000-0000-0000000fb001'$q$));
select pg_temp.check('feedback: management archives it, and cannot hard delete',
  pg_temp.affected($q$update public.feedback set deleted_at = now() where id = '00000000-0000-0000-0000-0000000fb002'$q$) = 1
  and pg_temp.affected($q$delete from public.feedback$q$) = 0);
reset role;
select pg_temp.check('history: feedback changes are recorded',
  pg_temp.rows_of($q$select * from public.audit_log where table_name = 'feedback' and action in ('update', 'archive')$q$) = 2);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: reads no change history', pg_temp.rows_of('select * from public.audit_list') = 0);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: cannot send or read feedback',
  pg_temp.refused($q$insert into public.feedback (page, message) values ('/', 'x')$q$) and pg_temp.rows_of('select * from public.feedback') = 0);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.check('outsider: cannot send or read feedback',
  pg_temp.refused($q$insert into public.feedback (page, message) values ('/', 'x')$q$) and pg_temp.rows_of('select * from public.feedback') = 0);
select pg_temp.check('outsider: cannot reassign', pg_temp.refused($q$select * from public.reassign_counts('00000000-0000-0000-0000-00000000000b')$q$));
reset role;
select pg_temp.act_as_anon();
select pg_temp.check('anonymous: cannot send feedback', pg_temp.refused($q$insert into public.feedback (page, message) values ('/', 'x')$q$));
select pg_temp.check('anonymous: cannot reassign',
  pg_temp.refused($q$select public.reassign_owner('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c', 1)$q$));
reset role;

-- ================= Every table has row level security =================

select pg_temp.check('every public table has row level security on',
  not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r' and not c.relrowsecurity));

select pg_temp.check('every public table has at least one policy',
  not exists (
    select 1 from pg_class c join pg_namespace n on n.oid = c.relnamespace
    where n.nspname = 'public' and c.relkind = 'r'
      and not exists (select 1 from pg_policies p where p.schemaname = 'public' and p.tablename = c.relname)));

rollback;
