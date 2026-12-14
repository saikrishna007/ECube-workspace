# Progress

Each prompt from the prompt pack adds a line under Done, records decisions, and updates Open issues.

## Done

- **Prompt 0 (14 Dec 2026):** Added `docs/PROJECT_BRIEF.md`, `CLAUDE.md`, this file and `docs/DEMO_NOTES.md`. Copied the SPOC's demo into `docs/reference/`. No application code.
- **Prompt 1 (14 Dec 2026):** Scaffolded Vite, React 19 and TypeScript, with react-router-dom, TanStack Query, zod and supabase-js.
  - `src/lib/format.ts`: Indian grouping, lakh and crore, accounting brackets, USD compact, Asia/Kolkata date keys, and the April-to-March financial year. 14 unit tests, including the IST midnight boundary and 31 March / 1 April.
  - `src/lib/supabase.ts`: a client using the anon key only, plus a health check.
  - `src/modules/registry.ts`: the 12 modules with routes and access levels.
  - `src/copy/en.ts`: all user-facing wording.
  - Placeholder pages for each module behind a placeholder auth guard, a `/health` page, and a not-found page.
  - `npm run lint` is the TypeScript type check, so no ESLint package was added.
  - Checked: test, lint and build pass, and a headless browser renders every route with no errors.
- **Prompt 2 (14 Dec 2026):** Database foundation in `supabase/migrations/`.
  - **001:** pg_trgm, the `user_role` type, and the updated_at and created_by triggers.
  - **002:** `allowed_users`, `profiles` and `settings` (stale_days 14, ageing_days 7, due_soon_days 14; usd_inr and ei_annual_commitment empty until management sets them; ai_enabled false), plus `my_role()`, `is_member()` and `is_management()`.
  - **003:** `stages` (CB: 5 stages; SEM: 3, still to be confirmed).
  - **004:** `audit_log` with a generic trigger that stores only changed fields, and labels archive and restore separately.
  - `supabase/tests/rls_checks.sql` acts as management, team, an archived user, an outsider and an anonymous visitor. It also checks that every table has row level security and at least one policy. 41 checks pass locally (`npm run test:db`).
  - A deliberately loosened policy was caught by the checks, so they can fail.
  - `docs/RUNNING_MIGRATIONS.md` added.
- **Prompt 3 (14 Dec 2026):** Sign-in with Google and role guard.
  - **Migration 005:** an after-insert trigger on `auth.users` refuses any email not live on `allowed_users` (no account and no profile is left behind) and creates the profile with the name management entered. It is case-insensitive.
  - **App:** an `AuthProvider` with session, role and name, and the sign-in page.
    - A plain message for a refused email: Supabase reports it as "Database error saving new user", and the app recognises that.
    - A "No access" screen for removed users.
    - `canSee()` and `RequireModule`, so typing a management address sends a team user home with a note.
    - Sign-out clears all cached data.
  - **Checks:**
    - 46 database checks, including unlisted, archived and mixed-case emails.
    - 23 unit tests.
    - 7 browser checks against a faked Supabase: signed out, refused email, team and management access, a typed address, a removed user.
  - `docs/SETUP_SIGN_IN.md` covers the Google Cloud and Supabase steps for personal Gmail accounts.

- **Prompt 4 (14 Dec 2026):** App shell and shared building blocks in `src/ui`.
  - **Design tokens** (`tokens.css`): teal and violet on cool grey, graphite text, magenta for warnings (no amber), six chart series colours. All colours and sizes live here only.
  - **Shell:** a teal sidebar grouped by who can see the data (My work: Only you; Workspace: All team; Management: Management only). It becomes a Menu drawer below 800px wide. Also a skip link, an offline notice, and the user's name, role and sign-out.
  - **Components:** Page, Section, Card, sign-in layout, error / empty / loading states, toasts, confirm dialog, form fields (text, select, Indian date with weekday, money with INR/USD, people picker, segmented control), sortable and paged DataTable, FilterBar kept in the page address, SwimLaneBoard (stage columns × owner or type lanes, collapsible lanes, counts and totals), archive and restore with confirmation.
  - `src/lib/records.ts`: archive and restore set `deleted_at`, and errors become plain messages.
  - **Checks:**
    - 34 unit and component tests (DataTable, FilterBar and SwimLaneBoard run in jsdom).
    - 46 database checks.
    - The 7 sign-in browser checks still pass inside the new shell.
    - A page scan at desktop and phone widths found no text under 12px and no banned colours.
  - **Design preview** (`npm run design`, opens `preview.html`): every building block with made-up sample data, for reviewing the look. It is not part of the app build.

