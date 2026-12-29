# Go-live checklist

From nothing to the Workspace in use, in order. Each step says who does it, about how long it takes, and where the detailed clicks are. Tick each box when done. Status on 29 Dec 2026: steps 1 to 4 done and the first manager signed in on live (admin Gmail; both Supabase projects with the database; Google sign-in; the site live at ecube-workspace.pages.dev); the repository is public by decision until real data (step 9).

**Never paste a password, a database address or a secret key into a chat, a document or this repository.** Keep them in a password manager. The Supabase project URL and anon (public) key are public by design, but they are not needed in chat either.

## 1. Admin Gmail account (ECube, 10 minutes)

- [x] Create one new Gmail account just for the Workspace (for example a name like `ecube.workspace.admin`). It will own every service below.
- [x] Turn on two-step verification. Add a second ECube person's phone or email as the recovery contact.
- [ ] Record who holds it in `docs/KNOWLEDGE_TRANSFER.md`, section 2, once the repository is private (step 9). Until then keep the address in the password manager only.

## 2. Supabase: two projects (ECube, 20 minutes)

**Done 28 Dec 2026.** Both projects in Mumbai; all access checks passed on ecube-test; the fingerprints match (ALL `24d2ac6e29a…`: 30 tables, 40 views, 86 functions, 82 policies, 93 triggers, 125 indexes).

Details: `docs/DEPLOYMENT.md`, sections 1 and 2.

