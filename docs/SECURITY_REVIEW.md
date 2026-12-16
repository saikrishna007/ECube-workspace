# Security review: Release 2

**Reviewed:** 15 Dec 2026, at the end of Release 2 (Prompt 19), against migrations 001–019.
**Scope:** the web app, the database, the Pages Function, the GitHub workflow, and the files people download.
**Result:** no high risk is left open. The one high risk (B1, the public backup) is accepted by the team while the database holds sample data only. It has a guard and a go-live gate.

How to read this:
- **Risk** is what could go wrong with real data: high, medium or low.
- **Status** is either **Fixed** (with the check that proves it) or **Accepted** (why, by whom, and when it must be looked at again).
- Open issue numbers refer to `docs/PROGRESS.md`.

## Summary

| # | Area | Finding | Risk | Status |
|---|---|---|---|---|
| K1 | Service role key | Not used anywhere in the app, functions, workflow or docs | — | Fixed: `npm run check:security` |
| K2 | Database password | Held as a GitHub secret for the weekly backup | Medium | Accepted (issue 68) |
| F1 | Public functions | Signed-out visitors could call 30 of the 56 functions and had read grants on 37 views and 19 of the 20 tables (row level security returned nothing) | Medium | **Fixed: migration 019** |
| F2 | Security definer functions | 30 functions run with owner rights (18 when first reviewed) | Medium | Fixed: each checks the caller; matrix-tested |
| F3 | Helper functions | Anyone signed in, even an outsider, can call 14 pure helpers | Low | Accepted |
| V1 | Views over management tables | 20 views read management tables | High if wrong | Fixed: all `security_invoker`; matrix-tested |
| C1 | Offline store | Lists kept on the device for 24 hours | Medium | Fixed: cleared on sign-out, person change, **role change or removal** (new) |
| C2 | Query cache, service worker, browser cache | Data in memory; the service worker caches app files only | Low | Fixed: cleared on sign-out |
| C3 | Sign-in token in the browser | Supabase keeps the session in localStorage | Medium | Fixed: content security policy (H1) |
| E1 | List export (CSV, Excel) | Management only, logged | Medium | Fixed: database refuses others; formula guard |
| E2 | Export all | Management only, logged | Medium | Fixed: database refuses others |
| E3 | Downloaded files | Leave the app's control once saved | Medium | Accepted: checklist 0.7 |
| B1 | Weekly backup | Public repository; the file is not locked | **High** with real data | **Accepted** while sample-only; guard added |
| B2 | Restore into ecube-test | Live data copied to the test project | Medium | Accepted (issue 67) |
| H1 | Browser security headers | None were set | Medium | **Fixed: `public/_headers`** |
| D1 | Library advisories | exceljs pulls in packages with known advisories | Low | Accepted; re-checked 16 Dec 2026 |
| T1 | Table rights | Signed-in people held the default right to empty a table (`TRUNCATE`), which ignores row level security, and to delete | Medium | **Fixed: migration 027** |
| T2 | Job run lines | Every member could read every job's run lines | Low | **Fixed: migration 027** |
| S1 | Sign-in | Anyone with a Gmail account can try to sign in | Low | Fixed: gate refuses unlisted emails |
| S2 | Voice input | The browser maker turns speech into text | Low | Accepted (Prompt 15 decision) |
| P1 | Two people's test | No second person has yet tried to break in as a team user | High until done | **Open: before go-live** (checklist 0.1) |

## K. The service role key and other secrets

**K1. Every place the service role key could be used.** The app never uses it, and no file holds it.

| Place | What it holds | Checked |
|---|---|---|
| The web app (`src/`) | Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the public key) | `npm run check:security` fails on any mention of `service_role` outside the local test stand-in |
| Cloudflare Pages variables | The same two names only (`docs/DEPLOYMENT.md`) | Check 0.6 in `docs/TEST_CHECKLIST.md` |
| Pages Function `functions/api/health.ts` | Calls with the public key only, and only the `apikey` header | Unit tests in `healthCheck.test.ts` |
| GitHub workflow | `SUPABASE_DB_URL` (see K2), not the service role key | Read `weekly-backup.yml` |
| Supabase dashboard | The key exists there, as in every Supabase project | Nobody copies it; the runbook never asks for it |
| Local tests | `supabase/tests/local/supabase_stub.sql` creates a role by that name for the stand-in database; there is no key | — |

