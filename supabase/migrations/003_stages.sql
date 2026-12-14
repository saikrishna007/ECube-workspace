-- 003 Pipeline stages, one row per stage per track.
-- Keeping stages in a table means renaming or adding a stage needs no code change.
-- is_terminal marks stages where a deal is finished (no stale flag, not in open pipeline).

create type public.engagement_track as enum ('cb', 'sem');

create table public.stages (
  id uuid primary key default gen_random_uuid(),
  track public.engagement_track not null,
  name text not null,
  position smallint not null,
  is_terminal boolean not null default false,
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by uuid references auth.users (id),
  deleted_at timestamptz,
  constraint stages_name_not_blank check (btrim(name) <> ''),
  constraint stages_position_positive check (position > 0)
);
create unique index stages_track_name on public.stages (track, lower(name)) where deleted_at is null;
create unique index stages_track_position on public.stages (track, position) where deleted_at is null;
select public.add_standard_triggers('public.stages');

alter table public.stages enable row level security;

create policy "members read stages"
  on public.stages for select to authenticated
  using (public.is_member());

create policy "management adds stages"
  on public.stages for insert to authenticated
  with check (public.is_management());

create policy "management edits stages"
  on public.stages for update to authenticated
  using (public.is_management())
  with check (public.is_management());

insert into public.stages (track, name, position, is_terminal) values
  ('cb', 'Prospect', 1, false),
  ('cb', 'Discussion', 2, false),
  ('cb', 'Proposal', 3, false),
  ('cb', 'Active', 4, false),
  ('cb', 'Completed', 5, true),
  -- SEM list taken from the demo; the full list is still to be confirmed with the SPOC.
  ('sem', 'Prospect', 1, false),
  ('sem', 'Discussion', 2, false),
  ('sem', 'Active', 3, false);
