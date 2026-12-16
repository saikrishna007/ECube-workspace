-- Made-up people for the clickable demo's sample database (local only).
-- Two managers and two team members, so the boards have more than one lane.
insert into public.allowed_users (email, name, role) values
  ('meera.sample@gmail.com', 'Meera Iyer', 'management'),
  ('nikhil.sample@gmail.com', 'Nikhil Rao', 'management'),
  ('rohan.sample@gmail.com', 'Rohan Mehta', 'team'),
  ('kavya.sample@gmail.com', 'Kavya Nair', 'team');
insert into auth.users (id, email) values
  ('00000000-0000-0000-0000-00000000000a', 'meera.sample@gmail.com'),
  ('00000000-0000-0000-0000-00000000000c', 'nikhil.sample@gmail.com'),
  ('00000000-0000-0000-0000-00000000000b', 'rohan.sample@gmail.com'),
  ('00000000-0000-0000-0000-00000000000d', 'kavya.sample@gmail.com');
-- The local PostgREST signs in as this role (local only, never on Supabase).
do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'authenticator') then
    create role authenticator login password 'local-only' noinherit;
  end if;
end $$;
grant anon, authenticated to authenticator;
