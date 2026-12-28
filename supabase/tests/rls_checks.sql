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

-- The helper functions below are temporary and are run as each role. Since
-- migration 019, new functions are closed to everyone by default, so open
-- this session's temporary ones (undone by the rollback at the end).
create temp table helpers_open (x int);
do $$ begin
  execute format('alter default privileges in schema %I grant execute on functions to public', pg_my_temp_schema()::regnamespace);
end $$;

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

-- Like rows_of, but a refusal counts as no rows: for people who may read
-- nothing, where either answer is right.
create function pg_temp.rows_or_refused(q text) returns bigint language plpgsql as $$
begin
  return pg_temp.rows_of(q);
exception when insufficient_privilege then
  return 0;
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
  pg_temp.refused($q$delete from public.settings where key = 'ai_enabled'$q$));
select pg_temp.check('management: cannot hard delete allowed users',
  pg_temp.refused($q$delete from public.allowed_users$q$));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: my_role is team', public.my_role() = 'team');
select pg_temp.check('team: is not management', public.is_management() = false);
-- Every setting except the EI commitment, which is management only (migration 013).
select pg_temp.check('team: reads settings', pg_temp.rows_of('select * from public.settings') = (select n from settings_total) - 1);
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
select pg_temp.check('anonymous: reads no settings', pg_temp.rows_or_refused('select * from public.settings') = 0);
select pg_temp.check('anonymous: reads no profiles', pg_temp.rows_or_refused('select * from public.profiles') = 0);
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
  pg_temp.refused('delete from public.audit_log'));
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
  pg_temp.refused($q$delete from public.companies where id = '00000000-0000-0000-0000-0000000c0001'$q$));
select pg_temp.check('team: adds a contact to their own company',
  pg_temp.affected($q$insert into public.contacts (company_id, name, email) values ('00000000-0000-0000-0000-0000000c0001', 'Contact Three Sample', 'three.sample@example.com')$q$) = 1);
select pg_temp.check('team: cannot add a contact to someone else''s company',
  pg_temp.refused($q$insert into public.contacts (company_id, name) values ('00000000-0000-0000-0000-0000000c0002', 'Contact Four Sample')$q$));
select pg_temp.check('team: cannot edit a contact at someone else''s company',
  pg_temp.affected($q$update public.contacts set role = 'x' where id = '00000000-0000-0000-0000-0000000d0002'$q$) = 0);
select pg_temp.check('team: cannot move their contact to someone else''s company',
  pg_temp.refused($q$update public.contacts set company_id = '00000000-0000-0000-0000-0000000c0002' where id = '00000000-0000-0000-0000-0000000d0001'$q$));
select pg_temp.check('team: cannot hard-delete a contact',
  pg_temp.refused($q$delete from public.contacts where id = '00000000-0000-0000-0000-0000000d0001'$q$));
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
  pg_temp.refused('select * from public.companies') or pg_temp.rows_or_refused('select * from public.companies') = 0);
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
  pg_temp.refused($q$delete from public.engagements where id = '00000000-0000-0000-0000-0000000e0001'$q$));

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
  pg_temp.refused('select * from public.engagements') or pg_temp.rows_or_refused('select * from public.engagements') = 0);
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
  pg_temp.refused($q$delete from public.tasks$q$));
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
  pg_temp.refused('select * from public.tasks') or pg_temp.rows_or_refused('select * from public.tasks') = 0);
select pg_temp.check('anonymous: reads no Today rows',
  pg_temp.refused('select * from public.today_tasks') or pg_temp.rows_or_refused('select * from public.today_tasks') = 0);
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
  and pg_temp.refused($q$delete from public.feedback$q$));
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

-- ================= 010 import =================
-- a = management, b and c = team, d = left, e = outsider.
-- Sample Solar Co (owned by b) and Demo Water Ltd exist; Contact One Sample works at Sample Solar Co.

insert into public.companies (id, name, deleted_at) values
  ('00000000-0000-0000-0000-0000000c0010', 'Archived Import Sample Co', now());
insert into public.contacts (company_id, name, email) values
  ('00000000-0000-0000-0000-0000000c0001', 'Email Holder Sample', 'holder.sample@example.com');

-- Team members cannot import or see the import log.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('import: a team member cannot run a dry run',
  pg_temp.refused($q$select public.import_rows('companies', 'x.csv', '[{"row": 2, "name": "Team Import Sample"}]'::jsonb)$q$));
select pg_temp.check('import: a team member cannot load',
  pg_temp.refused($q$select public.import_rows('companies', 'x.csv', '[{"row": 2, "name": "Team Import Sample"}]'::jsonb, false)$q$));
select pg_temp.check('import: a team member cannot call the check directly',
  pg_temp.refused($q$select public.import_check('companies', '[{"row": 2, "name": "Team Import Sample"}]'::jsonb)$q$));
select pg_temp.check('import: a team member cannot write to the import log',
  pg_temp.refused($q$insert into public.import_batches (kind, file_name, row_count) values ('companies', 'x.csv', 1)$q$));
select pg_temp.check('import: a team member cannot set import_id on a new company',
  pg_temp.refused($q$insert into public.companies (name, import_id) values ('Sneaky Import Sample', gen_random_uuid())$q$));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table import_counts as select (select count(*) from public.companies) as companies, (select count(*) from public.import_batches) as batches;
grant select on import_counts to authenticated;

-- Companies: the dry run
select pg_temp.check('import: a clean dry run finds no problems',
  jsonb_array_length(public.import_rows('companies', 'companies.csv',
    '[{"row": 2, "name": "Import Alpha Sample", "sector": "Energy", "owner_email": "team.sample@gmail.com"},
      {"row": 3, "name": "Import Beta Sample"}]'::jsonb) -> 'errors') = 0);
select pg_temp.check('import: a dry run changes nothing',
  (select count(*) from public.companies) = (select companies from import_counts)
  and (select count(*) from public.import_batches) = (select batches from import_counts));
select pg_temp.check('import: an existing company is a blocking problem, whatever the case and spacing',
  public.import_rows('companies', 'c.csv', '[{"row": 2, "name": "sample  SOLAR co"}]'::jsonb) -> 'errors' @> '[{"row": 2, "code": "company_exists"}]');
select pg_temp.check('import: an archived company is a blocking problem too',
  public.import_rows('companies', 'c.csv', '[{"row": 2, "name": "Archived Import Sample Co"}]'::jsonb) -> 'errors' @> '[{"row": 2, "code": "company_archived"}]');
select pg_temp.check('import: a close name is a warning, not a block',
  (select r -> 'warnings' @> '[{"row": 2, "code": "company_similar"}]' and jsonb_array_length(r -> 'errors') = 0
   from public.import_rows('companies', 'c.csv', '[{"row": 2, "name": "Sample Solr Co"}]'::jsonb) r));
select pg_temp.check('import: an owner who is not on the list, or has left, is a blocking problem',
  public.import_rows('companies', 'c.csv',
    '[{"row": 2, "name": "Owner Test One Sample", "owner_email": "nobody.sample@gmail.com"},
      {"row": 3, "name": "Owner Test Two Sample", "owner_email": "leaver.sample@gmail.com"}]'::jsonb) -> 'errors'
    @> '[{"row": 2, "code": "owner_unknown"}, {"row": 3, "code": "owner_unknown"}]');
select pg_temp.check('import: a load with a blocking problem adds nothing',
  pg_temp.refused($q$select public.import_rows('companies', 'c.csv', '[{"row": 2, "name": "Fresh Import Sample"}, {"row": 3, "name": "Sample Solar Co"}]'::jsonb, false)$q$)
  and (select count(*) from public.companies) = (select companies from import_counts)
  and (select count(*) from public.import_batches) = (select batches from import_counts));
select pg_temp.check('import: an empty file or more than 2,000 rows is refused',
  pg_temp.refused($q$select public.import_rows('companies', 'c.csv', '[]'::jsonb)$q$)
  and pg_temp.refused($q$select public.import_rows('companies', 'c.csv', (select jsonb_agg(jsonb_build_object('row', g, 'name', 'Bulk Sample ' || g)) from generate_series(1, 2001) g))$q$));

-- Companies: the load
select pg_temp.check('import: a clean load adds every row',
  (public.import_rows('companies', 'companies.csv',
    '[{"row": 2, "name": "Import Alpha Sample", "sector": "Energy", "owner_email": "TEAM.sample@gmail.com"},
      {"row": 3, "name": "Import Beta Sample"}]'::jsonb, false) ->> 'added')::int = 2);
select pg_temp.check('import: loaded companies carry the load, the named owner, and the importer as creator',
  pg_temp.rows_of($q$select * from public.companies c join public.import_batches b on b.id = c.import_id
    where c.name = 'Import Alpha Sample' and c.owner_id = '00000000-0000-0000-0000-00000000000b'
      and c.created_by = '00000000-0000-0000-0000-00000000000a' and b.file_name = 'companies.csv' and b.row_count = 2$q$) = 1);
select pg_temp.check('import: a company with no owner email has no owner',
  pg_temp.rows_of($q$select * from public.companies where name = 'Import Beta Sample' and owner_id is null$q$) = 1);
select pg_temp.check('import: loading the same file again is flagged as duplicates',
  (select jsonb_array_length(r -> 'errors') = 2 and r -> 'errors' @> '[{"row": 2, "code": "company_exists"}, {"row": 3, "code": "company_exists"}]'
   from public.import_rows('companies', 'companies.csv', '[{"row": 2, "name": "Import Alpha Sample"}, {"row": 3, "name": "Import Beta Sample"}]'::jsonb) r)
  and pg_temp.refused($q$select public.import_rows('companies', 'companies.csv', '[{"row": 2, "name": "Import Alpha Sample"}, {"row": 3, "name": "Import Beta Sample"}]'::jsonb, false)$q$));
select pg_temp.check('import: import_id cannot be set or changed by hand',
  pg_temp.refused($q$update public.companies set import_id = null where name = 'Import Alpha Sample'$q$)
  and pg_temp.refused($q$insert into public.companies (name, import_id) values ('Hand Import Sample', (select id from public.import_batches limit 1))$q$));
select pg_temp.check('import: the import log shows who loaded it and how many are live',
  pg_temp.rows_of($q$select * from public.import_list where kind = 'companies' and created_by_name = 'Mgmt Sample' and added_count = 2 and live_count = 2 and status = 'loaded'$q$) = 1);

-- Contacts
select pg_temp.check('import: contacts need a company that exists and is not archived',
  public.import_rows('contacts', 'contacts.csv',
    '[{"row": 2, "company_name": "No Such Company Sample", "name": "Person Sample"},
      {"row": 3, "company_name": "Archived Import Sample Co", "name": "Person Sample"}]'::jsonb) -> 'errors'
    @> '[{"row": 2, "code": "company_missing"}, {"row": 3, "code": "company_is_archived"}]');
select pg_temp.check('import: a contact already at that company is a blocking problem',
  public.import_rows('contacts', 'contacts.csv',
    '[{"row": 2, "company_name": "Sample Solar Co", "name": "contact one sample"},
      {"row": 3, "company_name": "Sample Solar Co", "name": "Someone Else Sample", "email": "holder.sample@example.com"}]'::jsonb) -> 'errors'
    @> '[{"row": 2, "code": "contact_exists"}, {"row": 3, "code": "contact_exists"}]');
select pg_temp.check('import: contacts load, with the last contacted date at noon India time',
  (public.import_rows('contacts', 'contacts.csv',
    '[{"row": 2, "company_name": "import alpha sample", "name": "Asha Sample", "email": "asha.sample@example.com", "last_contacted": "2026-11-02"}]'::jsonb, false) ->> 'added')::int = 1
  and pg_temp.rows_of($q$select * from public.contacts where name = 'Asha Sample' and import_id is not null
    and last_contacted_at = timestamptz '2026-11-02 12:00:00+05:30'$q$) = 1);

-- Engagements
select pg_temp.check('import: engagements need a known stage for their track, a company and an owner who can sign in',
  public.import_rows('sem_engagements', 'sem.csv',
    '[{"row": 2, "company_name": "Import Beta Sample", "stage": "Proposal", "owner_email": "team.sample@gmail.com", "next_action": "Call"},
      {"row": 3, "company_name": "Missing Sample", "stage": "Prospect", "owner_email": "", "next_action": "Call"}]'::jsonb) -> 'errors'
    @> '[{"row": 2, "code": "stage_unknown"}, {"row": 3, "code": "company_missing"}, {"row": 3, "code": "owner_unknown"}]');
select pg_temp.check('import: CB engagements load, with freshness from the last activity date',
  (public.import_rows('cb_engagements', 'cb.csv',
    '[{"row": 2, "company_name": "Import Alpha Sample", "name": "Training", "type": "training", "stage": "discussion",
       "owner_email": "team.sample@gmail.com", "amount": "300000", "currency": "INR", "next_action": "Send outline",
       "next_action_date": "2027-01-05", "payment_status": "pending", "last_activity_date": "2026-10-01"},
      {"row": 3, "company_name": "Import Beta Sample", "stage": "Prospect", "owner_email": "mgmt.sample@gmail.com", "next_action": "Intro call"}]'::jsonb, false) ->> 'added')::int = 2
  and pg_temp.rows_of($q$select * from public.engagements e join public.stages s on s.id = e.stage_id
    where e.name = 'Training' and e.track = 'cb' and s.name = 'Discussion' and e.amount = 300000 and e.currency = 'INR'
      and e.owner_id = '00000000-0000-0000-0000-00000000000b'
      and e.last_touched_at = timestamptz '2026-10-01 23:59:59+05:30'$q$) = 1
  and pg_temp.rows_of($q$select * from public.engagement_list where name = 'Training' and freshness = 'stale'$q$) = 1);
select pg_temp.check('import: an engagement with no last activity date counts as touched at the load',
  pg_temp.rows_of($q$select * from public.engagements e join public.companies c on c.id = e.company_id
    where c.name = 'Import Beta Sample' and e.last_touched_at > now() - interval '1 minute'$q$) = 1);
select pg_temp.check('import: the same engagement again is flagged as a duplicate',
  public.import_rows('cb_engagements', 'cb.csv',
    '[{"row": 2, "company_name": "Import Alpha Sample", "name": "training", "stage": "Prospect", "owner_email": "team.sample@gmail.com", "next_action": "x"}]'::jsonb) -> 'errors'
    @> '[{"row": 2, "code": "engagement_exists"}]');
create temp table import_counts_e as select (select count(*) from public.engagements) as engagements, (select count(*) from public.import_batches) as batches;
grant select on import_counts_e to authenticated;
select pg_temp.check('import: a row the table rules refuse stops the whole load, log entry included',
  pg_temp.refused($q$select public.import_rows('cb_engagements', 'cb.csv',
    '[{"row": 2, "company_name": "Demo Water Ltd", "name": "Good row", "stage": "Prospect", "owner_email": "team.sample@gmail.com", "next_action": "x"},
      {"row": 3, "company_name": "Demo Water Ltd", "name": "Bad row", "type": "not_a_type", "stage": "Prospect", "owner_email": "team.sample@gmail.com", "next_action": "x"}]'::jsonb, false)$q$)
  and (select count(*) from public.engagements) = (select engagements from import_counts_e)
  and (select count(*) from public.import_batches) = (select batches from import_counts_e));

-- Undo
select pg_temp.check('undo: a companies load cannot be undone while its contacts or engagements are live',
  pg_temp.refused($q$select public.undo_import((select id from public.import_batches where kind = 'companies'), 2)$q$));
select pg_temp.check('undo: a wrong confirmed number archives nothing',
  pg_temp.refused($q$select public.undo_import((select id from public.import_batches where kind = 'cb_engagements'), 5)$q$)
  and pg_temp.rows_of($q$select * from public.engagements where import_id is not null and deleted_at is null$q$) = 2);
select pg_temp.check('undo: archives every record of the load and marks it undone',
  public.undo_import((select id from public.import_batches where kind = 'cb_engagements'), 2) = 2
  and pg_temp.rows_of($q$select * from public.engagements where import_id is not null and deleted_at is null$q$) = 0
  and pg_temp.rows_of($q$select * from public.import_list where kind = 'cb_engagements' and status = 'undone' and live_count = 0 and added_count = 2$q$) = 1
  and pg_temp.rows_of($q$select * from public.archived_records where table_name = 'engagements' and archived_by_name = 'Mgmt Sample' and label like 'Import Alpha Sample%'$q$) = 1);
select pg_temp.check('undo: cannot be done twice',
  pg_temp.refused($q$select public.undo_import((select id from public.import_batches where kind = 'cb_engagements'), 0)$q$));
select pg_temp.check('import log: what was loaded cannot be changed, an undo cannot be reversed, nothing is hard deleted',
  pg_temp.refused($q$update public.import_batches set file_name = 'other.csv' where kind = 'companies'$q$)
  and pg_temp.refused($q$update public.import_batches set status = 'loaded', undone_at = null where kind = 'cb_engagements'$q$)
  and pg_temp.refused($q$delete from public.import_batches$q$));
reset role;
select pg_temp.check('history: imported records and the import log are recorded',
  pg_temp.rows_of($q$select * from public.audit_log l join public.companies c on c.id = l.record_id
    where l.table_name = 'companies' and l.action = 'insert' and c.import_id is not null$q$) = 2
  and pg_temp.rows_of($q$select * from public.audit_log where table_name = 'import_batches' and action = 'insert'$q$) = 3
  and pg_temp.rows_of($q$select * from public.audit_log where table_name = 'import_batches' and action = 'update'$q$) = 1);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.check('import: team members see no import log', pg_temp.rows_of('select * from public.import_list') = 0
  and pg_temp.rows_of('select * from public.import_batches') = 0);
select pg_temp.check('import: team members cannot undo a load',
  pg_temp.refused($q$select public.undo_import((select id from public.import_batches limit 1), 1)$q$));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: cannot import', pg_temp.refused($q$select public.import_rows('companies', 'x.csv', '[{"row": 2, "name": "Leaver Import Sample"}]'::jsonb)$q$));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.check('outsider: cannot import', pg_temp.refused($q$select public.import_rows('companies', 'x.csv', '[{"row": 2, "name": "Outsider Import Sample"}]'::jsonb)$q$));
reset role;
select pg_temp.act_as_anon();
select pg_temp.check('anonymous: cannot import', pg_temp.refused($q$select public.import_rows('companies', 'x.csv', '[{"row": 2, "name": "Anon Import Sample"}]'::jsonb)$q$));
reset role;

-- ================= 013 management modules =================
-- Investor conversations, candidates, compliance and EI: management only.
-- The team must read none of it, from the tables, any view or any function.

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: adds an investor conversation, a candidate, a compliance item and an EI payment',
  pg_temp.affected($q$insert into public.investor_conversations (name, type, status) values ('Matrix Investor Sample', 'Impact fund', 'in_progress')$q$) = 1
  and pg_temp.affected($q$insert into public.candidates (name, role, stage) values ('Matrix Candidate Sample', 'Analyst', 'review')$q$) = 1
  and pg_temp.affected($q$insert into public.compliance_items (title, authority, due_date) values ('Matrix Compliance Sample', 'Sample authority', public.today_ist() + 3)$q$) = 1
  and pg_temp.affected($q$insert into public.ei_disbursements (investee, month, amount, kind)
    values ('Matrix Investee Sample', date_trunc('month', public.today_ist())::date, 250000, 'actual'),
           ('Matrix Investee Sample', date_trunc('month', public.today_ist())::date, 100000, 'planned')$q$) = 2);
select pg_temp.check('management: new records belong to whoever added them',
  (select owner_id from public.investor_conversations where name = 'Matrix Investor Sample') = '00000000-0000-0000-0000-00000000000a'
  and (select owner_id from public.compliance_items where title = 'Matrix Compliance Sample') = '00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: reads all four through their views',
  pg_temp.rows_of($q$select * from public.investor_list where name = 'Matrix Investor Sample' and owner_name = 'Mgmt Sample'$q$) = 1
  and pg_temp.rows_of($q$select * from public.candidate_list where name = 'Matrix Candidate Sample'$q$) = 1
  and pg_temp.rows_of($q$select * from public.compliance_list where title = 'Matrix Compliance Sample' and due_state = 'due_soon' and days_left = 3$q$) = 1
  and pg_temp.rows_of($q$select * from public.ei_list where investee = 'Matrix Investee Sample' and amount_inr is not null$q$) = 2);
select pg_temp.check('management: lists are checked (status, stage, month, amount, link)',
  pg_temp.refused($q$insert into public.investor_conversations (name, status) values ('x', 'won')$q$)
  and pg_temp.refused($q$insert into public.candidates (name, stage) values ('x', 'hired')$q$)
  and pg_temp.refused($q$insert into public.compliance_items (title, status) values ('x', 'done')$q$)
  and pg_temp.refused($q$insert into public.compliance_items (title, source_url) values ('x', 'not a link')$q$)
  and pg_temp.refused($q$insert into public.ei_disbursements (investee, month, amount) values ('x', date '2026-05-15', 10)$q$)
  and pg_temp.refused($q$insert into public.ei_disbursements (investee, month, amount) values ('x', date '2026-05-01', 0)$q$)
  and pg_temp.refused($q$insert into public.ei_disbursements (investee, month, amount, kind) values ('x', date '2026-05-01', 10, 'promised')$q$));

-- Verifying: the database records who and when; nobody can write another name or time.
-- (A statement cannot see its own changes, so each change runs before its check.)
select pg_temp.check('compliance: management marks an item as verified',
  pg_temp.affected($q$update public.compliance_items set last_verified_at = '2000-01-01' where title = 'Matrix Compliance Sample'$q$) = 1);
select pg_temp.check('compliance: marking as verified records the person and the time',
  (select last_verified_by from public.compliance_items where title = 'Matrix Compliance Sample') = '00000000-0000-0000-0000-00000000000a'
  and (select last_verified_at > now() - interval '1 minute' and last_checked_at > now() - interval '1 minute'
       from public.compliance_items where title = 'Matrix Compliance Sample'));
update public.compliance_items set last_verified_by = '00000000-0000-0000-0000-00000000000b' where title = 'Matrix Compliance Sample';
select pg_temp.check('compliance: the verifier cannot be changed by hand',
  (select last_verified_by from public.compliance_items where title = 'Matrix Compliance Sample') = '00000000-0000-0000-0000-00000000000a');

-- Due soon and Overdue on fixed dates (today 14 Sep 2026, due soon within 14 days).
select pg_temp.check('compliance: overdue the day after the due date',
  public.compliance_due_state(date '2026-09-13', 'pending', date '2026-09-14', 14) = 'overdue'
  and public.compliance_due_state(date '2026-08-01', 'in_progress', date '2026-09-14', 14) = 'overdue');
select pg_temp.check('compliance: due soon on the due date and up to 14 days before',
  public.compliance_due_state(date '2026-09-14', 'pending', date '2026-09-14', 14) = 'due_soon'
  and public.compliance_due_state(date '2026-09-28', 'pending', date '2026-09-14', 14) = 'due_soon');
select pg_temp.check('compliance: 15 days away is not yet due soon',
  public.compliance_due_state(date '2026-09-29', 'pending', date '2026-09-14', 14) = 'later');
select pg_temp.check('compliance: filed items are never late, and an item with no date is shown as such',
  public.compliance_due_state(date '2026-01-01', 'filed', date '2026-09-14', 14) = 'filed'
  and public.compliance_due_state(null, 'pending', date '2026-09-14', 14) = 'no_date');
select pg_temp.check('compliance: the window follows the setting',
  public.compliance_due_state(date '2026-09-21', 'pending', date '2026-09-14', 5) = 'later'
  and public.compliance_due_state(date '2026-09-21', 'pending', date '2026-09-14', 7) = 'due_soon');
select pg_temp.check('compliance: across the year end (31 Mar and 1 Apr)',
  public.compliance_due_state(date '2027-03-31', 'pending', date '2027-04-01', 14) = 'overdue'
  and public.compliance_due_state(date '2027-04-01', 'pending', date '2027-03-31', 14) = 'due_soon');

-- EI: commitment from settings, disbursed = Actual only, this financial year only.
select pg_temp.check('EI: financial year starts in April',
  public.fy_start_year(date '2027-03-31') = 2026 and public.fy_start_year(date '2026-04-01') = 2026 and public.fy_start_year(date '2026-03-31') = 2025);
update public.settings set value = '1000000' where key = 'ei_annual_commitment';
insert into public.ei_disbursements (investee, month, amount, kind)
  values ('Matrix Investee Sample', make_date(public.fy_start_year(public.today_ist()) - 1, 4, 1), 999999, 'actual');
select pg_temp.check('EI: summary counts Actual payments of this year against the commitment',
  pg_temp.rows_of($q$select * from public.ei_summary
    where commitment = 1000000 and disbursed = 250000 and planned = 100000 and percent_disbursed = 25.0 and missing_rate = 0$q$) = 1);
select pg_temp.check('EI: twelve months from April, each with Actual and Planned',
  pg_temp.rows_of('select * from public.ei_monthly') = 12
  and (select min(month) from public.ei_monthly) = make_date(public.fy_start_year(public.today_ist()), 4, 1)
  and (select sum(actual) from public.ei_monthly) = 250000
  and (select sum(planned) from public.ei_monthly) = 100000);
update public.ei_disbursements set deleted_at = now() where investee = 'Matrix Investee Sample' and kind = 'planned';
select pg_temp.check('EI: an archived payment no longer counts',
  (select planned from public.ei_summary) = 0);
update public.ei_disbursements set deleted_at = null where investee = 'Matrix Investee Sample' and kind = 'planned';
update public.settings set value = 'null' where key = 'usd_inr';
insert into public.ei_disbursements (investee, month, amount, currency) values ('Matrix Investee Sample', date_trunc('month', public.today_ist())::date, 100, 'USD');
select pg_temp.check('EI: a dollar payment with no rate set is flagged, not counted as zero',
  (select missing_rate from public.ei_summary) = 1
  and (select disbursed from public.ei_summary) = 250000);
update public.ei_disbursements set deleted_at = now() where currency = 'USD' and investee = 'Matrix Investee Sample';

-- Archive and restore, and the history.
select pg_temp.check('management: archives a candidate',
  pg_temp.affected($q$update public.candidates set deleted_at = now() where name = 'Matrix Candidate Sample'$q$) = 1);
select pg_temp.check('management: the archived candidate appears in Archived records, with who archived it',
  pg_temp.rows_of($q$select * from public.archived_records where table_name = 'candidates' and label = 'Matrix Candidate Sample' and archived_by_name = 'Mgmt Sample'$q$) = 1);
select pg_temp.check('management: restores the candidate',
  pg_temp.affected($q$update public.candidates set deleted_at = null where name = 'Matrix Candidate Sample'$q$) = 1);
select pg_temp.check('history: investor conversations and compliance items are recorded',
  pg_temp.rows_of($q$select * from public.audit_list l join public.investor_conversations i on i.id = l.record_id
    where l.table_name = 'investor_conversations' and l.action = 'insert'$q$) = 1
  and pg_temp.rows_of($q$select * from public.audit_list l join public.compliance_items c on c.id = l.record_id
    where l.table_name = 'compliance_items' and c.title = 'Matrix Compliance Sample'$q$) = 2);
select pg_temp.check('reassign: counts investor conversations, candidates and compliance items',
  pg_temp.rows_of($q$select * from public.reassign_counts('00000000-0000-0000-0000-00000000000a')
    where investors >= 1 and candidates >= 1 and compliance >= 1$q$) = 1);
reset role;

-- The team: nothing, from any table or view.
create temp table mgmt_views (name text);
grant select on mgmt_views to public;
insert into mgmt_views values ('investor_list'), ('candidate_list'), ('compliance_list'), ('ei_list'), ('ei_summary'), ('ei_monthly'),
  ('dash_ei_plan'), ('dash_compliance');

select pg_temp.check('every view built on the four tables has been reviewed for the team',
  not exists (
    select distinct v.relname
    from pg_depend d
    join pg_rewrite r on r.oid = d.objid
    join pg_class v on v.oid = r.ev_class
    join pg_class t on t.oid = d.refobjid
    where t.relname in ('investor_conversations', 'candidates', 'compliance_items', 'ei_disbursements', 'ei_list')
      and v.relnamespace = 'public'::regnamespace and v.relkind = 'v'
      and v.relname not in (select name from mgmt_views)
      and v.relname not in ('archived_records', 'ei_summary', 'ei_monthly')));
select pg_temp.check('every function that mentions the four tables has been reviewed for the team',
  not exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prosrc ~ '(investor_conversations|candidates|compliance_items|ei_disbursements)'
      -- watcher_match_text (025): nobody signed in may call it; it only runs inside the items trigger.
      -- external_items_match (026) is that trigger. decide_outside_proposal, watcher_compliance_sources and
      -- watcher_record_compliance_check (026) refuse the team: checked in the 026 section.
      and p.proname not in ('reassign_counts', 'reassign_owner', 'search_all', 'export_rows', 'watcher_match_text',
        'external_items_match', 'decide_outside_proposal', 'watcher_compliance_sources', 'watcher_record_compliance_check')));

create function pg_temp.team_sees_nothing(who text) returns void language plpgsql as $$
declare v text;
begin
  perform pg_temp.check(who || ': reads no investor conversations, candidates, compliance items or EI payments',
    pg_temp.rows_of('select * from public.investor_conversations') = 0
    and pg_temp.rows_of('select * from public.candidates') = 0
    and pg_temp.rows_of('select * from public.compliance_items') = 0
    and pg_temp.rows_of('select * from public.ei_disbursements') = 0);
  for v in select name from mgmt_views loop
    perform pg_temp.check(format('%s: reads nothing from %s', who, v), pg_temp.rows_of(format('select * from public.%I', v)) = 0);
  end loop;
  perform pg_temp.check(who || ': archived records show none of them',
    pg_temp.rows_of($q$select * from public.archived_records
      where table_name in ('investor_conversations', 'candidates', 'compliance_items', 'ei_disbursements')$q$) = 0);
  perform pg_temp.check(who || ': history shows none of them',
    pg_temp.rows_of($q$select * from public.audit_list
      where table_name in ('investor_conversations', 'candidates', 'compliance_items', 'ei_disbursements')$q$) = 0);
  perform pg_temp.check(who || ': cannot read the EI commitment',
    pg_temp.rows_of($q$select * from public.settings where key = 'ei_annual_commitment'$q$) = 0);
  perform pg_temp.check(who || ': cannot count them through reassign',
    pg_temp.refused($q$select * from public.reassign_counts('00000000-0000-0000-0000-00000000000a')$q$));
  perform pg_temp.check(who || ': cannot add any of them',
    pg_temp.refused($q$insert into public.investor_conversations (name) values ('Team Investor Sample')$q$)
    and pg_temp.refused($q$insert into public.candidates (name) values ('Team Candidate Sample')$q$)
    and pg_temp.refused($q$insert into public.compliance_items (title) values ('Team Compliance Sample')$q$)
    and pg_temp.refused($q$insert into public.ei_disbursements (investee, month, amount) values ('Team Investee', date '2026-05-01', 1)$q$));
  perform pg_temp.check(who || ': cannot change or archive any of them',
    pg_temp.affected($q$update public.investor_conversations set notes = 'x'$q$) = 0
    and pg_temp.affected($q$update public.candidates set deleted_at = now()$q$) = 0
    and pg_temp.affected($q$update public.compliance_items set status = 'filed'$q$) = 0
    and pg_temp.affected($q$update public.ei_disbursements set amount = 1$q$) = 0);
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.team_sees_nothing('team');
select pg_temp.check('team: still reads the other settings', pg_temp.rows_of($q$select * from public.settings where key = 'stale_days'$q$) = 1);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.team_sees_nothing('second team member');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: reads nothing from the management modules',
  pg_temp.rows_of('select * from public.investor_list') = 0 and pg_temp.rows_of('select * from public.compliance_list') = 0
  and pg_temp.rows_of('select * from public.ei_summary') = 0);
reset role;
select pg_temp.act_as_anon();
select pg_temp.check('anonymous: reads nothing from the management modules',
  pg_temp.refused('select * from public.investor_list') or pg_temp.rows_or_refused('select * from public.investor_list') = 0);
reset role;
select pg_temp.check('team checks changed nothing',
  not exists (select 1 from public.investor_conversations where name like 'Team %')
  and (select status from public.compliance_items where title = 'Matrix Compliance Sample') = 'pending');


-- ================= 014 finance =================
-- Financials snapshots: every member reads. Statement of accounts: management
-- only, from the table, every view and every function. Uploads are never
-- edited, only archived. Totals are worked out by the views.
-- Made-up figures (FY27, snapshot of 28 Aug 2026), chosen so the sums are easy to check.

create function pg_temp.line(grp text, name text, type text, months numeric[], val numeric default null) returns jsonb language sql as $$
  select jsonb_build_object('group', grp, 'name', name, 'type', type, 'value', val,
    'months', (select jsonb_agg(months[g] order by g) from generate_series(1, 12) g));
$$;
-- True when the statement fails for any reason.
create function pg_temp.fails(q text) returns boolean language plpgsql as $$
begin
  execute q;
  return false;
exception when others then
  return true;
end $$;

create temp table fin_rows (name text, data jsonb);
grant select on fin_rows to public;
insert into fin_rows values
  ('soa', jsonb_build_array(
    pg_temp.line('revenue', 'CB revenue', 'actual', array[300000, 100000, 500000, 100000, 400000]),
    pg_temp.line('revenue', 'CB revenue', 'budget', array_fill(300000::numeric, array[12])),
    pg_temp.line('revenue', 'Advisory', 'actual', array[0, 50000, 100000, 20000, 200000]),
    pg_temp.line('revenue', 'Advisory', 'budget', array_fill(100000::numeric, array[12])),
    pg_temp.line('cost_of_delivery', 'Direct costs', 'actual', array[100000, 50000, 150000, 50000, 120000]),
    pg_temp.line('cost_of_delivery', 'Direct costs', 'budget', array_fill(100000::numeric, array[12])),
    pg_temp.line('operating_expenses', 'Salaries', 'actual', array_fill(400000::numeric, array[5])),
    pg_temp.line('operating_expenses', 'Salaries', 'budget', array_fill(450000::numeric, array[12])),
    pg_temp.line('bank', 'opening_balance', 'actual', array[350000]),
    pg_temp.line('bank', 'equity_raised', 'actual', array[0, 8000000, 0, 0, 0]),
    pg_temp.line('bank', 'closing_balance', 'actual', array[200000, 7900000, 6000000, 4000000, 280000]))),
  ('fin', jsonb_build_array(
    pg_temp.line('revenue', 'CB delivery', 'actual', array[300000, 100000, 500000, 100000, 400000]),
    pg_temp.line('revenue', 'CB delivery', 'budget', array_fill(300000::numeric, array[12])),
    pg_temp.line('revenue', 'Advisory', 'actual', array[0, 50000, 100000, 20000, 200000]),
    pg_temp.line('revenue', 'Advisory', 'budget', array_fill(100000::numeric, array[12])),
    pg_temp.line('ebitda', null, 'actual', array[-200000, -300000, 50000, -330000, 94000]),
    pg_temp.line('ebitda', null, 'budget', array_fill(-150000::numeric, array[12])),
    pg_temp.line('cash_balance', null, 'actual', array[200000, 7900000, 6000000, 4000000, 420000]),
    pg_temp.line('confirmed_pipeline', 'Bear', null, null, 3200000),
    pg_temp.line('deal', 'Finance Check Sample Co', 'Sample advisory', null, 500000),
    pg_temp.line('deal', 'finance  check sample co', null, null, 550000),
    pg_temp.line('deal', 'Nowhere Sample Co', null, null, 100000),
    pg_temp.line('deal', 'Finance USD Sample Co', null, null, 840000)));

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.companies (id, name) values
  ('00000000-0000-0000-0000-0000000c0f01', 'Finance Check Sample Co'),
  ('00000000-0000-0000-0000-0000000c0f02', 'Finance USD Sample Co');
insert into public.engagements (company_id, track, type, name, stage_id, owner_id, next_action, amount, currency) values
  ('00000000-0000-0000-0000-0000000c0f01', 'cb', 'bespoke', 'Sample advisory', (select id from stage_ids where track = 'cb' and name = 'Prospect'),
   '00000000-0000-0000-0000-00000000000a', 'Sample step', 500000, 'INR'),
  ('00000000-0000-0000-0000-0000000c0f02', 'cb', 'bespoke', 'Sample dollar work', (select id from stage_ids where track = 'cb' and name = 'Prospect'),
   '00000000-0000-0000-0000-00000000000a', 'Sample step', 10000, 'USD');
update public.settings set value = '80' where key = 'usd_inr';

select pg_temp.check('management: uploads a Statement of accounts and a Financials snapshot',
  pg_temp.affected($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name, is_sample)
    select 'statement_of_accounts', 2026, date '2026-08-28', data, 'soa_sample.csv', true from fin_rows where name = 'soa'$q$) = 1
  and pg_temp.affected($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name, is_sample)
    select 'financials', 2026, date '2026-08-28', data, 'financials_sample.csv', true from fin_rows where name = 'fin'$q$) = 1);
