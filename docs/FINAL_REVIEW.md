# Final review (Prompt 26)

Read-only review of ECube Workspace at the end of the build, 16 Dec 2026. No code, migration or other document was changed by this review. Fixes are suggested here, to be done as separate, small tasks.

## 1. Summary

The access rules are sound. Every table has row level security on and a policy for each role. Every view runs with the caller's rights. Every function that runs with owner rights checks the caller itself. No secret, service role key or `.env` file is in the code or its history. No record data is written to logs. The app never hard-deletes. All automated tests pass.

The main risks are about **what happens before real data goes in**, not about the code:

- the public repository and its unlocked weekly database backup;
- nothing is deployed yet, and the second-person sign-in test has not been done;
- one setup document gives unsafe advice for leavers.

The ranked list is in section 9. After the review, the medium and low items (R4 to R13) were fixed or recorded in a follow-up change; each says its status. R2 was fixed during go-live preparation; R1 (public repository, kept public until real data by decision) and R3 (deployment) are still open, with steps in `GO_LIVE.md`.

## 2. Scope and method

| Check | How |
|---|---|
| Access rules | Queried the test database (all 26 migrations applied) for every table, view and function: row level security, policies, grants, `security_invoker`, `security definer`, `search_path`. Read each policy against `docs/PROJECT_BRIEF.md`. |
| Secrets and logging | Searched the code and the full git history for the service role key, `.env` files, keys, tokens, JWT patterns and the Cloudflare account ID. Read every `console.*` call. |
| Hard deletes | Searched for `.delete(`, `delete from`, `truncate` and delete policies. |
| Modules against the brief | Read each of the 12 modules (screens, migrations, views) against the brief's fields, stages, access table and data rules. |
| Tests | Ran every automated suite: unit, lint, build, security check, database access checks, dashboard checks, speed checks, and all 26 browser suites plus the page audit. Compared `docs/TEST_CHECKLIST.md` with the modules. |
| Docs against code | Spot-checked job times, secrets, migration lists, table and view lists, setting names, screen labels and leaver steps. |

## 3. Access rules

### Tables

- **30 tables** in `public`. All 30 have row level security on. Each has 1 to 4 policies.
- **No delete policies** anywhere. Archive is an update of `deleted_at`.
- Policies match the brief:
  - companies, contacts, engagements: everyone reads; team edits only records they own; management edits all;
  - `activities`: per row. Engagement-linked, non-Investor rows are readable by all. Rows with no engagement, or of type Investor, are management only. Team members write only on engagements they own;
  - modules 5 to 11 (weekly log, meetings, statement of accounts, investors, compliance, candidates, EI): management only;
  - `sheet_snapshots`: team reads Financials snapshots only;
  - `settings`: the team cannot read `ei_annual_commitment`;
  - `tasks`: each person reads and edits their own; management reads all;
  - `profiles`: a guard stops anyone changing their own `id` or `email`;
  - `allowed_users`, `audit_log`, import batches, AI tables, outside-watcher tables: management only, with job accounts limited to their own tables through `is_agent_for()`.
- **Gap (Medium, R4):** the signed-in role still holds the default `TRUNCATE` and `DELETE` table rights on 19 tables (section 9). Row level security makes `DELETE` harmless, but `TRUNCATE` is not covered by row level security. There is no way to send a `TRUNCATE` from the app today, so this is hardening, not an open hole.

### Views

- **40 views.** All 40 have `security_invoker = true`, so they apply the reader's own rules. The anonymous role cannot read any of them.

### Functions

- **30 functions run with owner rights** (`security definer`). Each one that a signed-in user can call checks the caller first (`is_management()`, `is_member()`, `is_agent_for(...)` or `auth.uid()`). All 30 set `search_path = ''`.
- The anonymous role can run only `health_check`.

### Tests of the rules

- `npm run test:db`: **2,425 access checks passed**, run as management, team, a removed user, the anonymous role and each job account. **28 dashboard checks passed.**

## 4. Secrets, logging and deletes

