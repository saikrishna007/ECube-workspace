# ECube Workspace

One internal web app for ECube Investment Advisors that replaces separate Excel and Google Sheet trackers: 12 modules, 7 users, zero-cost set-up.
Scope and rules: [`docs/PROJECT_BRIEF.md`](docs/PROJECT_BRIEF.md). Status: [`docs/PROGRESS.md`](docs/PROGRESS.md).

## Run it

Needs Node 20 or later.

```bash
npm install
```

```bash
cp .env.example .env
```

Fill in `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` (the public anon key only, never the service role key). Then:

```bash
npm run dev
```

| Command | What it does |
|---|---|
| `npm run dev` | Run locally |
| `npm run test` | Unit tests (Vitest) |
| `npm run lint` | Type check (TypeScript) |
| `npm run build` | Production build into `dist/` |

`/health` shows the app version and whether the database answers.

## Releases

- **Release 1:** login and roles, Companies, CB and SEM engagements, weekly log, meetings, tasks, Today panel, audit, import.
- **Release 2:** investor conversations, compliance, candidates, EI tracker, financials, statement of accounts, dashboard, search and export, voice and scheduling, PWA, backup, deployment.

## Not built

Full accounting, automatic compliance filing, app-store apps, WhatsApp alerts, file uploads (links to Drive only), automatic Gmail logging. AI features and the outside-information watcher are in the roadmap only.
