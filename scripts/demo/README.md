# The clickable demo

A build of the Workspace that anyone can click through with no database and no sign-in. It shows made-up sample data, and saves nothing.

## How it works

- `scripts/demo/record.sh` builds a local sample database (every migration, the files in `supabase/seed/`, and four made-up people from `demo-people.sql`). It runs the app against it, and opens every screen as a manager and as a team member. Every answer the database gives is saved to `src/demo/data/demo-data.json`, and the time to `src/demo/recorded.ts`.
- `npm run build:demo` builds the app into `dist-demo/` with those answers beside it (`src/demo/`, switched on only in this build). The app's requests are answered in the browser from the saved answers. Saving shows "Demo: changes are not saved". The clock starts at the recording time, so "today" matches the data.
- The live build (`npm run build`) contains none of this: the demo code is left out when `VITE_DEMO` is not set.

## Re-recording (after a screen or the sample data changes)

Needs a local Postgres (as for `npm run test:db`), a PostgREST binary and Playwright with Chromium. Nothing here touches Supabase.

```bash
POSTGREST_BIN=/path/to/postgrest scripts/demo/record.sh
```

```bash
npm run build:demo
```

Then publish `dist-demo/` (for example as a Claude artifact, or any static host). Only sample data is recorded: never point the recorder at a database with real data.

## Limits

- Anything not opened while recording (an unusual filter, a search for other words) shows an empty list. Searches recorded: solar, water, health, energy, sample.
- AI features, voice, import, exports and the phone install do nothing in the demo.
- The two people are Meera Iyer (management) and Rohan Mehta (team), switched in the strip at the top.
