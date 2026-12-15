# Backup and restore

The free Supabase plan keeps **no backup you can download**. The weekly backup below is the only copy of the Workspace's data outside Supabase. If it stops running, nothing else protects the data.

## Read first: the backup is public

**This repository is public, and the weekly backup files are not locked.** Anyone signed in to GitHub can download them from the Actions tab. The team decided this on 15 Dec 2026, while the database holds **sample data only** (`docs/PROGRESS.md`, open issue 65).

A backup contains every table, including:
- investors, deals and finance records;
- the people allowed to sign in: their names and personal Gmail addresses.

**Before any real data is loaded**, do one of these:
1. make the repository private (GitHub → Settings → General → Danger Zone → Change visibility); or
2. ask for the backup file to be locked with a password; or
3. switch the weekly workflow off and use Export all by hand instead.

Then set the repository variable **`REAL_DATA`** to `true` (GitHub → Settings → Secrets and variables → Actions → **Variables** → New repository variable). From then on the workflow's first step, **Refuse to publish real data**, stops every run while the repository is public. So a backup with real data is never made where anyone can download it (`docs/SECURITY_REVIEW.md`, item B1).

**Left out on purpose:** sign-in sessions and one-time sign-in codes, because they could be used to sign in as someone. A restore doesn't need them; people simply sign in again.

## The two copies

| | Export all (Admin → Backup) | Weekly backup (GitHub) |
|---|---|---|
| What | One Excel file: a contents sheet, then one sheet per table, every column, archived rows included | Three files: `roles.sql`, `schema.sql`, `data.sql`, plus `README.txt` with the date and checksums |
| Who | Management only, by hand. The database refuses anyone else. Each export is in Admin history | GitHub, automatically, every Sunday at about 01:47 India time |
| Use it to | Read or check the data; keep a copy you can open in Excel | **Restore** the database |
| Kept | Wherever you save it. Keep it private and delete it when done | On GitHub, the newest 8 (about two months) |

Excel cannot be loaded back into the database. To restore, use the weekly backup.

## Where the backup files are, and the free limits

- **Where:** GitHub → this repository → **Actions** → **Weekly backup**. Open a run, then download **ecube-backup-<date>-run<n>** from the **Artifacts** box at the bottom. It downloads as a zip.
- **Retention:**
  - each backup is kept for 56 days;
  - after each run, all but the newest 8 are deleted;
  - GitHub never keeps one longer than 90 days, so download any copy you want to keep for longer.
- **Cost:** free. GitHub Actions minutes and artifact storage cost nothing for a public repository. If the repository is made private, the free plan's 2,000 minutes a month and 500 MB of storage are far more than needed: a run takes about two minutes, and eight sample-data backups are under 3 MB.
- **GitHub stops a schedule** in a public repository when nothing has been pushed to it for 60 days. GitHub sends an email first. Turn it back on with Actions → Weekly backup → **Enable workflow**.
- **The schedule runs from the default branch only.** At the moment that is `claude/stoic-bell-kkzkks`. If the default branch changes, merge `.github/workflows/weekly-backup.yml` into it.
- **Scheduled runs can start late**, sometimes by an hour, when GitHub is busy.
- **Supabase pauses a free project after 7 days without use.** A paused project can't be backed up, and the run fails. Restore the project from the Supabase dashboard.
- **Failure emails** for scheduled runs go to the person who last changed the workflow file.

## Setting up the weekly backup (once)

1. In Supabase, open **ecube-live** → **Connect** → **Session pooler**. Copy the URI. It looks like `postgresql://postgres.<ref>:[YOUR-PASSWORD]@aws-0-<region>.pooler.supabase.com:5432/postgres`.
   - Use the **session pooler**, not the direct connection: GitHub's machines can't reach the direct address on the free plan.
   - Replace `[YOUR-PASSWORD]` with the database password. If the password has symbols such as `@ : / ? #`, reset it to letters and digits, or write each symbol in its `%` form (`@` is `%40`).
   - This is the database password, **not** the service role key. Never use or paste the service role key.
2. In GitHub → this repository → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**: name `SUPABASE_DB_URL`, value the URI. GitHub never shows it again, including in run logs.
3. Actions → **Weekly backup** → **Run workflow**. After about two minutes the run is green, and an **ecube-backup-…** artifact appears under Artifacts.
4. Open the run's **Check the files look complete** step: it lists the date, the three files and their sizes.

If the run is red, the step that failed says why. Common causes: the secret is missing, the password is wrong, or the project is paused.

## The weekly routine (two minutes, every Monday)

1. GitHub → Actions → Weekly backup: Sunday's run is green.
2. The run has an artifact, and there are at most 8 backups in all.
3. If a run failed, fix the cause, press **Run workflow**, and note it in the restore log below.

