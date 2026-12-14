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

- **Prompt 5 (14 Dec 2026):** Companies and contacts.
  - **Migration 006:**
    - `companies` and `contacts` tables, and a `company_summary` view with contact counts (worked out, never stored).
    - `similar_companies()` finds close names as the user types.
    - A `contact_review_months` setting (6).
    - Duplicate names are refused whatever the case or spacing, archived companies included.
    - Changes are recorded in history.
  - **Screens:**
    - Company list with search, sector and owner filters, sorting and Show archived.
    - Company page with details, contacts, and placeholders for engagements and activity.
    - Add and edit forms that warn about close names and block exact ones.
    - Contacts: add, edit, archive and restore.
    - Review contacts list (never contacted first).
  - **Who can do what:** everyone reads. Team members add companies they own and edit only their own (and those companies' contacts). Management edits everything and reassigns owners. The screens hide buttons the user cannot use, and the database refuses them anyway.
  - **Sample data:** `supabase/seed/006_sample_companies.sql` holds 10 made-up companies and 11 contacts, for the test project only.
  - `docs/DATA_DICTIONARY.md` started.
  - **Checks:**
    - 88 database checks, 42 of them new for companies and contacts, run as management, two team members, a leaver, an outsider and an anonymous visitor.
    - 46 unit tests.
    - 29 browser checks of the real screens through a local copy of the Supabase API (PostgREST on local Postgres), as a team member and as management:
      - search and filters;
      - close-match warning, and an exact name in another case or spacing blocked;
      - required-field and email messages;
      - add, edit, archive and restore for companies and contacts;
      - read-only for companies the user does not own, including typing the edit address;
      - owner reassignment;
      - the review list.

- **Prompt 6 (14 Dec 2026):** Engagements for CB and advisory BD, and SEM BD, with a conversation trail and freshness.
  - **Migration 007:**
    - `engagements` table: company, track (CB or SEM), name, stage, owner, value to ECube (amount plus currency), next step and its date. CB only: type, delivery date, payment. SEM only: country, instrument, issue size and exchange. Up to 20 links. Snooze date and reason.
    - `activities` table: meeting, call, BD call, email, note, investor, review, planning, internal and stage change. Access is per row, as the rules say: activities on an engagement that are not Investor are readable by everyone; the rest are management only. Only people who can edit the engagement can add to its trail.
    - The database enforces the stage rules: the stage must belong to the engagement's track; moving back a stage needs a reason; every stage change is written to the trail with the reason.
    - Adding an activity counts as a touch. An old activity counts from the end of its own day; a future-dated one does not count.
    - Snooze must end after today and within 90 days. A snoozed engagement counts as Fresh until its snooze ends.
    - Views `engagement_freshness` (days since touch, Fresh, Ageing or Stale, worked out in India time) and `engagement_list` (names, stage, freshness and a rupee equivalent). Nothing is stored.
  - **Screens:**
    - CB: a swim-lane board (stage columns × owner or type lanes) with counts and rupee totals, plus a list view.
    - SEM: a list (country, instrument, size, stage), plus a board with lanes by owner, instrument or country.
    - Filters for owner, type or instrument, country, stage and freshness (for example "Stale only"), kept in the page address.
    - Engagement page: next step (with Overdue), details, links, the trail newest first, and buttons for Add activity, Change stage, Snooze or End snooze, Edit and Archive.
    - Add and edit forms; "Add engagement" from a company page picks that company.
    - The company page lists its engagements.
  - **Who can do what:** everyone reads engagements. Team members add their own and edit only their own; management edits all. The screens hide what a user cannot do, and the database refuses it anyway.
  - **Sample data:** `supabase/seed/007_sample_engagements.sql`, with 12 made-up engagements (9 CB, 3 SEM) with short trails, mixing Fresh, Ageing, Stale and one snoozed. For the test project only.
  - `docs/DATA_DICTIONARY.md` covers the new tables and views.
  - **Checks:**
    - 145 database checks, 57 of them new. They cover access as each role, the stage rules, snooze limits, touches from activities, and freshness either side of midnight India time.
    - 56 unit tests.
    - 40 browser checks against a local copy of the Supabase API, as a team member and as management:
      - the board, lanes, filters and list;
      - adding an activity makes a stale engagement Fresh;
      - a stage change appears in the trail, and moving back is blocked without a reason;
      - snooze limits;
      - form messages and the https-only link rule;
      - read-only for others' engagements;
      - the SEM list and board, and the company page;
      - archive and restore.
    - The company browser checks still pass.
    - A page scan of the board, phone board, SEM list and engagement page found no text under 12px and no banned colours.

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
- **Company duplicates:** the unique key ignores case and all spaces, and covers archived companies too, so an archived company is restored rather than added again. Close names (for example a misspelling) give a warning, not a block.
- **Company owners:** a new company is owned by whoever adds it. Team members cannot hand a company to someone else; management can. A company with no owner (for example from an import) can be edited by management only.
- **Contacts follow their company:** whoever may edit the company may edit its contacts.
- **Contact dates:** "last contacted" is entered by hand until the Weekly log (Prompt 7) fills it in. It is a date, stored as noon India time.
- **Company list filtering is done in the browser.** It is fine for hundreds of companies; revisit if the list passes a few thousand.
- **No DELETE policies on any table.** A hard delete through the API affects no rows.
- **Engagement name:** each engagement has a short name (for example "Leadership" or "Green bond"), as on the demo's cards, so one company can have several.
- **SEM size vs fee:** the issue size (for example $30M) is kept apart from ECube's own fee (the value to ECube). Totals use the fee only.
- **Activity types:** the brief's list plus email, note and stage change.
- **Stage changes** go through one database function and are always written to the trail. Moving back needs a one-line reason.
- **Touches:** adding an activity counts. An activity dated in the past counts from the end of its day. A future-dated one does not count.
- **Snooze** is limited to 90 days and needs a reason.
- **Last stages:** engagements in a last stage (Completed, Lost) are counted as closed and never go stale.
- **Board totals** are added up on screen from the view's rupee figures. Dashboard totals will come from views (Prompt 13).
- **Rupee equivalent:** worked out with the `usd_inr` setting until the exchange-rate table arrives (Prompt 23).
- **Activities are recorded in history**, like other tables.
- **SEM opens on the list** (few, detailed mandates); the board is one click away.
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

### Questions from Prompt 5 (for the SPOC; the build works either way)

17. **Sectors:** free text with suggestions for now. Does ECube want a fixed list, for example the sectors used in its ESG reports?
18. **Contact details for the whole team:** every team member can see every contact's email and phone, as the brief says all users read Companies. Confirm, or limit email and phone to the company owner and management. Ties in with item 9 (DPDP).
19. **Six months for Review contacts:** confirm the period. It is a setting, so management can change it without code.

### Questions from Prompt 6 (for the SPOC; the build works either way)

20. **Snooze limit:** 90 days. Is that right?
21. Items 3 and 4 above, the SEM stages and the stale and ageing days, now show directly on the boards. Both are settings or table rows, so they change without code.

## Check by hand (Prompt 6)

On the test project, after applying migration 007 and `supabase/seed/007_sample_engagements.sql`:
1. Open CB and advisory BD: a board with 5 stage columns and lanes by owner. Switch lanes to Type, then to List. Choose Freshness "Stale": only stale cards remain.
2. Open a stale engagement you own and add an activity dated today: it turns Fresh, and the activity is at the top of the trail.
3. Change its stage forward: the trail shows "Stage: … → …". Try to move it back with no reason: a plain message asks for one.
4. Snooze it for 100 days: refused. Snooze for 10 days with a reason: the Snoozed tag shows. End the snooze.
5. As a team member, open an engagement you do not own: no Edit, Stage, Snooze or Add activity buttons, but the trail is readable.
6. Open SEM BD: a list with country, instrument, size and stage. Switch to Board with lanes by Country.
7. Open a company page: its engagements are listed, and "Add engagement" picks that company.
8. As management, log an Investor activity on an engagement, then sign in as a team member: it must not show in the trail.
9. Run `supabase/tests/rls_checks.sql` in the test project's SQL editor: every line should say PASS.

## Check by hand (Prompt 5)

On the test project, after applying migration 006 and the sample-data file:
1. As a team member, add a company. Then try to add the same name in capitals with extra spaces: it must be blocked. Try a misspelling (for example "Sampel Solar"): a warning must list Sample Solar Co.
2. As a team member, open a company you do not own: no Edit, Archive or Add contact buttons.
3. As management, set an owner on a sample company, archive it, find it under Show archived, and restore it.
4. Add a contact with a bad email: a plain message. Archive and restore a contact.
5. Open Review contacts: 5 sample contacts, "Not recorded" first.
6. Run `supabase/tests/rls_checks.sql` in the test project's SQL editor: every line should say PASS.