## Decisions

- **Platform:** Option 1 from the midterm report. React, Vite and TypeScript with Supabase, hosted on Cloudflare Pages, built with Claude Code, on a zero-cost set-up.
- **Sign-in:** ECube has no Google Workspace and uses personal Gmail accounts. Google sign-in with an External consent screen and basic scopes only (openid, email, profile). `allowed_users` is the only gate.
- **Account ownership:** a dedicated admin Gmail account owns GitHub, Supabase, Cloudflare and Google Cloud, with two-step verification and a second co-owner. Finance sheets and backups live in Drive folders owned by that account.
- **Leavers:** remove from `allowed_users`, revoke sessions, reassign records. All three are supported from the admin screen.
- **Activities access is per row.** Engagement-linked, non-Investor activities are readable by all users. Unlinked and Investor activities are management only. The Weekly log and Meetings screens are management only.
- **Personal tasks for every user.** Each user sees only their own; management can read all.
- **Import:** a management-only import screen in the app with a dry run, using the user's session. No Node script with tokens or keys.
- **Export:** buttons for management only. Treated as convenience, not a security control.
- **PWA:** the app shell is cached; data is not cached offline in version 1. Caches are cleared on sign-out.
- **Backup:** Export all to Excel, saved weekly to the admin-owned Drive folder, with a monthly restore test. No database dumps in GitHub Actions artifacts.
- **Role helper name:** the pack's `current_role()` cannot be used: `current_role` is a reserved word in SQL. It is called `my_role()` instead.
- **Role stored once:** the role lives only in `allowed_users`. `profiles` holds id, email and name. Every access check looks up `allowed_users`, so archiving a person's row cuts off their data access at once, even with a session still open. This covers the leaver case for personal Gmail accounts.
- **Test packages:** jsdom added as a dev-only package for component tests. It is not shipped to users.
- **Palette:** teal and violet. Orange, navy, sage, beige and black are banned. Warnings use magenta instead of amber.
- **No DELETE policies on any table.** A hard delete through the API affects no rows.
- **Scope:** AI features (Prompts 20 to 22) and the outside watcher (Prompt 24) go in the roadmap section of the final report, not into this build.

## Open issues

### Decisions needed from the SPOC

1. Final user list, roles, and each person's exact Gmail address.
2. Whether Financials is visible to the team or management only.
3. The SEM stage list (the demo shows Prospect, Discussion, Active only).
4. The stale and ageing thresholds (14 and 7 days suggested) and the compliance "due soon" window (14 days suggested).
5. Which demo numbers are right. See "Numbers that disagree" in `docs/DEMO_NOTES.md`, which lists 13 items, including arithmetic errors in the statement of accounts.
6. The column layouts of the Google Sheets behind Financials, Statement of accounts and the EI tracker.
7. Which data may be loaded, when, and who approves each cleaned file.
8. Who owns the admin Gmail account, who is the backup owner, and who maintains the app after handover.
9. Data retention and what notice contacts need under the DPDP Act, 2023.
10. Twenty real scheduling sentences for the parser tests (Prompt 15).
11. Five questions Sree and Harsh ask in the Monday review (Prompt 13).

### Team decisions

12. **Pushing works.** The earlier 403 was fixed. Work is pushed to `claude/stoic-bell-kkzkks` after each prompt.
13. **Design (decided 14 Dec):** design is built in from the start (see the Design section of the brief). Banned colours: orange, navy, sage, beige, black. Minimum font size 12px. Swim-lane boards with stage columns and owner or type lanes.
14. **Supabase free-plan pause.** The free database pauses after 7 days without use, and the pilot runs over the holidays (15 to 31 Dec). Option: bring forward the daily exchange-rate job (Prompt 23); its daily write also keeps the database awake.
15. **Timeline.** Release 1 was due 6 Dec, Release 2 is due 14 Dec, and handover is 10 Jan 2027. The proposed plan:

    | Dates | Prompts |
    |---|---|
    | 14 to 20 Dec | 0 to 6 |
    | 21 to 27 Dec | 7 to 10 (Release 1; pilot starts) |
    | 28 Dec to 3 Jan | 11, 12, 13, 15, 16 |
    | 4 to 10 Jan | 14, 17, 18, 19, 23, 25 |

### Environment notes

16. The build session cannot reach Supabase or Cloudflare. Migrations are tested against a local Postgres with a stand-in for Supabase's `auth` schema. Creating the projects, applying migrations and deploying are manual steps for the team.