select pg_temp.check('management: the upload records who and when, whatever is sent',
  pg_temp.affected($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name, uploaded_by, fetched_at)
    select 'financials', 2025, date '2026-03-31', data, 'older.csv', '00000000-0000-0000-0000-00000000000b', now() - interval '9 days' from fin_rows where name = 'fin'$q$) = 1);
select pg_temp.check('management: uploaded_by and fetched_at are set by the database',
  (select uploaded_by from public.sheet_snapshots where file_name = 'older.csv') = '00000000-0000-0000-0000-00000000000a'
  and (select fetched_at from public.sheet_snapshots where file_name = 'older.csv') > now() - interval '1 minute');
select pg_temp.check('the newest year is in use; older snapshots are kept',
  (select file_name from public.snapshot_current where source = 'financials') = 'financials_sample.csv'
  and pg_temp.rows_of($q$select * from public.sheet_snapshots where source = 'financials'$q$) = 2);
select pg_temp.check('year to date runs April to August (the last month with actuals)',
  (select through_no from public.snapshot_current where source = 'statement_of_accounts') = 5
  and (select through_month from public.snapshot_current where source = 'financials') = date '2026-08-01');
select pg_temp.check('the snapshot is old when its date is more than the setting''s days ago',
  (select is_stale = (public.today_ist() - date '2026-08-28' > 35) and stale_days = 35 from public.snapshot_current where source = 'financials'));

-- Statement of accounts maths: costs are negative, variance = actual - budget.
select pg_temp.check('accounts: total revenue YTD 17,70,000 against budget 20,00,000, variance (2,30,000)',
  (select ytd_actual = 1770000 and ytd_budget = 2000000 and variance = -230000 and full_year_budget = 4800000 from public.soa_totals where key = 'total_revenue'));
select pg_temp.check('accounts: a cost line is negative and spending less than budget is a positive variance',
  (select ytd_actual = -470000 and ytd_budget = -500000 and variance = 30000 from public.soa_lines where line = 'Direct costs'));
select pg_temp.check('accounts: gross profit 13,00,000 against 15,00,000',
  (select ytd_actual = 1300000 and ytd_budget = 1500000 and variance = -200000 from public.soa_totals where key = 'gross_profit'));
select pg_temp.check('accounts: EBITDA YTD (7,00,000) against (7,50,000), variance 50,000; August EBITDA 80,000',
  (select ytd_actual = -700000 and ytd_budget = -750000 and variance = 50000 and actual_months[5] = 80000 and actual_months[6] is null
   from public.soa_totals where key = 'ebitda'));
select pg_temp.check('accounts: lines keep the file order and carry twelve months',
  (select array_agg(line order by line_no) from public.soa_lines) = array['CB revenue', 'Advisory', 'Direct costs', 'Salaries']
  and (select cardinality(actual_months) from public.soa_lines where line = 'Salaries') = 12);
select pg_temp.check('accounts: bank position 3,50,000 + 80,00,000 raised, closing 2,80,000 at end of August, other (80,70,000)',
  (select opening_balance = 350000 and equity_raised = 8000000 and closing_balance = 280000 and closing_month = date '2026-08-01'
     and other_movement = -8070000 from public.soa_bank));

-- Financials
select pg_temp.check('financials: revenue YTD 17,70,000 against 20,00,000; EBITDA (6,86,000) against (7,50,000)',
  (select revenue_ytd_actual = 1770000 and revenue_ytd_budget = 2000000 and revenue_variance = -230000
     and ebitda_ytd_actual = -686000 and ebitda_ytd_budget = -750000 and ebitda_variance = 64000
   from public.financials_summary));
select pg_temp.check('financials: cash 4,20,000 at August; confirmed pipeline 32,00,000 (Bear); sample flag kept',
  (select cash_balance = 420000 and cash_month = date '2026-08-01' and pipeline_value = 3200000 and pipeline_name = 'Bear' and is_sample
   from public.financials_summary));
select pg_temp.check('financials: twelve months, budget for all, actual to August',
  pg_temp.rows_of('select * from public.financials_monthly') = 12
  and (select revenue_actual = 600000 and revenue_budget = 400000 from public.financials_monthly where month = date '2026-08-01')
  and (select revenue_actual is null and revenue_budget = 400000 from public.financials_monthly where month_no = 12));
select pg_temp.check('financials: revenue by business unit, year to date',
  (select ytd_actual from public.financials_units where name = 'CB delivery') = 1400000
  and (select ytd_actual from public.financials_units where name = 'Advisory') = 370000);

-- Exchange rate: the stored rate wins over the setting.
select pg_temp.check('rate: with no stored rate, the setting is used and named',
  (select rate = 80 and source = 'setting' and as_of = public.today_ist() from public.fx_current)
  and (select amount_inr from public.engagement_list where name = 'Sample dollar work') = 800000);

-- Disagreements
select pg_temp.check('mismatch rule: a rupee or more after rounding; a missing figure is not a disagreement',
  public.figures_disagree(100, 101) and not public.figures_disagree(100.4, 100) and public.figures_disagree(100.5, 100)
  and not public.figures_disagree(null, 5) and not public.figures_disagree(-200000, -200000.2));
select pg_temp.check('mismatch: cash in August (4,20,000 against 2,80,000) and EBITDA in August only',
  (select count(*) from public.finance_mismatches where kind = 'cash_balance') = 1
  and (select financials_value = 420000 and other_value = 280000 and difference = 140000 and month = date '2026-08-01'
       from public.finance_mismatches where kind = 'cash_balance')
  and (select count(*) from public.finance_mismatches where kind = 'ebitda') = 1
  and (select financials_value = 94000 and other_value = 80000 and type = 'actual' from public.finance_mismatches where kind = 'ebitda')
  and not exists (select 1 from public.finance_mismatches where kind = 'revenue'));
select pg_temp.check('mismatch: deals against the Workspace (name match ignores case and spaces)',
  (select count(*) from public.finance_mismatches where kind like 'deal%') = 3
  and (select financials_value = 550000 and other_value = 500000 and engagement_id is not null and track = 'cb'
       from public.finance_mismatches where kind = 'deal' and name = 'finance  check sample co')
  and exists (select 1 from public.finance_mismatches where kind = 'deal_not_found' and name = 'Nowhere Sample Co')
  and (select other_value = 800000 from public.finance_mismatches where name = 'Finance USD Sample Co'));
select pg_temp.check('management: adds a rate for today',
  pg_temp.affected($q$insert into public.fx_rates (rate_date, rate, source) values (public.today_ist(), 84, 'Sample rate')$q$) = 1);
select pg_temp.check('rate: the stored rate is used and named; rupee figures follow it',
  (select rate = 84 and source = 'rates' and as_of = public.today_ist() from public.fx_current)
  and (select amount_inr from public.engagement_list where name = 'Sample dollar work') = 840000
  and not exists (select 1 from public.finance_mismatches where name = 'Finance USD Sample Co'));
select pg_temp.check('rate: one per day, none in the future, none above 1,000, and a saved rate is never edited',
  pg_temp.fails($q$insert into public.fx_rates (rate_date, rate) values (public.today_ist(), 85)$q$)
  and pg_temp.refused($q$insert into public.fx_rates (rate_date, rate) values (public.today_ist() + 1, 85)$q$)
  and pg_temp.refused($q$insert into public.fx_rates (rate_date, rate) values (public.today_ist() - 1, 1000)$q$)
  and pg_temp.refused($q$insert into public.fx_rates (rate_date, rate, base) values (public.today_ist() - 1, 1.1, 'GBP')$q$)
  and pg_temp.refused($q$update public.fx_rates set rate = 90 where source = 'Sample rate'$q$));

-- Uploads are checked again by the database, and never edited.
select pg_temp.check('upload: a total, a negative cost, a wrong section, an actual after the snapshot date or a future date is refused',
  pg_temp.refused($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name)
    values ('statement_of_accounts', 2026, date '2026-08-28', jsonb_build_array(pg_temp.line('revenue', 'Total revenue', 'actual', array[1])), 'x.csv')$q$)
  and pg_temp.refused($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name)
    values ('statement_of_accounts', 2026, date '2026-08-28', jsonb_build_array(pg_temp.line('operating_expenses', 'Travel', 'actual', array[-5])), 'x.csv')$q$)
  and pg_temp.refused($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name)
    values ('statement_of_accounts', 2026, date '2026-08-28', jsonb_build_array(pg_temp.line('ebitda', null, 'actual', array[5])), 'x.csv')$q$)
  and pg_temp.refused($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name)
    values ('financials', 2026, date '2026-08-28', jsonb_build_array(pg_temp.line('revenue', 'CB', 'actual', array[1, 1, 1, 1, 1, 1])), 'x.csv')$q$)
  and pg_temp.refused($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name)
    values ('financials', 2026, public.today_ist() + 1, jsonb_build_array(pg_temp.line('revenue', 'CB', 'actual', array[1])), 'x.csv')$q$)
  and pg_temp.refused($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name)
    values ('financials', 2026, date '2026-08-28', jsonb_build_array(pg_temp.line('revenue', 'CB', 'actual', array[1]), pg_temp.line('revenue', 'cb', 'actual', array[2])), 'x.csv')$q$)
  and pg_temp.refused($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name)
    values ('financials', 2026, date '2026-08-28', '[]', 'x.csv')$q$));
select pg_temp.check('upload: figures, date and file are fixed once saved',
  pg_temp.refused($q$update public.sheet_snapshots set rows = '[]' where file_name = 'older.csv'$q$)
  and pg_temp.refused($q$update public.sheet_snapshots set as_of = date '2026-03-30' where file_name = 'older.csv'$q$)
  and pg_temp.refused($q$update public.sheet_snapshots set is_sample = true where file_name = 'older.csv'$q$));
select pg_temp.check('upload: archiving is allowed and recorded',
  pg_temp.affected($q$update public.sheet_snapshots set deleted_at = now() where file_name = 'older.csv'$q$) = 1);
select pg_temp.check('upload: the archive is in the history, the upload itself is not copied there',
  (select count(*) from public.audit_log l join public.sheet_snapshots s on s.id = l.record_id where s.file_name = 'older.csv') = 1
  and (select action from public.audit_log l join public.sheet_snapshots s on s.id = l.record_id where s.file_name = 'older.csv') = 'archive');
select pg_temp.check('settings: the snapshot age setting takes whole days from 1 to 365',
  pg_temp.refused($q$update public.settings set value = '0' where key = 'snapshot_stale_days'$q$)
  and pg_temp.refused($q$update public.settings set value = '2.5' where key = 'snapshot_stale_days'$q$)
  and pg_temp.affected($q$update public.settings set value = '400' where key = 'snapshot_stale_days' and false$q$) = 0);
reset role;

-- Every view and function over the snapshots has been reviewed for the team.
create temp table finance_views (name text, team_reads boolean);
grant select on finance_views to public;
insert into finance_views values
  ('snapshot_current', true), ('snapshot_values', true), ('financials_summary', true), ('financials_monthly', true),
  ('financials_units', true), ('financials_deals', true),
  ('soa_lines', false), ('soa_totals', false), ('soa_bank', false), ('finance_mismatches', false),
  ('dash_revenue_budget', false), ('dash_cash', false);
select pg_temp.check('every view built on the snapshots has been reviewed for the team',
  not exists (
    select distinct v.relname
    from pg_depend d
    join pg_rewrite r on r.oid = d.objid
    join pg_class v on v.oid = r.ev_class
    join pg_class t on t.oid = d.refobjid
    where t.relname in ('sheet_snapshots', 'snapshot_current', 'snapshot_values', 'financials_deals')
      and v.relnamespace = 'public'::regnamespace and v.relkind = 'v'
      and v.relname <> t.relname
      and v.relname not in (select name from finance_views)));
select pg_temp.check('every function that mentions the snapshots has been reviewed for the team',
  not exists (
    select 1 from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.prosrc ~ '(sheet_snapshots|snapshot_current|snapshot_values|soa_)'
      and p.proname not in ('sheet_snapshots_guard')));