**K2. The database password** (inside `SUPABASE_DB_URL`) gives full access to the database: more than the service role key.
- It is stored as a repository secret. GitHub never shows it after saving, and workflows started from forks cannot read it.
- Anyone who can edit workflows in this repository could misuse it. **Accepted** (open issue 68): keep write access to the admin account and its co-owner, and change the password if anyone with write access leaves.

## F. Functions anyone can call

**F1. Fixed by migration 019.** Supabase grants the signed-out role (`anon`) every table, view and function, including ones made later. Row level security already returned nothing, but one missing policy in a future migration would have exposed a table.
- Migration 019 removes every grant from `anon`, now and for anything made later.
- It keeps one: `health_check()`, which returns `true` and nothing else.
- Signed-in people keep exactly the grants they had: the migration copies them first.
- **Checks:**
  - the access matrix calls every function and reads every view as a signed-out visitor: all refused except the health check;
  - the Prompt 19 browser checks confirm `companies`, `investor_list`, `settings`, `search_all` and `my_role` give 401 without signing in, while `/api/health` still works.

**F2. Security definer functions** run with the owner's rights, so each must check the caller itself. All of them set `search_path = ''`, so a caller cannot swap in their own tables. There were 18 at this review; the final review (Prompt 26) counted 30. The table below lists the first 18; the later ones are covered in sections A and J, and every function is listed in `DATA_DICTIONARY.md`, Helper functions.

| Function | Who may call | Guard |
|---|---|---|
| `my_role`, `is_member`, `is_management` | Anyone signed in | Answer only about the caller |
| `can_edit_company`, `can_edit_engagement` | Anyone signed in | Answer only about the caller's rights |
| `note_visit` | Members | Refuses non-members; records only the caller and today |
| `log_export` | Management | Refuses everyone else |
| `backup_tables`, `backup_rows` | Management | Refuses everyone else; only real tables, never views |
| `monthly_check` | Management | Refuses everyone else |
| `reassign_counts`, `reassign_owner` | Management | Refuses everyone else; the total must match what was shown |
| `handle_new_user`, `sync_profile_name`, `keep_one_manager`, `audit_row`, `audit_setting`, `touch_engagement_from_activity` | Nobody (triggers) | Not callable by anyone signed in |

**F3. Pure helpers.** Fourteen functions only work something out from their arguments: `today_ist`, `fy_start_year`, `freshness_of`, `company_name_key` and the like. They read no table. Anyone signed in, even someone not on the list, can call them, and learns nothing. **Accepted**, low.

**How the matrix guards this from now on.** `supabase/tests/rls_checks.sql`, section "Access matrix: every view and every function", does two things:
- It calls every function and reads every view as management, team, a leaver, an outsider and a signed-out visitor, and checks the expected result for each (rows, nothing, refused or error).
- It fails if any view or function in the database is missing from the matrix, so the next migration cannot add one without saying who may use it.

A planted test (a management view without `security_invoker`, and an unlisted function) made the run fail, as it should.

## V. Views over management tables

**V1.** The four management tables are investor conversations, candidates, compliance items and EI payments. Finance snapshots are also partly management-only (statement of accounts), as are the audit log, import batches and module visits.

All 37 views are `security_invoker`, so each reader's own row level security applies. These views read management-only rows, and the team reads nothing from each one (matrix-tested):

`investor_list`, `candidate_list`, `compliance_list`, `ei_list`, `ei_summary`, `ei_monthly`, `dash_ei_plan`, `dash_compliance`, `dash_cash`, `dash_revenue_budget`, `dash_pipeline_by_stage`, `dash_overdue_tasks`, `dash_deals_needing_action`, `soa_lines`, `soa_totals`, `soa_bank`, `finance_mismatches`, `audit_list` (management rows), `import_list`, `usage_weekly`.

Views that mix shared and management rows show the team only its share. This is checked row by row in sections 013 and 014 of `rls_checks.sql`:
- `archived_records`
- `audit_list`
- `activity_list` (investor-linked activities)

