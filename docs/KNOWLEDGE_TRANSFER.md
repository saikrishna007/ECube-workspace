# Knowledge transfer

For whoever looks after the Workspace after handover. Read this, then [`DEPLOYMENT.md`](DEPLOYMENT.md) and [`RUNBOOK.md`](RUNBOOK.md). The project's rules are in `CLAUDE.md` at the top of the repository; they apply to people and to Claude Code alike.

## 1. How it is built

```
 Browser or installed phone app (React)
        │  signs in with Google, then talks to Supabase with the person's own sign-in
        ▼
 Cloudflare Pages ── serves the app's files
        │          └─ small functions under /api: health check, AI (/api/ai/test, extract, search, ask)
        ▼
 Supabase (one project for test, one for live)
   ├─ Sign-in (Google, personal Gmail; email and password for job accounts only)
   └─ Postgres database: tables, views, functions, row level security on every table

 GitHub Actions (scheduled jobs, each signs in with its own job account)
   ├─ daily exchange rates      ├─ outside watcher (daily)
   ├─ weekly compliance check   └─ weekly backup (uses the database address secret)

 Cloudflare Workers AI (optional): called only by the /api functions and the watcher
```

**The database is the lock.** Who may read or change each row is decided by row level security policies and checked functions in Postgres. The menu and route guards in the app only hide links. Every rule is tested in `supabase/tests/rls_checks.sql` as management, team, a leaver, an outsider, a signed-out visitor and each job account.

**No service role key anywhere.** The app uses the public anon key and the person's own sign-in. The jobs sign in with their own limited accounts (`agent_accounts`). The only powerful secret is the database address for the weekly backup (a GitHub secret).

**Totals are never stored.** Every total, freshness, due-soon flag and dashboard figure comes from a database view, worked out when read, in India time, with a financial year of April to March.

**Nothing is deleted.** Archive sets `deleted_at`. Every change goes to `audit_log` through a trigger.

**AI never writes by itself.** Every AI or watcher output is a pending suggestion; a person accepts each part, and the database applies it as that person.

### Stack

React 19, Vite, TypeScript, react-router-dom, TanStack Query, zod, recharts, chrono-node, exceljs, vite-plugin-pwa, Vitest and Testing Library; fast-xml-parser for the watcher job only. Ask before adding any other package (`CLAUDE.md`).

### Where things are

| Path | What |
|---|---|
| `src/modules/<module>/` | One folder per module: screens, `api.ts` (database calls), `rules.ts` (logic with tests) |
| `src/ui/` | All design lives here (`tokens.css` and the shared components); modules use these and set no design of their own. |
| `src/copy/en.ts` | Every word users see |
| `src/lib/` | Supabase client, dates and money formatting (`format.ts`), offline lists, the scheduled jobs' logic |
| `src/ai/` | AI provider, the fixed AI menu, endpoints' logic, checks on every reply |
| `src/app/` | Sign-in, routes, menu, route guards |
| `functions/api/` | Cloudflare Pages functions (health, AI) |
| `supabase/migrations/` | Numbered database changes, 001 to 026 |
| `supabase/seed/` | Made-up sample data (ecube-test only) |
| `supabase/tests/` | Access checks, dashboard checks, schema fingerprint, a local stand-in for Supabase's sign-in schema |
| `supabase/restore/` | Helpers for restoring a backup |
| `scripts/` | Database tests, security check, import check, AI evaluations, the jobs' entry points |
| `.github/workflows/` | Daily rates, daily watcher, weekly compliance check, weekly backup |
| `public/_headers` | Browser security headers (checked by `npm run check:security`) |
| `docs/` | Everything written down, including this file |

## 2. Accounts and owners

All services belong to **one dedicated admin Gmail account** created for the Workspace, with two-step verification, and a second ECube person as co-owner or recovery contact on each. No service belongs to anyone's personal account (`PROJECT_BRIEF.md`).

**Fill in at handover:**

| | Name |
|---|---|
| Admin Gmail account address | ______________________ |
| Person who holds the admin account | ______________________ |
| Second person with co-owner or recovery access | ______________________ |
| Person who maintains the app after handover | ______________________ |
| Person who saves the weekly Export all to the admin Drive folder, and runs the monthly restore test | ______________________ |

