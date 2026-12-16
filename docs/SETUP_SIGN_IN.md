# Setting up Google sign-in

ECube uses personal Gmail accounts, so sign-in uses a Google OAuth app with an **External** audience. Do these steps once per Supabase project (test first, then live), signed in as the **admin Gmail account**.

## 1. Google Cloud: create the OAuth client

1. Go to console.cloud.google.com and create a project named `ecube-workspace`.
2. Open **Google Auth Platform** (APIs & Services → OAuth consent screen). Choose audience **External**.
   - App name: ECube Workspace. Support email: the admin Gmail account.
   - Scopes: only `openid`, `email` and `profile`. Do not add any other scope.
3. While testing, add each pilot user's Gmail address under **Test users**. When the pilot starts, click **Publish app**. With only the basic scopes, Google does not require an app review.
4. Under **Clients**, create an **OAuth client ID** of type **Web application**.
   - Authorised redirect URI: `https://<project-ref>.supabase.co/auth/v1/callback` (copy the exact address from Supabase, step 2).
5. Keep the client ID and client secret for step 2. Do not put them in the repository.

## 2. Supabase: turn on Google

1. Supabase dashboard → **Authentication** → **Sign In / Providers** → **Google**. Turn it on and paste the client ID and secret.
2. **Authentication** → **URL Configuration**:
   - Site URL: the live address (for test: `http://localhost:5173`).
   - Redirect URLs: add `http://localhost:5173`, the Cloudflare Pages preview pattern and the live address. The exact values for each project are in the table in `docs/DEPLOYMENT.md`, section 3.
3. Apply migrations 001 to 005 (see `RUNNING_MIGRATIONS.md`).

## 3. Add the users

In the SQL editor (or the admin screen once it exists), add each person with their exact Gmail address, in lower case:

```sql
insert into public.allowed_users (email, name, role) values
  ('someone@gmail.com', 'Someone', 'management');
```

Only people on this list can create an account. Anyone else who tries sees: "This Google account is not on the ECube Workspace list."

## 4. Check

- A listed email signs in and lands on the home page.
- An unlisted Gmail account is refused with the plain message, and no row appears in **Authentication → Users**.
- A team user who types a management address (for example `/investors`) is sent home with a note.

## When someone leaves

1. Archive their row in `allowed_users` (set `deleted_at`). Their data access stops at once, even if they are still signed in, because every access check reads this list.
2. Reassign their records (admin screen, Prompt 8).
3. End their open sessions: in **Authentication → Users**, open their user and **sign them out** (log out of all sessions). **Never delete the user**: their profile and the records they created are linked to it, so deleting fails for anyone who created records, and otherwise removes their profile for good (the Workspace never hard-deletes).
