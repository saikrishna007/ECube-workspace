# Deploying the Workspace

How to put the Workspace online with Cloudflare Pages (the website) and Supabase (sign-in and the database), free of cost. Do the steps in order. Day-to-day problems are covered in `docs/RUNBOOK.md`.

**Do not load real investor, deal or finance data until ECube signs off.** Until then, live holds only the people allowed to sign in. Sample data goes in ecube-test only.

The addresses below use `ecube-workspace` as the Cloudflare Pages project name, so the live address is `https://ecube-workspace.pages.dev`. If the name is taken, Cloudflare offers another; use that everywhere `ecube-workspace` appears below. `<test-ref>` and `<live-ref>` are the two Supabase project ids: the part before `.supabase.co` in each project's URL.

## 0. Accounts

Everything is owned by the **admin Gmail account**: GitHub, Supabase, Cloudflare and Google Cloud. It has two-step verification and a second co-owner (see Decisions in `docs/PROGRESS.md`). Keep the database passwords in a password manager, not in a document or chat.

## 1. Two Supabase projects

The free plan allows two active projects. Create both in one organisation, in region **South Asia (Mumbai)**:

| Project | Used by | Data |
|---|---|---|
| `ecube-test` | `npm run dev` on a laptop, and Cloudflare preview addresses | Sample data only |
| `ecube-live` | the live address | The people allowed to sign in. Real data only after ECube signs off |

When creating each project, under **Data access**, tick **Enable Data API**, **Grant API access to new tables automatically** and **Enable RLS on new tables automatically**. The second is required: the migrations rely on Supabase's usual table grants (without them, signed-in people cannot read 23 of the 30 tables). Migrations 019 and 027 remove what is not needed (signed-out access, truncate and delete), and row level security decides every row.

For each project, note two values from **Project Settings → API Keys**: the **Project URL** and the **anon (public) key**. It may also be called the **publishable key**. These are the only two values the website needs.

**Never use the service role key or secret key anywhere in this project.** Not in Cloudflare, not in `.env`, not in a message. If one is ever pasted somewhere it shouldn't be, roll it in Supabase at once (Project Settings → API Keys).

## 2. Database: migrations, test first

Follow `docs/RUNNING_MIGRATIONS.md`:
1. Apply every file in `supabase/migrations/`, in number order, to **ecube-test**. On a new, empty project, the quick way is one paste: `scripts/combine-sql.sh` writes `go-live/ecube-migrations.sql`, every migration in one transaction. Fill in its column of the table in that file as you go.
2. On ecube-test, run `supabase/tests/rls_checks.sql`. Every line says PASS, and it changes nothing (it ends with a rollback). Then load the sample data from `supabase/seed/` (test only).
3. Apply the **same files** to **ecube-live**. Do not run the seed files on live.
4. **Check live has exactly the same migrations as test.** In the SQL editor of each project, run `supabase/tests/schema_fingerprint.sql`. It prints seven lines (tables, views, functions, policies, triggers, indexes and ALL). Every line must be identical on the two projects; data doesn't affect it. If the ALL line differs, the line that differs shows where to look.

## 3. Google sign-in and redirect addresses

Set up the Google OAuth client once, as in `docs/SETUP_SIGN_IN.md`. One client serves both projects. Then enter these addresses exactly:

| Where | Setting | Value |
|---|---|---|
| Google Cloud → Google Auth Platform → Clients → the web client | Authorised redirect URIs | `https://<test-ref>.supabase.co/auth/v1/callback` and `https://<live-ref>.supabase.co/auth/v1/callback` |
| Supabase **ecube-live** → Authentication → Sign In / Providers → Google | Client ID and secret | from the Google client |
| Supabase **ecube-live** → Authentication → URL Configuration | Site URL | `https://ecube-workspace.pages.dev` |
| | Redirect URLs | `https://ecube-workspace.pages.dev/**` |
| Supabase **ecube-test** → Authentication → Sign In / Providers → Google | Client ID and secret | the same Google client |
| Supabase **ecube-test** → Authentication → URL Configuration | Site URL | `http://localhost:5173` |
| | Redirect URLs | `http://localhost:5173/**` and `https://*.ecube-workspace.pages.dev/**` (preview addresses) |

After sign-in, the Workspace sends people back to the address they came from. So every address people use must be in the project's Redirect URLs.

While the Google consent screen is in **Testing**, only Gmail addresses listed as test users can sign in. Add all seven, or press **Publish app** when the pilot starts. With only the basic scopes, Google asks for no review.

## 4. Cloudflare Pages

