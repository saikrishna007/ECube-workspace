-- 011 Indexes for Release 1 hardening. No change to data or access.
--
-- Every foreign key gets an index (a database check in rls_checks.sql keeps
-- it that way), and the columns list screens filter or sort on get one where
-- the table can grow.

-- created_by: used by access rules (feedback, tasks), by the meeting views
-- (who is responsible when there is no engagement) and by history joins.
create index activities_created_by on public.activities (created_by);
create index allowed_users_created_by on public.allowed_users (created_by);
create index companies_created_by on public.companies (created_by);
create index contacts_created_by on public.contacts (created_by);
create index engagements_created_by on public.engagements (created_by);
create index feedback_created_by on public.feedback (created_by);
create index import_batches_created_by on public.import_batches (created_by);
create index profiles_created_by on public.profiles (created_by);
create index settings_created_by on public.settings (created_by);
create index stages_created_by on public.stages (created_by);
create index tasks_created_by on public.tasks (created_by);

-- Admin history lists by table, newest first.
create index audit_log_table_changed_at on public.audit_log (table_name, changed_at desc);

-- Today and Personal tasks: open tasks by owner and due date.
create index tasks_owner_due on public.tasks (owner_id, due_date) where deleted_at is null;

-- Boards and lists: live engagements by track and stage.
create index engagements_track_stage on public.engagements (track, stage_id) where deleted_at is null;