-- The error code a statement fails with, or 'ok'.
create function pg_temp.sqlstate_of(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

create function pg_temp.team_reads_financials_only(who text) returns void language plpgsql as $$
declare v record;
begin
  perform pg_temp.check(who || ': reads the Financials snapshots, never the Statement of accounts',
    pg_temp.rows_of($q$select * from public.sheet_snapshots where source = 'financials'$q$) = 2
    and pg_temp.rows_of($q$select * from public.sheet_snapshots where source <> 'financials'$q$) = 0);
  perform pg_temp.check(who || ': current snapshots and their cells are Financials only',
    pg_temp.rows_of($q$select * from public.snapshot_current$q$) = 1
    and pg_temp.rows_of($q$select * from public.snapshot_values where source <> 'financials'$q$) = 0
    and pg_temp.rows_of($q$select * from public.snapshot_values$q$) > 0);
  for v in select * from finance_views where not team_reads loop
    perform pg_temp.check(format('%s: reads nothing from %s', who, v.name), pg_temp.rows_of(format('select * from public.%I', v.name)) = 0);
  end loop;
  perform pg_temp.check(who || ': reads the Financials figures',
    (select revenue_ytd_actual = 1770000 and cash_balance = 420000 from public.financials_summary)
    and pg_temp.rows_of('select * from public.financials_monthly') = 12
    and pg_temp.rows_of('select * from public.financials_units') = 2
    and pg_temp.rows_of('select * from public.financials_deals') = 4);
  perform pg_temp.check(who || ': reads the rate in use',
    (select source from public.fx_current) = 'rates' and pg_temp.rows_of('select * from public.fx_rates') = 1);
  perform pg_temp.check(who || ': a bad upload is refused as not permitted, before the figures are checked',
    pg_temp.sqlstate_of($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name)
      values ('statement_of_accounts', 2026, date '2026-08-28', '[]', 'probe.csv')$q$) = '42501'
    and pg_temp.sqlstate_of($q$insert into public.fx_rates (rate_date, rate) values (public.today_ist() + 9, 5)$q$) = '42501');
  perform pg_temp.check(who || ': history shows no snapshots',
    pg_temp.rows_of($q$select * from public.audit_list where table_name = 'sheet_snapshots'$q$) = 0);
  perform pg_temp.check(who || ': cannot upload, archive or add a rate',
    pg_temp.refused($q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name)
      select 'financials', 2026, date '2026-08-29', data, 'team.csv' from fin_rows where name = 'fin'$q$)
    and pg_temp.affected($q$update public.sheet_snapshots set deleted_at = now()$q$) = 0
    and pg_temp.refused($q$insert into public.fx_rates (rate_date, rate) values (public.today_ist() - 2, 83)$q$)
    and pg_temp.affected($q$update public.fx_rates set deleted_at = now()$q$) = 0);
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.team_reads_financials_only('team');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.team_reads_financials_only('second team member');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: reads no snapshots, figures or rates',
  pg_temp.rows_of('select * from public.sheet_snapshots') = 0 and pg_temp.rows_of('select * from public.financials_summary') = 0
  and pg_temp.rows_of('select * from public.fx_rates') = 0 and (select rate from public.fx_current) is null);
reset role;
select pg_temp.act_as_anon();
select pg_temp.check('anonymous: reads no snapshots',
  pg_temp.refused('select * from public.sheet_snapshots') or pg_temp.rows_or_refused('select * from public.sheet_snapshots') = 0);
reset role;
select pg_temp.check('team checks changed nothing',
  not exists (select 1 from public.sheet_snapshots where file_name = 'team.csv')
  and (select count(*) from public.fx_rates where deleted_at is null) = 1);


-- ================= 015 Monday dashboard =================
-- Figures against the seed data are checked in dashboard_checks.sql. Here:
-- who can read the views, and how US dollar amounts are converted.

create temp table dash_views (name text);
grant select on dash_views to public;
insert into dash_views values ('dash_pipeline_by_stage'), ('dash_deals_needing_action'), ('dash_overdue_tasks'),
  ('dash_revenue_budget'), ('dash_cash'), ('dash_ei_plan'), ('dash_compliance');

select pg_temp.check('every dashboard view is listed here, and each runs with the reader''s own access',
  (select array_agg(c.relname::text order by c.relname) from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind = 'v' and c.relname like 'dash\_%')
  = (select array_agg(name order by name) from dash_views)
  and not exists (
    select 1 from pg_class c join dash_views d on d.name = c.relname
    where c.relnamespace = 'public'::regnamespace
      and not coalesce(c.reloptions @> array['security_invoker=true'], false)));
select pg_temp.check('every dashboard view checks for management itself',
  not exists (select 1 from dash_views d where pg_get_viewdef(('public.' || d.name)::regclass) not like '%is_management()%'));

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: a US dollar amount is set on a sample deal',
  pg_temp.affected($q$update public.engagements set amount = 1000, currency = 'USD'
    where id = '00000000-0000-0000-0000-0000000e0001'$q$) = 1);
select pg_temp.check('management: the pipeline converts it at the rate in use and says so',
  (select usd_count >= 1 and usd_amount >= 1000 and usd_value_inr = usd_amount * 84 and value_inr >= usd_value_inr
      and usd_inr = 84 and rate_source = 'rates' and rate_as_of = public.today_ist()
   from public.dash_pipeline_by_stage
   where stage_id = (select stage_id from public.engagements where id = '00000000-0000-0000-0000-0000000e0001'))
  and not exists (select 1 from public.dash_pipeline_by_stage where usd_value_inr <> usd_amount * usd_inr));
select pg_temp.check('management: every stage of both tracks is listed, empty ones too',
  pg_temp.rows_of('select * from public.dash_pipeline_by_stage')
    = (select count(*) from public.stages where deleted_at is null)
  and (select sum(deal_count) from public.dash_pipeline_by_stage)
    = (select count(*) from public.engagements where deleted_at is null));
select pg_temp.check('management: the pipeline totals match the deals',
  (select sum(value_inr) from public.dash_pipeline_by_stage)
    = (select coalesce(sum(amount_inr), 0) from public.engagement_list where deleted_at is null));
select pg_temp.check('management: every widget view can be read',
  pg_temp.rows_of('select * from public.dash_ei_plan') >= 12
  and pg_temp.rows_of('select * from public.dash_revenue_budget') >= 0);
select pg_temp.check('management: the sample deal is put back',
  pg_temp.affected($q$update public.engagements set amount = null, currency = null
    where id = '00000000-0000-0000-0000-0000000e0001'$q$) = 1);
reset role;

create function pg_temp.dashboard_hidden(who text) returns void language plpgsql as $$
declare v text;
begin
  for v in select name from dash_views loop
    perform pg_temp.check(format('%s: reads nothing from %s', who, v), pg_temp.rows_of(format('select * from public.%I', v)) = 0);
  end loop;
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.dashboard_hidden('team');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.dashboard_hidden('second team member');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.dashboard_hidden('archived user');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.dashboard_hidden('someone not on the list');
reset role;
select pg_temp.act_as_anon();
select pg_temp.check('anonymous: cannot read any dashboard view',
  (select bool_and(pg_temp.refused(format('select * from public.%I', name))) from dash_views));
reset role;


-- ================= 016 Search, saved views and export =================

-- Records only management may see, all with the same unusual word, plus one
-- trail entry the team may see.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.investor_conversations (name, type, notes) values ('Searchleak Investor Sample', 'Strategic', 'Sample: searchleak term sheet');
insert into public.candidates (name, role, notes) values ('Searchleak Candidate Sample', 'Analyst', null);
insert into public.compliance_items (title, authority, notes) values ('Searchleak Filing Sample', 'Sample authority', null);
insert into public.activities (engagement_id, type, date, title, note) values
  (null, 'meeting', public.today_ist() - 1, 'Searchleak board call', 'Sample: unlinked, management only'),
  ('00000000-0000-0000-0000-0000000e0001', 'investor', public.today_ist() - 1, 'Sample pitch', 'Sample: searchleak pitch notes'),
  ('00000000-0000-0000-0000-0000000e0001', 'call', public.today_ist() - 1, 'Sample visible call', 'Sample: searchleak mentioned on a call');
select pg_temp.check('management: search finds every kind it may see',
  (select array_agg(kind || ':' || title order by kind, title) from public.search_all('searchleak'))
  = array['activity:Sample pitch', 'activity:Sample visible call', 'activity:Searchleak board call',
          'candidate:Searchleak Candidate Sample', 'compliance:Searchleak Filing Sample', 'investor:Searchleak Investor Sample']);
select pg_temp.check('management: a near miss still finds the investor (word similarity)',
  exists (select 1 from public.search_all('Serchleak Investor') where kind = 'investor'));
select pg_temp.check('management: names rank above notes, and notes come with a snippet',
  (select title from public.search_all('searchleak') where kind = 'activity' order by rank desc, title limit 1) = 'Searchleak board call'
  and (select snippet from public.search_all('searchleak') where kind = 'activity' and title = 'Sample pitch') like '%searchleak pitch notes%');
select pg_temp.check('search: fewer than 2 characters, or wildcards on their own, find nothing',
  pg_temp.rows_of($q$select * from public.search_all('s')$q$) = 0
  and pg_temp.rows_of($q$select * from public.search_all('%%')$q$) = 0
  and pg_temp.rows_of($q$select * from public.search_all('__')$q$) = 0
  and pg_temp.rows_of($q$select * from public.search_all(null)$q$) = 0
  and pg_temp.rows_of($q$select * from public.search_all(repeat('x', 101))$q$) = 0);
select pg_temp.check('search: archived records are left out',
  pg_temp.affected($q$update public.candidates set deleted_at = now() where name = 'Searchleak Candidate Sample'$q$) = 1);
select pg_temp.check('search: the archived candidate is gone',
  not exists (select 1 from public.search_all('searchleak') where kind = 'candidate'));
select pg_temp.check('search: companies, contacts and engagements are found by name',
  exists (select 1 from public.search_all('sample solar') where kind = 'company')
  and exists (select 1 from public.search_all('sample solar') where kind = 'engagement' and track is not null and link_id is not null));
reset role;

create function pg_temp.search_hides(who text) returns void language plpgsql as $$
declare w text;
begin
  perform pg_temp.check(who || ': searching the investor, candidate and filing words finds only the trail entry they may see',
    (select coalesce(array_agg(kind || ':' || title), '{}') from public.search_all('searchleak'))
      = array['activity:Sample visible call']);
  foreach w in array array['Searchleak Investor', 'Investor Sample', 'Strategic', 'term sheet', 'Candidate Sample', 'Analyst',
                           'Filing Sample', 'Sample authority', 'board call', 'pitch', 'Serchleak Investr'] loop
    perform pg_temp.check(format('%s: "%s" finds no management record', who, w),
      not exists (select 1 from public.search_all(w) where kind in ('investor', 'candidate', 'compliance')
                    or (kind = 'activity' and title in ('Searchleak board call', 'Sample pitch'))));
  end loop;
  perform pg_temp.check(who || ': still finds companies and engagements',
    exists (select 1 from public.search_all('sample solar') where kind = 'company'));
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.search_hides('team');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000c');
select pg_temp.search_hides('second team member');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: search finds nothing at all',
  pg_temp.rows_of($q$select * from public.search_all('sample')$q$) = 0);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.check('someone not on the list: search finds nothing at all',
  pg_temp.rows_of($q$select * from public.search_all('sample')$q$) = 0);
reset role;
select pg_temp.act_as_anon();
select pg_temp.check('anonymous: cannot search',
  pg_temp.refused($q$select * from public.search_all('sample')$q$));
reset role;
select pg_temp.check('search runs with the reader''s own access, never with more',
  not exists (select 1 from pg_proc where pronamespace = 'public'::regnamespace
              and proname in ('search_all', 'export_rows', 'search_snippet', 'search_escape') and prosecdef));

-- Saved views: private to each person.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: saves a view',
  pg_temp.affected($q$insert into public.saved_views (page, name, query) values ('/cb', 'My stale deals', 'freshness=stale&view=list')$q$) = 1);
select pg_temp.check('management: the same name twice on one page is refused, any case',
  pg_temp.fails($q$insert into public.saved_views (page, name, query) values ('/cb', ' my STALE deals ', 'x=1')$q$));
select pg_temp.check('management: a bad page, empty name or a query starting with ? is refused',
  pg_temp.fails($q$insert into public.saved_views (page, name) values ('https://x', 'x')$q$)
  and pg_temp.fails($q$insert into public.saved_views (page, name) values ('/cb', '  ')$q$)
  and pg_temp.fails($q$insert into public.saved_views (page, name, query) values ('/cb', 'q', '?a=1')$q$));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: saves a view with the same name as someone else''s',
  pg_temp.affected($q$insert into public.saved_views (page, name, query) values ('/cb', 'My stale deals', 'owner=me')$q$) = 1);
select pg_temp.check('team: sees only their own saved views',
  pg_temp.rows_of('select * from public.saved_views') = 1
  and (select query from public.saved_views) = 'owner=me');
select pg_temp.check('team: cannot save a view for someone else, or change or archive theirs',
  pg_temp.refused($q$insert into public.saved_views (user_id, page, name) values ('00000000-0000-0000-0000-00000000000a', '/cb', 'Planted')$q$)
  and pg_temp.affected($q$update public.saved_views set name = 'Taken' where user_id <> auth.uid()$q$) = 0);
select pg_temp.check('team: archives their own view',
  pg_temp.affected($q$update public.saved_views set deleted_at = now() where name = 'My stale deals'$q$) = 1);
reset role;
select pg_temp.check('saved views: management''s view is untouched',
  (select count(*) from public.saved_views where user_id = '00000000-0000-0000-0000-00000000000a' and name = 'My stale deals' and deleted_at is null) = 1);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: no saved views, cannot save one',
  pg_temp.rows_of('select * from public.saved_views') = 0
  and pg_temp.refused($q$insert into public.saved_views (page, name) values ('/cb', 'Leaver view')$q$));
reset role;

-- Export: management only, enforced by the database, and recorded.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: export is refused as not permitted, for every list',
  (select bool_and(pg_temp.sqlstate_of(format($q$select public.export_rows(%L, array['00000000-0000-0000-0000-0000000c0001']::uuid[], 'csv')$q$, l)) = '42501')
   from unnest(array['companies', 'cb', 'sem', 'tasks', 'activities', 'investors', 'candidates', 'compliance', 'ei', 'nonsense']) l)
  and pg_temp.sqlstate_of($q$select public.log_export('companies', 'csv', 5, '')$q$) = '42501');
select pg_temp.check('team: reads no export records',
  pg_temp.rows_of($q$select * from public.audit_list where action = 'export'$q$) = 0);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: export is refused',
  pg_temp.sqlstate_of($q$select public.export_rows('companies', array['00000000-0000-0000-0000-0000000c0001']::uuid[], 'csv')$q$) = '42501');
reset role;
select pg_temp.act_as_anon();
select pg_temp.check('anonymous: export is refused',
  pg_temp.refused($q$select public.export_rows('companies', array['00000000-0000-0000-0000-0000000c0001']::uuid[], 'csv')$q$));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: exports the rows asked for, in that order',
  (select jsonb_array_length(public.export_rows('investors',
     array(select id from public.investor_conversations where name like 'Searchleak%'), 'xlsx', 'q=searchleak'))) = 1
  and (select (public.export_rows('cb', array['00000000-0000-0000-0000-0000000e0002', '00000000-0000-0000-0000-0000000e0001']::uuid[], 'csv')) -> 0 ->> 'id')
      = '00000000-0000-0000-0000-0000000e0002');
select pg_temp.check('management: a CB export never includes a SEM row',
  jsonb_array_length(public.export_rows('cb', array['00000000-0000-0000-0000-0000000e0003']::uuid[], 'csv')) = 0);
select pg_temp.check('management: each export is in the history with list, format and row count',
  (select count(*) from public.audit_list where action = 'export' and changed_by = '00000000-0000-0000-0000-00000000000a') = 3
  and exists (select 1 from public.audit_list where action = 'export' and new_values ->> 'list' = 'investors'
              and new_values ->> 'format' = 'xlsx' and (new_values ->> 'rows')::int = 1 and new_values ->> 'filters' = 'q=searchleak'));
select pg_temp.check('management: an unknown list or format, or too many rows, is refused',
  pg_temp.fails($q$select public.export_rows('profiles', '{}'::uuid[], 'csv')$q$)
  and pg_temp.fails($q$select public.export_rows('companies', '{}'::uuid[], 'pdf')$q$)
  and pg_temp.fails($q$select public.export_rows('companies', array(select gen_random_uuid() from generate_series(1, 20001)), 'csv')$q$));
reset role;


-- ================= 017 Export all =================

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('team: export all is refused as not permitted (table list and rows)',
  pg_temp.sqlstate_of($q$select * from public.backup_tables()$q$) = '42501'
  and pg_temp.sqlstate_of($q$select public.backup_rows('companies', 0, 10)$q$) = '42501'
  and pg_temp.sqlstate_of($q$select public.backup_rows('saved_views', 0, 10)$q$) = '42501');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: export all is refused',
  pg_temp.sqlstate_of($q$select * from public.backup_tables()$q$) = '42501'
  and pg_temp.sqlstate_of($q$select public.backup_rows('companies', 0, 10)$q$) = '42501');
reset role;
select pg_temp.act_as_anon();
select pg_temp.check('anonymous: export all is refused',
  pg_temp.refused($q$select * from public.backup_tables()$q$)
  and pg_temp.refused($q$select public.backup_rows('companies', 0, 10)$q$));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
create temp table backup_seen as select * from public.backup_tables();
reset role;
select pg_temp.check('management: export all gives each table''s columns in table order',
  (select columns from backup_seen where table_name = 'saved_views')
  = (select array_agg(column_name::text order by ordinal_position) from information_schema.columns where table_schema = 'public' and table_name = 'saved_views'));