Cloudflare dashboard → **Workers & Pages** → **Create** → **Pages** → **Connect to Git** → choose this GitHub repository.

| Setting | Value |
|---|---|
| Project name | `ecube-workspace` |
| Production branch | the branch ECube releases from. Today the only branch is `claude/stoic-bell-kkzkks`; use it until the work is merged into `main`, then change it here (Settings → Builds) |
| Framework preset | None |
| Build command | `npm run build` |
| Build output directory | `dist` |
| Root directory | leave empty |
| Node version | taken from the `.node-version` file (22); nothing to set |

**Environment variables** (Settings → Variables and Secrets). Add exactly these two names, with different values for Production and Preview:

| Name | Production (live address) | Preview (every other branch) |
|---|---|---|
| `VITE_SUPABASE_URL` | `https://<live-ref>.supabase.co` | `https://<test-ref>.supabase.co` |
| `VITE_SUPABASE_ANON_KEY` | ecube-live's anon (public) key | ecube-test's anon (public) key |

- The website and the health check both use these two values. They are public by design: the anon key is built into the website and only lets the access rules decide what anyone sees.
- **Add nothing else.** No service role key, no database password, no Google secret.
- Vite builds the values into the site, so after changing one, redeploy: Deployments → latest → ⋯ → **Retry deployment**.

Each push to the production branch updates the live address. Each push to another branch gets its own preview address, `https://<branch>.ecube-workspace.pages.dev`, which uses ecube-test.

**Check the deployment:**
1. `https://ecube-workspace.pages.dev/api/health` shows `"status":"ok"`. If it shows `not-configured`, the two variables are missing; if `problem`, see `docs/RUNBOOK.md`.
2. `https://ecube-workspace.pages.dev/health` shows the app version, with Sign-in service and Database both "Answering".
3. Opening `https://ecube-workspace.pages.dev/cb` directly, or refreshing it, opens the app, not a "not found" page.
4. The page sends its security headers. In the browser's developer tools, open Network, click the page, then Response headers: `content-security-policy`, `x-frame-options: DENY` and `strict-transport-security` are there. They come from `public/_headers` (`docs/SECURITY_REVIEW.md`, item H1). If the app ever calls a new outside address, add it to `connect-src` there, or the browser will block the call.

## 5. The seven people on live

Add the **first management person** by hand, in the SQL editor of **ecube-live**. Use their exact Gmail address in lower case. Real addresses go only into Supabase, never into this repository.

```sql
insert into public.allowed_users (email, name, role) values
  ('<first.manager>@gmail.com', '<Name>', 'management');
```

Then that person signs in (section 6) and adds the other six in **Admin → People**, so each addition is recorded in Admin history. The roles in `docs/PROJECT_BRIEF.md` are still to be confirmed: 2 management, 5 team.

| # | Name | Role | Added | Signed in |
|---|---|---|---|---|
| 1 | | management | [ ] | [ ] |
| 2 | | management | [ ] | [ ] |
| 3 | | team | [ ] | [ ] |
| 4 | | team | [ ] | [ ] |
| 5 | | team | [ ] | [ ] |
| 6 | | team | [ ] | [ ] |
| 7 | | team | [ ] | [ ] |

## 6. First sign-in test for each role

On the live address, in a normal browser window:

| # | Check | Management | Team |
|---|---|---|---|
| 6.1 | Sign in with Google: you land on Today, with your name and role at the bottom of the menu. | [ ] | [ ] |
| 6.2 | The menu shows My work and Workspace. Management also sees Management and Admin. | [ ] | [ ] |
| 6.3 | Typing `/investors` in the address bar: management sees the page; team is sent to Today with a note. | [ ] | [ ] |
| 6.4 | Admin → Monthly check lists you with today as "Last opened a module". | [ ] | — |
| 6.5 | Sign out, then sign in again: it works. Signing out leaves no list on screen. | [ ] | [ ] |
| 6.6 | A Gmail account that is not on the list is refused with the plain message, and no new user appears in Supabase → Authentication → Users. | [ ] | — |

## 7. Uptime check (free)

Use UptimeRobot's free plan, signed up with the admin Gmail account:
1. **Add New Monitor** → type **HTTP(s)**.
2. URL: `https://ecube-workspace.pages.dev/api/health`. Interval: 5 minutes.
3. Alert contact: the admin Gmail account, plus a second person.
4. Save. Within 5 minutes the monitor shows **Up**.

`/api/health` runs on Cloudflare's server, so a monitor sees the real result without running the app:
- it answers **200** when Supabase's sign-in service and the database both answer;
- it answers **503** when either doesn't, for example when the free database is paused;
- it uses only the anon key and returns no data.