`fx_current` always returns one line. For anyone who may not read rates, that line is empty.

## C. Cached data

**C1. The offline store** (`localStorage`, key `ecube-offline-lists`) keeps lists the person opened, for reading offline for up to 24 hours. It is tied to one person and one app version. It is wiped when:
- they sign out;
- another person signs in on the same browser;
- it is older than 24 hours;
- **new in Prompt 19:** the database says they are no longer on the list, or their role changed (for example from management to team). The lists kept under the old access are removed from the device and from the screen at the next online check.

Proved by the Prompt 19 browser checks: an investor list kept while management is gone after the move to team, and everything is gone after removal from the list.

**Accepted:** a person taken off the list whose device stays offline can still read, for up to 24 hours, lists they had already opened. They saw that data while employed, and it is on their own device. Low.

**C2. Other caches.**
- The query cache is memory only and is cleared on sign-out.
- The service worker precaches the app's own files only (`runtimeCaching: []`). `/api/` is never served from it.
- On sign-out, every browser cache except the app files is deleted.
- Database answers are not cached by the service worker.

**C3. The sign-in token** sits in `localStorage`, as Supabase does by default. A script injected into the page could read it. Two things guard against that:
- the content security policy (H1) blocks inline and outside scripts;
- React escapes all text it shows.

## E. Every export path

| Path | Who | Guard | Logged |
|---|---|---|---|
| List export, CSV or Excel (`export_rows`) | Management | The database refuses anyone else (team, leaver, outsider, signed out); at most 20,000 rows | Yes, in Admin → History |
| Export all (`backup_tables`, `backup_rows`) | Management | The database refuses anyone else; tables only; key order | Yes |
| Weekly backup (GitHub artifact) | See B1 | — | GitHub run log |
| Import template download | Anyone signed in | Holds column names only, no data | No need |
| Monthly check (`monthly_check`) | Management | Refuses everyone else | No |
| Restore scripts (`supabase/restore/`) | The admin, by hand | `empty_for_restore.sql` refuses unless told which target it is | — |

**Spreadsheet formulas.** Any cell starting with `=`, `+`, `-`, `@`, a tab or a return is saved as text, with a leading apostrophe, in list exports and in Export all. So a value typed into the workspace cannot run as a formula when the file is opened (`exporting.ts`, `backup.ts`, unit-tested).

**E3. Downloaded files** sit in the person's Downloads folder, outside the app's control. **Accepted:**
- only management can export, and every export is logged;
- the runbook asks that files go into the admin Drive folder and are deleted from laptops (check 0.7 in `docs/TEST_CHECKLIST.md`).

## B. Backups

**B1. The weekly backup is public and not locked.**
- **The finding.** This repository is public, so any signed-in GitHub user can download the weekly backup. With real data, that would publish every investor, deal and finance figure, and the staff Gmail addresses.
- **The decision.** The team chose this on 15 Dec 2026, twice, while the database holds sample data only.
- **Status: Accepted** while sample-only. Two things hold it in place:
  1. **A guard (new).** The workflow refuses to make a backup when the repository variable `REAL_DATA` is `true` and the repository is public. Turning on `REAL_DATA` is step 1 of the go-live gate below.
  2. **A go-live gate.** Before the first real record is loaded, one of these must be done:
     - make the repository private;
     - lock the backup file with a password;
     - switch the workflow off and use Export all into the admin Drive folder.

  **This is a hard stop for go-live, not a later improvement.**

**B2. Restoring into ecube-test** copies live data into the test project. **Accepted** (open issue 67): get approval, keep ecube-test management-only, and empty it afterwards.

## H. Browser security headers

**H1. Fixed: `public/_headers`.** Cloudflare Pages sends these headers with every page:

| Header | What it does |
|---|---|
| `Content-Security-Policy` | The app's own scripts only, with no inline or text-built scripts. Connections go only to Supabase. The page cannot be shown inside another site. No plug-ins. Forms post only to the app. |
| `X-Frame-Options: DENY` | Older browsers: never inside another site |
| `X-Content-Type-Options: nosniff` | Files are read only as the type they say they are |
| `Referrer-Policy: strict-origin-when-cross-origin` | Other sites never see page addresses (which can hold search words) |
| `Permissions-Policy` | Microphone for the app itself only (voice input); no camera, location, payment or USB |
| `Strict-Transport-Security` | Always HTTPS |