select pg_temp.check('management: export all lists every table with its true row count',
  (select count(*) from backup_seen) = (select count(*) from pg_class where relnamespace = 'public'::regnamespace and relkind = 'r')
  and not exists (
    select 1 from backup_seen b
    where b.row_count <> (select (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from public.%I', b.table_name), false, true, '')))[1]::text::bigint)));
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('management: export all includes other people''s saved views and archived rows',
  (select jsonb_array_length(public.backup_rows('saved_views', 0, 1000))) = (select row_count from backup_seen where table_name = 'saved_views')
  and exists (select 1 from jsonb_array_elements(public.backup_rows('saved_views', 0, 1000)) e where e ->> 'user_id' = '00000000-0000-0000-0000-00000000000b')
  and exists (select 1 from jsonb_array_elements(public.backup_rows('saved_views', 0, 1000)) e where e ->> 'deleted_at' is not null));
select pg_temp.check('management: pages of a table join up with no row missed or repeated',
  (select count(distinct e ->> 'id') from (
     select jsonb_array_elements(public.backup_rows('audit_log', 0, 7)) e
     union all select jsonb_array_elements(public.backup_rows('audit_log', 7, 7))
     union all select jsonb_array_elements(public.backup_rows('audit_log', 14, 1000))) x)
  = (select row_count from backup_seen where table_name = 'audit_log')
  and (select row_count from backup_seen where table_name = 'audit_log') > 14);
select pg_temp.check('management: an unknown table, a view or a bad page is refused',
  pg_temp.fails($q$select public.backup_rows('nonsense', 0, 10)$q$)
  and pg_temp.fails($q$select public.backup_rows('engagement_list', 0, 10)$q$)
  and pg_temp.fails($q$select public.backup_rows('pg_authid', 0, 10)$q$)
  and pg_temp.fails($q$select public.backup_rows('companies; drop table x', 0, 10)$q$)
  and pg_temp.fails($q$select public.backup_rows('companies', -1, 10)$q$)
  and pg_temp.fails($q$select public.backup_rows('companies', 0, 1001)$q$));
reset role;
select pg_temp.check('export all only reads: both functions are marked stable',
  (select bool_and(provolatile = 's') from pg_proc where pronamespace = 'public'::regnamespace and proname in ('backup_tables', 'backup_rows'))
  and (select count(*) from pg_proc where pronamespace = 'public'::regnamespace and proname in ('backup_tables', 'backup_rows')) = 2);

-- ================= 018 Health check, module visits, monthly check =================

select pg_temp.act_as_anon();
select pg_temp.check('anonymous: the health check answers true and nothing else',
  (select public.health_check()) = true);
select pg_temp.check('anonymous: cannot note a visit, read visits or the monthly check',
  pg_temp.refused($q$select public.note_visit('cb')$q$)
  and pg_temp.refused($q$select * from public.module_visits$q$)
  and pg_temp.refused($q$select * from public.usage_weekly$q$)
  and pg_temp.refused($q$select public.monthly_check()$q$));
reset role;
select pg_temp.check('health check: no special rights, and it reads no table',
  not (select prosecdef from pg_proc where oid = 'public.health_check()'::regprocedure)
  and (select prosrc from pg_proc where oid = 'public.health_check()'::regprocedure) ~ '^\s*select true\s*$');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select public.note_visit('cb');
select public.note_visit('cb');
select public.note_visit('tasks');
select pg_temp.check('team: cannot read any visits, even their own, or the weekly usage',
  pg_temp.rows_of('select * from public.module_visits') = 0
  and pg_temp.rows_of('select * from public.usage_weekly') = 0);
select pg_temp.check('team: the monthly check is refused as not permitted',
  pg_temp.sqlstate_of($q$select public.monthly_check()$q$) = '42501');
select pg_temp.check('team: cannot add a visit for someone else, for another day, or an unknown module',
  pg_temp.refused($q$insert into public.module_visits (user_id, module) values ('00000000-0000-0000-0000-00000000000a', 'cb')$q$)
  and pg_temp.refused($q$insert into public.module_visits (module, day) values ('sem', public.today_ist() - 3)$q$)
  and pg_temp.fails($q$select public.note_visit('nonsense')$q$));
select pg_temp.check('team: cannot change or remove visits',
  pg_temp.refused($q$update public.module_visits set module = 'sem'$q$)
  and pg_temp.refused($q$delete from public.module_visits$q$));
reset role;
select pg_temp.check('visits: team''s three calls left two rows (cb once, tasks once), for today',
  (select count(*) from public.module_visits where user_id = '00000000-0000-0000-0000-00000000000b') = 2
  and (select bool_and(day = public.today_ist()) from public.module_visits where user_id = '00000000-0000-0000-0000-00000000000b'));
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('archived user: noting a visit is refused as not permitted',
  pg_temp.sqlstate_of($q$select public.note_visit('cb')$q$) = '42501');
reset role;
select pg_temp.check('archived user: no visit was stored',
  not exists (select 1 from public.module_visits where user_id = '00000000-0000-0000-0000-00000000000d'));

-- Earlier weeks, written directly as the database owner (the app can only write today).
insert into public.module_visits (user_id, module, day) values
  ('00000000-0000-0000-0000-00000000000a', 'cb', public.today_ist() - 7),
  ('00000000-0000-0000-0000-00000000000b', 'cb', public.today_ist() - 7),
  ('00000000-0000-0000-0000-00000000000b', 'cb', public.today_ist() - 8);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select public.note_visit('admin');
select pg_temp.check('management: reads every visit',
  pg_temp.rows_of('select * from public.module_visits') = 6);
select pg_temp.check('management: weekly usage counts people and visits per module, weeks starting Monday',
  (select bool_and(extract(isodow from week_start) = 1) from public.usage_weekly)
  and (select people from public.usage_weekly where module = 'cb' and week_start = public.today_ist() - (extract(isodow from public.today_ist())::int - 1)) = 1
  and (select sum(visits) from public.usage_weekly where module = 'cb') = 4);
select pg_temp.check('management: the monthly check gives database size, the 500 MB limit, the largest tables and each person',
  (select (public.monthly_check() ->> 'database_bytes')::bigint) > 0
  and (select (public.monthly_check() ->> 'limit_bytes')::bigint) = 524288000
  and (select jsonb_array_length(public.monthly_check() -> 'largest_tables')) = 5
  and (select jsonb_array_length(public.monthly_check() -> 'people')) = (select count(*) from public.allowed_users)
  and exists (select 1 from jsonb_array_elements(public.monthly_check() -> 'people') e
              where e ->> 'name' = (select name from public.allowed_users where email = 'team.sample@gmail.com' and deleted_at is null)
                and (e ->> 'last_visit')::date = public.today_ist()));
select pg_temp.check('management: cannot change or remove visits either',
  pg_temp.refused($q$update public.module_visits set module = 'sem'$q$)
  and pg_temp.refused($q$delete from public.module_visits$q$));
reset role;

-- ================= 019 signed-out access =================
-- Signed-out visitors hold no grant but the health check, now and for
-- anything made later. Signed-in people keep theirs.

select pg_temp.check('019: signed out holds no grant on any table or view',
  not exists (select 1 from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm')
    and (has_table_privilege('anon', c.oid, 'select') or has_table_privilege('anon', c.oid, 'insert')
      or has_table_privilege('anon', c.oid, 'update') or has_table_privilege('anon', c.oid, 'delete'))));
select pg_temp.check('019: signed out may run only the health check',
  (select array_agg(p.proname::text) from pg_proc p where p.pronamespace = 'public'::regnamespace
     and has_function_privilege('anon', p.oid, 'execute')) = array['health_check']);
create table public.zz_made_later (id int);
create function public.zz_made_later_fn() returns int language sql as 'select 1';
select pg_temp.check('019: a table made later is closed to signed-out visitors',
  not has_table_privilege('anon', 'public.zz_made_later', 'select'));
select pg_temp.check('019: a function made later is closed to signed-out visitors',
  not has_function_privilege('anon', 'public.zz_made_later_fn()', 'execute'));
select pg_temp.check('019: a function made later is open to signed-in people (it checks its own rules)',
  has_function_privilege('authenticated', 'public.zz_made_later_fn()', 'execute'));
drop function public.zz_made_later_fn();
drop table public.zz_made_later;

-- ================= 020 AI foundation =================
-- AI is off until management turns it on. ai_start() refuses when it is off,
-- for people not on the list, and past either daily limit. Usage rows are
-- written only through ai_start() and ai_finish(). Proposals: own or
-- management; content fixed; reviewed once; the same one cannot be stored twice.

create function pg_temp.message_of(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'ok';
exception when others then
  return sqlerrm;
end $$;

select pg_temp.check('020: AI starts switched off, on Cloudflare with the Gemma model and limits of 30 and 300',
  (select value from public.settings where key = 'ai_enabled') = 'false'::jsonb
  and (select value #>> '{}' from public.settings where key = 'ai_provider') = 'cloudflare'
  and (select value #>> '{}' from public.settings where key = 'ai_model') = '@cf/google/gemma-4-26b-a4b-it'
  and (select value from public.settings where key = 'ai_daily_limit_per_user') = '30'::jsonb
  and (select value from public.settings where key = 'ai_daily_limit_total') = '300'::jsonb);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('020 team: AI off gives a clear Off answer and records nothing',
  pg_temp.message_of($q$select public.ai_start('test')$q$) = 'ECUBE_AI_OFF'
  and pg_temp.rows_of('select * from public.ai_usage') = 0);
select pg_temp.check('020 team: cannot turn AI on',
  (pg_temp.refused($q$update public.settings set value = 'true' where key = 'ai_enabled'$q$) or true)
  and (select value from public.settings where key = 'ai_enabled') = 'false'::jsonb);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('020 management: settings refuse an unknown provider, an odd model name, a zero limit and a non-web address',
  pg_temp.refused($q$update public.settings set value = '"openai"' where key = 'ai_provider'$q$)
  and pg_temp.refused($q$update public.settings set value = '"gemma 4"' where key = 'ai_model'$q$)
  and pg_temp.refused($q$update public.settings set value = '0' where key = 'ai_daily_limit_per_user'$q$)
  and pg_temp.refused($q$update public.settings set value = '10001' where key = 'ai_daily_limit_total'$q$)
  and pg_temp.refused($q$update public.settings set value = '"ftp://box:11434"' where key = 'ai_ollama_url'$q$)
  and pg_temp.refused($q$update public.settings set value = '"yes"' where key = 'ai_enabled'$q$));
select pg_temp.check('020 management: turns AI on and sets small limits for the test',
  pg_temp.affected($q$update public.settings set value = 'true' where key = 'ai_enabled'$q$) = 1
  and pg_temp.affected($q$update public.settings set value = '2' where key = 'ai_daily_limit_per_user'$q$) = 1
  and pg_temp.affected($q$update public.settings set value = '3' where key = 'ai_daily_limit_total'$q$) = 1);
reset role;

-- A call from yesterday (UTC) does not count against today.
insert into public.ai_usage (user_id, feature, model, started_at, outcome)
values ('00000000-0000-0000-0000-00000000000b', 'test', 'fake', public.ai_day_start() - interval '1 minute', 'ok');

create temp table ai_ids (who text, id uuid, info jsonb);
grant all on ai_ids to public;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
insert into ai_ids select 'team1', (x ->> 'id')::uuid, x from public.ai_start('test') x;
insert into ai_ids select 'team2', (x ->> 'id')::uuid, x from public.ai_start('test') x;
select pg_temp.check('020 team: a start returns the provider and model from settings, and how many calls are left',
  (select info ->> 'provider' from ai_ids where who = 'team1') = 'cloudflare'
  and (select info ->> 'model' from ai_ids where who = 'team1') = '@cf/google/gemma-4-26b-a4b-it'
  and (select (info ->> 'left_today')::int from ai_ids where who = 'team1') = 1
  and (select (info ->> 'left_today')::int from ai_ids where who = 'team2') = 0);
select pg_temp.check('020 team: the third call today is refused (own limit 2; yesterday''s call not counted)',
  pg_temp.message_of($q$select public.ai_start('test')$q$) = 'ECUBE_AI_LIMIT_USER');
select pg_temp.check('020 team: a badly named feature is refused',
  pg_temp.message_of($q$select public.ai_start('Bad Name')$q$) = 'ECUBE_AI_FEATURE');
select pg_temp.check('020 team: cannot add, change or remove usage rows directly',
  pg_temp.refused($q$insert into public.ai_usage (user_id, feature, model) values (auth.uid(), 'test', 'fake')$q$)
  and pg_temp.refused($q$update public.ai_usage set outcome = 'ok'$q$)
  and pg_temp.refused($q$delete from public.ai_usage$q$));
select pg_temp.check('020 team: finishes their own call',
  pg_temp.message_of(format($q$select public.ai_finish(%L, 1234, 'ok', 2)$q$, (select id from ai_ids where who = 'team1'))) = 'ok');
select pg_temp.check('020 team: the call shows its outcome, time and attempts',
  (select outcome = 'ok' and duration_ms = 1234 and attempts = 2 from public.ai_usage where id = (select id from ai_ids where who = 'team1')));
select pg_temp.check('020 team: a call is finished only once, and only with a real outcome',
  pg_temp.message_of(format($q$select public.ai_finish(%L, 1, 'ok', 1)$q$, (select id from ai_ids where who = 'team1'))) = 'ECUBE_AI_USAGE_NOT_FOUND'
  and pg_temp.message_of(format($q$select public.ai_finish(%L, 1, 'started', 1)$q$, (select id from ai_ids where who = 'team2'))) = 'ECUBE_AI_OUTCOME');
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into ai_ids select 'mgmt1', (x ->> 'id')::uuid, x from public.ai_start('test') x;
select pg_temp.check('020 management: the fourth call today is refused for everyone (total limit 3)',
  pg_temp.message_of($q$select public.ai_start('test')$q$) = 'ECUBE_AI_LIMIT_TOTAL');
select pg_temp.check('020 management: cannot finish someone else''s call',
  pg_temp.message_of(format($q$select public.ai_finish(%L, 1, 'failed', 1)$q$, (select id from ai_ids where who = 'team2'))) = 'ECUBE_AI_USAGE_NOT_FOUND');
select pg_temp.check('020 management: reads every call (4)', pg_temp.rows_of('select * from public.ai_usage') = 4);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('020 team: reads only their own calls (3), and no text is stored',
  pg_temp.rows_of('select * from public.ai_usage') = 3
  and not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'ai_usage'
                  and column_name in ('input', 'output', 'text', 'prompt', 'reply')));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('020 left the company: cannot start a call', pg_temp.refused($q$select public.ai_start('test')$q$));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.check('020 outsider: cannot start a call', pg_temp.refused($q$select public.ai_start('test')$q$));
reset role;

-- Proposals
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('020 team: adds a pending proposal',
  pg_temp.affected($q$insert into public.ai_proposals (type, target_record, payload, source_text, source_hash, model)
    values ('engagement_update', '00000000-0000-0000-0000-0000000e0001', '{"next_action": "Call back"}', 'Sample note', repeat('b', 64), 'fake')$q$) = 1);
select pg_temp.check('020 team: the same proposal cannot be stored twice',
  pg_temp.sqlstate_of($q$insert into public.ai_proposals (type, target_record, payload, source_text, source_hash, model)
    values ('engagement_update', '00000000-0000-0000-0000-0000000e0001', '{"next_action": "Other"}', 'Sample note', repeat('b', 64), 'fake')$q$) = '23505');
select pg_temp.check('020 team: cannot add a proposal that is already accepted',
  pg_temp.refused($q$insert into public.ai_proposals (type, payload, source_text, source_hash, model, status)
    values ('engagement_update', '{}', 'Sample', repeat('c', 64), 'fake', 'accepted')$q$));
select pg_temp.check('020 team: a proposal put in someone else''s name is saved as their own',
  pg_temp.affected($q$insert into public.ai_proposals (type, payload, source_text, source_hash, model, created_by)
    values ('contact_update', '{}', 'Sample', repeat('d', 64), 'fake', '00000000-0000-0000-0000-00000000000a')$q$) = 1);
select pg_temp.check('020 team: ... and it shows as theirs',
  (select created_by = auth.uid() from public.ai_proposals where type = 'contact_update'));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('020 management: adds its own proposal and reads all three',
  pg_temp.affected($q$insert into public.ai_proposals (type, payload, source_text, source_hash, model)
    values ('company_update', '{"sector": "Energy"}', 'Sample management note', repeat('e', 64), 'fake')$q$) = 1);
select pg_temp.check('020 management: reads every proposal', pg_temp.rows_of('select * from public.ai_proposals') = 3);
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('020 team: sees only their own two proposals',
  pg_temp.rows_of('select * from public.ai_proposals') = 2
  and pg_temp.affected($q$update public.ai_proposals set status = 'rejected' where type = 'company_update'$q$) = 0);
select pg_temp.check('020 team: the content of a proposal never changes',
  pg_temp.refused($q$update public.ai_proposals set payload = '{"next_action": "Changed"}' where type = 'engagement_update'$q$));
select pg_temp.check('020 team: accepts their proposal',
  pg_temp.affected($q$update public.ai_proposals set status = 'accepted' where type = 'engagement_update'$q$) = 1);
select pg_temp.check('020 team: accepting records who and when',
  (select reviewed_by = auth.uid() and reviewed_at is not null from public.ai_proposals where type = 'engagement_update'));
select pg_temp.check('020 team: a reviewed proposal cannot be reviewed again, or removed',
  pg_temp.refused($q$update public.ai_proposals set status = 'rejected' where type = 'engagement_update'$q$)
  and pg_temp.refused($q$delete from public.ai_proposals$q$));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('020 left the company: reads and adds no proposal',
  pg_temp.rows_of('select * from public.ai_proposals') = 0
  and pg_temp.refused($q$insert into public.ai_proposals (type, payload, source_text, source_hash, model) values ('x', '{}', 'Sample', repeat('f', 64), 'fake')$q$));
reset role;

-- ================= 021 paste to update =================
-- Proposals of type paste_update hold groups; each is applied or rejected
-- once, with the person's own rights, through ai_apply_group / ai_reject_group.
create temp table p21 (name text, id uuid);
grant select, insert on p21 to public;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
insert into public.ai_proposals (type, payload, source_text, source_hash, model) values
  ('paste_update', '{"groups": {"activity": {}, "next_action": {}, "stage_change": {}, "contact_1": {}, "contact_2": {}}}',
   'Sample pasted note one', repeat('1', 64), 'fake'),
  ('paste_update', '{"groups": {"activity": {}, "next_action": {}}}', 'Sample pasted note two', repeat('2', 64), 'fake'),
  ('paste_update', '{"groups": {}}', 'Sample pasted note with nothing in it', repeat('3', 64), 'fake');
insert into p21 select 'team1', id from public.ai_proposals where source_hash = repeat('1', 64);
insert into p21 select 'team2', id from public.ai_proposals where source_hash = repeat('2', 64);
insert into p21 select 'team3', id from public.ai_proposals where source_hash = repeat('3', 64);

select pg_temp.check('021 team: a new proposal cannot arrive with decisions',
  pg_temp.message_of($q$insert into public.ai_proposals (type, payload, source_text, source_hash, model, decisions)
    values ('paste_update', '{"groups": {"activity": {}}}', 'Sample', repeat('4', 64), 'fake', '{"activity": {"outcome": "accepted"}}')$q$) = 'ECUBE_AI_PROPOSAL_NEW');
select pg_temp.check('021 team: accepts the log entry on their own deal',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'activity',
    '{"type": "call", "date": "2026-12-14", "title": "Sample call from a pasted note", "note": "Asked for the deck", "people": ["Sample Person"]}',
    false, '00000000-0000-0000-0000-0000000e0001', '00000000-0000-0000-0000-0000000c0001')$q$, (select id from p21 where name = 'team1'))) = 'ok');
select pg_temp.check('021 team: the entry is saved once, on the deal, tagged with its track',
  (select count(*) = 1 and bool_and(engagement_id = '00000000-0000-0000-0000-0000000e0001' and module_tag = 'cb'
     and date = '2026-12-14' and people = array['Sample Person'])
   from public.activities where title = 'Sample call from a pasted note'));
select pg_temp.check('021 team: a second Accept of the same group (double click) is refused and saves nothing',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'activity',
    '{"type": "call", "date": "2026-12-14", "title": "Sample call from a pasted note"}',
    false, '00000000-0000-0000-0000-0000000e0001')$q$, (select id from p21 where name = 'team1'))) = 'ECUBE_AI_GROUP_DONE'
  and (select count(*) from public.activities where title = 'Sample call from a pasted note') = 1);
select pg_temp.check('021 team: the decision records who and what was saved; the proposal stays open',
  (select status = 'pending' and decisions -> 'activity' ->> 'outcome' = 'accepted'
     and (decisions -> 'activity' ->> 'by')::uuid = auth.uid()
     and (decisions -> 'activity' ->> 'record')::uuid = (select id from public.activities where title = 'Sample call from a pasted note')
   from public.ai_proposals where id = (select id from p21 where name = 'team1')));
select pg_temp.check('021 team: decisions cannot be written directly',
  pg_temp.message_of(format($q$update public.ai_proposals set decisions = decisions || '{"next_action": {"outcome": "accepted"}}' where id = %L$q$,
    (select id from p21 where name = 'team1'))) = 'ECUBE_AI_PROPOSAL_FIXED');
select pg_temp.check('021 team: cannot change someone else''s deal through a proposal',
  pg_temp.refused(format($q$select public.ai_apply_group(%L, 'next_action', '{"text": "Sample takeover", "date": "2026-12-20"}',
    false, '00000000-0000-0000-0000-0000000e0002')$q$, (select id from p21 where name = 'team1')))
  and (select not decisions ? 'next_action' from public.ai_proposals where id = (select id from p21 where name = 'team1')));
select pg_temp.check('021 team: a deal that belongs to another company is refused',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'next_action', '{"text": "Sample", "date": "2026-12-20"}',
    false, '00000000-0000-0000-0000-0000000e0001', '00000000-0000-0000-0000-0000000c0002')$q$, (select id from p21 where name = 'team1'))) = 'ECUBE_AI_WRONG_DEAL');
select pg_temp.check('021 team: a next action needs a deal',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'next_action', '{"text": "Sample", "date": "2026-12-20"}')$q$,
    (select id from p21 where name = 'team1'))) = 'ECUBE_AI_DEAL_NEEDED');
select pg_temp.check('021 team: accepts the next action',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'next_action', '{"text": "Send the revised sample proposal", "date": "2026-12-22"}',
    true, '00000000-0000-0000-0000-0000000e0001')$q$, (select id from p21 where name = 'team1'))) = 'ok');
select pg_temp.check('021 team: ... the deal shows it, and the decision says edited',
  (select next_action = 'Send the revised sample proposal' and next_action_date = '2026-12-22'
   from public.engagements where id = '00000000-0000-0000-0000-0000000e0001')
  and (select decisions -> 'next_action' ->> 'outcome' = 'edited' from public.ai_proposals where id = (select id from p21 where name = 'team1')));
select pg_temp.check('021 team: accepts the stage change, with a reason',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'stage_change', jsonb_build_object('stage_id',
    (select id from stage_ids where track = 'cb' and name = 'Proposal'), 'reason', 'Sample reason'),
    false, '00000000-0000-0000-0000-0000000e0001')$q$, (select id from p21 where name = 'team1'))) = 'ok');
select pg_temp.check('021 team: ... the deal moved stage',
  (select stage_id = (select id from stage_ids where track = 'cb' and name = 'Proposal')
   from public.engagements where id = '00000000-0000-0000-0000-0000000e0001'));
select pg_temp.check('021 team: a contact needs a company',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'contact_1', '{"name": "Sample Contact"}')$q$,
    (select id from p21 where name = 'team1'))) = 'ECUBE_AI_COMPANY_NEEDED');
select pg_temp.check('021 team: adds a new contact to their own company',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'contact_1',
    '{"name": "Sample Pasted Contact", "role": "CFO", "email": "Sample.Contact@Example.com", "phone": ""}',
    false, null, '00000000-0000-0000-0000-0000000c0001')$q$, (select id from p21 where name = 'team1'))) = 'ok');
select pg_temp.check('021 team: ... saved with the email in small letters and no blank phone',
  (select email = 'sample.contact@example.com' and phone is null from public.contacts where name = 'Sample Pasted Contact'));
select pg_temp.check('021 team: an unknown group is refused',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'delete_everything', '{}')$q$,
    (select id from p21 where name = 'team1'))) = 'ECUBE_AI_GROUP');
select pg_temp.check('021 team: rejects the last group',
  pg_temp.message_of(format($q$select public.ai_reject_group(%L, 'contact_2')$q$, (select id from p21 where name = 'team1'))) = 'ok');
select pg_temp.check('021 team: ... closed as edited, with who and when',
  (select status = 'edited' and reviewed_by = auth.uid() and reviewed_at is not null
         and decisions -> 'contact_2' ->> 'outcome' = 'rejected'
       from public.ai_proposals where id = (select id from p21 where name = 'team1')));
select pg_temp.check('021 team: nothing more can be done to a closed proposal',
  pg_temp.message_of(format($q$select public.ai_reject_group(%L)$q$, (select id from p21 where name = 'team1'))) = 'ECUBE_AI_GROUP_DONE');
select pg_temp.check('021 team: cannot save an investor entry through a proposal',
  pg_temp.refused(format($q$select public.ai_apply_group(%L, 'activity', '{"type": "investor", "date": "2026-12-14", "title": "Sample investor note"}')$q$,
    (select id from p21 where name = 'team2')))
  and (select decisions = '{}' from public.ai_proposals where id = (select id from p21 where name = 'team2')));
select pg_temp.check('021 team: a log entry other than investor needs a deal',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'activity', '{"type": "call", "date": "2026-12-14", "title": "Sample"}')$q$,
    (select id from p21 where name = 'team2'))) = 'ECUBE_AI_DEAL_NEEDED');
select pg_temp.check('021 team: Reject all closes every group as rejected',
  pg_temp.message_of(format($q$select public.ai_reject_group(%L)$q$, (select id from p21 where name = 'team2'))) = 'ok');
select pg_temp.check('021 team: ... every group of it is marked rejected',
  (select status = 'rejected' and decisions ? 'activity' and decisions ? 'next_action'
       from public.ai_proposals where id = (select id from p21 where name = 'team2')));
select pg_temp.check('021 team: a proposal with nothing in it can be closed',
  pg_temp.message_of(format($q$select public.ai_reject_group(%L)$q$, (select id from p21 where name = 'team3'))) = 'ok');
select pg_temp.check('021 team: ... and it shows as rejected',
  (select status = 'rejected' from public.ai_proposals where id = (select id from p21 where name = 'team3')));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
insert into public.ai_proposals (type, payload, source_text, source_hash, model) values
  ('paste_update', '{"groups": {"activity": {}, "contact_1": {}}}', 'Sample management note', repeat('5', 64), 'fake');
insert into p21 select 'mgmt1', id from public.ai_proposals where source_hash = repeat('5', 64);
select pg_temp.check('021 management: saves an investor entry with no deal',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'activity', '{"type": "investor", "date": "2026-12-14", "title": "Sample investor call from a note"}')$q$,
    (select id from p21 where name = 'mgmt1'))) = 'ok');
select pg_temp.check('021 management: ... with no deal, under Investors',
  (select engagement_id is null and module_tag = 'investors' from public.activities where title = 'Sample investor call from a note'));
select pg_temp.check('021 management: an investor entry cannot be put on a deal',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'activity', '{"type": "investor", "date": "2026-12-14", "title": "Sample"}',
    false, '00000000-0000-0000-0000-0000000e0002')$q$, (select id from p21 where name = 'mgmt1'))) = 'ECUBE_AI_GROUP_DONE');
select pg_temp.check('021 management: history shows who decided each group, without the pasted text',
  (select count(*) >= 5 and bool_and(changed_by = '00000000-0000-0000-0000-00000000000b')
   from public.audit_log where table_name = 'ai_proposals' and record_id = (select id from p21 where name = 'team1'))
  and not exists (select 1 from public.audit_log where table_name = 'ai_proposals' and new_values ? 'source_text'));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('021 team: cannot apply or reject management''s proposal',
  pg_temp.message_of(format($q$select public.ai_apply_group(%L, 'contact_1', '{"name": "Sample"}', false, null, '00000000-0000-0000-0000-0000000c0001')$q$,
    (select id from p21 where name = 'mgmt1'))) = 'ECUBE_AI_PROPOSAL_NOT_FOUND'
  and pg_temp.message_of(format($q$select public.ai_reject_group(%L)$q$, (select id from p21 where name = 'mgmt1'))) = 'ECUBE_AI_PROPOSAL_NOT_FOUND');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.check('021 outsider: cannot apply or reject',
  pg_temp.refused(format($q$select public.ai_apply_group(%L, 'contact_1', '{"name": "Sample"}', false, null, '00000000-0000-0000-0000-0000000c0001')$q$,
    (select id from p21 where name = 'mgmt1')))
  and pg_temp.refused(format($q$select public.ai_reject_group(%L)$q$, (select id from p21 where name = 'mgmt1'))));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.check('021 left the company: cannot apply or reject',
  pg_temp.refused(format($q$select public.ai_apply_group(%L, 'contact_1', '{"name": "Sample"}', false, null, '00000000-0000-0000-0000-0000000c0001')$q$,
    (select id from p21 where name = 'mgmt1')))
  and pg_temp.refused(format($q$select public.ai_reject_group(%L)$q$, (select id from p21 where name = 'mgmt1'))));
reset role;

-- Back to the shipped limits, AI left on so the access matrix can start calls.
update public.settings set value = '30' where key = 'ai_daily_limit_per_user';
update public.settings set value = '300' where key = 'ai_daily_limit_total';

-- ================= 022 daily exchange rate job =================
-- The job signs in as its own account (f): listed in agent_accounts, not in
-- allowed_users. It may add today's Frankfurter rates and a line to job_runs;
-- it reads nothing.
create function pg_temp.state_of(q text) returns text language plpgsql as $$
begin
  execute q;
  return 'ok';
exception when others then
  return sqlstate;
end $$;

insert into public.agent_accounts (email, job, note) values ('fx.job.sample@gmail.com', 'fx_rates', 'Sample job account');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-00000000000f', 'fx.job.sample@gmail.com');
insert into public.job_runs (job, ok, message, rows_added) values ('fx_rates', true, 'Sample earlier run', 2);

select pg_temp.check('022 sign-in gate: a job account gets an account but no profile; an unlisted email is still refused',
  exists (select 1 from auth.users where id = '00000000-0000-0000-0000-00000000000f')
  and not exists (select 1 from public.profiles where id = '00000000-0000-0000-0000-00000000000f')
  and pg_temp.message_of($q$insert into auth.users (id, email) values (gen_random_uuid(), 'nobody.sample@gmail.com')$q$) = 'ECUBE_EMAIL_NOT_ALLOWED');
select pg_temp.check('022 job accounts: a person''s email cannot be a job account, and email and job never change',
  pg_temp.message_of($q$insert into public.agent_accounts (email, job) values ('team.sample@gmail.com', 'fx_rates')$q$) = 'ECUBE_AGENT_IS_PERSON'
  and pg_temp.message_of($q$update public.agent_accounts set email = 'other.job.sample@gmail.com' where email = 'fx.job.sample@gmail.com'$q$) = 'ECUBE_AGENT_FIXED'
  and pg_temp.fails($q$insert into public.agent_accounts (email, job) values ('x.job.sample@gmail.com', 'watch_news')$q$));

select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select pg_temp.check('022 rate job: no role, not a member, allowed its one job only',
  public.my_role() is null and not public.is_member() and not public.is_management()
  and public.is_agent_for('fx_rates') and not public.is_agent_for('other_job'));
select pg_temp.check('022 rate job: cannot read engagements, rates, settings, job runs, job accounts or the rate in use',
  pg_temp.rows_or_refused('select * from public.engagements') = 0
  and pg_temp.rows_or_refused('select * from public.engagement_list') = 0
  and pg_temp.rows_or_refused('select * from public.fx_rates') = 0
  and pg_temp.rows_or_refused('select * from public.settings') = 0
  and pg_temp.rows_or_refused('select * from public.job_runs') = 0
  and pg_temp.rows_or_refused('select * from public.agent_accounts') = 0
  and pg_temp.rows_or_refused('select * from public.fx_current where rate is not null or latest_date is not null') = 0);
select pg_temp.check('022 rate job: reads no row of any table or view',
  not exists (
    select 1 from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm')
      and pg_temp.rows_or_refused(format('select * from public.%I', c.relname)
        || case when c.relname = 'fx_current' then ' where rate is not null' else '' end) > 0));
select pg_temp.check('022 rate job: adds today''s Frankfurter euro rate with the bank date',
  pg_temp.affected(format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date) values (%L, 'EUR', 99.12, 'Frankfurter (frankfurter.dev)', %L)$q$,
    public.today_ist(), public.today_ist() - 1)) = 1);
select pg_temp.check('022 rate job: a second rate for the same day is a duplicate (23505), which the job treats as already stored',
  pg_temp.state_of(format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date) values (%L, 'USD', 92, 'Frankfurter (frankfurter.dev)', %L)$q$,
    public.today_ist(), public.today_ist() - 1)) = '23505');