The `/health` page shows the same thing for a person. A monitor must use `/api/health`, because the page needs JavaScript.

Each check also asks the database a one-line question. Supabase doesn't say whether that counts as activity, so **don't rely on it to stop the free project pausing**. The runbook covers waking it.

## 8. Weekly backup

Add the `SUPABASE_DB_URL` secret for **ecube-live** and run the backup once, as in `docs/BACKUP_RESTORE.md`, "Setting up the weekly backup". Until then, the Sunday run fails.

**Not while the repository is public.** A backup of ecube-live holds the people's Gmail addresses even before any other data. Make the repository private first (and set `REAL_DATA` to `true`), then add this secret (`docs/GO_LIVE.md`, step 9).

## 9. AI (optional)

AI is off until management turns it on. To make it work on Cloudflare:

1. Cloudflare dashboard, **Workers & Pages**, the ECube project, **Settings**, **Bindings**, **Add**, **Workers AI**. Name it `AI` (exactly). Save, then redeploy.
2. Sign in as management, **Admin**, **Settings**, **AI**. Check the model (default `@cf/google/gemma-4-26b-a4b-it`) and the limits (30 a person, 300 in all per day). Turn it **On** and save.
3. Type a sentence into **Send test**. A short summary should come back within a few seconds.

To turn AI off at once, set the switch to **Off**: every AI call then answers "AI is switched off".

Cloudflare's free plan allows 10,000 Neurons a day; a test call uses about 3.5 (`docs/AI_SPIKE.md`). Usage shows on the Workers AI page of the dashboard.

The same binding serves every AI feature: `/api/ai/test`, `/api/ai/extract` (Paste an update), `/api/ai/search` (AI search) and `/api/ai/ask` (Ask and Draft). Nothing else needs to be set. Rough Neurons per call: test 3.5, search 6, paste 8; a summary or draft more (see `docs/AI_EVAL.md`).

**On a developer's computer:** run Ollama, build the app, then

```bash
npx wrangler pages dev dist --binding AI_LOCAL_DEV=1
```

and set the provider to `ollama` in Admin (local only: the live site refuses it). Without `AI_LOCAL_DEV`, Ollama is refused.

## 10. Daily exchange rate job

A GitHub Actions job (`.github/workflows/daily-fx.yml`) adds the day's US dollar and euro rates every morning at about 06:43 India time. It signs in as a job account that can only add those rates and a line to the job log. Never use the service role key for it. Do these steps on ecube-test first, then on ecube-live.

1. **Migration 022** must be applied (section 2).
2. **Email sign-in:** Supabase, **Authentication**, **Sign In / Providers**, **Email**: turn it on, and keep **Confirm email** on. Google sign-in is not affected.
3. **Name the job account.** Use an email you control that is not on the people list, for example the admin Gmail with `+fxjob` (`ecube.admin+fxjob@gmail.com`). In the SQL editor (as the project owner):

   ```sql
   insert into public.agent_accounts (email, job, note)
   values ('ecube.admin+fxjob@gmail.com', 'fx_rates', 'Daily exchange rate job');
   ```

   Change the email to yours. This must come before the next step, or the sign-in gate refuses the account.