**Checks:**
- Every page, for both roles, opens under the policy with no violation, including:
  - the Monday dashboard charts;
  - search;
  - all management modules;
  - Admin;
  - CSV and Excel downloads.
- An injected inline script is blocked.
- Under `wrangler pages dev`, the headers are served and the service worker still installs.
- `npm run check:security` fails if a header goes missing or the policy is loosened for scripts.

## D. Libraries

**D1. Advisories.** `npm audit` reports 2 high and 6 moderate advisories. All of them come through exceljs and its zip, uuid and glob helpers.
- The app only **writes** Excel files in the browser. It never opens an uploaded zip or Excel file (imports and uploads are CSV), and has no file system to write into.
- The fix npm offers is a downgrade to exceljs 1.7.0, which would break the exports.

**Accepted**, low. Run `npm audit` again at each release.

Re-checked in the final review (16 Dec 2026): still 8 advisories (2 high, 6 moderate), all in exceljs's own `glob`, `unzipper` and `uuid`. The unzip advisory is about opening zip files, which the app never does. No forced fix (it would break the exports). Check again whenever exceljs releases a new version.

## S. Sign-in and voice

**S1. Sign-in.**
- Google sign-in creates an account only for emails on the allowed list: the trigger from migration 005 refuses anyone else.
- A person taken off the list keeps a valid session for up to an hour. Every policy refuses them at once, because the list is checked on each request (matrix: "left the company").

**S2. Voice.** In Chrome the browser maker (Google) turns speech into text. The app says so next to the Speak button, and typing always works. **Accepted** in Prompt 15. Do not dictate sensitive figures.

## A. AI (Prompt 20)

**A1. Whose rights.** The AI function checks the caller's own sign-in token with Supabase and records usage with that same token through `ai_start` and `ai_finish`. There is no service role key in the AI code; `npm run check:security` still finds none. **Fixed** (by design; checks in `rls_checks.sql` "020: …").

**A2. Limits and switch.** The switch and both daily limits are checked in the database, under a lock, before any model is called, so a person cannot skip them from the browser. **Fixed** (database checks and the Pages Function run).

**A3. What is kept.** Usage rows and log lines hold no text. Proposals keep their source text so a person can check the suggestion; they follow the same access rules (own, or management). **Accepted.**

**A4. Where text goes.** Cloudflare Workers AI by default. Gemini is refused for ECube data in code (public text only), and Ollama works only on a developer's computer. Cloudflare's data terms must be read and accepted by ECube before real text is sent: until then AI stays **off** on live. **Open** (PROGRESS issue 87).

**A5. Browser.** The browser only calls `/api/ai/test` on the same site; the security policy did not need a new address. **Fixed.**

**A6. Pasted text is data, not orders (Prompt 21).** The note goes to the model between markers, with rules that it is data; markers inside the note are neutralised. Whatever the model returns is checked with zod and only fills a pending suggestion: nothing reaches the real tables without a person's click on each part. 5 injection notes are tested (unit tests and `docs/AI_EVAL.md`); each made only a pending suggestion. One copied an order into a suggested field (PROGRESS issue 89). **Fixed** (by design; risk shown to the reviewer).

**A7. Accepting runs as the person (Prompt 21).** `ai_apply_group` is security invoker: an accepted part is written with the person's own access rules (activities per row, contacts by company owner, stage moves with reasons). A part can be decided once; the database refuses a second click. **Fixed** (database checks "021: …").

**A8. Pasted text kept (Prompt 21).** The note stays in `ai_proposals.source_text`, readable by the person who pasted it and management, and is left out of Admin history. How long to keep it is not yet decided. **Open** (PROGRESS issue 92).

**A9. Browser (Prompt 21).** `/api/ai/extract` is on the same site; no new address in the security policy. **Fixed.**

