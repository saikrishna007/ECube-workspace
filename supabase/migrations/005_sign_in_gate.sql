-- 005 Sign-in gate.
-- Supabase creates a row in auth.users the first time someone signs in with
-- Google. This trigger refuses that row unless the email is on the live
-- allowed list, so an unlisted Gmail account never gets an account at all.
-- For listed emails it creates the profile, using the name management entered.
--
-- People who already have an account but were later archived are not stopped
-- here (their auth.users row already exists). They are stopped by the access
-- helpers: my_role() returns null, so every policy refuses them.

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  listed public.allowed_users%rowtype;
begin
  select * into listed
  from public.allowed_users
  where email = lower(btrim(new.email))
    and deleted_at is null;

  if not found then
    -- The app recognises this text and shows a plain message instead.
    raise exception 'ECUBE_EMAIL_NOT_ALLOWED'
      using hint = 'This email is not on the ECube Workspace allowed list.';
  end if;

  insert into public.profiles (id, email, name)
  values (new.id, listed.email, listed.name)
  on conflict (id) do nothing;

  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();