4. **Create the account:** **Authentication**, **Users**, **Add user**, **Create new user**: that email, a long random password (at least 24 characters, kept in a password manager), and tick **Auto Confirm User**.
5. **GitHub secrets:** the repository, **Settings**, **Secrets and variables**, **Actions**, **New repository secret**, four times:
   - `SUPABASE_URL`: the project address (`https://<ref>.supabase.co`);
   - `SUPABASE_ANON_KEY`: the anon public key (the same as the app's; never the service role key);
   - `FX_AGENT_EMAIL`: the email from step 3;
   - `FX_AGENT_PASSWORD`: the password from step 4.
   One set of secrets serves one project: point them at ecube-live once the test project has worked.
6. **First run:** **Actions**, **Daily exchange rate**, **Run workflow**. It turns green and the log says "Rates for <today>: USD … EUR …". Admin, Settings, Exchange rates shows two rows dated today.
7. **Test the warning:** run it again with **simulate failure** ticked. It turns red, and the Monday review warns that the last run did not work. Run it normally once more.

If the job is red, the last line of its log says why in plain words ("Not set up: missing …", "Could not sign in as the job account", "could not fetch the US dollar rate …"). GitHub turns off scheduled jobs after 60 days with no commit; re-enable it on the same page.

To stop the job, disable the workflow in the Actions tab, or archive the job account (`update public.agent_accounts set deleted_at = now() where job = 'fx_rates';`).

## 11. Outside watcher

A GitHub Actions job (`.github/workflows/daily-watch.yml`) reads each **switched-on** source every morning at about 07:19 India time, keeps entries that mention a watch topic, and adds them (link, title, date, short extract) to the database. When AI is on, it also asks for a short summary of each new item and saves a pending suggestion for management (steps 8 to 10). It signs in as the watcher's **own** job account, never the exchange rate job's, and never the service role key. Do these steps on ecube-test first, then on ecube-live.

1. **Migrations 023, 024, 025 and 026** must be applied (section 2).
2. **Check each feed's terms** with ECube (SEBI, RBI). In Admin → Outside watcher, edit the source, fill **Terms checked on**, note what the terms say, and tick **Switched on**. Until then the job reads nothing.
3. **Name the watcher account** (email sign-in is already on from section 10). Use another address you control, for example `ecube.admin+watcher@gmail.com`. In the SQL editor (as the project owner):

   ```sql
   insert into public.agent_accounts (email, job, note)
   values ('ecube.admin+watcher@gmail.com', 'watcher', 'Outside watcher');
   ```

4. **Create the account:** **Authentication**, **Users**, **Add user**, **Create new user**: that email, a new long random password (not the rate job's), **Auto Confirm User** ticked.
5. **GitHub secrets:** add `WATCH_AGENT_EMAIL` and `WATCH_AGENT_PASSWORD`. `SUPABASE_URL` and `SUPABASE_ANON_KEY` are shared with section 10.
6. **First run:** **Actions**, **Outside watcher**, **Run workflow**. It turns green; the log has one line per source ("SEBI…: ok. 30 in the feed, 2 matched, 2 new") and notes "robots rules file blocked by the site" where a site blocks its rules file. Admin → Outside watcher → Sources health shows each switched-on source as **Working**.
7. **Test the warning:** run it with **simulate bad feed** ticked (no site is asked for its feed). Each source shows **Failing** with "The feed is not readable XML", and the Monday review warns. Run it normally once more.

8. **A Cloudflare token for the watcher:** in Cloudflare, **My Profile** (or **Manage account**), **API Tokens**, **Create Token**, then the **Workers AI** template (it grants Workers AI rights only, which is what running a model needs). Name it `ECube watcher AI` and limit it to the ECube account. Copy the token once. Do not reuse a token with wider rights.
9. **Two more GitHub secrets:** `CF_ACCOUNT_ID` (the account ID shown on the Cloudflare dashboard's right-hand side) and `CF_AI_TOKEN` (the token from step 8). Without them the job still runs, and each new item gets a suggestion with only its title and link.
10. **Switch AI on** in Admin → Settings → AI (if not already on). In its **Outside watcher** part, check calls per day (50) and the mode ("One model"). Run the job once: the log ends with "AI: X summarised, Y not relevant, Z not summarised". Check a few suggestions against their sources before relying on them.

11. **Weekly compliance check** (`.github/workflows/weekly-compliance-check.yml`, Prompt 24d): needs migration 026 and the same four secrets as steps 3 to 5 (no AI secrets). It runs every Monday at about 07:41 India time. To run it by hand: **Actions**, **Weekly compliance check**, **Run workflow**. The log ends with "N compliance link(s) checked: X with changed dates (suggestion saved), Y the same, Z checked for the first time, B to check by hand, F not read." Suggestions appear in **Outside changes**; nothing changes until management accepts. A run within an hour of the last one cannot record its results (the log says "result(s) could not be recorded"); wait an hour.

If a site starts refusing the job (answers 403 or 418), the source shows Failing with "The site answered …". Do not work around a block: switch the source off and check the site's terms again. GitHub turns off scheduled jobs after 60 days with no commit; re-enable it in the Actions tab. To stop the watcher, disable the workflow, or archive its account (`update public.agent_accounts set deleted_at = now() where job = 'watcher';`).

## Done when

- [ ] The live address opens, and both roles sign in (section 6).
- [ ] `schema_fingerprint.sql` gives the same ALL line on ecube-test and ecube-live.
- [ ] `/api/health` answers 200, and the uptime monitor shows Up.
- [ ] The weekly backup has run once and is green.
- [ ] ECube has signed off before any real data is loaded.
- [ ] (If AI is used) the `AI` binding is added and Send test answers.
- [ ] The daily exchange rate job has run once and is green, and today's rate shows in Admin, Settings (section 10).
- [ ] (If the outside watcher is used) it has run once and is green, and its AI summary works or is switched off on purpose (section 11).