**A10. The model never writes a query (Prompt 22).** `/api/ai/search` accepts only one item from a fixed menu with its own fields (a strict zod check; anything else is refused as an unreadable answer). The browser runs a fixed query for each kind, filling only the plan's filters, with the person's own login, so the database rules apply. Unit tests cover refused items and fields and injection sentences. **Fixed.**

**A11. Role menus (Prompt 22).** Management-only lists are on nobody's menu. A team member's question about them is blocked by words before any AI call; investor entries and other people's tasks are blocked after AI reads the request, on the server and again in the browser. 10 of 10 access questions blocked (`docs/AI_EVAL.md`). **Fixed.**

**A12. What Ask and Draft send (Prompt 22).** One deal the person can open (read with their token), its last five log entries and, for a draft, up to five contact names and roles: no emails, phones or ids. Nothing is saved; drafts are never sent by the app. Cloudflare's data terms (A4) apply here too. **Open** with A4.

**A13. Browser (Prompt 22).** `/api/ai/search` and `/api/ai/ask` are on the same site; no new address in the security policy. Reading aloud uses the device's own voice. **Fixed.**

## J. Scheduled jobs (Prompt 23)

**J1. The job's login is as narrow as it can be.** The daily exchange rate job signs in as a job account listed in `agent_accounts`, not `allowed_users`: no profile, no role, not a member. It may add only today's Frankfurter-labelled row to `fx_rates` (date, source and bank date checked by a policy and by a trigger) and its own line to `job_runs` (time and author set by the database). It reads no table or view and cannot change or archive anything; the access matrix checks this for every table, view and function as "rate job". No service role key. **Fixed** (database checks "022 …" and "matrix: rate job …"; browser checks against the local API).

**J2. The job's password.** Kept only in GitHub repository secrets, masked in logs. If leaked, it allows adding one day's rate under the Frankfurter label, which management can archive. Change it in Supabase and in the secret. **Accepted** (PROGRESS issue 102).

**J3. Email sign-in turned on.** Needed for the job account. "Confirm email" stays on, and the sign-in gate refuses any email on neither list, so a stranger gets no account. **Accepted** (PROGRESS issue 101).

**J4. What the job sends out.** Only a request for the day's public rates to api.frankfurter.dev; no ECube data. The app itself calls no new address. **Fixed.**

**J5. The watcher's login (Prompt 24a).** Its own job account (job "watcher"), not the exchange rate job's. It reads live sources and topics, and adds items, proposals and status lines; it reads nothing back, changes nothing and cannot read engagements, investors, finance or compliance. Tested before any code uses it: database checks "023 …" and "matrix: watch job …", and browser checks against the local API. If its password leaks, the worst is junk items and suggestions, which management reviews. **Fixed.**

**J6. Proposals are never applied by themselves (Prompt 24a).** A proposal is always added as pending; only management can decide it, once; who and when are recorded by the database and the content cannot change. Applying an accepted proposal comes in 24d. **Fixed** (for this step).

**J7. Outside text is data (Prompt 24a).** Items keep the link, title, date and a short extract (at most 1,000 characters), never whole articles. The text is shown as plain text, never as HTML. **Fixed** (by design; fetching comes in 24b).

**J8. Sources' terms (Prompt 24a).** A source cannot be switched on until someone records when its terms were checked. Not yet done for the three listed feeds. **Open** (PROGRESS issue 106).

**J9. The watcher fetching from outside sites (Prompt 24b).** One request per source per day, naming the app (`ECubeWorkspaceWatcher/1.0`, no personal details), at least 5 seconds apart per site, 30-second time limit, 2 MB limit. Robots rules are read and obeyed; where a site blocks its rules file (SEBI and RBI do), only the published feed is read and the screen says so (decision of 16 Dec 2026). Only switched-on sources with a terms date are read. **Fixed.**

**J10. Untrusted feed text (Prompt 24b).** Feeds are parsed with fast-xml-parser after a strict validity check; a feed that declares its own entities is refused (no entity expansion). HTML in feeds is turned into plain text before anything is stored; at most 300 characters of extract and 500 of title; links must be http(s). The app shows stored text as plain text only. The XML reader runs only in the GitHub job and is not in the app bundle. **Fixed.**

**J11. Copyright (Prompt 24b).** Link, title, date and a short extract only; never whole articles. Checked by the database (extract at most 1,000 characters) and the job (300). **Fixed.**