## Restore into ecube-test (the monthly test)

**What you need:**
- the PostgreSQL 17 command-line tools (`psql`):
  - Windows: the PostgreSQL 17 installer, with only "Command Line Tools" ticked;
  - Mac: `brew install libpq`;
- a copy of this repository;
- a terminal that runs bash: Git Bash on Windows, or Terminal on a Mac.

**Before you start:**
- ecube-test must have **the same migrations as ecube-live**. Check the table in `docs/RUNNING_MIGRATIONS.md`.
- Once real data exists, a restore copies it into ecube-test. That needs ECube's approval (see `docs/RUNNING_MIGRATIONS.md`), and ecube-test must be emptied afterwards (step 7).

1. Download the newest backup from GitHub (see above) and unzip it. You need `data.sql`.
2. Count the rows in the backup:
   ```bash
   scripts/backup-counts.sh path/to/data.sql > from-backup.txt
   ```
3. Copy the **ecube-test** session pooler URI (Supabase → ecube-test → Connect → Session pooler), with its password. **Check the project name says ecube-test.**
4. Empty ecube-test and load the backup in one go. If anything goes wrong, nothing is changed:
   ```bash
   psql "<ecube-test URI>" --single-transaction -v ON_ERROR_STOP=1 -v target=ecube-test -f supabase/restore/empty_for_restore.sql -c "SET session_replication_role = replica" -f path/to/data.sql
   ```
   It prints "Emptied 19 Workspace tables and the signed-in users." and then one `COPY` line per table.
   - Without `-v target=ecube-test` it refuses and changes nothing.
5. Count the rows in ecube-test and compare:
   ```bash
   psql "<ecube-test URI>" -q -X -A -F ' ' -t -f supabase/restore/table_counts.sql > restored.txt
   ```
   ```bash
   cut -d' ' -f1,2 restored.txt | diff - from-backup.txt && echo "Counts match"
   ```
6. Open the test app, sign in (everyone has to sign in again), and spot-check records. Use the monthly checklist below.
7. With real data only: empty ecube-test again, using the step 4 command without the `-f path/to/data.sql` part. Then reload the sample data from `supabase/seed/`.

## If ecube-live is lost: rebuild it in a new project

Use this only if the live project can't be recovered from the Supabase dashboard.

1. Create a new Supabase project and set up Google sign-in, as for ecube-live.
2. Apply every migration in `supabase/migrations/`, in number order, up to the same number as live (`docs/RUNNING_MIGRATIONS.md`).
3. Load the newest backup as in steps 1–5 above, with `-v target=new-project` instead of `-v target=ecube-test`.
4. Point the website at the new project: in Cloudflare Pages, change `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`, then redeploy.
5. Change the `SUPABASE_DB_URL` secret to the new project and run the weekly backup once by hand.

**Don't rebuild from `schema.sql`.** The restore test found that a schema-only restore does not bring back:
- the sign-in gate on Supabase's sign-in table;
- the rules that stop signed-out visitors calling database functions.

The migrations rebuild both exactly. `schema.sql` and `roles.sql` are kept so you can compare.

## Monthly restore test checklist

Do this in the first week of each month, and record it in the log below.

| # | Check | Done |
|---|---|---|
| 1 | Sunday's backup run was green and has an artifact; no more than 8 backups are listed. | [ ] |
| 2 | Download it; `README.txt` shows last Sunday's date. | [ ] |
| 3 | `backup-counts.sh` lists 19 Workspace tables and `auth.users`. | [ ] |
| 4 | The restore into ecube-test finished with no `ERROR`. | [ ] |
| 5 | The counts in ecube-test match the backup exactly. | [ ] |
| 6 | Sign in to the test app as management: CB, SEM, Companies and Investor conversations show the expected numbers. | [ ] |
| 7 | Sign in as a team member: no management lists; only their own saved views. | [ ] |
| 8 | Pick three records changed last week (one deal, one task, one note): each shows the change. | [ ] |
| 9 | Someone not on the allowed list can't sign in to the test app. | [ ] |
| 10 | With real data only: ecube-test emptied again afterwards. | [ ] |

## Restore log

| Date | By | Backup used | Result | Notes |
|---|---|---|---|---|
| 15 Dec 2026 | Claude (build session) | Local rehearsal with sample data: Supabase CLI 3.6.0 dump of a Supabase Postgres 17 stand-in for live | **Passed** | All 20 tables (19 Workspace plus sign-in users) matched the source in count and fingerprint, in ecube-test and in a new project. Access rules held. The test also found two gaps, now fixed: sign-in tokens were in the dump, and a schema-only rebuild drops the sign-in gate. Details: `docs/PROGRESS.md`, Prompt 17. The first restore from real Supabase is still to be done (checklist above). |
