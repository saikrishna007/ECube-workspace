# ECube Workspace

One internal web app for ECube Investment Advisors. It replaces the separate Excel and Google Sheet trackers with 12 modules for 7 people (2 management, 5 team), on free services.

- **What it covers:** business development pipelines (CB and advisory, SEM), companies and contacts, the weekly log and meetings, personal tasks, investor conversations, candidates, compliance, the EI tracker, financials, the statement of accounts and the Monday review.
- **Who sees what:** management sees everything; team members see the shared work and their own tasks. The database enforces this, not only the menu.
- **Data:** everything in this repository is made-up sample data. Real data is loaded later by management, through the import and upload screens, after ECube signs off.

Scope and rules: [`docs/PROJECT_BRIEF.md`](docs/PROJECT_BRIEF.md). Status and decisions: [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Handover documents

| Document | For | What it covers |
|---|---|---|
| [`docs/USER_GUIDE.md`](docs/USER_GUIDE.md) | Everyone | Each module, step by step, for management and team |
| [`docs/CHEAT_SHEET.md`](docs/CHEAT_SHEET.md) | Everyone | One page: daily and weekly steps |
| [`docs/GLOSSARY.md`](docs/GLOSSARY.md) | Everyone | The words the app uses |
| [`docs/ADMIN_GUIDE.md`](docs/ADMIN_GUIDE.md) | Management | People, settings, reassign, restore, export, backups, monthly checks, upgrade path and costs |
| [`docs/KNOWLEDGE_TRANSFER.md`](docs/KNOWLEDGE_TRANSFER.md) | Whoever maintains the app | How it is built, accounts, deployment, making a change safely |
| [`docs/DATA_DICTIONARY.md`](docs/DATA_DICTIONARY.md) | Maintainer, management | Every table and column, its source of truth and owner |
| [`docs/OPEN_ITEMS.md`](docs/OPEN_ITEMS.md) | Management, maintainer | Deferred features and known limits |
| [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md) | Maintainer | Setting up Supabase, Cloudflare, Google sign-in and the scheduled jobs |
| [`docs/RUNBOOK.md`](docs/RUNBOOK.md) | Maintainer, management | What to do when something goes wrong; the monthly routine |
| [`docs/BACKUP_RESTORE.md`](docs/BACKUP_RESTORE.md) | Maintainer | Weekly backup and how to restore |
| [`docs/RUNNING_MIGRATIONS.md`](docs/RUNNING_MIGRATIONS.md) | Maintainer | Applying database changes, and which are applied where |
| [`docs/DATA_LOADING.md`](docs/DATA_LOADING.md) | Management | Loading the trackers and finance sheets |
| [`docs/TEST_CHECKLIST.md`](docs/TEST_CHECKLIST.md) | Management, a team member | Hand checks before the pilot and go-live |
| [`docs/SECURITY_REVIEW.md`](docs/SECURITY_REVIEW.md) | Maintainer | Security findings and how each was handled |
| [`docs/FINAL_REVIEW.md`](docs/FINAL_REVIEW.md) | Management, maintainer | The final review: checks run and risks ranked, each with a fix and its status |
| [`docs/GO_LIVE.md`](docs/GO_LIVE.md) | Management, maintainer | From no accounts to the Workspace in use: every step in order, who does it, and where the details are |

## Run it on your computer

Needs Node 22 (see `.node-version`) and a Supabase project to point at (use **ecube-test**, never live).

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`: the project URL and the public **anon** key only. Never the service role key, and never commit `.env`. Then:

```bash
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Run the app locally |
| `npm run test` | Unit and component tests (Vitest) |
| `npm run lint` | Type check (TypeScript) |
| `npm run build` | Production build into `dist/` |
| `npm run build:demo` | Clickable demo into `dist-demo/`: recorded sample answers, no database or sign-in, saves nothing ([`scripts/demo/README.md`](scripts/demo/README.md)) |
| `npm run test:db` | Apply every migration to a local Postgres and run the access checks (needs Postgres 16 or later) |
| `npm run check:security` | Look for secrets and missing security headers |
| `npm run import:check -- <kind> <file.csv>` | Check an import file offline |
| `npm run design` | Preview of the shared screen parts with sample data |
| `npm run eval:paste`, `eval:search`, `eval:outside` | Measure the AI features against the example files (needs Cloudflare details) |

`/health` shows the app version and whether sign-in and the database answer. `/api/health` is the same for an uptime monitor.

To put it online, follow [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Release plan

- **Release 1:** sign-in and roles, Companies, CB and SEM engagements, weekly log, meetings, tasks, the Today page, change history, CSV import.
- **Release 2:** investor conversations, compliance, candidates, EI tracker, financials, statement of accounts, the Monday review, search and export, quick add by sentence and voice, install on a phone, backup, deployment, security review.
- **Optional extras (built, switched off until management turns AI on):** AI Paste an update, AI search, Ask and Draft; daily exchange rates; the outside watcher, its inbox and the weekly compliance check.
- **Handover:** these documents. Pilot with sample data first; real data only after ECube signs off the checklist in `docs/TEST_CHECKLIST.md`.

## Out of scope

Full accounting; automatic compliance filing; app-store apps; WhatsApp alerts; file uploads (links to Google Drive only); automatic Gmail logging; sending emails or messages for people (drafts are copied by hand); anything the AI would change by itself (every AI suggestion waits for a person). See [`docs/OPEN_ITEMS.md`](docs/OPEN_ITEMS.md) for what is deferred.