select pg_temp.check('022 rate job: refused for another date, another source, no bank date, an old bank date, another currency or an archived row',
  pg_temp.refused(format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date) values (%L, 'EUR', 99, 'Frankfurter (frankfurter.dev)', %L)$q$, public.today_ist() - 1, public.today_ist() - 2))
  and pg_temp.refused(format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date) values (%L, 'EUR', 99, 'Frankfurter (frankfurter.dev)', %L)$q$, public.today_ist() + 1, public.today_ist()))
  and pg_temp.refused(format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date) values (%L, 'USD', 99, 'Entered by hand', %L)$q$, public.today_ist() - 3, public.today_ist() - 3))
  and pg_temp.refused(format($q$insert into public.fx_rates (rate_date, base, rate, source) values (%L, 'USD', 99, 'Frankfurter (frankfurter.dev)')$q$, public.today_ist()))
  and pg_temp.refused(format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date) values (%L, 'USD', 99, 'Frankfurter (frankfurter.dev)', %L)$q$, public.today_ist(), public.today_ist() - 11))
  and pg_temp.refused(format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date) values (%L, 'GBP', 99, 'Frankfurter (frankfurter.dev)', %L)$q$, public.today_ist(), public.today_ist()))
  and pg_temp.refused(format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date, deleted_at) values (%L, 'USD', 99, 'Frankfurter (frankfurter.dev)', %L, now())$q$, public.today_ist(), public.today_ist())));
select pg_temp.check('022 rate job: cannot change or archive any rate',
  pg_temp.affected($q$update public.fx_rates set deleted_at = now()$q$) = 0
  and pg_temp.refused($q$delete from public.fx_rates$q$));
select pg_temp.check('022 rate job: adds a run line; the time and the author come from the database',
  pg_temp.affected($q$insert into public.job_runs (job, ok, message, rows_added, ran_at, created_by)
    values ('fx_rates', true, 'Sample run: 2 rates added', 2, now() - interval '3 days', '00000000-0000-0000-0000-00000000000a')$q$) = 1);
select pg_temp.check('022 rate job: cannot change or remove run lines, or log another job',
  pg_temp.refused($q$update public.job_runs set ok = false$q$)
  and pg_temp.refused($q$delete from public.job_runs$q$)
  and pg_temp.refused($q$insert into public.job_runs (job, ok, message) values ('other_job', true, 'x')$q$));
reset role;
select pg_temp.check('022 run line: stamped with the job account and the database time',
  (select created_by = '00000000-0000-0000-0000-00000000000f' and ran_at > now() - interval '1 minute'
   from public.job_runs where message = 'Sample run: 2 rates added'));

-- Once archived, the job account can do nothing.
update public.agent_accounts set deleted_at = now() where email = 'fx.job.sample@gmail.com';
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select pg_temp.check('022 archived job account: can add neither rates nor run lines',
  not public.is_agent_for('fx_rates')
  and pg_temp.refused(format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date) values (%L, 'EUR', 99, 'Frankfurter (frankfurter.dev)', %L)$q$, public.today_ist() - 0, public.today_ist()))
  and pg_temp.refused($q$insert into public.job_runs (job, ok, message) values ('fx_rates', true, 'x')$q$));
reset role;
update public.agent_accounts set deleted_at = null where email = 'fx.job.sample@gmail.com';

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('022 team: reads run lines, cannot pose as the job or read job accounts',
  pg_temp.rows_of('select * from public.job_runs') = 2
  and pg_temp.refused($q$insert into public.job_runs (job, ok, message) values ('fx_rates', true, 'x')$q$)
  and pg_temp.refused(format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date) values (%L, 'EUR', 99, 'Frankfurter (frankfurter.dev)', %L)$q$, public.today_ist() - 1, public.today_ist() - 1))
  and pg_temp.rows_of('select * from public.agent_accounts') = 0);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('022 management: reads run lines and job accounts, cannot write run lines, sees euro rates',
  pg_temp.rows_of('select * from public.job_runs') = 2
  and pg_temp.rows_of('select * from public.agent_accounts') = 1
  and pg_temp.refused($q$insert into public.job_runs (job, ok, message) values ('fx_rates', true, 'x')$q$)
  and pg_temp.rows_of($q$select * from public.fx_rates where base = 'EUR' and reference_date = public.today_ist() - 1$q$) = 1);
select pg_temp.check('022 rate in use: today''s stored rate, not stale, with its source',
  (select rate = 84 and source = 'rates' and as_of = public.today_ist() and not stale and latest_date = public.today_ist()
     and latest_source = 'Sample rate' and latest_reference_date is null from public.fx_current));
reset role;

-- Older rates: the rate in use falls back after two days.
savepoint fx_age;
update public.fx_rates set deleted_at = now() where base = 'USD' and rate_date = public.today_ist();
insert into public.fx_rates (rate_date, base, rate, source, reference_date) values (public.today_ist() - 2, 'USD', 91, 'Frankfurter (frankfurter.dev)', public.today_ist() - 4);
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('022 rate in use: a rate two days old is still used, with the bank date',
  (select rate = 91 and source = 'rates' and not stale and latest_reference_date = public.today_ist() - 4
     and latest_source = 'Frankfurter (frankfurter.dev)' from public.fx_current));
reset role;
update public.fx_rates set deleted_at = now() where base = 'USD' and rate_date = public.today_ist() - 2;
insert into public.fx_rates (rate_date, base, rate, source) values (public.today_ist() - 3, 'USD', 90, 'Sample old rate');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('022 rate in use: older than two days, the setting is used and the rate is called stale',
  (select rate = 80 and source = 'setting' and stale and latest_date = public.today_ist() - 3 from public.fx_current)
  and (select amount_inr from public.engagement_list where name = 'Sample dollar work') = 800000);
reset role;
update public.settings set value = 'null' where key = 'usd_inr';
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('022 rate in use: older than two days with no setting, the old rate is kept and called stale',
  (select rate = 90 and source = 'rates' and stale and as_of = public.today_ist() - 3 from public.fx_current));
reset role;
rollback to savepoint fx_age;

-- ================= 023 outside watcher =================
-- The watcher signs in as its own job account (...10): it reads sources and
-- topics and adds items, proposals and status lines, nothing else.
-- Fixed ids for the matrix: source ...5a1, item ...1e1, proposal ...9a1.
insert into public.agent_accounts (email, job, note) values ('watch.job.sample@gmail.com', 'watcher', 'Sample watcher account');
insert into auth.users (id, email) values ('00000000-0000-0000-0000-000000000010', 'watch.job.sample@gmail.com');
insert into public.external_sources (id, name, area, url) values
  ('00000000-0000-0000-0000-0000000005a1', 'Sample feed', 'regulation', 'https://example.org/sample-feed.xml');
