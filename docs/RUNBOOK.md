# Runbook

What to do when something goes wrong, and the monthly routine. Setup is in `docs/DEPLOYMENT.md`, backups in `docs/BACKUP_RESTORE.md`.

**First, always:**
1. Open `https://ecube-workspace.pages.dev/api/health`. It names the part that isn't answering:
   - `"signIn":"down"`: Supabase's sign-in service;
   - `"database":"down"`: the database;
   - `not-configured`: the website's settings.
2. If several people have the problem, check status.supabase.com and www.cloudflarestatus.com.

Make every fix on **ecube-test** first when you can, and never use the service role key to fix anything.

## Sign-in fails

| What the person sees | Cause | Fix |
|---|---|---|
| "… is not on the ECube Workspace list" (on the sign-in page, or a "No access" page) | Their Gmail address is not in `allowed_users`, or is spelled differently | Admin → People: add them, or correct the address (exact Gmail, lower case). They sign in again. |
| Google: "Access blocked: … has not completed the Google verification process" | The Google consent screen is in Testing and they aren't a test user | Google Cloud → Google Auth Platform → Audience: add them as a test user, or **Publish app**. |
| Google: "Error 400: redirect_uri_mismatch" | The Supabase callback address is missing from the Google client | Add `https://<project-ref>.supabase.co/auth/v1/callback` to Authorised redirect URIs (`docs/DEPLOYMENT.md`, section 3). |
| Back on the sign-in page after choosing their Google account, or sent to the wrong site | The address they use isn't in Supabase's Redirect URLs | Supabase → Authentication → URL Configuration: add the address followed by `/**`. |
| "Sign-in is not set up on this copy of the app yet" | The two Cloudflare variables are missing | `docs/DEPLOYMENT.md`, section 4, then redeploy. |
| Sign-in spins, or `/api/health` shows the database down | The database is paused or down | See "The database is paused" below. |
| "No access … or was removed from it", though they should be on the list | Their row was archived (a leaver) | Admin → People: check their status. Restore it only if they should have access. |
| Only on one phone or browser | Old session or old version | Sign out and in again. If the "new version is ready" bar shows, press Reload. As a last resort, clear the site's data in the browser. |

## The database is paused

The free plan pauses a project after **7 days without use**. A paused project answers nothing:
- the app can't load lists or sign people in;
- `/api/health` answers 503 with `"database":"down"`;
- the uptime monitor emails an alert.

**To wake it:**
1. Sign in to supabase.com with the admin Gmail account. Open the paused project; it is marked **Paused**.
2. Press **Restore project**. It takes a few minutes.
3. Check `/api/health` shows `"status":"ok"`, then open the Workspace.
4. If it paused during the weekend, run the weekly backup by hand (GitHub → Actions → Weekly backup → Run workflow).

Supabase keeps a paused free project restorable for a limited time (90 days at the time of writing). Don't leave live paused. If a project can't be restored, rebuild it from the weekly backup (`docs/BACKUP_RESTORE.md`, "If ecube-live is lost").

**To stop it pausing:** people using the Workspace every week is enough. The Sunday backup and the uptime check also connect to it, but don't rely on them alone.

## A deploy fails, or a deploy breaks the site

**The build failed** (Cloudflare → Workers & Pages → ecube-workspace → Deployments: the latest shows Failed). The live address keeps the last good version. Open **View details** and read the build log:

| Log says | Fix |
|---|---|
| `npm ci` … lock file out of sync | Someone changed `package.json` without `package-lock.json`. Run `npm install`, commit the lock file, and push. |
| TypeScript error (`error TS…`) | Run `npm run build` on a laptop, fix the error, and push. |
| Node version message | Check `.node-version` says 22. |

**The build passed but the site misbehaves:**
1. Roll back first, then investigate: Deployments → the last good one → ⋯ → **Rollback to this deployment**. It takes effect at once.
2. If pages show "could not find the function" or similar database errors, a new migration is missing on live. Apply it (test first), then check `supabase/tests/schema_fingerprint.sql` matches on both projects.
3. If the site says sign-in "is not set up on this copy of the app yet", the environment variables are missing. Add them, then retry the deployment.

## Someone can't see a module

1. **By design?** Team members don't see the management modules: Monday review, Weekly log, Meetings, Statement of accounts, Investor conversations, Compliance, Candidates, EI tracker and Admin. Personal tasks show only your own. In CB and SEM, the team can edit only their own deals.
2. **Role:** in Admin → People, check their role. Access to data follows a role change at once; the menu follows after they reload the page.
3. **Archived?** In Admin → People, an archived person sees nothing. If they shouldn't be archived, restore them.
4. **Signed in as someone else?** The name at the bottom of the menu shows who is signed in. Personal Gmail accounts are easy to mix up.
5. **Old version:** if the "new version is ready" bar shows, press Reload.
6. **A list is empty but shouldn't be:** check the filters (chips above the list) and whether "Show archived" is on. Then compare with Admin → Monthly check to see whether they have been opening that module at all.
7. **Still wrong?** Reproduce it on ecube-test with a sample user of the same role, and send the steps and the address through **Send feedback**.

## Monthly routine

In the first week of each month, about 30 minutes. Record it in the log below.

| # | Check | Where | Done |
|---|---|---|---|
| 1 | Database size is under 70% of the free 500 MB (the tile turns amber at 70%, red at 90%). | Admin → Monthly check | [ ] |
| 2 | Both projects show **Active**, not Paused. Glance at the Usage page for anything near a limit. | Supabase dashboard | [ ] |
| 3 | The uptime monitor is Up and has sent no alerts you didn't expect. | UptimeRobot | [ ] |
| 4 | The last four Sunday backups are green; there are at most 8; the schedule isn't disabled. | GitHub → Actions → Weekly backup | [ ] |
| 5 | Monthly restore test done and logged. | `docs/BACKUP_RESTORE.md` checklist | [ ] |
| 6 | Weekly use per module: note any module nobody opened for 4 weeks, and anyone who hasn't signed in this month. Ask them why. It may be a training need or a missing feature. | Admin → Monthly check | [ ] |
| 7 | People: leavers are archived (Admin → People), and their records are reassigned (Admin → Reassign owner). | Admin | [ ] |
| 8 | Ecube-test and ecube-live give the same `schema_fingerprint.sql` ALL line. | SQL editor of both projects | [ ] |
| 9 | Open feedback has been read. | Admin → Feedback | [ ] |

### Monthly log

| Month | By | Database size | Backups OK | Restore test | Modules unused 4+ weeks | Notes |
|---|---|---|---|---|---|---|
| | | | | | | |
