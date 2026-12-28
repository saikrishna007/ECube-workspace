# Running database migrations

Database changes live in `supabase/migrations/` as numbered SQL files. They are applied **in number order, once each**, first to `ecube-test`, then to `ecube-live`.

## Rules

- Never edit a file that has already been applied to either project. Make a change by adding a new numbered file.
- Always apply to `ecube-test` first, run the checks, then apply the same files to `ecube-live`.
- Then run `supabase/tests/schema_fingerprint.sql` in both projects: every line must match (see `docs/DEPLOYMENT.md`, section 2).
- Never load real data into `ecube-test` unless ECube has approved it.

## New, empty project: one paste

`scripts/combine-sql.sh` writes `go-live/ecube-migrations.sql`: every migration in number order, in one transaction (if any part fails, nothing is applied). Paste it once into the SQL editor and run it. Then mark every row below as applied for that project. It also writes `go-live/ecube-test-sample-data.sql`, the sample data, for **ecube-test only**. The `go-live/` folder is not committed.

## Apply to a Supabase project (SQL editor)

1. Open the project in the Supabase dashboard (test first), then **SQL Editor**, then **New query**.
2. Open the next file that has not been applied yet, for example `001_foundation.sql`. Paste the whole file and click **Run**.
3. Repeat for each later file, in number order.
4. Record what you applied in the table at the bottom of this page.

## Check the access rules (test project only)

1. In the SQL editor on **ecube-test**, paste the whole of `supabase/tests/rls_checks.sql` and run it.
2. Every line in the messages should start with `PASS`. A failure stops the run with an error starting `FAIL`, naming the check.
3. The file runs inside a transaction that is rolled back, so its sample users and changes are not kept.

Do not run the checks on `ecube-live`.

## Check locally (developers)

`scripts/db-test.sh` creates a throwaway local Postgres database, adds a small stand-in for Supabase's `auth` schema (`supabase/tests/local/supabase_stub.sql`), applies every migration and runs the checks. It never connects to Supabase.

```bash
npm run test:db
```

## Applied so far

| File | ecube-test | ecube-live |
|---|---|---|
| 001_foundation.sql | 28 Dec 2026 | 28 Dec 2026 |
| 002_users_and_settings.sql | 28 Dec 2026 | 28 Dec 2026 |
| 003_stages.sql | 28 Dec 2026 | 28 Dec 2026 |
| 004_audit_log.sql | 28 Dec 2026 | 28 Dec 2026 |
| 005_sign_in_gate.sql | 28 Dec 2026 | 28 Dec 2026 |
| 006_companies_and_contacts.sql | 28 Dec 2026 | 28 Dec 2026 |
| 007_engagements_and_activities.sql | 28 Dec 2026 | 28 Dec 2026 |
| 008_weekly_log_meetings_tasks.sql | 28 Dec 2026 | 28 Dec 2026 |
| 009_admin_history_feedback.sql | 28 Dec 2026 | 28 Dec 2026 |
| 010_import.sql | 28 Dec 2026 | 28 Dec 2026 |
| 011_indexes.sql | 28 Dec 2026 | 28 Dec 2026 |
| 012_faster_access_checks.sql | 28 Dec 2026 | 28 Dec 2026 |
| 013_management_modules.sql | 28 Dec 2026 | 28 Dec 2026 |
| 014_finance.sql | 28 Dec 2026 | 28 Dec 2026 |
| 015_monday_dashboard.sql | 28 Dec 2026 | 28 Dec 2026 |
| 016_search_views_export.sql | 28 Dec 2026 | 28 Dec 2026 |
| 017_export_all.sql | 28 Dec 2026 | 28 Dec 2026 |
| 018_health_and_usage.sql | 28 Dec 2026 | 28 Dec 2026 |
| 019_signed_out_access.sql | 28 Dec 2026 | 28 Dec 2026 |
| 020_ai_foundation.sql | 28 Dec 2026 | 28 Dec 2026 |
| 021_paste_to_update.sql | 28 Dec 2026 | 28 Dec 2026 |
| 022_fx_job.sql | 28 Dec 2026 | 28 Dec 2026 |
| 023_outside_watcher.sql | 28 Dec 2026 | 28 Dec 2026 |
| 024_watcher_fetch.sql | 28 Dec 2026 | 28 Dec 2026 |
| 025_watcher_ai.sql | 28 Dec 2026 | 28 Dec 2026 |
| 026_outside_inbox.sql | 28 Dec 2026 | 28 Dec 2026 |
| 027_tighten_grants.sql | 28 Dec 2026 | 28 Dec 2026 |

## Sample data (test project only)

Files in `supabase/seed/` hold made-up records for trying the app. Run them in the SQL editor of **ecube-test only**, after the migration with the same number. Never run them on live: live data comes from the import screen.

| File | What it adds |
|---|---|
| `006_sample_companies.sql` | 10 sample companies and 11 sample contacts, some not contacted for over six months. Safe to run twice. |
| `007_sample_engagements.sql` | 12 sample engagements (9 CB, 3 SEM), each with a short trail; some fresh, some ageing, some stale, one snoozed. Needs `006_sample_companies.sql` first. Safe to run twice. Fixed in Prompt 13: the first run now sets the touch dates (before, every deal looked touched today until the file was run again). |
| `013_sample_management.sql` | 6 sample investor conversations, 6 candidates, 6 compliance items (one overdue, two due soon, one filed, one with no date, dated from today) and 7 EI payments in this financial year (past months Actual, later months Planned). Sets the EI commitment to ₹60,00,000 only if none is set. Owners are management people. Safe to run twice. |
| `014_sample_finance.sql` | One sample Financials snapshot and one Statement of accounts snapshot for this financial year, dated the end of last month, both marked as **test figures** so every screen warns about them. Made-up numbers (not the demo's). The Financials EBITDA for the last month is deliberately ₹5,000 off, so Figures that disagree has something to show. Safe to run twice. |
| `008_sample_log_and_tasks.sql` | 10 weekly log entries and meetings for this week and last (some planned meetings still need notes, one at 11 pm), and 10 personal tasks spread across whoever has signed in. Needs `007_sample_engagements.sql` first. Safe to run twice. |

## Writing access rules (from migration 012)

Write each rule's checks inside a `select`, for example `using ((select public.is_management()))` and `owner_id = (select auth.uid())`. The database then checks once per query instead of once per row, which keeps lists fast with thousands of rows. Give every link column an index; `supabase/tests/rls_checks.sql` fails if one is missing.

## Checks you can run on your computer

- `npm run test:db`: applies every migration to a local database and runs the access checks.
- `npm run test:speed`: loads 3,000 sample rows per list and fails if any list query takes 2 seconds or more.
- `npm run check:security`: looks for `.env` files, the service role key and anything that looks like a secret in the tracked files.
