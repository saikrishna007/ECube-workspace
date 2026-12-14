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
