# ECube Workspace

Internal web app: 12 modules, 7 users, zero-cost set-up. Read `docs/PROJECT_BRIEF.md` for scope and `docs/PROGRESS.md` for status.

## Stack (approved packages only)

React, Vite, TypeScript, react-router-dom, @supabase/supabase-js, @tanstack/react-query, zod, recharts, chrono-node, exceljs, vite-plugin-pwa, vitest, @testing-library/react. Ask before adding anything else.
Database and login: Supabase (Google sign-in with personal Gmail accounts). Hosting: Cloudflare Pages.

## Rules

- Every table: row level security on, at least one policy, tested as each role (management, team).
- `activities` access is per row: engagement-linked, non-Investor rows are readable by all; others are management only.
- Database changes go only in new numbered files in `supabase/migrations`. Never edit an applied migration.
- Never use or print the Supabase service role key. Never commit `.env` files.
- No hard deletes. Use `deleted_at`.
- Totals come from views and are never stored. Amounts are a number plus a currency. Use en-IN formatting, Asia/Kolkata time, and a financial year of April to March.
- Design lives only in `src/ui/` (`tokens.css` plus component styles). Modules use `src/ui` components and never set colours or sizes themselves.
- Banned colours anywhere: orange, navy, sage, beige, black. Minimum font size 12px. Use the palette in `src/ui/tokens.css` only.
- Pipelines and status modules use swim-lane boards: stage columns × lanes (owner or type).
- Text for users goes in `src/copy/` (plain words, no jargon).
- Sample data only. No real investor, deal or finance data.
- Small changes, one module per task. Run tests and the build before finishing.

## Layout

`src/modules/<module>`, `src/ui`, `src/lib` (supabase client, dates, currency, financial year), `src/copy`, `src/ai` (later), `supabase/migrations`, `supabase/seed`, `supabase/tests`, `docs/`.
`docs/reference/` holds the SPOC's demo (reference for fields and stages only; do not copy its styling).

## Commands

`npm run dev` | `npm run test` | `npm run build` | `npm run lint`

## Working agreement

Plan first and wait for approval. After each task, update `docs/PROGRESS.md` and list what to check by hand.