- [x] Sign up at supabase.com with the admin Gmail account. Create one organisation.
- [x] Create **ecube-test** and **ecube-live**, region **South Asia (Mumbai)** (under "Need a specific region?", not Auto). Save each database password in the password manager.
- [x] **Data access**, on both projects: tick all three boxes: **Enable Data API**, **Grant API access to new tables automatically**, and **Enable RLS on new tables automatically**. The second one is needed: without it, signed-in people cannot read 23 of the 30 tables (the access rules were written for Supabase's usual grants; migrations 019 and 027 then take away what is not needed, and row level security decides every row).
- [x] For each, note the **Project URL** and the **anon (public) key** (Project Settings → API Keys). Never use the service role or secret key.
- [x] Get the combined file: run `scripts/combine-sql.sh` (or ask Claude for it). It writes `go-live/ecube-migrations.sql`.
- [x] **ecube-test:** SQL editor → New query → paste the whole file → Run. It says "Success. No rows returned".
- [x] **ecube-test:** paste `supabase/tests/rls_checks.sql` → Run. It finishes without an error (a failed check stops it with a line starting FAIL), and it changes nothing.
- [x] **ecube-live:** paste the same migrations file → Run. Do **not** run the sample data or the checks file here.
- [x] Both projects: run `supabase/tests/schema_fingerprint.sql`. The seven lines match between test and live.
- [x] Mark migrations 001 to 027 as applied in `docs/RUNNING_MIGRATIONS.md`.

## 3. Google sign-in (ECube, 20 minutes)

Details: `docs/SETUP_SIGN_IN.md`, sections 1 and 2, and `docs/DEPLOYMENT.md`, section 3 (exact addresses).

- [x] Google Cloud console, signed in as the admin account: new project, consent screen **External**, scopes `openid`, `email`, `profile` only.
- [x] One web OAuth client, with both projects' callback addresses (`https://<ref>.supabase.co/auth/v1/callback`).
- [x] Supabase, both projects: turn on Google with that client's ID and secret (done 28 Dec 2026).
- [x] Supabase, both projects: set the Site URL and Redirect URLs as in the table (done 29 Dec 2026).

## 4. Cloudflare Pages (ECube, 15 minutes)

Details: `docs/DEPLOYMENT.md`, section 4.

**Live since 29 Dec 2026 at https://ecube-workspace.pages.dev** (`/api/health` answers ok). New Cloudflare accounts lead with Workers: open Pages directly with `https://dash.cloudflare.com/?to=/:account/workers-and-pages/create/pages`, and do not use the Workers "From Git repository" menu. Preview variables (ecube-test values) are set under Settings → Variables and Secrets.

- [x] Sign up at dash.cloudflare.com with the admin account.
- [x] Workers & Pages → Create → Pages → Connect to Git → this repository. Production branch: `claude/stoic-bell-kkzkks` (the only branch today). Build command `npm run build`, output `dist`.
- [x] Variables: `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, live values for Production, test values for Preview. Nothing else.
- [x] Checks 1 to 4 in section 4 pass (`/api/health` says ok; `/health`; a direct address; security headers).

## 5. The first people (ECube, 10 minutes)


**29 Dec 2026:** the admin Gmail (as "ECube Admin", management) is the first person on live and has signed in: Google sign-in, the access list and the live database work end to end. While the Google app is in Testing, every person must also be a test user in Google Cloud (Google Auth Platform → Audience → Test users) before they can sign in.

- [x] **ecube-live:** add the first manager by hand (`docs/DEPLOYMENT.md`, section 5). They sign in, then add the other six in Admin → People.
- [x] A test copy of the site: the `preview` branch (an exact copy of the live branch, pushed 29 Dec 2026) builds **https://preview.ecube-workspace.pages.dev**, which uses ecube-test through the Preview variables. To bring it up to date later, push the live branch to `preview` again.
- [ ] **ecube-test:** add the same way one manager and one team member who will test (real Gmail addresses, in Supabase only).
- [ ] **ecube-test:** after the first of them has signed in, paste `go-live/ecube-test-sample-data.sql` → Run (sample data, test only).

## 6. Tests (one manager and one team member, 2 to 3 hours)

- [ ] First sign-in test for each role on live (`docs/DEPLOYMENT.md`, section 6).
- [ ] **Second-person test** (`docs/TEST_CHECKLIST.md`, 0.1): someone other than the builder tries to see management data as a team user. Go-live waits for it.
- [ ] The whole `docs/TEST_CHECKLIST.md` on ecube-test (a preview address), as both roles, and `docs/PHONE_CHECKS.md` on a phone.

## 7. Watching it run (maintainer, 30 minutes)

- [ ] Uptime monitor on `/api/health` (`docs/DEPLOYMENT.md`, section 7).
- [ ] Daily exchange rate job: its job account and GitHub secrets (section 10). Safe while the repository is public: secrets are never shown.
- [ ] Optional: outside watcher and weekly compliance check (section 11), after someone checks the SEBI and RBI terms.

## 8. Decisions and sign-off (SPOC and management)

- [ ] The four "(confirm)" items and the other decisions in `docs/OPEN_ITEMS.md`, section 2.
- [ ] Sign-off at the end of `docs/TEST_CHECKLIST.md`.

## 9. Before any real data (admin account holder, 15 minutes)

- [ ] Make the repository **private** (GitHub → Settings → General → Danger zone → Change visibility). Better still, transfer it to the admin account first (Danger zone → Transfer).
- [ ] Set the repository variable **`REAL_DATA`** to `true` (Settings → Secrets and variables → Actions → Variables).
- [ ] Only now add the backup secret `SUPABASE_DB_URL` and run the backup once (`docs/DEPLOYMENT.md`, section 8; `docs/BACKUP_RESTORE.md`).
- [ ] Fill in the blanks in `docs/KNOWLEDGE_TRANSFER.md`, section 2.

## 10. Real data (management, with the finance owner)

- [ ] Real finance sheet layouts checked against the upload screen (`docs/DATA_LOADING.md`).
- [ ] Each tracker: import screen dry run, fix errors, then the real run (live only).
- [ ] After a large import, run `analyze;` once in the SQL editor of ecube-live.

## 11. From then on

- [ ] Weekly: Admin → Backup → Export all, saved to the admin Drive folder (named person in `KNOWLEDGE_TRANSFER.md`).
- [ ] Monthly: the routine in `docs/RUNBOOK.md`, including the restore test into ecube-test.