insert into public.external_items (id, source_id, link, title) values
  ('00000000-0000-0000-0000-0000000001e1', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/sample-item-1', 'Sample item one');
insert into public.external_proposals (id, item_id, kind, payload) values
  ('00000000-0000-0000-0000-0000000009a1', '00000000-0000-0000-0000-0000000001e1', 'note', '{"text": "Sample note"}');
insert into public.source_status (source_id, last_success_at, items_last_run) values ('00000000-0000-0000-0000-0000000005a1', now(), 1);

select pg_temp.check('023 starting list: the three checked feeds, switched off, terms not checked; eight topics',
  (select count(*) from public.external_sources where url in ('https://www.sebi.gov.in/sebirss.xml', 'https://rbi.org.in/notifications_rss.xml',
     'https://rbi.org.in/pressreleases_rss.xml') and not enabled and terms_checked_on is null) = 3
  and (select count(*) from public.watch_topics where deleted_at is null) = 8);

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('023 management: adds a source; it cannot be switched on before the terms are checked',
  pg_temp.affected($q$insert into public.external_sources (name, area, url, kind, frequency) values ('Sample API', 'finance', 'https://example.org/api', 'api', 'weekly')$q$) = 1
  and pg_temp.refused($q$update public.external_sources set enabled = true where name = 'Sample API'$q$)
  and pg_temp.message_of($q$update public.external_sources set terms_checked_on = public.today_ist() + 1 where name = 'Sample API'$q$) = 'ECUBE_TERMS_FUTURE'
  and pg_temp.affected($q$update public.external_sources set terms_checked_on = public.today_ist(), enabled = true where name = 'Sample API'$q$) = 1);
select pg_temp.check('023 management: only https addresses, one row per address or name, known areas, kinds and frequencies',
  pg_temp.refused($q$insert into public.external_sources (name, area, url) values ('Plain web', 'finance', 'http://example.org/feed')$q$)
  and pg_temp.fails($q$insert into public.external_sources (name, area, url) values ('Other name', 'finance', 'HTTPS://EXAMPLE.ORG/API')$q$)
  and pg_temp.fails($q$insert into public.external_sources (name, area, url) values ('sample api', 'finance', 'https://example.org/other')$q$)
  and pg_temp.refused($q$insert into public.external_sources (name, area, url) values ('Bad area', 'gossip', 'https://example.org/x')$q$)
  and pg_temp.refused($q$insert into public.external_sources (name, area, url, frequency) values ('Bad freq', 'finance', 'https://example.org/y', 'hourly')$q$));
select pg_temp.check('023 management: archiving a source switches it off; nothing is deleted',
  pg_temp.affected($q$update public.external_sources set deleted_at = now() where name = 'Sample API'$q$) = 1
  and pg_temp.refused($q$delete from public.external_sources$q$)
  and pg_temp.refused($q$delete from public.watch_topics$q$));
select pg_temp.check('023 management: the archived source is switched off',
  (select not enabled from public.external_sources where name = 'Sample API'));
select pg_temp.check('023 management: topic keywords are cleaned (trimmed, lower case, no repeats); one letter is refused',
  pg_temp.affected($q$insert into public.watch_topics (topic, keywords, area) values ('Sample topic', array[' Green  Bond ', 'green bond', 'Loans', ''], 'funding')$q$) = 1
  and pg_temp.message_of($q$insert into public.watch_topics (topic, keywords, area) values ('Other topic', array['x'], 'funding')$q$) = 'ECUBE_TOPIC_KEYWORD'
  and pg_temp.refused($q$insert into public.watch_topics (topic, keywords, area) values ('Empty topic', array[]::text[], 'funding')$q$));
select pg_temp.check('023 management: the keywords were stored cleaned',
  (select keywords = array['green bond', 'loans'] from public.watch_topics where topic = 'Sample topic'));
select pg_temp.check('023 management: reads items, proposals and source health; cannot add items, proposals or status lines',
  pg_temp.rows_of('select * from public.external_items') = 1
  and pg_temp.rows_of('select * from public.external_proposals') = 1
  and (select items_last_run = 1 and last_error is null from public.source_health where name = 'Sample feed')
  and pg_temp.refused($q$insert into public.external_items (source_id, link) values ('00000000-0000-0000-0000-0000000005a1', 'https://example.org/m')$q$)
  and pg_temp.refused($q$insert into public.external_proposals (item_id, kind) values ('00000000-0000-0000-0000-0000000001e1', 'note')$q$)
  and pg_temp.refused($q$insert into public.source_status (source_id) values ('00000000-0000-0000-0000-0000000005a1')$q$)
  and pg_temp.refused($q$update public.external_items set relevant = true$q$));
reset role;

-- The watcher account
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('023 watcher: no role, not a member, allowed the watcher job only',
  public.my_role() is null and not public.is_member() and public.is_agent_for('watcher') and not public.is_agent_for('fx_rates'));
select pg_temp.check('023 watcher: reads live sources and topics only (no archived ones)',
  pg_temp.rows_of('select * from public.external_sources') = 4
  and pg_temp.rows_of('select * from public.external_sources where deleted_at is not null or name = ''Sample API''') = 0
  and pg_temp.rows_of('select * from public.watch_topics') = 9);
select pg_temp.check('023 watcher: cannot read engagements, investors, finance or compliance',
  pg_temp.rows_or_refused('select * from public.engagements') = 0
  and pg_temp.rows_or_refused('select * from public.engagement_list') = 0
  and pg_temp.rows_or_refused('select * from public.companies') = 0
  and pg_temp.rows_or_refused('select * from public.investor_conversations') = 0
  and pg_temp.rows_or_refused('select * from public.compliance_items') = 0
  and pg_temp.rows_or_refused('select * from public.ei_disbursements') = 0
  and pg_temp.rows_or_refused('select * from public.sheet_snapshots') = 0
  and pg_temp.rows_or_refused('select * from public.financials_summary') = 0
  and pg_temp.rows_or_refused('select * from public.fx_rates') = 0);
select pg_temp.check('023 watcher: reads nothing back: no items, proposals, status lines, job accounts or run lines',
  pg_temp.rows_or_refused('select * from public.external_items') = 0
  and pg_temp.rows_or_refused('select * from public.external_proposals') = 0
  and pg_temp.rows_or_refused('select * from public.source_status') = 0
  and pg_temp.rows_or_refused('select * from public.agent_accounts') = 0
  and pg_temp.rows_or_refused('select * from public.job_runs') = 0);
select pg_temp.check('023 watcher: reads no row of any table or view except sources, topics and source health',
  not exists (
    select 1 from pg_class c
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm')
      and c.relname not in ('external_sources', 'watch_topics', 'source_health')
      and pg_temp.rows_or_refused(format('select * from public.%I', c.relname)
        || case when c.relname = 'fx_current' then ' where rate is not null' else '' end) > 0));
select pg_temp.check('023 watcher: adds an item with its own id; the same link again is a duplicate (23505)',
  pg_temp.affected($q$insert into public.external_items (id, source_id, link, title, published_at, summary, relevant)
    values ('00000000-0000-0000-0000-0000000001e2', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/sample-item-2', 'Sample item two', now(), 'Short extract', true)$q$) = 1
  and pg_temp.state_of($q$insert into public.external_items (source_id, link) values ('00000000-0000-0000-0000-0000000005a1', 'https://example.org/sample-item-1')$q$) = '23505');
select pg_temp.check('023 watcher: adds a proposal (always pending) and a status line (time from the database)',
  pg_temp.affected($q$insert into public.external_proposals (item_id, kind, payload, status, reviewed_by, reviewed_at)
    values ('00000000-0000-0000-0000-0000000001e2', 'date_change', '{"date_text": "effective 1 April"}', 'accepted', '00000000-0000-0000-0000-00000000000a', now())$q$) = 1
  and pg_temp.affected($q$insert into public.source_status (source_id, last_success_at, last_error, items_last_run, ran_at)
    values ('00000000-0000-0000-0000-0000000005a1', now() + interval '5 days', 'Sample error', 2, now() - interval '5 days')$q$) = 1);
select pg_temp.check('023 watcher: cannot change items, proposals, sources or topics, or add sources or topics',
  pg_temp.refused($q$update public.external_items set relevant = false$q$)
  and pg_temp.affected($q$update public.external_proposals set status = 'accepted'$q$) = 0
  and pg_temp.affected($q$update public.external_sources set enabled = true$q$) = 0
  and pg_temp.affected($q$update public.watch_topics set notes = 'x'$q$) = 0
  and pg_temp.refused($q$insert into public.external_sources (name, area, url) values ('W', 'finance', 'https://example.org/w')$q$)
  and pg_temp.refused($q$insert into public.watch_topics (topic, keywords, area) values ('W', array['w1'], 'finance')$q$)
  and pg_temp.refused($q$delete from public.external_items$q$));
select pg_temp.check('023 watcher: cannot add an exchange rate or act as the rate job',
  pg_temp.refused(format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date) values (%L, 'EUR', 99, 'Frankfurter (frankfurter.dev)', %L)$q$, public.today_ist(), public.today_ist()))
  and pg_temp.refused($q$insert into public.job_runs (job, ok, message) values ('fx_rates', true, 'x')$q$));
select pg_temp.check('023 watcher: may run the clean-up',
  (select public.watcher_housekeeping() ? 'items'));
reset role;
select pg_temp.check('023 watcher rows: the proposal is pending with no reviewer; the status line is stamped by the database',
  (select status = 'pending' and reviewed_by is null and created_by = '00000000-0000-0000-0000-000000000010'
   from public.external_proposals where item_id = '00000000-0000-0000-0000-0000000001e2')
  and (select ran_at > now() - interval '1 minute' and last_success_at <= now() and last_error = 'Sample error'
       from public.source_status where items_last_run = 2));

-- The rate job cannot act as the watcher.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select pg_temp.check('023 rate job: cannot read sources or topics, or add items',
  pg_temp.rows_of('select * from public.external_sources') = 0
  and pg_temp.rows_of('select * from public.watch_topics') = 0
  and pg_temp.refused($q$insert into public.external_items (source_id, link) values ('00000000-0000-0000-0000-0000000005a1', 'https://example.org/r')$q$)
  and pg_temp.refused('select public.watcher_housekeeping()'));
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('023 team: nothing in the watcher tables; cannot run the clean-up',
  pg_temp.rows_of('select * from public.external_sources') = 0
  and pg_temp.rows_of('select * from public.watch_topics') = 0
  and pg_temp.rows_of('select * from public.external_items') = 0
  and pg_temp.rows_of('select * from public.external_proposals') = 0
  and pg_temp.rows_of('select * from public.source_status') = 0
  and pg_temp.rows_of('select * from public.source_health') = 0
  and pg_temp.refused($q$insert into public.watch_topics (topic, keywords, area) values ('T', array['t1'], 'finance')$q$)
  and pg_temp.affected($q$update public.external_proposals set status = 'rejected'$q$) = 0
  and pg_temp.refused('select public.watcher_housekeeping()'));
reset role;

-- Deciding proposals
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('023 management: content of a proposal is fixed',
  pg_temp.message_of($q$update public.external_proposals set payload = '{"text": "changed"}' where id = '00000000-0000-0000-0000-0000000009a1'$q$) = 'ECUBE_PROPOSAL_FIXED'
  and pg_temp.message_of($q$update public.external_proposals set kind = 'task' where id = '00000000-0000-0000-0000-0000000009a1'$q$) = 'ECUBE_PROPOSAL_FIXED');
select pg_temp.check('023 management: decides a pending proposal (since 026, through decide_outside_proposal); sent reviewer fields are ignored',
  (public.decide_outside_proposal((select id from public.external_proposals where item_id = '00000000-0000-0000-0000-0000000001e2'), 'reject') ->> 'status') = 'rejected'
  and pg_temp.affected($q$update public.external_proposals set reviewed_by = '00000000-0000-0000-0000-00000000000b', reviewed_at = now() - interval '9 days'
    where item_id = '00000000-0000-0000-0000-0000000001e2'$q$) = 1);
select pg_temp.check('023 management: the reviewer and time are the database''s, not the ones sent',
  (select reviewed_by = '00000000-0000-0000-0000-00000000000a' and reviewed_at > now() - interval '1 minute'
       from public.external_proposals where item_id = '00000000-0000-0000-0000-0000000001e2'));
select pg_temp.check('023 management: a decided proposal cannot be decided again; the decision is in the history',
  pg_temp.message_of($q$update public.external_proposals set status = 'accepted' where item_id = '00000000-0000-0000-0000-0000000001e2'$q$) = 'ECUBE_PROPOSAL_DECIDED'
  and exists (select 1 from public.audit_log where table_name = 'external_proposals' and changed_fields @> array['status']));
reset role;

-- Clean-up: archive and empty after 30 days (not relevant items) and 90 days (decided proposals).
savepoint housekeeping;
insert into public.external_items (id, source_id, link, title, summary, relevant) values
  ('00000000-0000-0000-0000-0000000001ea', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/old-not-relevant', 'Old', 'Old extract', false),
  ('00000000-0000-0000-0000-0000000001eb', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/new-not-relevant', 'New', 'New extract', false),
  ('00000000-0000-0000-0000-0000000001ec', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/old-relevant', 'Kept', 'Kept extract', true);
insert into public.external_proposals (id, item_id, kind, payload) values
  ('00000000-0000-0000-0000-0000000009aa', '00000000-0000-0000-0000-0000000001ec', 'note', '{"text": "old decided"}'),
  ('00000000-0000-0000-0000-0000000009ab', '00000000-0000-0000-0000-0000000001ec', 'note', '{"text": "recent decided"}'),
  ('00000000-0000-0000-0000-0000000009ac', '00000000-0000-0000-0000-0000000001ec', 'note', '{"text": "old pending"}');
alter table public.external_items disable trigger external_items_guard;
alter table public.external_proposals disable trigger external_proposals_guard;
update public.external_items set fetched_at = now() - interval '31 days' where id in ('00000000-0000-0000-0000-0000000001ea', '00000000-0000-0000-0000-0000000001ec');
update public.external_items set fetched_at = now() - interval '29 days' where id = '00000000-0000-0000-0000-0000000001eb';
update public.external_proposals set status = 'rejected', reviewed_by = '00000000-0000-0000-0000-00000000000a', reviewed_at = now() - interval '91 days' where id = '00000000-0000-0000-0000-0000000009aa';
update public.external_proposals set status = 'accepted', reviewed_by = '00000000-0000-0000-0000-00000000000a', reviewed_at = now() - interval '89 days' where id = '00000000-0000-0000-0000-0000000009ab';
update public.external_proposals set created_at = now() - interval '200 days' where id = '00000000-0000-0000-0000-0000000009ac';
alter table public.external_items enable trigger external_items_guard;
alter table public.external_proposals enable trigger external_proposals_guard;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('023 clean-up: archives one old item and one old decided proposal',
  (select public.watcher_housekeeping() = '{"items": 1, "proposals": 1}'::jsonb));
select pg_temp.check('023 clean-up: the old item keeps its link and dates, loses its text; the others are untouched',
  (select deleted_at is not null and title is null and summary is null and link = 'https://example.org/old-not-relevant'
   from public.external_items where id = '00000000-0000-0000-0000-0000000001ea')
  and (select deleted_at is null and summary = 'New extract' from public.external_items where id = '00000000-0000-0000-0000-0000000001eb')
  and (select deleted_at is null and summary = 'Kept extract' from public.external_items where id = '00000000-0000-0000-0000-0000000001ec'));
select pg_temp.check('023 clean-up: the old decided proposal keeps its decision, loses its content; recent and pending ones stay',
  (select deleted_at is not null and payload = '{}'::jsonb and status = 'rejected' from public.external_proposals where id = '00000000-0000-0000-0000-0000000009aa')
  and (select deleted_at is null and payload ->> 'text' = 'recent decided' from public.external_proposals where id = '00000000-0000-0000-0000-0000000009ab')
  and (select deleted_at is null and status = 'pending' from public.external_proposals where id = '00000000-0000-0000-0000-0000000009ac'));
select pg_temp.check('023 clean-up: a second run finds nothing more',
  (select public.watcher_housekeeping() = '{"items": 0, "proposals": 0}'::jsonb));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('023 clean-up: an archived item is still recognised; the watcher cannot add it again',
  pg_temp.state_of($q$insert into public.external_items (source_id, link) values ('00000000-0000-0000-0000-0000000005a1', 'https://example.org/old-not-relevant')$q$) = '23505');
reset role;
select pg_temp.check('023 clean-up: outside the clean-up, an item cannot be changed even by the owner role''s session setting',
  pg_temp.message_of($q$update public.external_items set title = 'x' where id = '00000000-0000-0000-0000-0000000001eb'$q$) = 'ECUBE_ITEM_FIXED');
rollback to savepoint housekeeping;

-- ================= 024 watcher fetch results and source health =================
-- What each run records, and the plain state management sees. All inside a
-- savepoint, so the access matrix below sees the 023 fixtures unchanged.
savepoint fetch_health;
insert into public.external_sources (id, name, area, url, frequency, enabled, terms_checked_on) values
  ('00000000-0000-0000-0000-0000000005b1', 'Health daily', 'regulation', 'https://example.org/h-daily.xml', 'daily', true, current_date),
  ('00000000-0000-0000-0000-0000000005b2', 'Health weekly', 'finance', 'https://example.org/h-weekly.xml', 'weekly', true, current_date),
  ('00000000-0000-0000-0000-0000000005b3', 'Health empty', 'finance', 'https://example.org/h-empty.xml', 'daily', true, current_date),
  ('00000000-0000-0000-0000-0000000005b4', 'Health never', 'funding', 'https://example.org/h-never.xml', 'daily', true, current_date),
  ('00000000-0000-0000-0000-0000000005b5', 'Health late', 'companies', 'https://example.org/h-late.xml', 'daily', true, current_date),
  ('00000000-0000-0000-0000-0000000005b6', 'Health off', 'companies', 'https://example.org/h-off.xml', 'daily', false, null);

select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('024 watcher: adds a run line with entries, newest date, rules-file note and outcome',
  pg_temp.affected($q$insert into public.source_status (source_id, last_success_at, items_last_run, entries_seen, newest_entry_at, robots_blocked, outcome)
    values ('00000000-0000-0000-0000-0000000005b1', now(), 2, 10, now() - interval '1 day', true, 'ok')$q$) = 1);
select pg_temp.check('024 watcher: the outcome must agree with the error; unknown outcomes are refused',
  pg_temp.refused($q$insert into public.source_status (source_id, outcome, last_error) values ('00000000-0000-0000-0000-0000000005b1', 'ok', 'x')$q$)
  and pg_temp.refused($q$insert into public.source_status (source_id, outcome) values ('00000000-0000-0000-0000-0000000005b1', 'bad_feed')$q$)
  and pg_temp.refused($q$insert into public.source_status (source_id, outcome, last_error) values ('00000000-0000-0000-0000-0000000005b1', 'great', 'x')$q$)
  and pg_temp.refused($q$insert into public.source_status (source_id, outcome, entries_seen) values ('00000000-0000-0000-0000-0000000005b1', 'ok', -1)$q$));
select pg_temp.check('024 watcher: an entry dated in the future is not believed',
  pg_temp.affected($q$insert into public.source_status (source_id, last_success_at, entries_seen, newest_entry_at, outcome)
    values ('00000000-0000-0000-0000-0000000005b2', now(), 3, now() + interval '30 days', 'ok')$q$) = 1);
select pg_temp.check('024 watcher: still reads no status line back, and sees no run in source health',
  pg_temp.rows_or_refused('select * from public.source_status') = 0
  and pg_temp.rows_of('select * from public.source_health where ran_at is not null or last_success_at is not null or state not in (''off'', ''not_run'')') = 0);
reset role;
select pg_temp.check('024 the future entry date was dropped',
  (select newest_entry_at is null from public.source_status where source_id = '00000000-0000-0000-0000-0000000005b2'));

-- Backdate runs (the stamp trigger always writes now()).
alter table public.source_status disable trigger source_status_stamp;
-- weekly: one run 6 days ago, newest entry 6 days ago, then today's run with the dropped date.
insert into public.source_status (source_id, ran_at, last_success_at, entries_seen, newest_entry_at, outcome, created_by)
  values ('00000000-0000-0000-0000-0000000005b2', now() - interval '6 days', now() - interval '6 days', 3, now() - interval '6 days', 'ok', '00000000-0000-0000-0000-000000000010');
-- empty: first run 5 days ago, every run empty since.
insert into public.source_status (source_id, ran_at, last_success_at, entries_seen, outcome, created_by) values
  ('00000000-0000-0000-0000-0000000005b3', now() - interval '5 days', now() - interval '5 days', 0, 'ok', '00000000-0000-0000-0000-000000000010'),
  ('00000000-0000-0000-0000-0000000005b3', now() - interval '1 hour', now() - interval '1 hour', 0, 'ok', '00000000-0000-0000-0000-000000000010');
-- late: the last run was 27 hours ago.
insert into public.source_status (source_id, ran_at, last_success_at, entries_seen, newest_entry_at, outcome, created_by)
  values ('00000000-0000-0000-0000-0000000005b5', now() - interval '27 hours', now() - interval '27 hours', 5, now() - interval '28 hours', 'ok', '00000000-0000-0000-0000-000000000010');
alter table public.source_status enable trigger source_status_stamp;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('024 management: a fresh source is working, with its rules-file note and last success',
  (select state = 'working' and robots_blocked and entries_seen = 10 and items_last_run = 2 and last_success_at is not null and not quiet and not late
   from public.source_health where name = 'Health daily'));
select pg_temp.check('024 management: weekly source 6 days without news is still working (allowance 10 days)',
  (select state = 'working' and newest_entry_at::date = (now() - interval '6 days')::date from public.source_health where name = 'Health weekly'));
select pg_temp.check('024 management: a feed empty for 5 days is quiet (daily allowance 4 days)',
  (select state = 'quiet' and quiet from public.source_health where name = 'Health empty'));
select pg_temp.check('024 management: no run for 27 hours is failing (late); never run and switched off say so',
  (select state = 'failing' and late from public.source_health where name = 'Health late')
  and (select state = 'not_run' and ran_at is null from public.source_health where name = 'Health never')
  and (select state = 'off' and not quiet and not late from public.source_health where name = 'Health off'));
select pg_temp.check('024 the allowance: daily 4 days, weekly 10 days',
  public.source_quiet_allowance('daily') = interval '4 days' and public.source_quiet_allowance('weekly') = interval '10 days');
reset role;

-- A failed run after a success: failing, and the last success is kept.
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('024 watcher: records a malformed feed as bad_feed with an error and no items',
  pg_temp.affected($q$insert into public.source_status (source_id, last_error, outcome) values ('00000000-0000-0000-0000-0000000005b1', 'The feed is not readable XML.', 'bad_feed')$q$) = 1);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('024 management: after a failed run the source is failing, but its last success still shows',
  (select state = 'failing' and last_error = 'The feed is not readable XML.' and items_last_run = 0 and last_success_at is not null
   from public.source_health where name = 'Health daily'));
reset role;

-- A quiet run recorded by the watcher itself.
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('024 watcher: records a quiet run with its reason',
  pg_temp.affected($q$insert into public.source_status (source_id, last_success_at, entries_seen, newest_entry_at, outcome, last_error)
    values ('00000000-0000-0000-0000-0000000005b1', now(), 10, now() - interval '1 day', 'quiet', 'Nothing new since 1 Dec 2026.')$q$) = 1);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('024 team: no source health and no status lines',
  pg_temp.rows_of('select * from public.source_health') = 0 and pg_temp.rows_of('select * from public.source_status') = 0);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select pg_temp.check('024 rate job: cannot add status lines or read source health',
  pg_temp.refused($q$insert into public.source_status (source_id, outcome) values ('00000000-0000-0000-0000-0000000005b1', 'ok')$q$)
  and pg_temp.rows_of('select * from public.source_health') = 0);
reset role;
rollback to savepoint fetch_health;

-- ================= 025 watcher AI calls, marking items, matching by rules =================
savepoint watcher_ai;
select pg_temp.check('025 settings: watcher limit 50, cheap model, mode single',
  (select value from public.settings where key = 'ai_daily_limit_watcher') = '50'::jsonb
  and (select value #>> '{}' from public.settings where key = 'ai_watcher_triage_model') = '@cf/meta/llama-3.1-8b-instruct-fp8-fast'
  and (select value #>> '{}' from public.settings where key = 'ai_watcher_mode') = 'single');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('025 settings: management may change them within limits only',
  pg_temp.affected($q$update public.settings set value = '2' where key = 'ai_daily_limit_watcher'$q$) = 1
  and pg_temp.affected($q$update public.settings set value = '"two_stage"' where key = 'ai_watcher_mode'$q$) = 1
  and pg_temp.message_of($q$update public.settings set value = '0' where key = 'ai_daily_limit_watcher'$q$) = 'ECUBE_SETTING_VALUE'
  and pg_temp.message_of($q$update public.settings set value = '"three_stage"' where key = 'ai_watcher_mode'$q$) = 'ECUBE_SETTING_VALUE'
  and pg_temp.message_of($q$update public.settings set value = '"bad model!"' where key = 'ai_watcher_triage_model'$q$) = 'ECUBE_SETTING_VALUE');
select pg_temp.check('025 settings: the mode now reads two_stage', public.watcher_ai_mode() = 'two_stage');
reset role;

update public.settings set value = 'false' where key = 'ai_enabled';
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('025 watcher: AI off means no call',
  pg_temp.message_of($q$select public.ai_start('watcher_summary')$q$) = 'ECUBE_AI_OFF');
reset role;
update public.settings set value = 'true' where key = 'ai_enabled';
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('025 watcher: the cheap model sorts, the main model summarises; other features are refused',
  (select public.ai_start('watcher_triage') ->> 'model') = '@cf/meta/llama-3.1-8b-instruct-fp8-fast'
  and (select public.ai_start('watcher_summary') ->> 'model') = '@cf/google/gemma-4-26b-a4b-it'
  and pg_temp.message_of($q$select public.ai_start('paste_update')$q$) = 'NOT_PERMITTED');
select pg_temp.check('025 watcher: its daily limit (2) stops the third call',
  pg_temp.message_of($q$select public.ai_start('watcher_summary')$q$) = 'ECUBE_AI_LIMIT_USER');
select pg_temp.check('025 watcher: reads no usage rows back; knows its mode',
  pg_temp.rows_or_refused('select * from public.ai_usage') = 0 and public.watcher_ai_mode() = 'two_stage');
reset role;
select pg_temp.check('025 the watcher''s calls are recorded with no person and job watcher',
  (select count(*) from public.ai_usage where job = 'watcher' and user_id is null and started_at >= public.ai_day_start()) = 2);
create temp table w_call as select id from public.ai_usage where job = 'watcher' order by started_at limit 1;
grant select on w_call to public;
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('025 watcher: finishes its own call',
  pg_temp.message_of(format($q$select public.ai_finish(%L, 1200, 'ok', 1)$q$, (select id from w_call))) = 'ok');
reset role;
insert into public.ai_usage (id, user_id, feature, model) values ('00000000-0000-0000-0000-0000000a1001', '00000000-0000-0000-0000-00000000000b', 'paste_update', 'm');
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('025 watcher: cannot finish a person''s call',
  pg_temp.message_of($q$select public.ai_finish('00000000-0000-0000-0000-0000000a1001', 1, 'ok', 1)$q$) = 'ECUBE_AI_USAGE_NOT_FOUND');
reset role;
create temp table team_left as
  select least(30 - count(*) filter (where user_id = '00000000-0000-0000-0000-00000000000b'), 300 - count(*))::int - 1 as expected
  from public.ai_usage where started_at >= public.ai_day_start() and deleted_at is null;
grant select on team_left to public;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('025 team: the watcher''s calls count only towards the total; cannot ask for watcher features or the mode',
  (select (public.ai_start('paste_update') ->> 'left_today')::int) = (select expected from team_left)
  and pg_temp.message_of($q$select public.watcher_ai_mode()$q$) = 'NOT_PERMITTED'
  and pg_temp.message_of($q$select public.watcher_mark_item(gen_random_uuid(), true)$q$) = 'NOT_PERMITTED');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select pg_temp.check('025 rate job: no AI, no mode, cannot mark items',
  pg_temp.message_of($q$select public.ai_start('watcher_summary')$q$) = 'NOT_PERMITTED'
  and pg_temp.message_of($q$select public.watcher_ai_mode()$q$) = 'NOT_PERMITTED'
  and pg_temp.message_of($q$select public.watcher_mark_item(gen_random_uuid(), true)$q$) = 'NOT_PERMITTED');
reset role;
select pg_temp.check('025 the total limit counts the watcher too',
  (select count(*) from public.ai_usage where started_at >= public.ai_day_start()) >= 3);

-- Marking items once
insert into public.compliance_items (id, title, authority, due_date, owner_id) values
  ('00000000-0000-0000-0000-00000000c025', 'Quarterly TDS return', 'Income Tax Department', current_date, '00000000-0000-0000-0000-00000000000a');
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('025 watcher: adds items; whatever match it sends is replaced by the rules',
  pg_temp.affected($q$insert into public.external_items (id, source_id, link, title, summary, matched_record) values
    ('00000000-0000-0000-0000-0000000001f1', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/m-1', 'TDS: revised rates for professional fees', null,
     '{"table": "companies", "id": "00000000-0000-0000-0000-0000000c0002"}'),
    ('00000000-0000-0000-0000-0000000001f2', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/m-2', 'Circular by the Income Tax Department on refunds', null, null),
    ('00000000-0000-0000-0000-0000000001f3', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/m-3', 'Green bond listed by Sample Solar Co', null, null),
    ('00000000-0000-0000-0000-0000000001f4', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/m-4', 'Notes on monetary policy', 'Nothing about anyone we know; tdsx and gstr only.', null)$q$) = 4);
select pg_temp.check('025 watcher: marks its new item relevant once',
  public.watcher_mark_item('00000000-0000-0000-0000-0000000001f1', true)
  and not public.watcher_mark_item('00000000-0000-0000-0000-0000000001f1', false)
  and public.watcher_mark_item('00000000-0000-0000-0000-0000000001f4', false));
select pg_temp.check('025 watcher: cannot mark someone else''s item or an unknown one; still cannot change items directly',
  not public.watcher_mark_item('00000000-0000-0000-0000-0000000001e1', true)
  and not public.watcher_mark_item(gen_random_uuid(), true)
  and pg_temp.message_of($q$select public.watcher_mark_item('00000000-0000-0000-0000-0000000001f2', null)$q$) = 'ECUBE_ITEM_RELEVANT'
  and pg_temp.refused($q$update public.external_items set relevant = false$q$));
reset role;
select pg_temp.check('025 marks: set once; the item''s text is unchanged; the clean-up switch is off again',
  (select relevant from public.external_items where id = '00000000-0000-0000-0000-0000000001f1')
  and (select not relevant from public.external_items where id = '00000000-0000-0000-0000-0000000001f4')
  and (select relevant is null from public.external_items where id = '00000000-0000-0000-0000-0000000001e1')
  and (select title = 'TDS: revised rates for professional fees' from public.external_items where id = '00000000-0000-0000-0000-0000000001f1')
  and coalesce(current_setting('ecube.housekeeping', true), '') <> 'on');
select pg_temp.check('025 matching: a short name in capitals finds the compliance item; so does its authority',
  (select matched_record = '{"table": "compliance_items", "id": "00000000-0000-0000-0000-00000000c025"}'::jsonb from public.external_items where id = '00000000-0000-0000-0000-0000000001f1')
  and (select matched_record ->> 'id' = '00000000-0000-0000-0000-00000000c025' from public.external_items where id = '00000000-0000-0000-0000-0000000001f2'));
select pg_temp.check('025 matching: a company name finds its newest engagement; part of a word finds nothing',
  (select i.matched_record ->> 'table' = 'engagements' and e.company_id = '00000000-0000-0000-0000-0000000c0001'
     and e.updated_at = (select max(updated_at) from public.engagements where company_id = e.company_id and deleted_at is null)
   from public.external_items i join public.engagements e on e.id = (i.matched_record ->> 'id')::uuid
   where i.id = '00000000-0000-0000-0000-0000000001f3')
  and (select matched_record is null from public.external_items where id = '00000000-0000-0000-0000-0000000001f4'));
-- An item older than a day cannot be marked.
alter table public.external_items disable trigger external_items_guard;
update public.external_items set fetched_at = now() - interval '2 days' where id = '00000000-0000-0000-0000-0000000001f2';
alter table public.external_items enable trigger external_items_guard;
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('025 watcher: cannot mark an item older than a day',
  not public.watcher_mark_item('00000000-0000-0000-0000-0000000001f2', true));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('025 management: sees the watcher''s calls; cannot mark items (that is the watcher''s job)',
  pg_temp.rows_of('select * from public.ai_usage where job = ''watcher''') = 2
  and pg_temp.message_of($q$select public.watcher_mark_item('00000000-0000-0000-0000-0000000001f3', true)$q$) = 'NOT_PERMITTED');
reset role;
rollback to savepoint watcher_ai;

-- ================= 026 outside changes inbox, decisions, weekly compliance check =================
savepoint outside_inbox;
insert into public.compliance_items (id, title, authority, due_date, owner_id, source_url) values
  ('00000000-0000-0000-0000-00000000c026', 'Monthly GSTR-3B return', 'Sample GST Office', current_date + 10, '00000000-0000-0000-0000-00000000000a', 'https://example.org/gst/returns'),
  ('00000000-0000-0000-0000-00000000c027', 'Filed sample return', 'Sample Office', current_date - 5, '00000000-0000-0000-0000-00000000000a', 'https://example.org/filed');
update public.compliance_items set status = 'filed' where id = '00000000-0000-0000-0000-00000000c027';
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('026 watcher: adds feed items and suggestions as before',
  pg_temp.affected($q$insert into public.external_items (id, source_id, link, title) values
    ('00000000-0000-0000-0000-0000000026a1', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/i26-1', 'Green bond listed by Sample Solar Co'),
    ('00000000-0000-0000-0000-0000000026a2', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/i26-2', 'GSTR filing portal notice'),
    ('00000000-0000-0000-0000-0000000026a3', '00000000-0000-0000-0000-0000000005a1', 'https://example.org/i26-3', 'Nothing we know of')$q$) = 3
  and pg_temp.affected($q$insert into public.external_proposals (id, item_id, kind, payload) values
    ('00000000-0000-0000-0000-0000000026b1', '00000000-0000-0000-0000-0000000026a1', 'note', '{"summary": "x"}'),
    ('00000000-0000-0000-0000-0000000026b2', '00000000-0000-0000-0000-0000000026a2', 'task', '{"suggested_action": "Read it"}'),
    ('00000000-0000-0000-0000-0000000026b3', '00000000-0000-0000-0000-0000000026a3', 'note', '{}'),
    ('00000000-0000-0000-0000-0000000026b4', '00000000-0000-0000-0000-0000000026a3', 'rate_change', '{}')$q$) = 4);
select pg_temp.check('026 watcher: cannot add a compliance-check item directly, or read compliance items or checks',
  pg_temp.refused($q$insert into public.external_items (source_id, compliance_item_id, link) values (null, '00000000-0000-0000-0000-00000000c026', 'https://example.org/x')$q$)
  and pg_temp.rows_or_refused('select * from public.compliance_items') = 0
  and pg_temp.rows_or_refused('select * from public.compliance_source_checks') = 0);
select pg_temp.check('026 watcher: sees only the id, link and last dates of unfiled items with a link',
  (select count(*) from public.watcher_compliance_sources() where id = '00000000-0000-0000-0000-00000000c026' and source_url = 'https://example.org/gst/returns' and last_dates is null) = 1
  and not exists (select 1 from public.watcher_compliance_sources() where id = '00000000-0000-0000-0000-00000000c027'));
select pg_temp.check('026 weekly check: the first look is recorded as first; a second within the hour is refused',
  public.watcher_record_compliance_check('00000000-0000-0000-0000-00000000c026', array['20 January 2027', ' 20  January 2027 ', 'Last updated 5 Dec 2026']) = 'first'
  and pg_temp.message_of($q$select public.watcher_record_compliance_check('00000000-0000-0000-0000-00000000c026', array['20 January 2027'])$q$) = 'ECUBE_CHECK_TOO_SOON');
select pg_temp.check('026 weekly check: filed or unknown items are refused',
  pg_temp.message_of($q$select public.watcher_record_compliance_check('00000000-0000-0000-0000-00000000c027', array['1 May 2027'])$q$) = 'ECUBE_CHECK_ITEM'
  and pg_temp.message_of($q$select public.watcher_record_compliance_check(gen_random_uuid(), array['1 May 2027'])$q$) = 'ECUBE_CHECK_ITEM');
reset role;
update public.compliance_source_checks set checked_at = checked_at - interval '7 days';
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('026 weekly check: the same dates in another order are the same',
  public.watcher_record_compliance_check('00000000-0000-0000-0000-00000000c026', array['Last updated 5 Dec 2026', '20 January 2027']) = 'same');
reset role;
update public.compliance_source_checks set checked_at = checked_at - interval '7 days';
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('026 weekly check: a site that blocks is recorded, and the last good dates are kept',
  public.watcher_record_compliance_check('00000000-0000-0000-0000-00000000c026', null, 'The site''s robots rules do not allow this page.', true) = 'blocked'
  and (select cardinality(last_dates) from public.watcher_compliance_sources() where id = '00000000-0000-0000-0000-00000000c026') = 2);
reset role;
update public.compliance_source_checks set checked_at = checked_at - interval '7 days';
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('026 weekly check: a planted date change is found',
  public.watcher_record_compliance_check('00000000-0000-0000-0000-00000000c026', array['Last updated 5 Dec 2026', '27 January 2027']) = 'changed');
reset role;
create temp table planted as
  select p.id from public.external_proposals p join public.external_items i on i.id = p.item_id
  where i.compliance_item_id = '00000000-0000-0000-0000-00000000c026';
grant select on planted to public;
select pg_temp.check('026 planted change: one pending due date suggestion, matched to the item, with the dates added and removed',
  (select count(*) from planted) = 1
  and (select p.kind = 'date_change' and p.status = 'pending'
          and p.payload -> 'dates_added' = '["27 January 2027"]'::jsonb and p.payload -> 'dates_removed' = '["20 January 2027"]'::jsonb
          and i.matched_record = '{"table": "compliance_items", "id": "00000000-0000-0000-0000-00000000c026"}'::jsonb
          and i.link like 'https://example.org/gst/returns#checked-%'
       from public.external_proposals p join public.external_items i on i.id = p.item_id where p.id = (select id from planted)));
select pg_temp.check('026 planted change: proposed, not applied: the due date and notes are unchanged, nothing verified',
  (select due_date = current_date + 10 and notes is null and last_verified_at is null from public.compliance_items where id = '00000000-0000-0000-0000-00000000c026')
  and (select string_agg(outcome, ',' order by checked_at) from public.compliance_source_checks where compliance_item_id = '00000000-0000-0000-0000-00000000c026') = 'first,same,blocked,changed');

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('026 team: cannot decide, see suggestions, the checks or the weekly counts, or ask for compliance links',
  pg_temp.message_of(format($q$select public.decide_outside_proposal(%L, 'reject')$q$, (select id from planted))) = 'NOT_PERMITTED'
  and pg_temp.rows_or_refused('select * from public.external_proposals') = 0
  and pg_temp.rows_or_refused('select * from public.compliance_source_checks') = 0
  and pg_temp.rows_or_refused('select * from public.compliance_check_latest') = 0
  and pg_temp.rows_or_refused('select * from public.outside_changes_by_week') = 0
  and pg_temp.message_of($q$select * from public.watcher_compliance_sources()$q$) = 'NOT_PERMITTED'
  and pg_temp.message_of($q$select public.watcher_record_compliance_check('00000000-0000-0000-0000-00000000c026', array['1 May 2027'])$q$) = 'NOT_PERMITTED');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select pg_temp.check('026 rate job: no compliance check, no decisions',
  pg_temp.message_of($q$select * from public.watcher_compliance_sources()$q$) = 'NOT_PERMITTED'
  and pg_temp.message_of(format($q$select public.decide_outside_proposal(%L, 'reject')$q$, (select id from planted))) = 'NOT_PERMITTED');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.check('026 watcher: cannot decide its own suggestions',
  pg_temp.message_of(format($q$select public.decide_outside_proposal(%L, 'accept', '{"due_date": "2027-01-27"}')$q$, (select id from planted))) = 'NOT_PERMITTED');
reset role;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('026 management: sees the checks and the latest per item',
  pg_temp.rows_of('select * from public.compliance_source_checks') = 4
  and (select outcome from public.compliance_check_latest where compliance_item_id = '00000000-0000-0000-0000-00000000c026') = 'changed');
select pg_temp.check('026 management: cannot decide by changing the status directly',
  pg_temp.message_of(format($q$update public.external_proposals set status = 'accepted' where id = %L$q$, (select id from planted))) = 'ECUBE_PROPOSAL_USE_DECIDE');
select pg_temp.check('026 decide: plain refusals (no date typed, a due date from a note, a rate change, no record, an unknown owner, a bad decision)',
  pg_temp.message_of(format($q$select public.decide_outside_proposal(%L, 'accept')$q$, (select id from planted))) = 'ECUBE_DUE_DATE'
  and pg_temp.message_of($q$select public.decide_outside_proposal('00000000-0000-0000-0000-0000000026b1', 'accept', '{"apply_as": "date_change", "due_date": "2027-01-01"}')$q$) = 'ECUBE_APPLY_AS'
  and pg_temp.message_of($q$select public.decide_outside_proposal('00000000-0000-0000-0000-0000000026b4', 'accept')$q$) = 'ECUBE_APPLY_AS'
  and pg_temp.message_of($q$select public.decide_outside_proposal('00000000-0000-0000-0000-0000000026b3', 'accept', '{"note": "Read it"}')$q$) = 'ECUBE_PICK_RECORD'
  and pg_temp.message_of($q$select public.decide_outside_proposal('00000000-0000-0000-0000-0000000026b2', 'accept', '{"title": "Read it", "owner_id": "00000000-0000-0000-0000-000000000010"}')$q$) = 'ECUBE_TASK_OWNER'
  and pg_temp.message_of($q$select public.decide_outside_proposal('00000000-0000-0000-0000-0000000026b2', 'approve')$q$) = 'ECUBE_DECISION');
reset role;
select pg_temp.check('026 decide: the refusals changed nothing',
  (select count(*) from public.external_proposals where status <> 'pending'
     and (id::text like '00000000-0000-0000-0000-0000000026b%' or id = (select id from planted))) = 0
  and (select due_date = current_date + 10 from public.compliance_items where id = '00000000-0000-0000-0000-00000000c026')
  and not exists (select 1 from public.tasks where tag = 'outside'));
create temp table counts_before as
  select (select count(*) from public.activities) as acts, (select count(*) from public.tasks) as tasks,
         (select count(*) from public.audit_log where table_name not in ('external_proposals')) as audits;
grant select on counts_before to public;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('026 reject: records who and why, and changes nothing else',
  (public.decide_outside_proposal('00000000-0000-0000-0000-0000000026b1', 'reject', '{"reason": "Not about our work"}') ->> 'status') = 'rejected'
  and pg_temp.message_of($q$select public.decide_outside_proposal('00000000-0000-0000-0000-0000000026b1', 'accept', '{"note": "x"}')$q$) = 'ECUBE_PROPOSAL_DECIDED');
reset role;
select pg_temp.check('026 reject: no log entry, task or other record changed; the decision is in the audit log',
  (select count(*) from public.activities) = (select acts from counts_before)
  and (select count(*) from public.tasks) = (select tasks from counts_before)
  and (select count(*) from public.audit_log where table_name not in ('external_proposals')) = (select audits from counts_before)
  and (select status = 'rejected' and reviewed_by = '00000000-0000-0000-0000-00000000000a' and decision_note = 'Not about our work' and applied_record is null
       from public.external_proposals where id = '00000000-0000-0000-0000-0000000026b1')
  and exists (select 1 from public.audit_log where table_name = 'external_proposals' and record_id = '00000000-0000-0000-0000-0000000026b1'
              and changed_by = '00000000-0000-0000-0000-00000000000a' and 'status' = any (changed_fields)));
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('026 accept the planted change: the person types the date; it is applied only now',
  (public.decide_outside_proposal((select id from planted), 'edit', '{"due_date": "2027-01-27", "note": "Checked on the portal."}') ->> 'status') = 'edited');
reset role;
select pg_temp.check('026 accepted change: new due date, a dated note naming the old and new dates and the source, verified by the person',
  (select due_date = '2027-01-27' and last_verified_by = '00000000-0000-0000-0000-00000000000a' and last_verified_at is not null
      and notes like '%due date changed from % to 27 Jan 2027 after checking the source. Checked on the portal. Source: https://example.org/gst/returns#checked-%'
   from public.compliance_items where id = '00000000-0000-0000-0000-00000000c026')
  and (select applied_record = '{"table": "compliance_items", "id": "00000000-0000-0000-0000-00000000c026"}'::jsonb and status = 'edited'
       from public.external_proposals where id = (select id from planted))
  and exists (select 1 from public.audit_log where table_name = 'compliance_items' and record_id = '00000000-0000-0000-0000-00000000c026'
              and changed_by = '00000000-0000-0000-0000-00000000000a' and 'due_date' = any (changed_fields)));
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('026 accept a task: for a team member, tagged outside; a note on the matched deal becomes a log entry',
  (public.decide_outside_proposal('00000000-0000-0000-0000-0000000026b2', 'accept',
     '{"title": "Read the GSTR notice", "owner_id": "00000000-0000-0000-0000-00000000000b", "due_date": "2027-01-10"}') -> 'applied' ->> 'table') = 'tasks'
  and (public.decide_outside_proposal('00000000-0000-0000-0000-0000000026b3', 'edit',
     format('{"note": "Mentioned in the press.", "target": {"table": "engagements", "id": "%s"}}',
       (select id from public.engagements where deleted_at is null order by updated_at desc limit 1))::jsonb) -> 'applied' ->> 'table') = 'activities');
select pg_temp.check('026 decided: what was applied cannot be changed afterwards',
  pg_temp.affected($q$update public.external_proposals set applied_record = null, decision_note = 'x' where id = '00000000-0000-0000-0000-0000000026b2'$q$) = 1);
reset role;
select pg_temp.check('026 applied: the task and the log entry exist, with the source; applied record unchanged',
  (select count(*) from public.tasks where tag = 'outside' and owner_id = '00000000-0000-0000-0000-00000000000b' and title = 'Read the GSTR notice' and due_date = '2027-01-10') = 1
  and (select count(*) from public.activities where module_tag = 'outside' and type = 'note' and note like 'Mentioned in the press.%Source: https://example.org/i26-3') = 1
  and (select applied_record ->> 'table' = 'tasks' and decision_note is null from public.external_proposals where id = '00000000-0000-0000-0000-0000000026b2'));
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('026 weekly counts: this week''s decisions by kind and status',
  (select coalesce(sum(proposals), 0) from public.outside_changes_by_week
    where week_start = date_trunc('week', now() at time zone 'Asia/Kolkata')::date and status in ('accepted', 'edited')) = 3
  and (select coalesce(sum(proposals), 0) from public.outside_changes_by_week
    where week_start = date_trunc('week', now() at time zone 'Asia/Kolkata')::date and status = 'rejected') >= 1);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('026 team: sees the task given to them, and nothing of the inbox',
  pg_temp.rows_of($q$select * from public.tasks where tag = 'outside'$q$) = 1
  and pg_temp.rows_or_refused('select * from public.external_proposals') = 0);
reset role;
rollback to savepoint outside_inbox;

-- ================= 027 tighter table rights; job lines by job =================

savepoint tighter_rights;

select pg_temp.check('027 no table or view gives truncate, delete, references or trigger to signed-in or signed-out people',
  not exists (
    select 1 from pg_class c
    cross join (values ('authenticated'), ('anon')) r(role)
    cross join (values ('TRUNCATE'), ('DELETE'), ('REFERENCES'), ('TRIGGER')) p(priv)
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v', 'm', 'p')
      and has_table_privilege(r.role, c.oid, p.priv)));

-- Only the defaults of the role that runs the migrations (and so creates every
-- table) count. On Supabase the platform's own admin role keeps its default
-- grants, which migrations cannot change and which never apply to these tables.
select pg_temp.check('027 tables made later start without those rights',
  not exists (
    select 1 from pg_default_acl d, aclexplode(d.defaclacl) a
    where d.defaclnamespace = 'public'::regnamespace and d.defaclobjtype = 'r'
      and d.defaclrole = (select oid from pg_roles where rolname = current_user)
      and a.grantee in ('authenticated'::regrole, 'anon'::regrole)
      and a.privilege_type in ('TRUNCATE', 'DELETE', 'REFERENCES', 'TRIGGER')));

select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('027 team: truncate and delete are refused',
  pg_temp.refused('truncate public.tasks')
  and pg_temp.refused('truncate public.companies')
  and pg_temp.refused('delete from public.tasks'));
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('027 management: truncate and delete are refused',
  pg_temp.refused('truncate public.activities')
  and pg_temp.refused('delete from public.companies'));
reset role;

-- A line from the watcher job (allowed since 023, not written today).
insert into public.job_runs (job, ok, message) values ('fx_rates', true, 'Sample rate run'), ('watcher', true, 'Sample watcher run');
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.check('027 team: reads the rate job''s lines, not another job''s',
  pg_temp.rows_of($q$select * from public.job_runs where job = 'fx_rates'$q$) >= 1
  and pg_temp.rows_of($q$select * from public.job_runs where job = 'watcher'$q$) = 0);
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.check('027 management: reads every job''s lines',
  pg_temp.rows_of($q$select * from public.job_runs where job = 'fx_rates'$q$) >= 1
  and pg_temp.rows_of($q$select * from public.job_runs where job = 'watcher'$q$) = 1);
reset role;
select pg_temp.act_as_anon();
select pg_temp.check('027 signed out: reads no job lines',
  pg_temp.rows_or_refused('select * from public.job_runs') = 0);
reset role;

rollback to savepoint tighter_rights;

-- ================= Access matrix: every table, every role, every operation =================
-- Each statement runs and is then rolled back, so the matrix changes nothing.
-- Results: rows (worked on at least one row), none (no error, no rows),
-- refused (a permission, policy or rule error), blocked (none, refused or any
-- other error: nothing happened). A final check fails if a table, role or
-- operation is missing, so a new table cannot skip the matrix.

create temp table matrix_seen (tbl text, who text, op text);
grant all on matrix_seen to public;
insert into public.tasks (owner_id, title) values ('00000000-0000-0000-0000-00000000000a', 'Matrix sample task for management');

create function pg_temp.try(op text, q text) returns text language plpgsql as $$
declare n bigint;
begin
  begin
    if op = 'select' then
      execute format('select count(*) from (%s) s', q) into n;
    else
      execute q;
      get diagnostics n = row_count;
    end if;
    raise exception using errcode = 'P0099', message = n::text;  -- undo whatever happened
  exception
    when sqlstate 'P0099' then return case when sqlerrm::bigint > 0 then 'rows' else 'none' end;
    when insufficient_privilege or check_violation or raise_exception then return 'refused';
    when others then return 'error';
  end;
end $$;

create function pg_temp.m(tbl text, who text, op text, q text, expect text) returns void language plpgsql as $$
declare got text := pg_temp.try(op, q);
begin
  insert into matrix_seen values (tbl, who, op);
  perform pg_temp.check(format('matrix: %s, %s %s: %s', who, op, tbl, expect),
    case when expect = 'blocked' then got in ('none', 'refused', 'error') else got = expect end);
end $$;

-- One statement per table and operation, used for every role.
create temp table matrix_sql (tbl text, op text, q text);
grant select on matrix_sql to public;
insert into matrix_sql values
  ('activities', 'select', $q$select * from public.activities$q$),
  ('activities', 'insert', $q$insert into public.activities (engagement_id, type, date, title) values ('E1', 'note', current_date, 'Matrix sample')$q$),
  ('activities', 'update', $q$update public.activities set note = 'Matrix' where engagement_id = 'E1'$q$),
  ('activities', 'delete', $q$delete from public.activities$q$),
  ('allowed_users', 'select', $q$select * from public.allowed_users$q$),
  ('allowed_users', 'insert', $q$insert into public.allowed_users (email, name, role) values ('matrix.sample@gmail.com', 'Matrix Sample', 'team')$q$),
  ('allowed_users', 'update', $q$update public.allowed_users set name = name where email = 'team2.sample@gmail.com'$q$),
  ('allowed_users', 'delete', $q$delete from public.allowed_users$q$),
  ('audit_log', 'select', $q$select * from public.audit_log$q$),
  ('audit_log', 'insert', $q$insert into public.audit_log (table_name, record_id, action) values ('companies', gen_random_uuid(), 'insert')$q$),
  ('audit_log', 'update', $q$update public.audit_log set action = action$q$),
  ('audit_log', 'delete', $q$delete from public.audit_log$q$),
  ('candidates', 'select', $q$select * from public.candidates$q$),
  ('candidates', 'insert', $q$insert into public.candidates (name) values ('Matrix row sample')$q$),
  ('candidates', 'update', $q$update public.candidates set notes = 'Matrix'$q$),
  ('candidates', 'delete', $q$delete from public.candidates$q$),
  ('compliance_items', 'select', $q$select * from public.compliance_items$q$),
  ('compliance_items', 'insert', $q$insert into public.compliance_items (title) values ('Matrix row sample')$q$),
  ('compliance_items', 'update', $q$update public.compliance_items set notes = 'Matrix'$q$),
  ('compliance_items', 'delete', $q$delete from public.compliance_items$q$),
  ('ei_disbursements', 'select', $q$select * from public.ei_disbursements$q$),
  ('ei_disbursements', 'insert', $q$insert into public.ei_disbursements (investee, month, amount) values ('Matrix row sample', date '2026-05-01', 1)$q$),
  ('ei_disbursements', 'update', $q$update public.ei_disbursements set notes = 'Matrix'$q$),
  ('ei_disbursements', 'delete', $q$delete from public.ei_disbursements$q$),
  ('investor_conversations', 'select', $q$select * from public.investor_conversations$q$),
  ('investor_conversations', 'insert', $q$insert into public.investor_conversations (name) values ('Matrix row sample')$q$),
  ('investor_conversations', 'update', $q$update public.investor_conversations set notes = 'Matrix'$q$),
  ('investor_conversations', 'delete', $q$delete from public.investor_conversations$q$),
  ('companies', 'select', $q$select * from public.companies$q$),
  ('companies', 'insert', $q$insert into public.companies (name) values ('Matrix Sample Co')$q$),
  ('companies', 'update', $q$update public.companies set notes = 'Matrix' where id = 'C1'$q$),
  ('companies', 'delete', $q$delete from public.companies$q$),
  ('contacts', 'select', $q$select * from public.contacts$q$),
  ('contacts', 'insert', $q$insert into public.contacts (company_id, name) values ('C1', 'Matrix Contact Sample')$q$),
  ('contacts', 'update', $q$update public.contacts set role = 'Matrix' where company_id = 'C1'$q$),
  ('contacts', 'delete', $q$delete from public.contacts$q$),
  ('engagements', 'select', $q$select * from public.engagements$q$),
  ('engagements', 'insert', $q$insert into public.engagements (company_id, track, stage_id, owner_id, next_action)
     values ('C1', 'cb', (select id from public.stages where track = 'cb' and position = 1), '00000000-0000-0000-0000-00000000000b', 'Matrix step')$q$),
  ('engagements', 'update', $q$update public.engagements set summary = 'Matrix' where id = 'E1'$q$),
  ('engagements', 'delete', $q$delete from public.engagements$q$),
  ('feedback', 'select', $q$select * from public.feedback$q$),
  ('feedback', 'insert', $q$insert into public.feedback (page, message) values ('/matrix', 'Matrix sample')$q$),
  ('feedback', 'update', $q$update public.feedback set status = 'done'$q$),
  ('feedback', 'delete', $q$delete from public.feedback$q$),
  ('import_batches', 'select', $q$select * from public.import_batches$q$),
  ('import_batches', 'insert', $q$insert into public.import_batches (kind, file_name, row_count) values ('companies', 'matrix.csv', 1)$q$),
  ('import_batches', 'update', $q$update public.import_batches set updated_at = now()$q$),
  ('import_batches', 'delete', $q$delete from public.import_batches$q$),
  ('profiles', 'select', $q$select * from public.profiles$q$),
  ('profiles', 'insert', $q$insert into public.profiles (id, email, name) values (gen_random_uuid(), 'matrix.sample@gmail.com', 'Matrix')$q$),
  ('profiles', 'update', $q$update public.profiles set name = name where id = auth.uid()$q$),
  ('profiles', 'delete', $q$delete from public.profiles$q$),
  ('settings', 'select', $q$select * from public.settings$q$),
  ('settings', 'insert', $q$insert into public.settings (key, value, description) values ('matrix_key', '1', 'Matrix')$q$),
  ('settings', 'update', $q$update public.settings set description = description where key = 'stale_days'$q$),
  ('settings', 'delete', $q$delete from public.settings$q$),
  ('stages', 'select', $q$select * from public.stages$q$),
  ('stages', 'insert', $q$insert into public.stages (track, name, position) values ('cb', 'Matrix stage', 99)$q$),
  ('stages', 'update', $q$update public.stages set active = active where track = 'cb' and position = 1$q$),
  ('stages', 'delete', $q$delete from public.stages$q$),
  ('tasks', 'select', $q$select * from public.tasks$q$),
  ('tasks', 'insert', $q$insert into public.tasks (title) values ('Matrix task')$q$),
  ('tasks', 'update', $q$update public.tasks set tag = 'matrix' where owner_id = auth.uid()$q$),
  ('tasks', 'delete', $q$delete from public.tasks$q$),
  ('sheet_snapshots', 'select', $q$select * from public.sheet_snapshots$q$),
  ('sheet_snapshots', 'insert', $q$insert into public.sheet_snapshots (source, fy_start, as_of, rows, file_name)
     select 'financials', 2026, date '2026-08-28', data, 'matrix.csv' from fin_rows where name = 'fin'$q$),
  ('sheet_snapshots', 'update', $q$update public.sheet_snapshots set deleted_at = now() where deleted_at is null$q$),
  ('sheet_snapshots', 'delete', $q$delete from public.sheet_snapshots$q$),
  ('fx_rates', 'select', $q$select * from public.fx_rates$q$),
  ('fx_rates', 'insert', $q$insert into public.fx_rates (rate_date, rate) values (public.today_ist() - 400, 82)$q$),
  ('fx_rates', 'update', $q$update public.fx_rates set deleted_at = now()$q$),
  ('fx_rates', 'delete', $q$delete from public.fx_rates$q$),
  ('saved_views', 'select', $q$select * from public.saved_views$q$),
  ('saved_views', 'insert', $q$insert into public.saved_views (page, name, query) values ('/sem', 'Matrix view', 'view=list')$q$),
  ('saved_views', 'update', $q$update public.saved_views set name = name || ' (2)'$q$),
  ('saved_views', 'delete', $q$delete from public.saved_views$q$),
  ('module_visits', 'select', $q$select * from public.module_visits$q$),
  ('module_visits', 'insert', $q$insert into public.module_visits (module) values ('search')$q$),
  ('module_visits', 'update', $q$update public.module_visits set module = 'sem'$q$),
  ('module_visits', 'delete', $q$delete from public.module_visits$q$),
  ('ai_proposals', 'select', $q$select * from public.ai_proposals$q$),
  ('ai_proposals', 'insert', $q$insert into public.ai_proposals (type, payload, source_text, source_hash, model) values ('matrix_check', '{}', 'Matrix sample', repeat('9', 64), 'fake')$q$),
  ('ai_proposals', 'update', $q$update public.ai_proposals set status = 'rejected' where status = 'pending'$q$),
  ('ai_proposals', 'delete', $q$delete from public.ai_proposals$q$),
  ('ai_usage', 'select', $q$select * from public.ai_usage$q$),
  ('ai_usage', 'insert', $q$insert into public.ai_usage (user_id, feature, model) values (auth.uid(), 'matrix', 'fake')$q$),
  ('ai_usage', 'update', $q$update public.ai_usage set outcome = 'ok'$q$),
  ('ai_usage', 'delete', $q$delete from public.ai_usage$q$),
  ('agent_accounts', 'select', $q$select * from public.agent_accounts$q$),
  ('agent_accounts', 'insert', $q$insert into public.agent_accounts (email, job) values ('matrix.job.sample@gmail.com', 'fx_rates')$q$),
  ('agent_accounts', 'update', $q$update public.agent_accounts set note = 'Matrix'$q$),
  ('agent_accounts', 'delete', $q$delete from public.agent_accounts$q$),
  ('job_runs', 'select', $q$select * from public.job_runs$q$),
  ('job_runs', 'insert', $q$insert into public.job_runs (job, ok, message) values ('fx_rates', true, 'Matrix run')$q$),
  ('job_runs', 'update', $q$update public.job_runs set message = 'Matrix'$q$),
  ('job_runs', 'delete', $q$delete from public.job_runs$q$),
  ('external_sources', 'select', $q$select * from public.external_sources$q$),
  ('external_sources', 'insert', $q$insert into public.external_sources (name, area, url) values ('Matrix source', 'regulation', 'https://example.org/matrix.xml')$q$),
  ('external_sources', 'update', $q$update public.external_sources set notes = 'Matrix'$q$),
  ('external_sources', 'delete', $q$delete from public.external_sources$q$),
  ('source_status', 'select', $q$select * from public.source_status$q$),
  ('source_status', 'insert', $q$insert into public.source_status (source_id, items_last_run) values ('00000000-0000-0000-0000-0000000005a1', 1)$q$),
  ('source_status', 'update', $q$update public.source_status set items_last_run = 2$q$),
  ('source_status', 'delete', $q$delete from public.source_status$q$),
  ('watch_topics', 'select', $q$select * from public.watch_topics$q$),
  ('watch_topics', 'insert', $q$insert into public.watch_topics (topic, keywords, area) values ('Matrix topic', array['matrix'], 'finance')$q$),
  ('watch_topics', 'update', $q$update public.watch_topics set notes = 'Matrix'$q$),
  ('watch_topics', 'delete', $q$delete from public.watch_topics$q$),
  ('external_items', 'select', $q$select * from public.external_items$q$),
  ('external_items', 'insert', $q$insert into public.external_items (source_id, link, title) values ('00000000-0000-0000-0000-0000000005a1', 'https://example.org/matrix-item', 'Matrix item')$q$),
  ('external_items', 'update', $q$update public.external_items set relevant = true$q$),
  ('external_items', 'delete', $q$delete from public.external_items$q$),
  ('external_proposals', 'select', $q$select * from public.external_proposals$q$),
  ('external_proposals', 'insert', $q$insert into public.external_proposals (item_id, kind) values ('00000000-0000-0000-0000-0000000001e1', 'note')$q$),
  -- Since 026 a decision goes through decide_outside_proposal(); the matrix checks the right to update at all.
  ('external_proposals', 'update', $q$update public.external_proposals set decision_note = decision_note where status = 'pending'$q$),
  ('external_proposals', 'delete', $q$delete from public.external_proposals$q$),
  ('compliance_source_checks', 'select', $q$select * from public.compliance_source_checks$q$),
  ('compliance_source_checks', 'insert', $q$insert into public.compliance_source_checks (compliance_item_id, outcome) values ((select id from public.compliance_items limit 1), 'same')$q$),
  ('compliance_source_checks', 'update', $q$update public.compliance_source_checks set outcome = 'same'$q$),
  ('compliance_source_checks', 'delete', $q$delete from public.compliance_source_checks$q$);
update matrix_sql set q = replace(replace(q, '''E1''', '''00000000-0000-0000-0000-0000000e0001'''), '''C1''', '''00000000-0000-0000-0000-0000000c0001''');

-- Runs one role's row of the matrix. expects: 'table:op=result,...'.
create function pg_temp.run_matrix(who text, expects text) returns void language plpgsql as $$
declare r record; e text;
begin
  for r in select * from matrix_sql order by tbl, op loop
    e := substring(expects from (r.tbl || ':' || r.op || '=([a-z]+)'));
    if e is null then raise exception 'matrix: no expectation for % % %', who, r.op, r.tbl; end if;
    perform pg_temp.m(r.tbl, who, r.op, r.q, e);
  end loop;
end $$;

-- Management (a)
select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.run_matrix('management',
  'activities:select=rows activities:insert=rows activities:update=rows activities:delete=refused '
  'allowed_users:select=rows allowed_users:insert=rows allowed_users:update=rows allowed_users:delete=refused '
  'audit_log:select=rows audit_log:insert=refused audit_log:update=none audit_log:delete=refused '
  'companies:select=rows companies:insert=rows companies:update=rows companies:delete=refused '
  'contacts:select=rows contacts:insert=rows contacts:update=rows contacts:delete=refused '
  'engagements:select=rows engagements:insert=rows engagements:update=rows engagements:delete=refused '
  'feedback:select=rows feedback:insert=rows feedback:update=rows feedback:delete=refused '
  'import_batches:select=rows import_batches:insert=rows import_batches:update=rows import_batches:delete=refused '
  'profiles:select=rows profiles:insert=refused profiles:update=rows profiles:delete=refused '
  'settings:select=rows settings:insert=rows settings:update=rows settings:delete=refused '
  'stages:select=rows stages:insert=rows stages:update=rows stages:delete=refused '
  'tasks:select=rows tasks:insert=rows tasks:update=rows tasks:delete=refused '
  'candidates:select=rows candidates:insert=rows candidates:update=rows candidates:delete=refused '
  'compliance_items:select=rows compliance_items:insert=rows compliance_items:update=rows compliance_items:delete=refused '
  'ei_disbursements:select=rows ei_disbursements:insert=rows ei_disbursements:update=rows ei_disbursements:delete=refused '
  'investor_conversations:select=rows investor_conversations:insert=rows investor_conversations:update=rows investor_conversations:delete=refused '
  'sheet_snapshots:select=rows sheet_snapshots:insert=rows sheet_snapshots:update=rows sheet_snapshots:delete=refused '
  'fx_rates:select=rows fx_rates:insert=rows fx_rates:update=rows fx_rates:delete=refused '
  'saved_views:select=rows saved_views:insert=rows saved_views:update=rows saved_views:delete=refused '
  'module_visits:select=rows module_visits:insert=rows module_visits:update=blocked module_visits:delete=blocked '
  'ai_proposals:select=rows ai_proposals:insert=rows ai_proposals:update=rows ai_proposals:delete=refused '
  'ai_usage:select=rows ai_usage:insert=refused ai_usage:update=refused ai_usage:delete=refused '
  'agent_accounts:select=rows agent_accounts:insert=rows agent_accounts:update=rows agent_accounts:delete=refused '
  'job_runs:select=rows job_runs:insert=refused job_runs:update=refused job_runs:delete=refused '
  'external_sources:select=rows external_sources:insert=rows external_sources:update=rows external_sources:delete=refused '
  'source_status:select=rows source_status:insert=refused source_status:update=refused source_status:delete=refused '
  'watch_topics:select=rows watch_topics:insert=rows watch_topics:update=rows watch_topics:delete=refused '
  'external_items:select=rows external_items:insert=refused external_items:update=refused external_items:delete=refused '
  'external_proposals:select=rows external_proposals:insert=refused external_proposals:update=rows external_proposals:delete=refused '
  'compliance_source_checks:select=none compliance_source_checks:insert=refused compliance_source_checks:update=refused compliance_source_checks:delete=refused');
-- Management can read everyone's tasks but not change them.
select pg_temp.m('tasks', 'management', 'update', $q$update public.tasks set tag = 'matrix' where owner_id <> auth.uid()$q$, 'none');
reset role;

-- Team (b): owns company C1 and engagement E1, not E2.
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.run_matrix('team',
  'activities:select=rows activities:insert=rows activities:update=rows activities:delete=refused '
  'allowed_users:select=none allowed_users:insert=refused allowed_users:update=none allowed_users:delete=refused '
  'audit_log:select=none audit_log:insert=refused audit_log:update=none audit_log:delete=refused '
  'companies:select=rows companies:insert=rows companies:update=rows companies:delete=refused '
  'contacts:select=rows contacts:insert=rows contacts:update=rows contacts:delete=refused '
  'engagements:select=rows engagements:insert=rows engagements:update=rows engagements:delete=refused '
  'feedback:select=rows feedback:insert=rows feedback:update=none feedback:delete=refused '
  'import_batches:select=none import_batches:insert=refused import_batches:update=none import_batches:delete=refused '
  'profiles:select=rows profiles:insert=refused profiles:update=rows profiles:delete=refused '
  'settings:select=rows settings:insert=refused settings:update=none settings:delete=refused '
  'stages:select=rows stages:insert=refused stages:update=none stages:delete=refused '
  'tasks:select=rows tasks:insert=rows tasks:update=rows tasks:delete=refused '
  'candidates:select=none candidates:insert=refused candidates:update=none candidates:delete=refused '
  'compliance_items:select=none compliance_items:insert=refused compliance_items:update=none compliance_items:delete=refused '
  'ei_disbursements:select=none ei_disbursements:insert=refused ei_disbursements:update=none ei_disbursements:delete=refused '
  'investor_conversations:select=none investor_conversations:insert=refused investor_conversations:update=none investor_conversations:delete=refused '
  'sheet_snapshots:select=rows sheet_snapshots:insert=refused sheet_snapshots:update=none sheet_snapshots:delete=refused '
  'fx_rates:select=rows fx_rates:insert=refused fx_rates:update=none fx_rates:delete=refused '
  'saved_views:select=rows saved_views:insert=rows saved_views:update=rows saved_views:delete=refused '
  'module_visits:select=none module_visits:insert=rows module_visits:update=blocked module_visits:delete=blocked '
  'ai_proposals:select=rows ai_proposals:insert=rows ai_proposals:update=rows ai_proposals:delete=refused '
  'ai_usage:select=rows ai_usage:insert=refused ai_usage:update=refused ai_usage:delete=refused '
  'agent_accounts:select=none agent_accounts:insert=refused agent_accounts:update=none agent_accounts:delete=refused '
  'job_runs:select=rows job_runs:insert=refused job_runs:update=refused job_runs:delete=refused '
  'external_sources:select=none external_sources:insert=refused external_sources:update=none external_sources:delete=refused '
  'source_status:select=none source_status:insert=refused source_status:update=refused source_status:delete=refused '
  'watch_topics:select=none watch_topics:insert=refused watch_topics:update=none watch_topics:delete=refused '
  'external_items:select=none external_items:insert=refused external_items:update=refused external_items:delete=refused '
  'external_proposals:select=none external_proposals:insert=refused external_proposals:update=none external_proposals:delete=refused '
  'compliance_source_checks:select=none compliance_source_checks:insert=refused compliance_source_checks:update=refused compliance_source_checks:delete=refused');
-- What the team cannot touch: other people's records.
select pg_temp.m('activities', 'team', 'insert', $q$insert into public.activities (engagement_id, type, date, title) values ('00000000-0000-0000-0000-0000000e0002', 'note', current_date, 'x')$q$, 'refused');
select pg_temp.m('activities', 'team', 'select', $q$select * from public.activities where engagement_id is null or type = 'investor'$q$, 'none');
select pg_temp.m('companies', 'team', 'update', $q$update public.companies set notes = 'x' where owner_id is distinct from auth.uid()$q$, 'none');
select pg_temp.m('contacts', 'team', 'update', $q$update public.contacts set role = 'x' where company_id in (select id from public.companies where owner_id is distinct from auth.uid())$q$, 'none');
select pg_temp.m('engagements', 'team', 'update', $q$update public.engagements set summary = 'x' where owner_id is distinct from auth.uid()$q$, 'none');
select pg_temp.m('engagements', 'team', 'insert', $q$insert into public.engagements (company_id, track, stage_id, owner_id, next_action)
  values ('00000000-0000-0000-0000-0000000c0001', 'cb', (select id from public.stages where track = 'cb' and position = 1), '00000000-0000-0000-0000-00000000000c', 'x')$q$, 'refused');
select pg_temp.m('feedback', 'team', 'select', $q$select * from public.feedback where created_by <> auth.uid()$q$, 'none');
select pg_temp.m('profiles', 'team', 'update', $q$update public.profiles set name = 'x' where id <> auth.uid()$q$, 'none');
select pg_temp.m('tasks', 'team', 'select', $q$select * from public.tasks where owner_id <> auth.uid()$q$, 'none');
select pg_temp.m('tasks', 'team', 'update', $q$update public.tasks set tag = 'x' where owner_id <> auth.uid()$q$, 'none');
select pg_temp.m('sheet_snapshots', 'team', 'select', $q$select * from public.sheet_snapshots where source = 'statement_of_accounts'$q$, 'none');
reset role;

-- People with no access: nothing happens, whatever they try.
create function pg_temp.blocked_matrix(who text) returns void language plpgsql as $$
declare r record;
begin
  for r in select * from matrix_sql order by tbl, op loop
    perform pg_temp.m(r.tbl, who, r.op, r.q, 'blocked');
  end loop;
end $$;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.blocked_matrix('left the company');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.blocked_matrix('outsider');
reset role;
select pg_temp.act_as_anon();
select pg_temp.blocked_matrix('signed out');
reset role;
-- The rate job (f): blocked everywhere except adding a run line; its one
-- kind of rate row is checked on its own (the shared statement is not one).
-- Today's sample euro rate is archived first so the job's row is not a duplicate.
update public.fx_rates set deleted_at = now() where base = 'EUR' and rate_date = public.today_ist();
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
do $$
declare r record;
begin
  for r in select * from matrix_sql order by tbl, op loop
    perform pg_temp.m(r.tbl, 'rate job', r.op, r.q, case when r.tbl = 'job_runs' and r.op = 'insert' then 'rows' else 'blocked' end);
  end loop;
end $$;
select pg_temp.m('fx_rates', 'rate job', 'insert', format($q$insert into public.fx_rates (rate_date, base, rate, source, reference_date)
  values (%L, 'EUR', 98, 'Frankfurter (frankfurter.dev)', %L)$q$, public.today_ist(), public.today_ist()), 'rows');
reset role;
-- The watcher (...10): reads sources and topics, adds items, proposals and
-- status lines; blocked everywhere else.
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
do $$
declare r record;
begin
  for r in select * from matrix_sql order by tbl, op loop
    perform pg_temp.m(r.tbl, 'watch job', r.op, r.q,
      case when (r.tbl, r.op) in (('external_sources', 'select'), ('watch_topics', 'select'), ('source_status', 'insert'),
                                  ('external_items', 'insert'), ('external_proposals', 'insert')) then 'rows' else 'blocked' end);
  end loop;
end $$;
reset role;

select pg_temp.check('matrix: every table is checked for read, insert, update and delete by every role',
  not exists (
    select 1
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
    cross join (values ('management'), ('team'), ('left the company'), ('outsider'), ('signed out'), ('rate job'), ('watch job')) w(who)
    cross join (values ('select'), ('insert'), ('update'), ('delete')) o(op)
    where n.nspname = 'public' and c.relkind = 'r'
      and not exists (select 1 from matrix_seen m where m.tbl = c.relname and m.who = w.who and m.op = o.op)));
select pg_temp.check('matrix: changed nothing',
  not exists (select 1 from public.companies where name = 'Matrix Sample Co')
  and not exists (select 1 from public.tasks where tag = 'matrix'));

-- Every foreign key has an index, so joins and access rules stay fast as tables grow.
select pg_temp.check('every foreign key column has an index',
  not exists (
    select 1 from pg_constraint c
    join pg_class t on t.oid = c.conrelid
    join pg_namespace n on n.oid = t.relnamespace
    where c.contype = 'f' and n.nspname = 'public'
      and not exists (select 1 from pg_index i where i.indrelid = c.conrelid and i.indkey[0] = c.conkey[1])));

-- ================= Access matrix: every view and every function, every role =================
-- Views: one read per role. Functions: one call per role, with arguments that
-- would work for someone allowed to use it. Results for functions: rows (gave
-- back something), none (gave back nothing), denied (a permission error),
-- error (any other error, such as a bad argument or a trigger function called
-- directly). blocked means anything but rows; allowed means anything but
-- denied. Each call is rolled back. Final checks fail if a view or function is
-- missing, so a new one cannot skip the matrix.

create temp table vf_seen (kind text, name text, who text);
grant all on vf_seen to public;

create function pg_temp.call(q text) returns text language plpgsql as $$
declare n bigint;
begin
  begin
    execute format('select count(*) from (%s) s', q) into n;
    raise exception using errcode = 'P0099', message = n::text;
  exception
    when sqlstate 'P0099' then return case when sqlerrm::bigint > 0 then 'rows' else 'none' end;
    when insufficient_privilege then return 'denied';
    when others then return 'error';
  end;
end $$;

create function pg_temp.vf(kind text, name text, who text, q text, expect text) returns void language plpgsql as $$
declare got text := pg_temp.call(q);
begin
  insert into vf_seen values (kind, name, who);
  if expect = '?' then raise notice 'GOT % % % = %', kind, name, who, got; return; end if;
  perform pg_temp.check(format('matrix: %s, %s %s: %s', who, kind, name, expect),
    case expect when 'blocked' then got <> 'rows' when 'allowed' then got <> 'denied' else got = expect end);
end $$;

-- name, query, then the expected result for management, team, left the
-- company, outsider, signed out.
create temp table vf_sql (kind text, name text, q text, mg text, tm text, lv text, os text, an text, rj text, wj text);
grant select on vf_sql to public;
insert into vf_sql (kind, name, q) select 'view', c.relname, format('select * from public.%I', c.relname)
  from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm');
insert into vf_sql (kind, name, q) values
  ('function', 'activity_ends_at', $q$select x from public.activity_ends_at(current_date, '10:00', '11:00') x where x is not null$q$),
  ('function', 'activity_starts_at', $q$select x from public.activity_starts_at(current_date, '10:00') x where x is not null$q$),
  ('function', 'add_standard_triggers', $q$select * from public.add_standard_triggers('public.tasks')$q$),
  ('function', 'backup_rows', $q$select x from public.backup_rows('companies', 0, 10) x where x is not null$q$),
  ('function', 'backup_tables', $q$select * from public.backup_tables()$q$),
  ('function', 'can_edit_company', $q$select 1 where public.can_edit_company('00000000-0000-0000-0000-0000000c0001')$q$),
  ('function', 'can_edit_engagement', $q$select 1 where public.can_edit_engagement('00000000-0000-0000-0000-0000000e0001')$q$),
  ('function', 'change_engagement_stage', $q$select * from public.change_engagement_stage('00000000-0000-0000-0000-0000000e0001',
     (select id from public.stages where track = 'cb' and position = 2), 'Matrix check')$q$),
  ('function', 'company_name_key', $q$select x from public.company_name_key('Sample Co Pvt Ltd') x where x is not null$q$),
  ('function', 'company_name_plain', $q$select x from public.company_name_plain('Sample Co Pvt Ltd') x where x is not null$q$),
  ('function', 'compliance_due_state', $q$select x from public.compliance_due_state(current_date, 'open', current_date, 7) x where x is not null$q$),
  ('function', 'export_rows', $q$select x from public.export_rows('companies', array['00000000-0000-0000-0000-0000000c0001']::uuid[], 'csv', '') x where x is not null$q$),
  ('function', 'figures_disagree', $q$select 1 where public.figures_disagree(1, 2)$q$),
  ('function', 'freshness_of', $q$select x from public.freshness_of(now(), null, false, now(), 7, 14) x where x is not null$q$),
  ('function', 'fy_start_year', $q$select x from public.fy_start_year(current_date) x where x is not null$q$),
  ('function', 'health_check', $q$select 1 where public.health_check()$q$),
  ('function', 'import_check', $q$select x from public.import_check('companies', '[{"row": 2, "name": "Matrix Sample Co"}]') x where x is not null$q$),
  ('function', 'import_issue', $q$select x from public.import_issue(2, 'name', 'missing', '') x where x is not null$q$),
  ('function', 'import_owner', $q$select x from public.import_owner('team.sample@gmail.com') x where x is not null$q$),
  ('function', 'import_rows', $q$select x from public.import_rows('companies', 'matrix.csv', '[{"row": 2, "name": "Matrix Sample Co"}]', true) x where x is not null$q$),
  ('function', 'import_touch_time', $q$select x from public.import_touch_time(current_date) x where x is not null$q$),
  ('function', 'is_management', $q$select 1 where public.is_management()$q$),
  ('function', 'is_member', $q$select 1 where public.is_member()$q$),
  ('function', 'log_export', $q$select * from public.log_export('companies', 'csv', 1, '')$q$),
  ('function', 'monthly_check', $q$select x from public.monthly_check() x where x is not null$q$),
  ('function', 'my_role', $q$select x from public.my_role() x where x is not null$q$),
  ('function', 'note_visit', $q$select * from public.note_visit('search')$q$),
  ('function', 'reassign_counts', $q$select * from public.reassign_counts('00000000-0000-0000-0000-00000000000b') r
     where r.companies + r.engagements + r.investors + r.candidates + r.compliance > 0$q$),
  ('function', 'reassign_owner', $q$select x from public.reassign_owner('00000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-00000000000c',
     (select (r.companies + r.engagements + r.investors + r.candidates + r.compliance)::int from public.reassign_counts('00000000-0000-0000-0000-00000000000b') r)) x where x > 0$q$),
  ('function', 'search_all', $q$select * from public.search_all('Sample')$q$),
  ('function', 'search_escape', $q$select x from public.search_escape('50%') x where x is not null$q$),
  ('function', 'search_snippet', $q$select x from public.search_snippet('A sample note', 'sample') x where x is not null$q$),
  ('function', 'similar_companies', $q$select * from public.similar_companies('Sample', null)$q$),
  ('function', 'snapshot_rows_problem', $q$select * from public.snapshot_rows_problem('financials', '[]', 2026, current_date)$q$),
  ('function', 'today_ist', $q$select x from public.today_ist() x where x is not null$q$),
  ('function', 'undo_import', $q$select * from public.undo_import(gen_random_uuid(), 1)$q$),
  ('function', 'ai_day_start', $q$select x from public.ai_day_start() x where x is not null$q$),
  ('function', 'ai_start', $q$select * from public.ai_start('matrix_check')$q$),
  ('function', 'ai_finish', $q$select * from public.ai_finish(gen_random_uuid(), 1, 'ok', 1)$q$),
  ('function', 'ai_decided', $q$select x from public.ai_decided('{}', 'activity', 'accepted', null) x where x is not null$q$),
  ('function', 'ai_final_status', $q$select x from public.ai_final_status('{"groups": {}}', '{}') x where x is not null$q$),
  ('function', 'ai_lock_proposal', $q$select * from public.ai_lock_proposal(gen_random_uuid())$q$),
  ('function', 'ai_apply_group', $q$select * from public.ai_apply_group(gen_random_uuid(), 'activity', '{}')$q$),
  ('function', 'ai_reject_group', $q$select * from public.ai_reject_group(gen_random_uuid())$q$),
  ('function', 'is_agent_for', $q$select 1 where public.is_agent_for('fx_rates')$q$),
  ('function', 'fx_job_source', $q$select x from public.fx_job_source() x where x is not null$q$),
  ('function', 'watcher_housekeeping', $q$select * from public.watcher_housekeeping()$q$),
  ('function', 'source_quiet_allowance', $q$select x from public.source_quiet_allowance('daily') x where x is not null$q$),
  ('function', 'watcher_ai_mode', $q$select x from public.watcher_ai_mode() x where x is not null$q$),
  ('function', 'watcher_mark_item', $q$select x from public.watcher_mark_item(gen_random_uuid(), true) x where x is not null$q$),
  ('function', 'regex_quote', $q$select x from public.regex_quote('a.b') x where x is not null$q$),
  ('function', 'watcher_match_text', $q$select x from public.watcher_match_text('GST') x$q$),
  ('function', 'decide_outside_proposal', $q$select x from public.decide_outside_proposal(gen_random_uuid(), 'reject') x$q$),
  ('function', 'outside_note_line', $q$select x from public.outside_note_line('a', 'b') x$q$),
  ('function', 'watcher_compliance_sources', $q$select * from public.watcher_compliance_sources()$q$),
  ('function', 'watcher_record_compliance_check', $q$select x from public.watcher_record_compliance_check(gen_random_uuid(), array['1 May 2027']) x$q$);
-- Trigger functions can only run as triggers: nobody can call one directly.
-- Event trigger functions too, such as the one Supabase adds to public when a
-- project turns on "Enable RLS on new tables automatically".
insert into vf_sql (kind, name, q, mg, tm, lv, os, an)
select 'function', p.proname, format('select * from public.%I()', p.proname), 'blocked', 'blocked', 'blocked', 'blocked', 'blocked'
from pg_proc p where p.pronamespace = 'public'::regnamespace and p.prorettype in ('trigger'::regtype, 'event_trigger'::regtype);

-- fx_current always gives back one line; it is empty for anyone who may not read rates.
update vf_sql set q = 'select * from public.fx_current where rate is not null' where name = 'fx_current';

-- Views. Management reads all of them; a few hold nothing for the fixtures
-- (allowed: read without error). The team reads the shared modules and
-- nothing from the management ones. Nobody else reads anything; signed-out
-- visitors are refused outright (migration 019).
update vf_sql set mg = 'rows', tm = 'none', lv = 'none', os = 'none', an = 'denied' where kind = 'view';
update vf_sql set tm = 'rows' where kind = 'view' and name in (
  'activity_list', 'archived_records', 'company_summary', 'engagement_freshness', 'engagement_list',
  'feedback_list', 'financials_deals', 'financials_monthly', 'financials_summary', 'financials_units',
  'fx_current', 'snapshot_current', 'snapshot_values', 'task_list', 'today_tasks');
update vf_sql set mg = 'allowed' where kind = 'view' and name in
  ('dash_deals_needing_action', 'today_meetings_without_notes', 'today_stale_engagements');
update vf_sql set tm = 'allowed' where kind = 'view' and name in ('today_meetings_without_notes', 'today_stale_engagements');

-- Functions that only work things out from their arguments and read no
-- table: anyone signed in may call them; they reveal nothing.
update vf_sql set mg = 'rows', tm = 'rows', lv = 'rows', os = 'rows', an = 'denied' where kind = 'function' and name in (
  'activity_ends_at', 'activity_starts_at', 'company_name_key', 'company_name_plain', 'compliance_due_state',
  'figures_disagree', 'freshness_of', 'fy_start_year', 'import_issue', 'import_touch_time', 'search_escape',
  'search_snippet', 'snapshot_rows_problem', 'today_ist', 'ai_day_start', 'ai_decided', 'ai_final_status');
-- Management only (the function refuses everyone else).
update vf_sql set mg = 'rows', tm = 'denied', lv = 'denied', os = 'denied', an = 'denied' where kind = 'function' and name in (
  'backup_rows', 'backup_tables', 'export_rows', 'import_check', 'import_rows', 'log_export', 'monthly_check',
  'reassign_counts', 'reassign_owner');
-- undo_import: management passes the check and is told the batch is unknown.
update vf_sql set mg = 'error', tm = 'denied', lv = 'denied', os = 'denied', an = 'denied' where name = 'undo_import';
-- Members only: the team member owns the sample engagement.
update vf_sql set mg = 'rows', tm = 'rows', lv = 'denied', os = 'denied', an = 'denied' where name in ('change_engagement_stage', 'note_visit');
-- AI calls: members start one (AI is on); finishing an unknown call is refused as not found.
update vf_sql set mg = 'rows', tm = 'rows', lv = 'denied', os = 'denied', an = 'denied' where name = 'ai_start';
update vf_sql set mg = 'error', tm = 'error', lv = 'denied', os = 'denied', an = 'denied' where name = 'ai_finish';
-- Paste to update: members are told an unknown proposal is not found; others are refused.
update vf_sql set mg = 'error', tm = 'error', lv = 'denied', os = 'denied', an = 'denied'
  where name in ('ai_lock_proposal', 'ai_apply_group', 'ai_reject_group');
-- Answers about the caller, or reads through row level security: members get
-- an answer, others get nothing.
update vf_sql set mg = 'rows', tm = 'rows', lv = 'none', os = 'none', an = 'denied' where name in
  ('can_edit_company', 'can_edit_engagement', 'is_member', 'my_role', 'search_all', 'similar_companies');
update vf_sql set mg = 'rows', tm = 'none', lv = 'none', os = 'none', an = 'denied' where name in ('is_management', 'import_owner');
-- Only for building the database; nobody signed in can call it.
update vf_sql set mg = 'denied', tm = 'denied', lv = 'denied', os = 'denied', an = 'denied' where name = 'add_standard_triggers';
-- The health check is open to everyone, signed out included.
update vf_sql set mg = 'rows', tm = 'rows', lv = 'rows', os = 'rows', an = 'rows' where name = 'health_check';
-- 022: the job's source text reads nothing; is_agent_for answers about the caller.
update vf_sql set mg = 'rows', tm = 'rows', lv = 'rows', os = 'rows', an = 'denied' where name in ('fx_job_source', 'source_quiet_allowance');
update vf_sql set mg = 'none', tm = 'none', lv = 'none', os = 'none', an = 'denied' where name = 'is_agent_for';
-- The rate job (f) is an outsider everywhere, except that it is the rate job.
-- 023: the clean-up is for management and the watcher only.
update vf_sql set mg = 'rows', tm = 'denied', lv = 'denied', os = 'denied', an = 'denied' where name = 'watcher_housekeeping';
update vf_sql set rj = os;
update vf_sql set rj = 'rows' where name = 'is_agent_for';
-- The watcher (...10) is an outsider too, except for its job: it reads
-- sources (so source_health has rows for it) and may run the clean-up.
update vf_sql set wj = os;
update vf_sql set wj = 'rows' where name in ('source_health', 'watcher_housekeeping');
-- 025: the watcher's AI mode (management and the watcher), marking its own items (watcher only),
-- finishing an AI call (the watcher is told an unknown call is not found), a pure helper, and the
-- matching rules (nobody: they run only inside the items trigger).
update vf_sql set mg = 'rows', tm = 'denied', lv = 'denied', os = 'denied', an = 'denied', rj = 'denied', wj = 'rows' where name = 'watcher_ai_mode';
update vf_sql set mg = 'denied', tm = 'denied', lv = 'denied', os = 'denied', an = 'denied', rj = 'denied', wj = 'rows' where name = 'watcher_mark_item';
update vf_sql set mg = 'rows', tm = 'rows', lv = 'rows', os = 'rows', an = 'denied', rj = 'rows', wj = 'rows' where name = 'regex_quote';
update vf_sql set mg = 'denied', tm = 'denied', lv = 'denied', os = 'denied', an = 'denied', rj = 'denied', wj = 'denied' where name = 'watcher_match_text';
update vf_sql set wj = 'error' where name = 'ai_finish';
-- 026: deciding is for management (an unknown suggestion is not found); the note helper runs only
-- inside it; the compliance links and recording a check are for the watcher only (an unknown item is
-- refused as not found). The two new views hold nothing for the fixtures.
update vf_sql set mg = 'error', tm = 'denied', lv = 'denied', os = 'denied', an = 'denied', rj = 'denied', wj = 'denied' where name = 'decide_outside_proposal';
update vf_sql set mg = 'denied', tm = 'denied', lv = 'denied', os = 'denied', an = 'denied', rj = 'denied', wj = 'denied' where name = 'outside_note_line';
update vf_sql set mg = 'denied', tm = 'denied', lv = 'denied', os = 'denied', an = 'denied', rj = 'denied', wj = 'allowed' where name = 'watcher_compliance_sources';
update vf_sql set mg = 'denied', tm = 'denied', lv = 'denied', os = 'denied', an = 'denied', rj = 'denied', wj = 'error' where name = 'watcher_record_compliance_check';
update vf_sql set mg = 'allowed' where kind = 'view' and name in ('compliance_check_latest', 'outside_changes_by_week');

create function pg_temp.run_vf(who text, col text) returns void language plpgsql as $$
declare r record; e text;
begin
  for r in select * from vf_sql order by kind, name loop
    e := to_jsonb(r) ->> col;
    if e is null then raise exception 'matrix: no expectation for % % %', who, r.kind, r.name; end if;
    perform pg_temp.vf(r.kind, r.name, who, r.q, e);
  end loop;
end $$;

select pg_temp.act_as('00000000-0000-0000-0000-00000000000a');
select pg_temp.run_vf('management', 'mg');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000b');
select pg_temp.run_vf('team', 'tm');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000d');
select pg_temp.run_vf('left the company', 'lv');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000e');
select pg_temp.run_vf('outsider', 'os');
reset role;
select pg_temp.act_as_anon();
select pg_temp.run_vf('signed out', 'an');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-00000000000f');
select pg_temp.run_vf('rate job', 'rj');
reset role;
select pg_temp.act_as('00000000-0000-0000-0000-000000000010');
select pg_temp.run_vf('watch job', 'wj');
reset role;

select pg_temp.check('matrix: every view is read by every role',
  not exists (
    select 1 from pg_class c
    cross join (values ('management'), ('team'), ('left the company'), ('outsider'), ('signed out'), ('rate job'), ('watch job')) w(who)
    where c.relnamespace = 'public'::regnamespace and c.relkind in ('v', 'm')
      and not exists (select 1 from vf_seen s where s.kind = 'view' and s.name = c.relname and s.who = w.who)));
select pg_temp.check('matrix: every function is called by every role',
  not exists (
    select 1 from pg_proc p
    cross join (values ('management'), ('team'), ('left the company'), ('outsider'), ('signed out'), ('rate job'), ('watch job')) w(who)
    where p.pronamespace = 'public'::regnamespace
      and not exists (select 1 from vf_seen s where s.kind = 'function' and s.name = p.proname and s.who = w.who)));
select pg_temp.check('matrix: views and functions changed nothing',
  not exists (select 1 from public.companies where name = 'Matrix Sample Co'));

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