| Service | What it holds | Owned by | Secrets kept there |
|---|---|---|---|
| GitHub (`saikrishna007/ECube-workspace` today; move to the admin account) | Code, scheduled jobs, weekly backups | Admin account (to move) | `SUPABASE_URL`, `SUPABASE_ANON_KEY`, `SUPABASE_DB_URL`, `FX_AGENT_EMAIL` / `FX_AGENT_PASSWORD`, `WATCH_AGENT_EMAIL` / `WATCH_AGENT_PASSWORD`, `CF_ACCOUNT_ID`, `CF_AI_TOKEN`; variable `REAL_DATA` |
| Supabase: ecube-test and ecube-live (Mumbai) | Database and sign-in | Admin account | Database passwords (in a password manager only) |
| Cloudflare | Pages hosting, Workers AI | Admin account | `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, the `AI` binding |
| Google Cloud | The Google sign-in client | Admin account | Client secret (pasted into Supabase only) |
| UptimeRobot | Uptime alerts on `/api/health` | Admin account | — |
| Google Drive folder | Exports, year-end backup copies, finance sheets | Admin account | — |

Data owners for each table are in [`DATA_DICTIONARY.md`](DATA_DICTIONARY.md) ("Every table at a glance"): management data is owned by Sree and Harsh jointly; shared work by each record's owner.

**Today:** the repository is under the builder's GitHub account and is **public**; ecube-test, ecube-live and Cloudflare Pages are not created yet. Moving the repository to the admin account and making it private are open items before real data.

## 3. Deployment, in short

Full steps: [`DEPLOYMENT.md`](DEPLOYMENT.md).

1. **Database changes** go to ecube-test first: paste each new migration from `supabase/migrations/` into the SQL editor, in number order. Check, then the same files on ecube-live. Record each in [`RUNNING_MIGRATIONS.md`](RUNNING_MIGRATIONS.md). Confirm both match with `supabase/tests/schema_fingerprint.sql`.
2. **The app** deploys by itself: Cloudflare Pages builds the production branch (`npm run build`, output `dist`) on every push. Preview builds use the test project.
3. **Roll back** a bad deploy from Cloudflare → Workers & Pages → ecube-workspace → Deployments → the last good one → ⋯ → **Rollback to this deployment** (`RUNBOOK.md`). A database change cannot be rolled back that way: write a new migration that undoes it.
4. **Jobs** pick up code changes on their next run; they run from the repository's default branch.

The production branch should be `main` (today everything is on `claude/stoic-bell-kkzkks`, which is also the default branch; open item).

## 4. Making a change with Claude Code, safely

Claude Code reads `CLAUDE.md` and follows it. Keep these habits:

1. **Start from the docs.** Ask it to read `CLAUDE.md`, `docs/PROJECT_BRIEF.md` and `docs/PROGRESS.md` first.
2. **Plan first, then approve.** Ask for a short plan and say yes before it writes code. One module per task; small changes.
3. **Work on a branch,** never straight on the production branch. Merge after the checks pass and someone has tried it on the preview address (which uses ecube-test).
4. **Database changes only in a new numbered migration** (`027_…sql`, and so on). Never edit one that has been applied. Every new table: row level security on, at least one policy, a row in the access matrix in `supabase/tests/rls_checks.sql` for every role. No hard deletes.
5. **Never give it real data or secrets.** Sample data only in prompts and tests. Never paste the service role key, database password, tokens or `.env` into a chat. It must never print or commit them.
6. **Keep the design and wording rules in `CLAUDE.md`:** design only in `src/ui`, user text only in `src/copy/en.ts`.
7. **Run the checks before finishing:**
   - `npm run test`, `npm run lint`, `npm run build`, `npm run check:security`;
   - `npm run test:db` for any database change (needs a local Postgres);
   - try the screens as management and as a team user on ecube-test.
8. **Ask it to update `docs/PROGRESS.md`** (done, decisions, open issues, what to check by hand) and any document the change affects, such as the data dictionary or user guide.
9. **Read the diff** before merging, and apply migrations to test, then live, yourself.

New packages, a new external service, or anything touching sign-in, access rules, backups or AI need a second person's review.

## 5. Testing, in short

| Check | Command | What it proves |
|---|---|---|
| Unit and component tests | `npm run test` | Logic, formatting, forms, AI reply checks, job logic |
| Type check | `npm run lint` | The code fits together |
| Build | `npm run build` | The app builds for Cloudflare |
| Security scan | `npm run check:security` | No secrets or `.env` in the files; security headers present |
| Database access checks | `npm run test:db` | Every migration applies; every table, view and function gives each role exactly what it should |
| Speed | `npm run test:speed` | Lists and the dashboard stay fast with thousands of rows |
| By hand | `docs/TEST_CHECKLIST.md`, `docs/PHONE_CHECKS.md` | What a real person sees, on real devices |

The browser suites used while building the app are not in the repository (they needed local test helpers and a package that is not on the approved list). The by-hand checklist is the repeatable check of the screens: run it after any change to a screen, at least the section for that module, as management and as team (`FINAL_REVIEW.md`, R13).

## 6. Where to look when something breaks

[`RUNBOOK.md`](RUNBOOK.md): sign-in fails, the database is paused, a deploy breaks the site, someone can't see a module, and the monthly routine. Backups and restore: [`BACKUP_RESTORE.md`](BACKUP_RESTORE.md). Known limits: [`OPEN_ITEMS.md`](OPEN_ITEMS.md).