**J12. The watcher's AI calls (Prompt 24c).** The watcher's job account may start AI calls for its two features only (`watcher_triage`, `watcher_summary`), through the same `ai_start`/`ai_finish` as people: the AI switch, its own daily limit (50, at most 1,000) and the total limit all apply, and each call is logged with job "watcher" and no person. It may finish only its own calls, read none of the usage, and mark only items it stored in the last day, once. Team and the exchange rate job are refused. Tested in `supabase/tests/rls_checks.sql`. **Fixed.**

**J13. What the model sees and what it may change (Prompt 24c).** Only public text already published by a regulator (source, date, title and at most 3,000 characters of the feed text) is sent; nothing from the Workspace. The text sits between markers and the model is told it is data, never instructions. Its reply is checked with zod and against the item: a summary, step or date words with a number or month the item does not have are refused; date words not in the item are dropped. The only result is one **pending** suggestion labelled "AI summary: check the source." and the item's relevant mark; nothing is applied, and only management can see suggestions. Matching to compliance items, companies and deals is done by rules in the database, not by the model. **Fixed.**

**J14. The Cloudflare token for the watcher (Prompt 24c).** Stored only as the GitHub secret CF_AI_TOKEN, with the account ID as CF_ACCOUNT_ID; never in the repository, never logged. It should be a token that can only run Workers AI (`docs/DEPLOYMENT.md`, section 11). Logs hold feature, model, outcome, time and attempts only, never the text. **Fixed** (the token itself is made by ECube: check by hand).

**J15. Deciding outside suggestions (Prompt 24d).** `decide_outside_proposal` runs with the owner's rights (it must create tasks for other people and edit notes), so it checks for itself: management only, the suggestion is locked and must still be pending, every target record must exist and be live, and text lengths are limited. A suggestion's status can change only through this function (a session flag only it sets); its result and reason cannot be changed afterwards. Every decision and change is in the history. **Fixed** (database checks).

**J16. Humans in every compliance step (Prompt 24d).** The weekly check can only record what it found and make a pending suggestion; it cannot change a compliance item. A due date changes only when management accepts, ticks "I have read the source" and types the date; the AI's or page's date words are never filled in. **Fixed** (database and browser checks).

**J17. What the watcher account can see (Prompt 24d).** `watcher_compliance_sources` gives the watcher only the id, source link and last dates of live, unfiled compliance items; it cannot read titles, notes or owners, or any other table. It reads pages only where the site's robots rules allow it, and never works around a block. **Fixed** (database checks).

## T. Table rights (Prompt 26)

**T1. Truncate and delete rights.** Supabase gives signed-in people every table right by default. Row level security already made deletes do nothing, but `TRUNCATE` (empty a table) is not covered by row level security. The app could not send it, but nothing in the database stopped it. Migration 027 takes away `TRUNCATE`, `DELETE`, `REFERENCES` and `TRIGGER` on every table and view for signed-in and signed-out people, and for tables made later. Archiving is the only way to remove a record. **Fixed** (database checks: no such right remains; truncate and delete are refused for management and team).

On Supabase, tables created later by Supabase's own admin role (not by migrations) would still get its default rights; every table in this app is made by a migration, and the check fails if any table has those rights.

**T2. Job run lines.** Every member could read every job's lines in `job_runs`. Only the rate job writes there today, with no record data, but the watcher account is allowed to. Since migration 027, members read only the rate job's lines (the dashboard warning needs them); management reads all. **Fixed** (database checks).

## P. Before go-live

**P1. A second person must try to read management data as a team user** (the prompt's CAREFUL note). This cannot be done by the person who built the rules. It is check 0.1 in `docs/TEST_CHECKLIST.md`. It stays **open** and blocks go-live until it is signed.

## Re-running this review

At each release, or after any migration:

```bash
npm run test:db
```

```bash
npm run test:speed
```

```bash
npm run check:security
```

```bash
npm audit --omit=dev
```

Add each new view or function to the access matrix in `supabase/tests/rls_checks.sql`; the run fails until you do. Add any new outside address the app calls to `connect-src` in `public/_headers`.