| Item | Result |
|---|---|
| Service role key | Not in the code or history. Only the stub string in the security check and its test. |
| `.env` files | None in the code or history except `.env.example` (placeholders only). |
| Keys, tokens, JWTs | No matches in the code or history. |
| Cloudflare account ID | 0 occurrences in the code and history. |
| Workflow secrets | Read only from GitHub secrets: `CF_ACCOUNT_ID`, `CF_AI_TOKEN`, `FX_AGENT_EMAIL`, `FX_AGENT_PASSWORD`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL`, `SUPABASE_URL`, `WATCH_AGENT_EMAIL`, `WATCH_AGENT_PASSWORD`. Variable: `REAL_DATA`. All are named in `docs/DEPLOYMENT.md` or `docs/BACKUP_RESTORE.md`. |
| Console logging | App: one AI log line (feature, provider, model, outcome, time, attempts; no text). Jobs and scripts: counts, outcomes and item IDs. No record data is logged. |
| Hard deletes | None in the app. Every `.delete(` match is a browser `Map`, `URLSearchParams` or cache call. No delete policies. |
| `npm run check:security` | Passed. |
| `npm audit` | 8 advisories (2 high, 6 moderate) in 3 packages, all inside `exceljs`'s own packages (`glob`, `unzipper`, `uuid`). The app only writes Excel files, so the unzip path is not reached (R12). |

## 5. Modules against the brief

| # | Module | Matches the brief | Gaps |
|---|---|---|---|
| 1 | CB and advisory BD | Types, stages, fields, payment status, swim lanes by owner or type, required next action, backwards-move reason, snooze with reason and end date, stale and ageing settings, audit trail. | None found. |
| 2 | SEM BD | Fields, instruments, stages, shared `engagements` table with `track`. | SEM stages still marked (confirm) in the brief. |
| 3 | Companies | One record per organisation, unique name ignoring case and spaces, contacts, all engagements shown. | None found. |
| 4 | Financials | Snapshots from CSV upload, charts with source and as-of date. | Team access still (confirm) in the brief; built as "team reads". |
| 5 | Weekly log | Monday to Friday, types, several people, module tag, optional engagement; management only. | None found. |
| 6 | Meetings | Meeting and Call activities, notes after, Add to Google Calendar link. | None found. |
| 7 | Statement of accounts | Actuals against budget and bank position from snapshots. | None found. |
| 8 | Investor conversations | Fields, statuses, swim lanes, audit trail. | None found. |
| 9 | Compliance | Fields, due soon setting (14 days default), swim lanes, audit trail, outside-changes check. | "Within 14 days" still (confirm) in the brief. |
| 10 | Candidates | Fields, stages, swim lanes. | None found. |
| 11 | EI tracker | Commitment setting (hidden from team), disbursement log, chart. | None found. |
| 12 | Personal tasks | Own tasks for everyone, management reads all, Today panel, tick from phone. | None found. |
| – | Leavers | Remove from `allowed_users` and reassign records are on the admin screen. | **Ending sessions is not on the admin screen** (it is a dashboard step); the brief says the admin screen supports all three (R6). |
| – | Backup | Export all button exists. Weekly database dump to GitHub, unlocked. | **The brief says a dump to GitHub is not the default** and that Export all is saved weekly to Drive; that weekly save is a manual step (R1, R7). |
| – | Phone | Installable, saving offline keeps the text, caches cleared on sign-out. | The brief says the app shell only is cached; lists are kept offline for 24 hours by decision (Prompt 16). The brief was not updated (R10). |

## 6. Test checklist and test runs

`docs/TEST_CHECKLIST.md` has sections 0, R2, 1 to 10, 8a to 8p and Sign-off, so every module, the import, AI, jobs and the outside watcher has a by-hand section. None of its 235 items is ticked yet: the by-hand pass is still to be done on the deployed site (R3).

| Suite | Result |
|---|---|
| `npm run test` | 48 files, **496 tests passed** |
| `npm run lint` | Passed |
| `npm run build` | Passed (57 files precached) |
| `npm run check:security` | Passed |
| `npm run test:db` | 2,425 access checks and 28 dashboard checks passed |
| `npm run test:speed` | Passed; every list and search under 2 seconds (slowest search about 0.3 s) |
| Browser suites (26) and page audit | 945 passed, 9 failed in the test scripts, not the app (section 6a) |

### 6a. Browser suites

All 26 browser suites (one per prompt from 7 to 24d, plus engagements, companies, sign-in, offline and accessibility) ran against the local test database and a production build: **945 checks passed, 9 failed** on the first run. The page audit found no text under 12px and no banned colours.

None of the 9 failures is a fault in the app:

| Suite | Failed | Cause | Rerun |
|---|---|---|---|
| p23 (exchange rate job) | 5 | The live exchange-rate site was slow (no answer in 15 seconds for the euro rate) | **34 passed, 0 failed** |
| p12 (finance) | 3 | The test script has 15 Dec 2026 written in, and expects a snapshot to be "14 days old". Run on 16 Dec, the screen correctly says 15 days and today's date. | Same 3 (date in the script) |
| p13 (dashboard) | 1 | The script still looks for the old widget title "Changes outside ECube". Prompt 24d renamed it "Outside changes this week (verified only)" on purpose. | Same 1 (old title in the script) |

The browser suites are kept outside the repository (they need local test helpers), so they cannot be fixed here. If they are ever added to the repository, compute dates from today and read titles from `src/copy` (R13).

## 7. Docs against the code

Accurate:

- job times in the docs match the workflow schedules (exchange rates 06:43, outside watcher 07:19, backup Sunday 01:47, compliance check Monday 07:41, India time);
- `docs/RUNNING_MIGRATIONS.md` lists all 26 migrations;
- every view appears in `docs/DATA_DICTIONARY.md`;
- every workflow secret and the `REAL_DATA` variable is documented;
- the `npm run` commands named in the docs all exist.

Out of date or incomplete:

- `docs/PROJECT_BRIEF.md`: backup (R1), offline lists (R10), leaver sessions (R6);
- `docs/SETUP_SIGN_IN.md`, "When someone leaves", step 3 (R2);
- `docs/SECURITY_REVIEW.md`, item F2: says 18 owner-rights functions; there are now 30 (R9);
- `docs/DATA_DICTIONARY.md`: helper functions not listed (R11).

## 8. Severity scale

- **High:** fix before real data or before go-live.
- **Medium:** fix soon; a real weakness, but not reachable or not harmful today.
- **Low:** tidy-up or hardening.

## 9. Risks, worst first

### High

**R1. Public repository with an unlocked weekly database backup.**
- Where: `.github/workflows/weekly-backup.yml`; the repository is public.
- Why it matters: anyone signed in to GitHub can download the backup files. Today they hold sample data only (team decision, 15 Dec 2026). Once real data is loaded, they would hold investor and finance data. The workflow refuses to run while the repository is public **only if** the `REAL_DATA` variable is set to `true`, and setting it is a manual step. The brief also says a dump to GitHub is not the default.
- Fix: before loading real data, make the repository private **and** set `REAL_DATA` to `true`. Or turn the workflow off and rely on Export all. Delete the existing backup artifacts. Update the backup section of the brief to match the decision.

**R2. Unsafe leaver advice in `docs/SETUP_SIGN_IN.md`.**
- Where: "When someone leaves", step 3 ("delete their user in Authentication → Users").
- Why it matters: `profiles` is removed with the sign-in user, but `created_by` and `owner_id` links have no delete rule. Deleting anyone who created records fails. Where it succeeds, it hard-deletes their profile and breaks the no-hard-delete rule. The app and `docs/ADMIN_GUIDE.md` say to sign them out instead. (Open issue 128.)
- Fix: replace step 3 with "sign them out from Authentication → Users; do not delete the user", matching the app's note.
- Status (16 Dec 2026, go-live preparation): **Fixed:** step 3 now says sign them out, never delete the user.

**R3. Not deployed, and the second-person test is not done.**
- Where: `docs/DEPLOYMENT.md`, `docs/TEST_CHECKLIST.md`, `docs/PHONE_CHECKS.md`.
- Why it matters: everything above was tested on a local copy of the database with test sign-ins. Google sign-in, the live database rules, the jobs, the phone install and the 235 by-hand checks have not been run on the real services.
- Fix: follow `docs/DEPLOYMENT.md`, then run the test checklist and the phone checks with one management and one team user, and record the sign-off.

### Medium

**R4. `TRUNCATE` and `DELETE` table rights left on 19 tables.**
- Where: activities, allowed_users, audit_log, candidates, companies, compliance_items, contacts, ei_disbursements, engagements, feedback, fx_rates, import_batches, investor_conversations, profiles, saved_views, settings, sheet_snapshots, stages, tasks (Supabase's default grants). Newer tables such as `job_runs` already revoke them.
- Why it matters: `TRUNCATE` empties a table and ignores row level security. The app's data route cannot send it, so it is not reachable today. But it is one mistake away (for example, a future function) and the access checks do not test it.
- Fix: a new migration that revokes `truncate` (and `delete`, since nothing deletes) on all `public` tables from `authenticated` and `anon`, plus a check in `supabase/tests` that no such grant remains.
- Status (16 Dec 2026, after the review): **Fixed** (migration 027; database checks).

**R5. Open SPOC decisions still marked (confirm).**
- Where: `docs/PROJECT_BRIEF.md` and `docs/OPEN_ITEMS.md`: user list and roles, SEM stages, Financials team access, compliance "due soon" days, and the others listed there.
- Why it matters: the build follows the recommended choice for each. If the SPOC decides otherwise, access or screens change.
- Fix: walk through the (confirm) items with the SPOC before go-live and record each answer in the brief.
- Status (16 Dec 2026, after the review): **Recorded:** a "Waiting on the SPOC" table in `OPEN_ITEMS.md`, section 2. The decisions themselves stay with the SPOC.

**R6. Ending a leaver's sessions is not on the admin screen.**
- Where: admin screen; the brief's "Leavers" line.
- Why it matters: removing access stops all data access at once, so the risk is small. But the brief promises all three steps on the admin screen, and the third needs the Supabase dashboard.
- Fix: update the brief to say ending sessions is a dashboard step (the browser key cannot do it without the service role key, which the app must never hold).
- Status (16 Dec 2026, after the review): **Fixed** in the brief: ending sessions is a dashboard step (sign out, never delete).

**R7. The weekly Export all to Drive is manual.**
- Where: brief, Backup; `docs/BACKUP_RESTORE.md`.
- Why it matters: if nobody does it, the only backup is the GitHub one (R1) or Supabase's own.
- Fix: add it to a named person's weekly routine in `docs/KNOWLEDGE_TRANSFER.md`, with the monthly restore test.
- Status (16 Dec 2026, after the review): **Fixed** in the brief, `ADMIN_GUIDE.md` and `KNOWLEDGE_TRANSFER.md` (a name to fill in).

### Low

**R8. Every member can read every job's run log.**
- Where: `job_runs` select policy (migration 022).
- Why it matters: today only the exchange-rate job writes there, with no record data, so nothing leaks. A future job that logs more would be visible to the team.
- Fix: in a new migration, let members read only the exchange-rate job's rows (the dashboard shows its warning to everyone) and keep other jobs' rows for management.
- Status (16 Dec 2026, after the review): **Fixed** (migration 027; database checks).

**R9. `docs/SECURITY_REVIEW.md` F2 count is out of date.**
- Fix: change "18" to "30", or drop the count.
- Status (16 Dec 2026, after the review): **Fixed.**

**R10. Brief out of date on offline lists.**
- Where: brief, Phone (PWA).
- Fix: record the Prompt 16 decision: lists kept offline for 24 hours and cleared on sign-out.
- Status (16 Dec 2026, after the review): **Fixed** in the brief.

**R11. Helper functions missing from `docs/DATA_DICTIONARY.md`.**
- Where: `is_member`, `my_role`, `can_edit_company`, `can_edit_engagement`, `is_agent_for`, the AI decision helpers, the watcher helpers, the search helpers and others.
- Fix: add a short "Helper functions" table: name, what it checks, who may call it.
- Status (16 Dec 2026, after the review): **Fixed:** "Helper functions" in `DATA_DICTIONARY.md`.

**R12. `npm audit` advisories inside `exceljs`.**
- Where: `glob`, `unzipper`, `uuid`, pulled in by `exceljs`.
- Why it matters: the app writes Excel files and never opens uploaded ones, so the unzip advisory is not reached. The forced fix is a breaking downgrade.
- Fix: watch for an `exceljs` release that updates them; do not force the fix.
- Status (16 Dec 2026, after the review): **Recorded** in `SECURITY_REVIEW.md`, D1; no package change.

**R13. Browser suites live outside the repository, with fixed dates and titles.**
- Where: the 26 browser suites used during the build.
- Why it matters: they cannot be rerun by a new maintainer, and two now fail for reasons that are not app faults (section 6a).
- Fix: if they are wanted later, move them into the repository with `@playwright/test` (a new package, to be approved), dates computed from today and labels read from `src/copy`.
- Status (16 Dec 2026, after the review): **Recorded:** the by-hand checklist is the repeatable screen check (`TEST_CHECKLIST.md`, `KNOWLEDGE_TRANSFER.md`, section 5); still open.

## 10. What this review did not cover

- The live Supabase, Cloudflare and Google settings (nothing is deployed).
- A penetration test, or load beyond the seven users.
- Accessibility with a real screen reader (the automated accessibility suite was run).
