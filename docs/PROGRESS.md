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

- **Prompt 7 (14 Dec 2026):** Weekly log, Meetings, Personal tasks and the Today panel.
  - **Migration 008:**
    - Activities gain a start time, an end time and "notes after the meeting". Times are stored as India local time next to the date, so an 11 pm meeting stays on its own date.
    - `tasks` table: title, priority, status, due date, tag and owner. Each member sees and edits only their own tasks; management can read everyone's but not change them. `done_at` is set by the database.
    - Views: `activity_list` (log entries with names, and whether a meeting is over or needs notes), `task_list`, and three Today views (`today_tasks`, `today_stale_engagements`, `today_meetings_without_notes`).
    - A `meeting_notes_days` setting (14).
  - **Screens:**
    - **Today** (the home screen): summary tiles, then my tasks due today or overdue (one click moves a task on), my stale engagements, and my past meetings that still need notes. Management has a Mine / Whole team switch.
    - **Weekly log** (management only): Monday to Friday columns, Previous / This / Next week (kept in the page address), today's column marked, and a Weekend column only when something was logged then. The Add entry form has type, date, times, title, area, optional engagement, note and people (team plus outside names). Entries linked to an engagement show in its trail and link to it. Entries only management can see have a violet edge.
    - **Meetings** (management only): Upcoming, Need notes, Past and All. Upcoming meetings have an "Add to Google Calendar" link, built from Google's public link template with India time (no API, nothing sent until the person saves it in their calendar). Past meetings have Add or Edit notes.
    - **Personal tasks:** filters for status, priority, due and tag, kept in the page address. Add, edit, move status on, archive and restore. Management can switch to everyone's tasks, read only.
    - Engagement trails now show meeting times and the notes written afterwards, and Add activity takes times for meetings and calls.
  - **Who can do what:** Weekly log and Meetings are blocked in the menu, by the route guard, and in the database (team members never receive unlinked or Investor activities). Tasks are private to their owner, except that management can read them.
  - **Sample data:** `supabase/seed/008_sample_log_and_tasks.sql` adds log entries and meetings for this week and last, and 10 tasks. It keeps the freshness spread of the 007 sample data.
  - **Checks:**
    - 195 database checks, 50 of them new:
      - tasks as each role;
      - the weekly-log rule for the team;
      - 11 pm dates;
      - which meetings need notes (planned ahead, over, recent, no notes yet);
      - Today views marking only the user's own rows as theirs;
      - history and no hard deletes.
    - Turning off the task read rule on purpose made the checks fail, as it should.
    - 81 unit tests: weeks, meeting filters, time checks, task filters and order, status cycle, and the Google Calendar link (11 pm stays on the same date; a one-hour default rolls past midnight correctly).
    - 47 browser checks, as a team member and as management, run at 10 pm India time:
      - Today shows only the user's items, and management sees the whole team;
      - moving a task's status;
      - adding a task;
      - notes after a meeting, which then show in the trail;
      - Weekly log and Meetings blocked for the team;
      - an 11 pm entry lands in today's column and in the engagement's trail;
      - the calendar link keeps 11 pm on the same date;
      - Need notes and Past views;
      - task filters, archive and restore;
      - management reading everyone's tasks without changing them.
    - The engagement and company browser checks still pass.
    - A page scan of Today, Weekly log, Meetings and Tasks at desktop and phone widths found no text under 12px and no banned colours.

- **Prompt 8 (14 Dec 2026):** Change history, the Admin area, Reassign owner and Send feedback.
  - **Migration 009:**
    - `audit_list` view: history rows with the name of the person who made each change.
    - People (`allowed_users`):
      - a Gmail address cannot be changed (archive the person and add them again);
      - at least one person with access must stay in management;
      - a name cannot be blank, and a name change also updates the person's profile.
    - Settings are checked by the database:
      - day counts are whole numbers from 1 to 365;
      - Ageing must be fewer days than Stale;
      - the dollar rate is between 0 and 1,000;
      - the EI commitment cannot be negative.
    - `archived_records` view: archived companies, contacts, engagements and activities, with who archived them and when.
    - `reassign_counts` and `reassign_owner` (management only):
      - move every company and engagement from one person to another in one step;
      - the number of records must match the number the person confirmed, otherwise nothing moves;
      - each record's change goes in its history, plus one summary entry.
    - `feedback` table and `feedback_list` view.
  - **Screens:**
    - **Change history tab** on each engagement (management only): who changed what and when, with before and after values in plain words (stage names, owner names, rupee amounts, dates).
    - **Send feedback** button at the top of every page. It saves the page address, the message and who sent it.
    - **Admin** (management only, in the Management menu). Its tabs:
      - People: add, edit name and role, remove access, give access again;
      - Settings;
      - Archived records: filter by kind, then Restore;
      - Reassign owner: the confirmation names the number of records, and that number must be typed before the button works;
      - Feedback: mark done or reopen;
      - Admin history: people, settings and reassignments.
  - **Who can do what:** Admin is blocked in the menu, by the route guard and in the database. The team cannot see change history, even by typing the address.
  - **Checks:**
    - 240 database checks, 45 of them new:
      - reassign as each role;
      - a wrong confirmed number moves nothing;
      - the reassign records in history;
      - before and after values in history;
      - the people rules;
      - the settings rules;
      - archived records and restore;
      - feedback access for each role, an archived user, an outsider and someone signed out.
    - Two deliberate breaks were each caught by the checks:
      - taking out the count check;
      - letting the team read all feedback.
    - 98 unit tests, adding: history formatting, people and settings rules, the typed-number check, feedback and the menu.
    - 48 browser checks, as a team member and as management:
      - the team is kept out of Admin and change history;
      - feedback;
      - history with before and after values;
      - every Admin tab;
      - reassign refused when the count changed in the meantime, then 3 records moved and logged.
    - The weekly log, engagement and company browser checks still pass.
    - A page scan of every Admin tab and the history tab, at desktop and phone widths, found no text under 12px and no banned colours.

- **Prompt 9 (15 Dec 2026):** CSV import with a dry run, templates and sample files.
  - **How it signs in (chosen 15 Dec):** an import screen in the app, using the signed-in management user's session, so every database rule applies. No key or token is used outside the browser. The Node script only checks a file offline.
  - **Migration 010:**
    - `import_batches`, the import log: what was loaded, from which file, by whom, and whether it was undone.
    - `import_id` on companies, contacts and engagements, set only by the import and never changed afterwards.
    - `import_rows`:
      - a dry run checks against the database and changes nothing;
      - a load refuses if any row has a problem, and otherwise adds every row in one transaction.
    - `undo_import` archives everything a load added. The confirmation names the number, and the database refuses if that number has changed.
    - `import_list` view.
  - **Checks on each file** (`src/modules/import/rules.ts`, used by both the screen and the script):
    - columns, required fields and lengths;
    - emails, phones, amounts (with Indian or Western commas) and currencies;
    - dates: 2026-12-31 or 31 Dec 2026 only, never 03/04/2026;
    - types, payment statuses and instruments;
    - an amount and its currency filled together;
    - rows repeated in the file.
  - **Checks against the database:**
    - companies already there, archived ones included (compared ignoring case and spaces);
    - close names, as a warning only;
    - unknown or archived companies for contacts and engagements;
    - contacts and engagements already there;
    - stages of the right pipeline;
    - owners who can sign in.
  - **Import screen** (Admin, Import, management only):
    - choose the kind of file, download the template, then choose the file;
    - summary tiles, then each problem by row with a plain reason, marked Must fix or Look at;
    - Load works only when nothing is left to fix, and the confirmation names the number;
    - Past imports, each with Undo.
  - **Offline check:** `npm run import:check -- <kind> <file.csv>`. It only reads the file.
  - **Templates** in `docs/templates/`. Sample files in `docs/templates/samples/`: four clean files and two deliberately broken ones.
  - **`docs/DATA_LOADING.md`:** the steps, who approves, the columns, and how to undo an import.
  - **Freshness:** an engagement's `last_activity_date` from the tracker sets how fresh it is, so old work shows as stale rather than fresh.
  - **Checks:**
    - 278 database checks, 38 of them new:
      - import as each role;
      - a dry run changes nothing;
      - a file with a blocking problem adds nothing;
      - a second load of the same file is flagged as duplicates;
      - a row the table rules refuse stops the whole load, log entry included;
      - owners, stages and companies;
      - dates stored correctly;
      - undo, including the refusals;
      - import_id fixed;
      - history.
    - Two deliberate breaks were each caught: taking out the refusal on errors, and counting archived records as still in use.
    - 127 unit tests, 29 of them new:
      - the CSV reader (quotes, commas, line breaks, Excel's byte-order mark);
      - both broken files, problem by problem;
      - the clean samples;
      - the templates match the import exactly;
      - dates and amounts.
    - 37 browser checks:
      - the team is kept out;
      - the template download;
      - the broken file is rejected with clear reasons and nothing changes;
      - the clean files load (5 companies, 6 contacts, 4 CB and 2 SEM engagements);
      - a second load is flagged as duplicates;
      - imported engagements appear on the board, with the right freshness;
      - undo, including the refusal for companies with live contacts.
    - The Prompt 7, Prompt 8, engagement and company browser checks still pass.
    - A page scan of the import screen at desktop and phone widths found no text under 12px and no banned colours.

- **Prompt 10 (15 Dec 2026): Release 1 hardening.** No new features.
  - **Test checklist:** `docs/TEST_CHECKLIST.md` covers every module for management and team: sign-in and typed addresses, archive and restore, empty states, the offline notice, keyboard use and screen sizes, and speed. It has a tick box per role and a sign-off table.
  - **Access checks per table:** `supabase/tests/rls_checks.sql` now tries read, add, change and archive/delete on every table as management, team, a leaver, an outsider and a signed-out visitor, and checks the result is what the rules say. It also fails if a new table is missing from this grid, if the grid changed any data, or if a link column has no index. 532 checks pass. Deliberate breaks were caught: letting the team read the sign-in list, letting the team add a stage, and a new table left out of the grid.
  - **Speed:**
    - Migration 011 adds indexes on every link column, plus three for filtered lists (tasks by owner and due date, engagements by pipeline and stage, history by table and date).
    - **A real problem was found and fixed.** Straight after a large load, before the database had gathered its statistics, the CB list ran the access check once per row, millions of times, and did not finish in 170 seconds. Migration 012 rewrites every access rule so the check runs once per query (same rules, faster form), and rebuilds the engagement list without a slow join. The same list now takes about 30 ms. `engagement_list` also gains `import_id`.
    - `npm run test:speed` loads 3,000 sample companies, contacts, engagements and log entries and 600 tasks, times 14 list queries as management and as team, and fails at 2 seconds. All finish in under 40 ms. Without migration 012 it fails, so it guards against this problem coming back.
    - In the browser with 3,000 rows, every list screen opened in under 0.6 seconds for both roles.
    - Each module now loads only when first opened. The main script went from 572 kB to 491 kB (151 kB compressed), and the build size warning is gone.
  - **Wording:** every error message now says what to do next. Messages that were written inside module code were moved to `src/copy/en.ts`.
  - **Accessibility:** a browser scan of 18 screens (both roles) checked labels, button names, heading order, duplicate ids, table captions and that every Tab stop is visible. Two problems were found and fixed:
    - the change history tables had no caption for screen readers;
    - closing a pop-up form sent focus to the top of the page instead of back to the button that opened it. When the form had a field that takes focus on its own, the pop-up could not tell where it was opened from. A unit test now covers this.
  - **Security review:** no `.env` file, service role key or other secret is in the files or the git history. Every table has row level security and policies, and the checks fail if one does not. `npm run check:security` now scans the tracked files for secrets and prints only file names; a planted fake key was caught.
  - **Checks:** 532 database checks, 128 unit tests, the browser checks for Prompts 7, 8 and 9, engagements, companies and sign-in, 27 accessibility checks, 20 speed checks, and the offline notice. All pass.

- **Prompt 11 (15 Dec 2026): Management modules.** Investor conversations, Candidates, Compliance and the EI tracker, for management only.
  - **Database (migration 013):**
    - four tables, `investor_conversations`, `candidates`, `compliance_items` and `ei_disbursements`, with management-only rules on every one;
    - views that also check for management;
    - change history on all four. The prompt asked for investors and compliance; candidates and EI were added at no cost.
    - The EI commitment setting is now hidden from the team.
    - Archived records and Reassign owner cover the new records.
    - The prompt named this migration 009; that number was taken, so it is 013.
  - **Screens:**
    - **Investor conversations:** a board with a column per status (In progress, Onboard, Stalled, Closed) and lanes by Owner or Type, plus a list view, filters, add, edit, archive and restore. The detail page has notes, change history and "Contacted today".
    - **Candidates:** a board with a column per stage (Review to Rejected) and lanes by Owner or Role, plus a list view and the same actions.
    - **Compliance:** opens on a list with the most urgent first: Overdue (with days late), Due soon (with days left, within the 14-day setting), Later, No due date, then Filed. Tiles count Overdue and Due soon, and each opens the filtered list. There is also a board by status. "Mark as verified" records who checked the item and when; the database fills in the name and time.
    - **EI tracker:** tiles for this year's commitment, Actual paid, share paid (with a bar) and still planned; a monthly chart of Actual against Planned; and the payment log, with add, edit, archive and restore in a pop-up form.
    - The three record modules share one set of screens (`src/modules/records/`), so they behave the same way.
  - **Chart:** the first chart in the app, `src/ui/BarChart.tsx`. It has a legend, a hover box with exact amounts, its source and as-of date, and a "Show as table" view of the same numbers. Its colours (cyan for Actual, violet for Planned) passed a colour-blindness check. The teal used elsewhere was too grey for bars.
  - **Checks:**
    - 667 database checks, 135 of them new:
      - every table read, added, changed and deleted by every role;
      - management can use all four;
      - the team reads nothing from the tables, any view, Archived records, the history or the EI setting, and cannot count records through Reassign;
      - Due soon and Overdue on fixed dates, including the 14-day edge, filed items, items with no date and the year end;
      - the verifier stamp;
      - EI totals (Actual only, this year only, archived payments left out, dollar payments with no rate flagged);
      - two checks that fail if a new view or function touching these tables is added without review.
    - Three deliberate breaks were each caught: a loosened access rule, a leaky view and a function reading a table.
    - 147 unit tests, 20 of them new.
    - 58 browser checks for this prompt, as a team user and as management. The browser checks for Prompts 7, 8 and 9, engagements, companies, sign-in, offline and speed still pass.
    - 37 accessibility checks pass, and a page scan of the new screens at desktop and phone width found no text under 12px and no banned colours.
  - **Fixed along the way:**
    - date fields showed no focus ring when reached with the keyboard (every date field in the app);
    - row buttons in tables were cut off on phones; they now stack.
  - **App size:** libraries now load as separate files that browsers keep between releases. The main script is 43 kB. The chart code (about 120 kB compressed) loads only on the EI tracker.

- **Prompt 12 (15 Dec 2026): Finance.** Financials, Statement of accounts, finance uploads and exchange rates.
  - **Built against the demo layout.** The finance owner has not shared the real sheets, so the CSV layouts follow the SPOC's demo (as the prompt pack allows). The user agreed to upload the real sheets later; the layout will then be changed to match. Until then, a file whose columns differ is refused, naming the column.
  - **Access (agreed with the user):** Financials is readable by everyone; Statement of accounts is management only, from the table, every view and every function. Only management uploads.
  - **Database (migration 014; the prompt said 010, which was taken):**
    - `sheet_snapshots`: each upload saved whole with its sheet, financial year, snapshot date, file name, who uploaded it and when (set by the database). Older snapshots are kept; screens use the newest. An upload is never edited, only taken out of use or used again. The database checks the figures again (`snapshot_rows_problem`), so a bad file cannot get in by another route.
    - `fx_rates`: US dollar to rupee rates added by hand on Admin, Settings (the daily fetch is Prompt 23). `fx_current` gives the rate in use: the newest stored rate, else the `usd_inr` setting, with which one and its date. CB, SEM and EI rupee figures now use it.
    - Views work out every total: year to date, gross profit, EBITDA, variance, bank position and the figures that disagree. Nothing is stored.
    - New setting `snapshot_stale_days` (35).
  - **Money rules:**
    - costs are entered as positive numbers, shown in brackets and taken away;
    - variance is actual minus budget on those signed figures, so a figure in brackets is always worse than budget, and each row says Better or Worse in words;
    - year to date runs from April to the last month with actual figures, for actual and budget alike;
    - amounts are shown to the rupee (halves away from zero) with Indian grouping.
    - These rules fix the demo's arithmetic errors 6 to 9: totals are worked out from the lines, and a "Total", "Gross profit" or "EBITDA" row in the file is refused.
  - **Screens:**
    - **Financials (everyone):**
      - tiles for revenue and EBITDA year to date with the gap to budget, cash balance with its month, and confirmed pipeline with its scenario;
      - a bar chart of revenue by business unit (not a donut, which is hard to read for two or more values);
      - a monthly chart of revenue against budget;
      - the confirmed deals from the sheet.
    - **Statement of accounts (management):**
      - the profit and loss table, with the year-to-date columns and variance first so they are in view, then each month;
      - an EBITDA chart by month;
      - the bank position, with the money in and out that the other lines do not explain (demo item 10);
      - **Figures that disagree:** cash against the bank closing balance, revenue and EBITDA month by month, and deals against the engagement amounts in the Workspace.
    - **Snapshot details:** both pages name the sheet, the snapshot date, the months covered and who uploaded it. They warn when the snapshot is older than the setting, and when it was uploaded as test figures. Every chart names its source and date.
    - **Admin, Finance uploads:**
      - choose the sheet, year and snapshot date, then the file;
      - the check runs at once and saves nothing; every problem names its row and column, e.g. "Column 7 should be 'jul' but is 'July'.";
      - Load snapshot saves it; Past uploads lists every upload, with Take out of use and Use again;
      - a "These are test figures" box marks made-up files, so they are never shown as real.
    - **Admin, Settings:** add a dollar rate (date, rate, source), see stored rates, archive a wrong one, and see which rate is in use. SEM BD, CB and the EI tracker say which rate their rupee figures use and its date. The engagement form's rupee hint says the same.
  - **Templates and samples:** `docs/templates/statement_of_accounts.csv` and `financials.csv`. Samples with made-up figures are in `docs/templates/samples/`; two broken samples show what the check catches. `supabase/seed/014_sample_finance.sql` loads two sample snapshots marked as test figures.
  - **Checks:**
    - 763 database checks, 96 of them new:
      - the sums on fixed figures (revenue, cost sign, gross profit, EBITDA, variance, year-to-date limit, bank position);
      - the rate choice (setting, then stored rate);
      - the disagreement rule (a rupee or more after rounding);
      - uploads refused for totals, negative costs, actuals after the snapshot date, future dates, repeats and edits;
      - the team reads Financials but nothing of the Statement of accounts from any table, view, function or the history, and is refused before any figure is checked;
      - two checks that fail when a new view or function touching the snapshots is added without review.
    - Three deliberate breaks were each caught: a loosened rule, a leaky view and a function reading the snapshots.
    - 181 unit tests, 34 of them new: the layout check (each error message names its column), amounts, rounding, variance and sign, Indian formatting, the statement layout, the sample files and the rate input.
    - 76 browser checks for this prompt, as a team user and as management:
      - sample upload, bad column and bad rows;
      - take out of use and use again;
      - the old-figures warning and the test-figures flag;
      - adding and archiving rates;
      - phone width.
    - The browser checks for Prompts 7 to 11, engagements, companies, sign-in and offline still pass. 42 accessibility checks pass. A page scan at desktop and phone width found no text under 12px and no banned colours.

- **Prompt 13 (15 Dec 2026): Monday dashboard.** A management-only page, **Monday review** (`/dashboard`), with one database view per widget.
  - **Choices made with the user (15 Dec):**
    - the dashboard is built now with the eight widgets in the prompt; Sree and Harsh's five Monday questions (open issue 11) are still to come and may change or add widgets;
    - the year selector changes revenue, cash and EI; the pipeline, deals needing action, overdue tasks and compliance always show today;
    - it is a new page in the Management menu; Today is unchanged.
  - **Widgets** (migration `015_monday_dashboard.sql`, each view `dash_…`, management only, nothing stored):
    - **Pipeline by stage:** deals and rupee value in every stage of CB and SEM, two bar charts (count and value, never on one axis), and tiles for open deals and value per track (every stage except Completed).
      - Mixed currencies: a line under the charts says how many US dollar amounts were converted, their dollar total, the rate, where it came from and its date, and the rupee result. It also says how many dollar amounts were left out for want of a rate and how many deals have no amount.
    - **Deals needing action:** stale (no touch for the stale setting, not snoozed) or past their next-step date, open stages only; tiles per track and the eight most overdue deals with the reason in words.
    - **Overdue tasks by person:** a bar per person.
    - **Revenue against budget:** year to date, budget, the gap and the full-year budget, and a monthly chart, from the newest Financials sheet *for the chosen year*.
    - **Cash balance:** the latest month-end balance in that sheet.
    - **EI disbursed against plan:** paid, still planned, the commitment and the share paid, a monthly chart, and how any dollar payments were converted.
    - **Compliance due and overdue:** counts and a table by authority.
    - **Changes outside ECube:** an empty placeholder until the watcher exists.
  - **Each widget shows its source and when its records last changed** (for sheets: the file, its date and when it was loaded).
  - **Clicking opens the filtered list**, with the filters in the page address:
    - a pipeline bar → `/cb?stage=…&view=list`;
    - stale and past-date tiles → `/cb?freshness=stale` and `/cb?next=overdue`;
    - a person's bar → `/tasks?whose=everyone&due=overdue&owner=…`;
    - compliance tiles and table → `/compliance?due=overdue|due_soon&authority=…&view=list`;
    - revenue and cash → Financials; EI → EI tracker.
    - In each chart's table view the numbers are links, so a keyboard reaches them too.
  - **New list filters:** "Next step: past its date" on CB and SEM, and "Person" on Tasks when reading everyone's.
  - **Year selector:** defaults to the current year; the choice goes in the address (`?fy=2025`). It offers this year, last year and any year with figures.
  - **Print:** a Print button. On paper the menu and buttons are hidden, a "printed on" line is added, widgets are not split across pages, A4 landscape.
  - **Shared parts in `src/ui`:** `Widget` and `WidgetGrid`, print styles, and bar charts whose bars can be clicked.
  - **Bug fixed in the sample data:** on its first run `007_sample_engagements.sql` left every deal looking touched today, because adding the trail switched off the flag that lets the file set touch dates. The local test reset ran each file twice, which hid it. The file now switches the flag back on just before setting the dates.
  - **Checks:**
    - 808 database access checks (45 new): every dashboard view is listed, runs with the reader's own access and checks for management; a dollar amount converts at the stored rate and says which; the team, a second team member, a leaver and an outsider read nothing from any dashboard view; anonymous is refused.
    - 28 new checks run every widget view against a hand count of the sample data (`supabase/tests/dashboard_checks.sql`, run by `npm run test:db`). They include a second year's sheet (each year reads its own) and an archived sheet (never used).
    - 193 unit tests (12 new): the year choice, every link, the pipeline chart rows, the conversion sentences, the reasons, and the new task and pipeline filters.
    - 61 browser checks for this prompt: every widget's numbers against the hand count, every kind of click landing on the right filtered list with the right number of rows, the year selector and reload, print layout, and the team kept out.
    - The earlier browser checks still pass (Prompts 7 to 12, engagements, companies, sign-in, offline). 43 accessibility checks pass, and a page scan of the dashboard (both years), Tasks for everyone and the past-date CB list, at desktop and phone width, found no text under 12px and no banned colours.
    - Speed: with 3,000 sample engagements every dashboard view answers in under 2 seconds (slowest: deals needing action, 0.3 s, 1,000 rows).
- **Prompt 14 (15 Dec 2026): search, saved views and export, no AI.**
  - **Choices made with the user (15 Dec):**
    - export goes through one management-only database function that also records every export; the buttons are hidden for the team;
    - Claude drafts the 20 likely questions and the team confirms them (`docs/reference/search_questions.md`);
    - management's search also covers investor conversations, candidates and compliance.
  - **Search box in the header** on every page. Enter opens **Search** (`/search?q=…`).
    - Searches companies, contacts, deals, the activity log and notes, and, for management only, investor conversations, candidates and compliance.
    - Results are grouped by type with a line of context, and the matched words are highlighted. Management-only groups are labelled.
    - Matching uses `ilike` first (exact, then starts-with, then contains) and pg_trgm word similarity for misspellings. Up to 25 results per type.
    - The search runs with the user's own login (`search_all()`, security invoker), so each table's access rules decide what comes back. A team member searching an investor's name gets nothing.
  - **Words become filters:** a person's name or "my", a stage, CB or SEM, and stale, ageing, fresh, overdue, today and this week. They show as removable chips with an "Open the list" button. Other words are still searched as text.
  - **Filters in use now show as removable chips on every list** with a filter bar.
  - **New Next step options on CB and SEM:** Today and This week, alongside Past its date.
  - **Saved views:** "Save view" stores the current filters under a name, per person and per list (CB, SEM, Companies, Tasks, Investors, Candidates, Compliance). Pick a view to apply it; "Manage views" removes one (archived, not deleted). Only the owner sees their views.
  - **Export (management only):** CSV and Excel buttons on CB, SEM, Companies, Tasks, Meetings, Investors, Candidates, Compliance and the EI log.
    - They export the rows shown, in the order shown.
    - `export_rows()` refuses anyone but management, returns the rows through the list's own view, and records the list, format, row count and filters in the history. Exports are listed in Admin, History.
    - CSV has a byte-order mark so Excel reads ₹. Text that a spreadsheet could run as a formula gets a leading apostrophe. Excel files are built in the browser with exceljs and load only when used.
  - **Migration `016_search_views_export.sql`:** trigram indexes, `search_all()`, `saved_views`, `export_rows()` and `log_export()`, and an "export" kind of history entry.
  - **Checks:**
    - 882 database access checks (74 new).
      - Team and a second team member search 11 investor, candidate and filing words, including misspellings, and get nothing management-only. Management finds all of them.
      - Short or wildcard searches return nothing, and archived records are never found.
      - Saved views stay private to their owner.
      - The team, a leaver and anonymous are refused export for every list. A CB export never includes an SEM row. Each export is recorded.
    - Two deliberate breaks were both caught: search set to bypass access rules, and export with its management check removed.
    - 227 unit tests (34 new): the word rules, including every question in the list; CSV layout and formula safety; file names; result links; filter chips.
    - 60 browser checks for this prompt.
      - Team: searches for investor, candidate and filing names, and the same through the database directly, find nothing; export buttons are hidden; calling export directly is refused.
      - Words become chips and open the right filtered list.
      - Saved views save, apply, refuse a repeated name and are removed.
      - CSV and Excel downloads hold exactly the rows shown on all nine lists, and appear in Admin, History.
    - The earlier browser checks still pass (three needed their locators narrowed because the header now has its own search box). 46 accessibility checks pass. On a phone the Search button is hidden and the keyboard's search key submits. A page scan of Search, a filtered CB list, Admin history and Meetings at desktop and phone width found no text under 12px and no banned colours.
    - Speed with 3,000 sample rows: search answers in 0.1 s for a common word and 0.3 s for a misspelt one.
- **Prompt 15 (15 Dec 2026): quick-add by sentence and voice, no AI.**
  - **Choices made with the user (15 Dec):**
    - Claude drafted the 20 example sentences and the team confirms them (`docs/reference/scheduling_examples.md`);
    - unclear dates are read the Indian way and flagged, not blocked: 04/05 is 4 May and "next Friday" the coming Friday, with a warning and a one-click switch to the other reading;
    - a team member with no deal of their own to link can save the sentence as a personal task;
    - voice is on, with a note that the browser's maker turns speech into text.
  - **Quick add** in the header on every page opens a box for one sentence, e.g. "Call with Harsh Thursday 4pm".
    - **Dates and times:** chrono-node, Indian day/month order, India time, today as the starting point. "Day after tomorrow", "9 30", "4 p.m." and "for 30 minutes" are tidied first.
    - **No am or pm:** 1 to 7 is taken as afternoon and 8 to 11 as morning, and the screen says so.
    - **"Morning" or "evening":** no time is set, and the screen says so.
    - **People:** matched against the user list, by full name or a first name only one user has. A shared first name is flagged, not guessed. Other names after "with" are kept as written and flagged.
    - **Company:** the full name, or a distinctive word of it ("Solar" for Sample Solar Co; words like Sample, Ltd and India don't count). If several fit, none is picked and the screen lists them.
    - **Kind:** from words such as call, meeting, review, BD call, planning, internal and investor. With no such word it is a meeting, and the screen says so.
  - **The confirm screen always comes before saving.** It shows:
    - the sentence;
    - every point to check, with a button for the other reading of an unclear date;
    - the words read as the date;
    - the words not read as anything;
    - every field, editable. The date shows its weekday.
    - Save is refused without a date.
  - **What is saved:**
    - **Management:** a meeting or call, linked to a deal or not. The company's only open deal is picked for you.
    - **Team:** a meeting or call on one of their own deals. With none, the screen starts on a personal task (with the time in its title). The database already refuses anything else.
  - **After a meeting is saved,** the Add to Google Calendar link opens the person's own calendar with the date and time filled in (India time).
  - **Voice:** a Speak button using the browser's speech recognition in English (India).
    - It starts only when tapped and fills the same box, so the words can be corrected.
    - A note says speech is turned into text by the browser's maker.
    - Where the browser has no speech recognition, the button is hidden and a line says typing works everywhere. A blocked microphone, no speech, no microphone or a dropped connection each get a plain message, and typing still works.
  - The dialog and chrono-node load only when Quick add is first opened (a 64 KB chunk). Pages load no slower.
  - **Checks:**
    - 272 unit tests (45 new).
      - All 20 examples read exactly as the table says (type, date, weekday, times, people, outside names, company and warnings). The test reads the table in the examples file, so editing the file changes the test.
      - Further rule tests: two-way dates, "next" weekdays, a weekday named on that day, time with no day, spoken times, durations, several companies, generic words, lower-case voice text, a name after each "with", odd input never failing.
      - Save rules: who may link which deal, the team's personal-task fallback, no date never saved, investor calls never linked.
      - Voice error messages.
    - **Score: 20 of 20 examples are read as expected.** The 9 unclear ones are flagged on the confirm screen, and none can be saved without it.
    - **A bug found by the browser checks and fixed:** "04/05 11am" lost its date because the "9 30" tidy-up joined "05 11". It is now a unit test.
    - 41 browser checks.
      - Quick add is on every page. An empty sentence is refused.
      - The two-way date shows both weekdays, and the other reading is one click away.
      - The meeting is saved exactly as corrected, and the calendar link has the right date, time and time zone.
      - No date: Save is refused and nothing is written.
      - Voice fills the box in English (India) and the text can be edited.
      - Team: their own deal is picked; investor calls aren't offered; a meeting without their deal is refused on screen and by the database; it saves as a personal task.
      - A blocked microphone gives a clear message and typing works. With no speech recognition the button is hidden.
    - The earlier browser checks all still pass, and so do the 46 accessibility checks. A scan of the open quick-add box and confirm screen at desktop and phone width found no text under 12px, no banned colours and nothing spilling sideways.
    - On a phone the header now puts the search box on its own row under Quick add and Send feedback.

- **Prompt 16 (15 Dec 2026): installable on a phone, offline reading, phone checks.**
  - **Choices made with the user (15 Dec):**
    - lists a person opened are kept on the device for up to 24 hours for reading offline, management lists included for management;
    - this is about 80 lines of our own code using TanStack Query's built-in save and restore, with no new package.
  - **Installable:** vite-plugin-pwa adds the app manifest (name, teal theme, home-screen icons) and a service worker. Chrome finds nothing stopping install. On iPhone it is Share → Add to Home Screen; the page has the Apple tags and icon for it.
    - The icons are a placeholder: a teal square with a white "E".
  - **The service worker keeps only the app's own files** (pages, scripts, styles, icons), never data from the database. The Excel export file is left out and loads when first used.
  - **New version:** a bar says a new version is ready, with Reload. Nothing reloads by itself, so a half-filled form is never lost.
  - **Offline reading** (`src/lib/offline.ts`):
    - each list that loads is saved on the device, labelled with the person and the app version;
    - on opening, the lists come back only for the same person, the same version and if under 24 hours old; anything else is wiped;
    - restored lists are shown at once and reloaded as soon as they are opened online;
    - the store is capped at about 3 MB, and saving is held to once a second (and done straight away when the page is closed).
    - Offline, a bar says lists opened in the last day can be read and nothing can be saved. A list not opened shows a plain message instead of a spinner.
  - **Saving offline:** the form says nothing was saved and keeps what was typed; Save works again when the connection is back. Saves are tried once, never queued and replayed later.
  - **Sign-out** clears the lists in memory, the kept lists and any data caches (the app files stay). A different person signing in on the same device also wipes the previous person's lists.
  - **Phone layout** (structural only; no colours or sizes in modules):
    - the pipeline and task filters fold behind a "Filters, saved views and export" button on narrow screens, so the board is on the first screen;
    - the Personal tasks table becomes one card per task on a phone, so the task buttons need no sideways scrolling (`DataTable stackOnPhone`);
    - sort buttons are at least 24 px tall.
  - `docs/PHONE_CHECKS.md`: the list to tick on a real Android phone in Chrome and an iPhone in Safari.
  - **Checks:**
    - 285 unit tests (13 new): the offline store (other person, other version, 24 hours, damaged store, size cap, sign-out stop, restored lists reload, save on page close), the filter fold button and the stacked table.
    - 49 browser checks: install (manifest, icons, service worker, no install errors, only app files cached); offline reading of a kept list (same count as online), management's investors list offline, a not-kept list; saving offline keeps the text and writes nothing, and the same form saves when back online; 24-hour expiry; sign-out wipes the store and data caches; another person never sees the kept lists; the four phone actions on Pixel 7 and iPhone 13 sizes (Today, the board on the first screen, add a log entry, tick a task), no sideways spill, no page errors.
    - **A bug found by rerunning the earlier browser checks (saved views, upload history, archived companies) and fixed:** after a reload, a list saved a moment before could show its older copy for up to 30 seconds (a new saved view was missing). Restored lists now reload when opened, and the store is saved when the page closes.
    - The earlier browser checks all still pass, and so do the 46 accessibility checks. The font and colour scan at desktop and phone width is clean.
    - Emulated phones only: real phones are still to be checked (`docs/PHONE_CHECKS.md`).

- **Prompt 17 (15 Dec 2026): Export all, weekly backup and restore guide.**
  - **Choice made with the user (15 Dec):** the weekly backup runs as a GitHub Actions workflow on this **public** repository, with **no lock**. Anyone signed in to GitHub can download it. I asked twice and the user confirmed. It is fine while the data is sample only; see open issue 65 before real data. This changes the earlier decision "No database dumps in GitHub Actions artifacts" (see Decisions).
  - **Export all** (Admin → Backup, management only):
    - saves every table to one Excel file: a contents sheet (each table's row count, when and by whom), then one sheet per table with every column in table order;
    - archived rows and other people's saved views are included;
    - values are kept exact: text stays text and can never run as a formula; numbers stay numbers; lists are written as JSON;
    - the file is refused if a table's rows don't add up to the database's count (a record changed while reading);
    - each export is in Admin history as "Export all: every table (19 tables), N rows";
    - Excel loads only when the button is pressed.
  - **Migration 017:** `backup_tables()` (every table, its row count and its columns) and `backup_rows(table, from, size)` (one page in primary-key order, at most 1,000 rows). Management only, refused by the database for team, leavers and signed-out visitors. They only read, and they accept real tables only: not views, not system tables, nothing typed into the name.
  - **Weekly backup** (`.github/workflows/weekly-backup.yml`):
    - Sundays at about 01:47 India time, or started by hand;
    - Supabase CLI 3.6.0 saves `roles.sql`, `schema.sql` and `data.sql`, using one secret, `SUPABASE_DB_URL` (the session pooler URI);
    - it checks the files: none empty, the main tables present, and no sign-in tokens;
    - it keeps them as a 56-day artifact, then deletes all but the newest 8 (the retention rule).
  - **Sign-in sessions and one-time codes are left out of the backup.** The restore test showed the data dump includes Supabase's sign-in tokens. On a public, unlocked file they could be used to sign in as a staff member, management included. A restore doesn't need them.
  - **Restore files:**
    - `supabase/restore/empty_for_restore.sql` empties a project before loading. It refuses unless `-v target=ecube-test` or `-v target=new-project` is given.
    - `supabase/restore/table_counts.sql` gives the row count and a fingerprint of every table.
    - `scripts/backup-counts.sh` counts the rows in a backup file.
  - **`docs/BACKUP_RESTORE.md`:** the public-file warning, the two copies, where the files are, the free limits, setting up the secret, the weekly routine, restoring into ecube-test, rebuilding a lost live project, a 10-point monthly checklist and a restore log.
  - **Restore test, done now with sample data:**
    - Three local stand-ins on Supabase's own Postgres 17 image (the same as a real project):
      - "live", with all 17 migrations, the sample data, an archived company, a team member's saved view, and feedback containing a tab, ₹ and a line break;
      - "ecube-test", with its own different rows;
      - an empty "new project".
    - The workflow's own dump and check steps, run with Supabase CLI 3.6.0 against "live": green.
    - **Into ecube-test:** all 20 tables (19 Workspace plus sign-in users) match live in row count and fingerprint. The test project's own rows are gone. The special characters and the archived row survived. The counts from `backup-counts.sh` match. Access rules hold: management sees 6 investor conversations, team sees none, and saved views stay private.
    - **Into a new project** (migrations, then data): all 20 tables match. All 288 triggers, table permissions, function permissions and policies are identical to live. The sign-in gate refuses an unlisted email.
    - **Two gaps found and fixed:**
      - the sign-in tokens in the dump (now left out);
      - a rebuild from `schema.sql` silently loses the sign-in gate trigger and lets signed-out visitors call every database function again. The guide now rebuilds from the migrations, and says why.
    - A load that fails part-way changes nothing: one transaction.
    - **Not yet done on real Supabase:** ecube-test and ecube-live don't exist yet (no migration applied). The first real run and restore are in the hand checks.
  - **Checks:**
    - 891 database checks (9 new), 28 dashboard checks.
    - 291 unit tests (6 new): cell values, formula guard, column order, incomplete tables, the workbook layout, and the offline-store fix below.
    - 21 browser checks for Export all:
      - every table has a sheet;
      - every sheet's row count, and every column in table order, match the database;
      - a team member's saved view and archived rows are included;
      - exact text, numbers kept as numbers, and every company id;
      - the history record;
      - team refused by the page and by the database;
      - no sideways spill on a phone.
    - **A bug from Prompt 16 found by the full rerun and fixed:** after a reload, Admin history crashed ("people.get is not a function"). Its data holds a lookup table that does not survive being saved on the device for offline reading. The offline store now keeps only lists that come back unchanged; anything else simply loads online.
    - The earlier browser checks still pass. The 47 accessibility checks pass (Backup tab added), and the font and colour scan of the Backup tab at desktop and phone width is clean.

- **Prompt 18 (15 Dec 2026): deployment guide, runbook, health check and monthly check.**
  - **Choices made with the user (15 Dec):**
    - weekly use is measured by counting visits: person, module and day only;
    - Cloudflare Pages and ecube-live are not created yet, so the guide uses placeholders (`ecube-workspace.pages.dev`, `<live-ref>`).
  - **`docs/DEPLOYMENT.md`:**
    - two Supabase projects (Mumbai region);
    - migrations to ecube-test, check, then the same files to ecube-live;
    - a check that live has the same migrations as test;
    - the Google and Supabase redirect addresses for both projects, in one table;
    - Cloudflare Pages settings: `npm run build`, output `dist`, Node 22 from `.node-version`;
    - the two environment variables (project URL and anon key only), with live values for Production and test values for Preview;
    - adding the seven people: the first manager by SQL, the rest in Admin → People, with no real addresses in the repository;
    - a first sign-in test for each role;
    - the free UptimeRobot check;
    - the weekly backup secret;
    - "no real data until ECube signs off".
  - **`docs/RUNBOOK.md`:**
    - sign-in failures, by what the person sees (matched to the app's real messages);
    - the database is paused: how to wake it, and what to do after;
    - a deploy fails or breaks the site (with rollback first);
    - someone can't see a module;
    - a 9-point monthly routine with a log: database size, project not paused, uptime monitor, backups, restore test, weekly use per module, leavers, migrations match, feedback.
  - **Health check a monitor can read:** `/api/health` is a Cloudflare Pages Function (`functions/api/health.ts`, logic in `src/lib/healthCheck.ts`).
    - It asks Supabase whether sign-in answers and whether the database answers. The database part uses the new `health_check()`, which returns only `true`.
    - It answers 200 or 503, is never cached, and uses the anon key only.
    - The existing `/health` page drew itself with JavaScript (which free monitors don't run) and checked sign-in only. It now shows both parts and points monitors at `/api/health`.
    - The installed app's service worker now leaves `/api/*` alone.
  - **Migration 018:**
    - `health_check()`;
    - `module_visits`: one row per person, module and day. A member can add only their own visit for today; only management reads visits; nothing is changed or removed;
    - `note_visit()`: adds the caller's visit for today, members only;
    - the `usage_weekly` view, with weeks starting Monday;
    - `monthly_check()`, management only: database size against 500 MB, the five largest tables, and each person's last sign-in and last visit.
  - **Visits:** the app notes the module being opened, at most once a day per module. A page the person may not open is never counted, and a failed note is ignored.
  - **Admin → Monthly check:**
    - tiles for database size (with a bar; amber at 70%, red at 90%), people who opened the Workspace this week, and modules opened this week;
    - a table of all 16 places (12 modules plus Monday review, Today, Search and Admin) by the last 4 weeks;
    - sign-ins per person;
    - the largest tables.
  - **`supabase/tests/schema_fingerprint.sql`:** a read-only fingerprint of tables, views, functions (code and permissions), policies, triggers and indexes. Tested: two databases with the same migrations match whatever their data; one missing migration 018 differs on every affected line.
  - **Checks:**
    - 925 database checks (34 new, including the new table in the access matrix for all 5 roles) and 28 dashboard checks.
    - 304 unit tests (13 new): which module an address belongs to, never counting a blocked page, the week grid, sizes, the warning levels, and the health check (ok, paused database, unreachable, not configured, no caching, HEAD, POST refused).
    - 20 browser checks:
      - visits are noted once per module per day;
      - a team member's blocked pages aren't counted, and the database refuses them the monthly check and the usage;
      - the Monthly check figures and tables are right;
      - `/health` shows a paused database plainly;
      - `health_check` answers signed-out callers with `true` only;
      - nothing spills sideways on a phone.
    - **Run in Cloudflare's own local runtime** (wrangler, in a scratch folder, not added to the project):
      - `/api/health` answers 200 with both parts ok, 503 with the database down, HEAD works, POST is refused, and it is not cached;
      - refreshing on an app address such as `/cb` opens the app;
      - with the app installed, `/api/health` still reaches Cloudflare, not the app shell.
    - The earlier browser checks still pass. The 48 accessibility checks pass, and the font and colour scan of the Monthly check tab at desktop and phone width is clean.
    - **Not done:** nothing is deployed yet. The live checks are the hand checks below.

- **Prompt 19 (15 Dec 2026): Release 2 hardening and security review.** No new features.
  - **`docs/SECURITY_REVIEW.md`:** 19 findings, each **Fixed** (with the check that proves it) or **Accepted** (with why and when to look again). No high risk is left open:
    - the public backup (B1) is accepted while the data is sample-only, with a guard and a go-live gate;
    - the second-person test (P1) is a go-live blocker in the checklist.
    It covers:
    - every place the service role key could be used (none);
    - every function and who may call it;
    - the 18 functions that run with owner rights;
    - every view over management tables;
    - cached data on the device;
    - every export path;
    - browser headers, libraries, sign-in and voice.
  - **Migration 019 (signed-out access):**
    - Supabase gave the signed-out role grants on every table, view and function, including future ones. Row level security still returned nothing, but one missing policy later would have exposed a table.
    - The signed-out role now holds no grant except `health_check()`, now and for anything made later.
    - Signed-in people keep exactly the grants they had.
    - Tested on the real Supabase database image as well as the local stand-in. That run found Postgres needs a database-wide rule to close functions made later; the migration has it, and a check proves it.
  - **Access matrix for views and functions** (`rls_checks.sql`):
    - every one of the 37 views is read, and every one of the 56 functions is called, as management, team, a leaver, an outsider and a signed-out visitor, each with its expected result;
    - the run fails if a view or function is missing from the matrix;
    - a planted leaky view and an unlisted function both made it fail.
  - **Cached data fix:** when the database says a person is off the list, or their role changed (for example management to team), the lists kept for offline reading are wiped from the device and the screen at the next online check. Before, they stayed up to 24 hours. Sign-out and a different person signing in already wiped them.
  - **Browser security headers** (`public/_headers`):
    - a content security policy (own scripts only, connections only to Supabase, never inside another site);
    - nosniff, DENY framing, referrer policy;
    - permissions (microphone for voice only);
    - HTTPS only;
    - long caching for fingerprinted files.
    Every page for both roles, the dashboard charts, and CSV and Excel downloads work under it, both with the header added in the test and under Cloudflare's own local server (`wrangler pages dev`), where the service worker still installs. `npm run check:security` now fails if a header goes missing or scripts are loosened.
  - **Backup guard:** the weekly workflow's first step refuses to back up when the repository variable `REAL_DATA` is `true` and the repository is public.
  - **Speed with 3,000 rows each** (companies, contacts, deals, activities; 600 tasks):
    - Database: every list, all seven Monday-review widget sources, search (common word, misspelling, one company, an email address, no match) and the close-match check, as management and team. The slowest is 0.31 s ("deals needing action"); the whole dashboard takes 0.08 s; search takes 0.1 to 0.3 s.
    - Browser:
      - 32 pages, both roles, open in 0.15 to 0.9 s;
      - search shows its results in 0.5 to 0.65 s;
      - the CB board draws all 2,409 cards in 0.86 s.
  - **`docs/TEST_CHECKLIST.md`:**
    - new section 0, "Before go-live: security": the second-person test, the backup decision, headers, signed-out refusal, the matrix on ecube-test, Cloudflare variables, exported files;
    - new section R2: every module by both roles, for typed addresses, search, export and offline, plus rows for dashboard widgets, uploads, voice fallback, sign-out after offline, role change, search across roles and refused export;
    - a dashboard and search speed row.
  - **Docs:** `RUNNING_MIGRATIONS.md` (019 row), `BACKUP_RESTORE.md` (`REAL_DATA`), `DEPLOYMENT.md` (header check).
  - **Checks:**
    - 1,398 database checks (473 new), passing both locally and on the real Supabase database image;
    - 28 dashboard checks;
    - the speed run;
    - 304 unit tests;
    - lint, build and the security check;
    - 55 new browser checks: signed-out refusal, the team refused 20 management views, 6 management functions and 11 typed addresses, the role change and removal wipe, plus the policy run and the 3,000-row timings.
    - All earlier browser suites pass (p7 to p18, engagements, companies, sign-in, offline, 48 accessibility checks), and the font and colour scan is clean.
  - **Not done:** the second-person test and the checklist ticks are hand work (below). Nothing is deployed yet.

- **Prompt 20 (15 Dec 2026): AI foundation (optional).** The plumbing only: no feature for end users yet. AI is **off** until management turns it on.
  - **Migration 020:**
    - settings `ai_provider` (cloudflare), `ai_model` (`@cf/google/gemma-4-26b-a4b-it`), `ai_daily_limit_per_user` (30), `ai_daily_limit_total` (300) and `ai_ollama_url`; `ai_enabled` stays false. The settings guard refuses unknown providers, odd model names, odd addresses and limits outside 1 to 1,000 (per person) or 10,000 (in all);
    - `ai_proposals`: what the AI suggests, waiting for a person (pending, accepted, edited, rejected). The suggestion and its source are fixed once saved; a review records who and when, once. The same text for the same record is proposed only once. People see their own; management sees all. No deletes;
    - `ai_usage`: one row per call (who, feature, model, time taken, tries, outcome). No text is stored. People see their own; management sees all. Nobody writes to it directly;
    - `ai_start(feature)` checks the switch and both daily limits (the day starts at midnight UTC, when Cloudflare's free allowance resets) and records the call; `ai_finish(...)` records how it ended, only for the caller's own open call.
  - **`src/ai/provider.ts`:** `callModel(feature, messages, schema)`. Provider and model come from settings. Each call: start (switch and limits), up to 2 tries with a 20-second limit each, a zod check of the reply, finish, and a log line with no text. Gemini (if ever given a key) is refused for anything but public text; Ollama only on a developer's computer.
  - **`src/ai/runners.ts`:** Cloudflare (the `AI` binding, with Gemma's thinking switched off), Ollama, Gemini, and the usage calls made with the person's own sign-in token. No service role key anywhere.
  - **`/api/ai/test`** (Pages Function): signed-in people only (token checked with Supabase); returns a plain message and status for off (503), limit reached (429), not allowed (403), broken reply (502) and timeout (504).
  - **Admin, Settings, "AI":** the switch, provider, model, both limits, the Ollama address, calls made today, and a "Send test" box.
  - **Spike** (`scripts/ai-spike.mjs`, 20 fake notes and 30 fake questions, `docs/AI_SPIKE.md`): with thinking off, 46 of 50 replies valid (92%), median 2.3 s, about 3.5 Neurons a call, so 300 calls a day use about 1,050 of the 10,000 free Neurons. The 4 failures were 30-second timeouts; every reply that arrived was valid. With thinking on (the model's default) every reply was cut off: 0 of 50.
  - **Checks:**
    - 1,489 database checks (91 new: defaults, switch, limits, yesterday not counted, finish rules, proposal rules, and the access matrix for both new tables and three functions), and 28 dashboard checks;
    - 328 unit tests (24 new, including the five fake-model cases: good reply, broken JSON, timeout, limit reached, AI off);
    - 16 checks of the real Pages Function under `wrangler pages dev` with a fake model and the local database (switch, sign-in, outsider, good, broken, both limits, Gemini refused, timeout, no text in the log);
    - 14 browser checks of the Admin AI section;
    - lint, build, the security check, and the earlier browser suites.
  - **Not done:** the Workers AI binding on Cloudflare, turning AI on, and the dashboard Neurons reading are hand work (below).

- **Prompt 21 (15 Dec 2026): Paste an update, and Suggestions.** The first AI feature people use. Nothing reaches the real tables until a person presses Accept on a part.
  - **Paste an update** (My work): paste a note or email, or speak it. "Read with AI" sends it to `/api/ai/extract`. With AI off, or the limit reached, the screen says so and links to the normal forms (CB, SEM, Companies, Quick add).
  - **`/api/ai/extract`** (Pages Function, the person's own sign-in): the model returns only words (company, log entry, date in words, next action, stage change, new contacts, confidence, unclear). The app then:
    - reads the dates with chrono-node in Asia/Kolkata (a log entry looks back, a next action looks forward; the model never works out dates);
    - matches the company against the list (an exact name, or one clear best match; never an archived company; AI never creates a company);
    - checks every field with zod, cuts text to field lengths, keeps at most 5 contacts and only those with a role, email or phone;
    - saves one pending suggestion. The same note from the same person opens the saved one and does not call the model again.
  - **Suggestions** (My work): a list (people see their own; management sees all) and a review page with the pasted text beside each part. Each part (log entry, next action, stage change, each contact) has its own **Accept**, **Edit** and **Reject**. "Now" and "Suggested" columns show what changes; fields marked unclear say "Check this". Buttons lock while saving, and the database refuses a second decision on the same part, so a double click saves once.
  - **Migration 021:** per-part decisions on `ai_proposals`; `ai_apply_group` writes the accepted part to activities, the deal's next action, the stage (through `change_engagement_stage`, so a backward move still needs a reason) or contacts, as the person (their own access rules apply); `ai_reject_group` rejects one part or the rest. Changes to a suggestion go to Admin history with who decided; the pasted text does not.
  - **Quick add:** stays rules first. When the rules cannot read the sentence and AI is on, "Read with AI instead" sends it to the same review.
  - **Accuracy** (`docs/reference/paste_examples.md`, `npm run eval:paste`, `docs/AI_EVAL.md`): 125 of 126 fields right (99.2%) on 20 sample notes; target 85%. 5 notes that try to give orders made only a pending suggestion each, and changed nothing.
  - **Checks:**
    - 1,547 database checks (58 new: decisions once per part, wrong deal, investor rules, contacts by owner only, reject the rest, final status, access for both roles, outsider and leaver), and 28 dashboard checks;
    - 368 unit tests (40 new, including 5 injection notes and a reply with 50 contacts);
    - 34 browser checks (AI off and manual Quick add, accept with a double click, edit, reject, team member and contacts, same note, unclear fields, reject the rest, injection, limit reached, Quick add to AI, list access, typed address, fonts);
    - lint, build, the security check, and the earlier browser suites.
  - **Not done:** migration 021 on ecube-test and a paste with the live AI binding are hand work (below).

- **Prompt 22 (15 Dec 2026): AI search, Ask and Draft on a fixed menu.** No new tables or migration.
  - **Search box: rules first.** The Prompt 14 reading runs first, as before. AI is asked only when the rules set no filters and either the plain search found nothing or the words sound like a request ("draft…", "latest on…", "which…", "my tasks…"). Other sentences of three or more words get a "Read with AI" button. With AI off, nothing changes. Speaking fills the same box (English, India); the box now takes 300 characters.
  - **`/api/ai/search`** (Pages Function, the person's own login): the model picks ONE item from a fixed menu (search deals, tasks, log entries or companies; summarise a deal; draft a message; log an entry; add a task; unknown) and fills it with words. A strict zod check refuses any other item or field, so nothing the model writes becomes a query. The app matches names, stages and companies against its own lists, reads dates (chrono-node, India time, financial year from April) and amounts ("5 lakh"), and returns a plan.
  - **Role rules:** management-only lists (investors, candidates, salaries, compliance, EI, finance) are on nobody's menu; a team member's question about them is blocked before any AI call. Team members also cannot search investor entries or other people's tasks; the browser checks this again, and the database rules apply to every search.
  - **Results on the search page,** with the filter as chips that can be removed, links to each record, and "Open in the CB/SEM list" for deals. One AI call per sentence: going back does not call again.
  - **Ask** (`/api/ai/ask`): reads one deal and its last five log entries with the person's login and sends only those; the summary shows the entries used beside it. **Draft:** an editable message (purpose, tone, a few words to mention) from the same trail, with a Copy button; the app never sends it. Names, dates and amounts in the draft that are not in the deal are listed and marked, and checked again after every edit. Both are on the search page and on each deal page ("Ask AI about this deal").
  - **Do requests:** "log a call…" opens Quick add's check screen filled in; "remind me to…" opens the task form filled in. Nothing is saved until the person presses Save.
  - **Reading aloud** is off by default, kept per device, and only reads when the person presses "Read aloud".
  - **Limits:** the same daily limits (features `ai_search`, `ai_ask`, `ai_draft` in the usage records). When reached, the page says so and the plain search results stay.
  - **Accuracy** (`docs/reference/question_examples.md`, `npm run eval:search`, `docs/AI_EVAL.md`): **28 of 30** questions gave the right filter (target 27); **all 10** access questions a team member must not answer were blocked. About 6 Neurons a search.
  - **Checks:**
    - 407 unit tests (39 new: the menu check, refused items and fields, names, dates, amounts, role blocks, injection sentences, the draft check, both endpoints and the chips);
    - 40 browser checks (AI off, rules first, one call per sentence, each kind of search, chips, unknown, unmatched names, Ask, Draft with marked facts and Copy, the deal page, both Do requests, the limit, team blocks, fonts);
    - lint, build, the security check, and the earlier browser suites.
  - **Not done:** a search, an Ask and a Draft with the live AI binding are hand work (below).
- **Prompt 23 (16 Dec 2026): Daily exchange rate job.** No AI. Migration 022.
  - **The job** (`.github/workflows/daily-fx.yml`, `scripts/fx/daily-rate.ts`, logic in `src/lib/fxJob.ts`): every day at about 06:43 India time, and by hand from the Actions tab, it fetches US dollar and euro to rupee rates from Frankfurter (frankfurter.dev, European Central Bank reference rates, no key) and adds today's rows to `fx_rates` with the bank's own date, source "Frankfurter (frankfurter.dev)". Plain Node, nothing installed. A rate already stored for the day (typed by management, or an earlier run) counts as done. A failed fetch adds nothing, keeps the old rate, writes the problem to the job log and turns the GitHub run red. A "simulate failure" switch on the manual run tests the warning.
  - **Job account:** the job signs in with an email and password listed in the new `agent_accounts` table (management adds it), not in `allowed_users`. The sign-in gate lets that email in with no profile and no role, so it is not a member and reads nothing. Its only rights: add today's Frankfurter row to `fx_rates` (date, source and bank date checked by the policy and a trigger) and add its own line to the new `job_runs` log (time and author set by the database). It cannot read, change or archive anything. The service role key is never used.
  - **Rate in use (`fx_current`):** the newest US dollar rate while it is at most two days old; older than that, the `usd_inr` setting, or the old rate if no setting, and marked stale. The view also gives the newest rate's date, source and bank date.
  - **Screens:**
    - Next to converted amounts (CB and SEM lists, EI, deal forms, dashboard widgets): the rate, its date, its bank date and "Exchange rates: Frankfurter (frankfurter.dev)" when the rate came from the job; a magenta note when the stored rate is too old.
    - Dashboard: a warning when the last run failed (quoting the job), when there has been no run for more than 26 hours, or when the rate is older than two days; otherwise a quiet line with the last run time.
    - Admin, Settings, "Exchange rates": currency and bank date columns, euro rows, and a "Daily rate job" part with the same warnings and the last 10 runs.
  - **Checks:**
    - 1,829 database checks (282 new: the job account across the whole access matrix of tables, views and functions; it cannot read engagements or anything else; each kind of refused row; duplicates; archived job account; run lines; the two-day fallback both ways);
    - 424 unit tests (17 new: Frankfurter replies, India dates, the job's runs against a fake API including failures and duplicates, warnings and rate notes);
    - 34 browser checks, running the real job script against the local database with a stand-in sign-in and the real Frankfurter: today's rates appear, a forced failure keeps yesterday's rate and shows the warning, the job account reads no engagements, stopped and stale warnings, fonts and phone width;
    - lint, build, the security check and the earlier browser suites.
  - **Not done:** creating the job account and the GitHub secrets on the live project, and the first live run, are hand work (below).
- **Prompt 24a (16 Dec 2026): Outside watcher: tables, job account and source list.** Structure only: nothing is fetched and no AI runs. Migration 023.
  - **Tables:** `external_sources` (name, area, https address, RSS or API, daily or weekly, on/off, date the terms were checked, notes), `source_status` (one line per source per run; the `source_health` view shows the newest), `watch_topics` (topic, keywords, area, owner), `external_items` (link unique for ever, title, dates, short extract, relevant, matched record) and `external_proposals` (item, kind note/task/date change/rate change, payload, status, who decided and when). `compliance_items` already had `source_url`, `last_checked_at`, `last_verified_by` and `last_verified_at`.
  - **Access:** management manages sources and topics, reads everything and decides proposals (any management user, once; the database records who and when; the content cannot change). The team has no access. The watcher signs in as its own job account (job "watcher" in `agent_accounts`, separate from the exchange rate job): it reads live sources and topics and adds items, proposals and status lines; it reads nothing back, changes nothing, and cannot read engagements, investors, finance or compliance. A link already stored is refused as a duplicate, which the watcher will treat as already seen.
  - **Clean-up without deleting:** `watcher_housekeeping()` archives items marked not relevant after 30 days and decided proposals after 90 days, clearing their text; links, dates and decisions stay, so an item is never fetched twice. Management (Clean up now button) and the watcher may run it.
  - **Starting list:** three official feeds whose addresses answered on 16 Dec 2026 (SEBI `sebirss.xml`, RBI `notifications_rss.xml`, RBI `pressreleases_rss.xml`), switched off until someone records the terms check. MCA (feed page refuses automated requests) and NSE (feeds could not be reached) are not listed. Eight starter topics from the AI plan.
  - **Screen:** Admin → Outside watcher (management only): sources with on/off, terms date and last run; topics with keywords (typed as a comma list, cleaned) and owner; Show archived; Clean up now.
  - **Checks:**
    - 2,251 database checks (422 new: the watcher across the whole access matrix of tables, views and functions; every table and view it may not read; duplicates; pending proposals; the rate job and the watcher cannot act as each other; team refused; decided once; clean-up both rules and what it keeps);
    - 431 unit tests (7 new: source and topic forms, keywords, messages);
    - 37 browser checks (the watcher account against the database API before any code uses it; switching on needs a terms date; https only; duplicates; archive and Show archived; topics with owner; history; clean-up; team refused; phone width and fonts);
    - lint, build, the security check and the earlier browser suites.
  - **Not done:** the watcher's job account on live is created in 24b, when there is a job to use it.
- **Prompt 24b (16 Dec 2026): Outside watcher: fetch, dedupe and keyword filter (no AI).** Migration 024; new package fast-xml-parser (approved 16 Dec 2026).
  - **The daily job:** `.github/workflows/daily-watch.yml` runs `scripts/watcher/daily-watch.ts` every day at about 07:19 India time (and by hand, with a "simulate bad feed" switch). The logic is in `src/lib/watcherJob.ts`. It signs in as the watcher's own account, reads the switched-on sources that have a terms date, and for each one:
    - reads the site's robots rules and obeys them; where the site blocks the rules file itself (SEBI answers 530, RBI 418), it reads only the published feed and records that;
    - fetches the feed once, naming the app, 30-second limit, 2 MB limit, at least 5 seconds between requests to one site;
    - reads RSS 2.0, RSS 1.0 or Atom; dates in SEBI's style ("15 Dec, 2026 +0530") and RBI's (no time zone: read as India time);
    - keeps entries where a topic keyword appears as a whole word or phrase (or its plain plural) in the title or the feed's description;
    - stores link, title, date and at most 300 characters of plain-text extract; never the article. A link already stored is refused by the database and counted as seen, so each item appears once;
    - writes one status line: entries in the feed, newest entry date, new items, whether the rules file was blocked, and an outcome (ok, quiet, blocked, fetch failed, bad feed). A malformed feed saves nothing;
    - then runs the clean-up from 24a.
  - **Source health:** the `source_health` view now gives a plain state per source: Failing (latest run failed, or no run for 26 hours), Quiet (newest entry older than 4 days for daily sources, 10 for weekly, judged over all runs so an empty feed counts), Working, Not run yet, Off. "Last worked" is the latest success over all runs.
  - **Screens:** Admin → Outside watcher starts with **Sources health**: a swim-lane board of switched-on sources (state columns × area lanes) and a table (last run, last worked, newest item, in feed / new, what happened). The Monday review shows management a warning for each failing or quiet source, or one quiet line when all work. The team sees none of it.
  - **Checks:**
    - 2,273 database checks (22 new: what a run line may hold, each state, last success kept after a failure, quiet over all runs, late, team and rate job refused);
    - 457 unit tests (26 new: saved sample feeds in `src/lib/watcher-fixtures` (invented, no real feed text) including a malformed feed, an empty feed, a web page, an entity-declaring feed; both date styles; robots rules; whole-word matching; whole runs: items once, malformed, quiet, blocked, site errors, simulate; health wording and warnings);
    - 26 browser checks running the real job against the local database: items appear once, malformed feed records an error and saves nothing, silent source and stopped job warn, team sees nothing, phone width;
    - the real SEBI and RBI feeds (downloaded 16 Dec 2026, not stored) parse fully with correct dates and extracts under 300 characters;
    - lint, build (the XML reader is not in the app bundle), the security check and the earlier browser suites.
- **Prompt 24c (16 Dec 2026): Outside watcher: AI summary and suggestions.** Migration 025; no new package.
  - **What happens to a new item:** after the daily job stores a new item (24b), it asks the model about it, through the same door as every AI call (the AI switch in Settings, the daily limits and a usage line for each call). The reply must be JSON: relevant, topic, a summary of one or two plain sentences, the areas it affects (from a fixed list of eight), a suggested step, the date words as written, confidence and up to three questions to check. The reply is checked before anything is saved:
    - a summary, suggested step or date words holding a number or month that the item does not have are refused; the model gets one more try;
    - date words not found in the item are dropped, with a note to read the source;
    - the model is told to state no date, time limit or rule that is not in the item, and never what anyone must do or whether anything is legal.
  - **Result:** a relevant item gets one **pending** suggestion labelled "AI summary: check the source." (a task when there is a suggested step, else a note), and the item is marked relevant. An item that is not relevant is marked so and gets no suggestion. When AI is off, not set up, over the watcher's daily limit, or fails twice, the item still gets a pending suggestion with only its title and link ("Not summarised: read the source."). Once AI is off or over the limit, no more calls are made in that run. Nothing is ever applied: management checks each suggestion (screen in 24d).
  - **Matching by rules, not by the model:** when an item is stored, the database links it to a compliance item whose short code (such as TDS) or authority appears as a whole word in it, or else to a company named in it (its newest live deal, else the company).
  - **Two modes:** "One model" (the main model reads every item) or "Cheap model first" (a small model drops items that clearly do not matter; the main model summarises the rest). Admin → Settings → AI has a new **Outside watcher** part: watcher calls per day (starting at 50, counting towards the calls for everyone), the mode, and the cheap model's name. The watcher's calls are logged without a person (job "watcher") and can only use the two watcher features.
  - **Evaluation:** `docs/reference/outside_examples.md` holds 30 real public SEBI and RBI items (notices naming private individuals left out) with draft answers, **to be checked by ECube**. `npm run eval:outside` runs both modes against the real models and writes `docs/AI_EVAL.md`. After one change to the prompt (what usually matters and what does not), both modes handled 29 of 30 acceptably in two runs (target 25), and no summary stated a number, date or month the item does not have. One model was kept as the starting mode: same score, fewer calls.
  - **The GitHub job** now also checks out the AI files and installs zod (at the lockfile version), and reads two new secrets, CF_ACCOUNT_ID and CF_AI_TOKEN. Without them it still runs and makes title-and-link suggestions.
  - **Checks:**
    - 2,329 database checks (56 new: the watcher's AI calls with its own limit and models, refused features, usage lines with no person, finishing only its own calls, marking an item once and only its own recent items, matching by compliance code, authority and company, team and rate job refused);
    - 476 unit tests (19 new: the reply checks against the item, the messages and markers, suggestions, the job with AI on, off, not set up, over the limit, a reply with an invented date, cheap model first, the settings form);
    - 28 browser checks running the real job against the local database with a fake model: AI off, a summary, a not-relevant item, an invented date refused, the limit, nothing applied, the team sees no suggestions, the settings part (desktop and phone), cheap model first;
    - the evaluation above against the real Cloudflare models; lint, build (no watcher AI code in the app bundle), the security check and the earlier browser suites.

- **Prompt 24d (16 Dec 2026): Outside changes inbox and weekly compliance check.** Migration 026; no new package.
  - **Inbox (management only):** a new menu item, **Outside changes**, with three tabs.
    - **To check:** each pending suggestion shows its label ("AI summary: check the source.", "Not summarised: read the source." or "Dates on the source page changed: check the source."), the source link (opens in a new tab), the fetched and published dates, the matched record (a link), and the AI's summary, areas, suggested step, date words as written (marked "not checked"), questions to check and confidence. Accept and Reject buttons.
    - **Accept** opens a form with the suggestion's own words, which can be changed: add a note to a record, create a task, or (for a due date change) change the compliance item's due date. Anything changed is recorded as "edited". A note goes to the matched record (a compliance item's or company's notes, or a log entry on a deal); with no match, the person picks a compliance item or deal. A task's owner is the person accepting unless changed, with no due date; the AI's date words are shown beside the field, never filled in. A new due date is always typed by the person. Compliance suggestions (and any due date change) need "I have read the source" ticked, and show "read the official source before accepting. This is not legal advice."
    - **Reject** asks for an optional reason and changes nothing else.
    - **All decisions:** a swim-lane board of the last 90 days: columns To check / Accepted / Edited and accepted / Rejected, a lane for each kind.
    - **Weekly digest:** Monday to Sunday (India time), with previous and next week: verified changes with who decided, when, what changed and the source; counts (verified, rejected, waiting now); a bar chart of verified and rejected per week for the last 8 weeks, with a table view; print.
  - **Deciding happens only in the database** (`decide_outside_proposal`): management only, the suggestion is locked, a decided one is refused ("Someone has already decided this"), and the status cannot be changed any other way. Each decision and each change it makes is in the history, with who and when. A due date change also stamps who verified the compliance item. Rate changes are left out for now: such a suggestion can become a note or a task, or be rejected.
  - **Weekly compliance check:** a GitHub job (`.github/workflows/weekly-compliance-check.yml`, Mondays about 07:41 India time) signs in as the watcher's account and, for each live compliance item with a source link that is not filed, reads the page where the site's robots rules allow it. It notes the full dates written on the page (for example "20 January 2027" or "20/01/2027"; text in scripts is ignored). When the set of dates differs from the last good check, it makes one pending **due date change** suggestion listing the dates added and removed. It never changes a due date. A site whose rules refuse, or that does not answer, is recorded as "check by hand". At most one check per item per hour. The watcher can see only each item's id and link.
  - **Monday review:** the placeholder widget is now **Outside changes this week (verified only)**: verified count, waiting count, up to five verified changes with their source links, and links to the inbox and digest.
  - **Checks:**
    - 2,425 database checks (96 new: compliance check outcomes first, too soon, same, blocked, changed; the planted date change is proposed and not applied; rejecting changes nothing and is in the history; accepting with a typed date applies it and records the verifier; notes, tasks and log entries; a decided suggestion cannot be decided again or have its result changed; team, rate job and watcher refused; the new table and views in the access matrix);
    - 496 unit tests (20 new: date finding on pages, the compliance job's messages, form defaults, accept versus edit, error messages, India-time weeks);
    - 39 browser checks running the real weekly job against the local database: planted change proposed and not applied; robots refusal left to check by hand; reject changes nothing; accept needs the tick and a typed date, then applies; a task for the team member; board, digest and widget; team cannot open the inbox or see the menu item, and the database refuses them; phone width; text 12px or more;
    - lint, build, the security check and the earlier browser suites.
- **Prompt 25 (16 Dec 2026): Handover documents.** Documents only; no code or database change.
  - **`README.md`** (top of the repository, chosen 16 Dec): what the app is, who sees what, a table of every handover document, how to run it, every command, the release plan (including the optional AI and watcher extras, built and off by default) and what is out of scope.
  - **`docs/DATA_DICTIONARY.md`:** a new "Every table at a glance" table for all 30 tables: what each holds, its source of truth, its owner, who reads and who writes. Owners are roles plus names: management data is "Management (Sree, Harsh)" jointly; shared work is the record's owner (chosen 16 Dec). New sections for the tables from migrations 002 to 004 and 017 to 026 (people, settings, stages, history, visits, AI, job accounts and runs, the outside watcher, the inbox and the compliance checks).
  - **`docs/GLOSSARY.md`:** the stages, Fresh / Ageing / Stale, Stalled (and how it differs from Stale), Snapshot, Snooze, Touch, Due soon, Verified, the finance words, search and quick add, AI and outside changes, and behind-the-scenes words.
  - **`docs/USER_GUIDE.md`:** 16 short sections, one per module or feature, each saying what everyone and what management can do, with the quick add and voice steps, AI features and the outside changes inbox. Button names match the screens.
  - **`docs/CHEAT_SHEET.md`:** one page: daily steps, words to know, who sees what, weekly and monthly steps for management.
  - **`docs/ADMIN_GUIDE.md`:** people and leavers, every setting, archive and restore, reassign owner, feedback and history, import and uploads, export and backups (with the public-backup warning), monthly checks, the four scheduled jobs, and costs and the upgrade path. Costs give the free limits the app relies on; prices are marked "last known, check the price page" (chosen 16 Dec).
  - **`docs/KNOWLEDGE_TRANSFER.md`:** how it is built (diagram and principles), where things are, accounts and owners (the admin account holder, the recovery person and the maintainer are blanks to fill in, chosen 16 Dec), every GitHub secret, deployment in short, nine habits for changing the app safely with Claude Code, and testing.
  - **`docs/OPEN_ITEMS.md`:** every open issue from 1 to 125 (closed ones left out), grouped as before go-live, decisions waiting on ECube, deferred features and known limits, each with its issue number. A script check confirmed none was missed.
  - No design or colour content in the new documents.
  - **Corrected along the way:** open issue 125 (Prompt 24d) wrongly said decided outside suggestions are never archived; the daily clean-up archives them 90 days after the decision.
  - **Checks:** every button name, setting label, job time, secret name and table column quoted was checked against the code; tests, lint, build and the security check pass (no code changed).
- **Prompt 26 (16 Dec 2026): Final review.** Read only: `docs/FINAL_REVIEW.md` and this file are the only files changed. Nothing found was fixed here; each finding has a suggested fix for a later task.
  - **Access rules:** 30 tables, all with row level security and 1 to 4 policies, none allowing deletes; 40 views, all `security_invoker`; 30 owner-rights functions, each checking the caller, all with an empty `search_path`; the anonymous role can run only `health_check`. Policies match the brief, including the per-row `activities` rule.
  - **Secrets and logging:** no service role key, `.env` file, key, token or Cloudflare account ID in the code or its history; no record data logged; no hard deletes.
  - **Modules:** all 12 match the brief; gaps are brief wording that predates later decisions (backup, offline lists, ending sessions) and the open (confirm) items.
  - **Tests:** 496 unit tests, lint, build, security check, 2,425 database access checks, 28 dashboard checks and the speed checks pass. 26 browser suites: 945 checks passed; the 9 failures are test-script issues (a fixed date, an old widget title) or a slow outside site, and the rerun of the latter passed.
  - **Ranked risks:** 3 high (public repository and unlocked backup before real data; unsafe leaver step in `SETUP_SIGN_IN.md`; not yet deployed or tested by a second person), 4 medium, 6 low.
- **After Prompt 26 (16 Dec 2026): Final review fixes, medium and low (R4 to R13).** The high items (R1 to R3) are left open, as asked.
  - **Migration `027_tighten_grants.sql`** (R4, R8): no table or view gives signed-in or signed-out people `TRUNCATE`, `DELETE`, `REFERENCES` or `TRIGGER`, now or for tables made later. `job_runs`: everyone reads the rate job's lines; other jobs' lines (the watcher may write them) are management only.
  - **Database checks** (`supabase/tests/rls_checks.sql`): a new 027 section (no such right on any table or view, none in the defaults, truncate and delete refused for both roles, job lines by job and role); the earlier "cannot hard delete" checks and the access matrix now expect a refusal instead of "no rows". 2,432 checks pass (was 2,425), plus the 28 dashboard checks.
  - **Brief:** leavers (ending sessions is a dashboard step: sign out, never delete), phone (lists kept 24 hours), backup (the weekly Export all is manual, by a named person).
  - **Docs:** `OPEN_ITEMS.md` gets a "Waiting on the SPOC" table for the four (confirm) items (R5) and migration 027; `DATA_DICTIONARY.md` gets every helper function grouped by purpose, with who may call it (R11), the 027 section and the new `job_runs` readers; `SECURITY_REVIEW.md` F2 count, D1 re-check, new T1 and T2; `ADMIN_GUIDE.md` weekly Export all; `KNOWLEDGE_TRANSFER.md` a name to fill in for the weekly export and monthly restore test, and the note that the by-hand checklist is the repeatable screen check (R13); `TEST_CHECKLIST.md` "every migration" instead of "001 to 019"; `RUNNING_MIGRATIONS.md` row for 027; `README.md` lists `FINAL_REVIEW.md`; `FINAL_REVIEW.md` gives each item's status.
  - No package change (R12 recorded only). No app code changed.
- **28 Dec 2026: Go-live steps 1 and 2.** The admin Gmail account exists. Both Supabase projects are in Mumbai (ap-south-1), created with all three Data access boxes ticked (needed: without automatic table grants, signed-in people could not read 23 of 30 tables; added to `GO_LIVE.md` and `DEPLOYMENT.md`). All 27 migrations applied to both in one paste each. On the first real project, `rls_checks.sql` found two checks too strict for real Supabase, both in the test file, not the database: (1) the 027 default-rights check also counted Supabase's own admin role's defaults, which migrations cannot change and which never apply to the app's tables; it now looks only at the role that runs the migrations; (2) the access matrix did not know the event trigger function Supabase adds to public for "Enable RLS on new tables automatically"; it is now treated like other trigger functions (nobody can call it). The local stand-in for Supabase (`supabase/tests/local/supabase_stub.sql`) now has both, each failure was reproduced locally before the fix, and all 2,439 checks then passed locally and on ecube-test. The fingerprints of test and live match (ALL `24d2ac6e29a…`).
- **After Prompt 26 (16 Dec 2026): Go-live preparation.** No accounts exist yet; the repository stays public until real data (user's choice).
  - **R2 fixed:** `docs/SETUP_SIGN_IN.md`, "When someone leaves", step 3 now says sign the person out and never delete the user (closes issues 128 and 131).
  - **`scripts/combine-sql.sh`:** writes `go-live/ecube-migrations.sql` (all 27 migrations in one transaction, for a new project) and `go-live/ecube-test-sample-data.sql` (test only). The folder is not committed. Checked on a fresh local database: applies cleanly, all 2,432 access checks pass, sample data loads (10 companies, 12 deals, 10 tasks), and a second paste fails without changing anything.
  - **`docs/GO_LIVE.md`:** 11 ordered steps from the admin Gmail account to weekly routines, each with who, how long and where the details are.
  - **`docs/DEPLOYMENT.md`:** production branch is `claude/stoic-bell-kkzkks` until a `main` exists; the backup secret is added only after the repository is private (it would publish the people's Gmail addresses); the one-paste option. `RUNNING_MIGRATIONS.md`, `OPEN_ITEMS.md`, `README.md` and `FINAL_REVIEW.md` point to it.
  - GitHub checked: no backup files exist (the backup never ran), so nothing to delete. Actions variables cannot be read or set from the build session, so `REAL_DATA` is set by hand (step 9).
- **After Prompt 26 (16 Dec 2026): Clickable demo.** A build anyone can click through with no database and no sign-in (`npm run build:demo`, `dist-demo/`), published as a private Claude artifact for the user.
  - **How:** `scripts/demo/record.sh` builds a local sample database (all migrations, the sample files, four made-up people: Meera Iyer and Nikhil Rao, management; Rohan Mehta and Kavya Nair, team), runs the app against it and opens every screen as management (201 screens) and as a team member (66), saving each database answer to `src/demo/data/demo-data.json` (426 KB, sample data only). In the demo build, `src/demo/` answers the app's requests from those answers in the browser. Saving shows "Demo: changes are not saved". The clock starts at the recording time so dates match. A strip at the top says it is sample data and switches between management and team member.
  - **App changes, demo build only:** `src/lib/supabase.ts` uses the demo answers when `VITE_DEMO` is set; `src/main.tsx` uses addresses after a `#` and no service worker in the demo; `describeError` shows the demo message; a `DemoBar` in `src/ui`; a `demo` copy block. The live build contains no demo data, address or request code (checked in the built files).
  - **Checks:** 8 new unit tests (request keys, recorded answers, nothing saved, off outside the demo); every screen of the demo opened as both roles (129 and 57 screens reached by links) with no error message, no script error and no request leaving the page; saving an edit shows the demo message; the published artifact was checked in the viewer.
## Decisions

- **Platform:** Option 1 from the midterm report. React, Vite and TypeScript with Supabase, hosted on Cloudflare Pages, built with Claude Code, on a zero-cost set-up.
- **Sign-in:** ECube has no Google Workspace and uses personal Gmail accounts. Google sign-in with an External consent screen and basic scopes only (openid, email, profile). `allowed_users` is the only gate.
- **Account ownership:** a dedicated admin Gmail account owns GitHub, Supabase, Cloudflare and Google Cloud, with two-step verification and a second co-owner. Finance sheets and backups live in Drive folders owned by that account.
- **Leavers:** remove from `allowed_users`, revoke sessions, reassign records. All three are supported from the admin screen.
- **Activities access is per row.** Engagement-linked, non-Investor activities are readable by all users. Unlinked and Investor activities are management only. The Weekly log and Meetings screens are management only.
- **Personal tasks for every user.** Each user sees only their own; management can read all.
- **Import:** a management-only import screen in the app with a dry run, using the user's session (confirmed 15 Dec). The Node script in `scripts/import/` only checks a file offline. No tokens or keys.
- **Export:** buttons for management only. Treated as convenience, not a security control.
- **PWA (changed 15 Dec, Prompt 16):** the service worker caches only the app's own files. Lists a person opened are kept on the device for 24 hours for offline reading, for that person and app version only, and wiped on sign-out, when someone else signs in, and after 24 hours. Saves are never queued offline: the form says so and keeps the text.
- **Backup (changed 15 Dec, Prompt 17):**
  - A weekly database backup by GitHub Actions is kept as a workflow artifact, newest 8 only, unlocked, on the public repository. Chosen by the user while the data is sample only (open issue 65).
  - Export all to Excel (management only) is the readable copy. It can be saved to the admin-owned Drive folder.
  - Restores rebuild from the migrations, then load `data.sql`. Sign-in tokens are never in the backup.
  - A monthly restore test into ecube-test.
  - Replaces: "Export all to Excel, saved weekly to the admin-owned Drive folder, with a monthly restore test. No database dumps in GitHub Actions artifacts."
- **Hosting (Prompt 18):** Cloudflare Pages builds with `npm run build` into `dist`, on Node 22. Only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set: Production uses ecube-live, Preview uses ecube-test. Uptime is checked by a free UptimeRobot monitor on `/api/health`.
- **Usage counting (Prompt 18):** person, module and day only, at most once a day; only management can read it, in Admin → Monthly check.
- **Signed-out access (Prompt 19):** a signed-out visitor holds no database grant except `health_check()`. New tables, views and functions start closed to them. Every new view and function must be added to the access matrix, or the tests fail.
- **Security headers (Prompt 19):** `public/_headers` sets a strict content security policy. A new outside address the app calls must be added to `connect-src` there.
- **Offline lists and access changes (Prompt 19):** kept lists are wiped when a person is taken off the list or changes role, as well as on sign-out.
- **AI limits (Prompt 20):** 30 calls a person and 300 in all each day, changeable in Admin. A day starts at midnight UTC (5:30 am IST), when Cloudflare's free Neurons reset.
- **AI off until turned on (Prompt 20):** `ai_enabled` stays false on a new database; every AI call then answers "AI is switched off".
- **One usage row per call (Prompt 20):** a retry is part of the same call and counts once against the limit.
- **Gemma's thinking off (Prompt 20):** with it on, the reply budget is used up before the answer (0 of 50 in the spike).
- **No AI text kept or logged (Prompt 20):** `ai_usage` and the log line hold only who, what feature, model, time and outcome. Proposals keep their source text, because a person must see what the suggestion came from.
- **Decide each part on its own (Prompt 21):** a suggestion holds up to 8 parts; each is accepted, edited or rejected once. The suggestion closes when every part is decided: rejected if all were, edited if any was edited, else accepted.
- **Same note, one suggestion (Prompt 21):** the note is recognised by a fingerprint of the person and the text, so pasting it again opens the first one.
- **Dates (Prompt 21):** a log entry date without a year that would land more than 60 days ahead is read as last year; a weekday alone means the past one. A next action date means the next one.
- **Contacts (Prompt 21):** a name alone is a mention, not a new contact; a contact needs a role, email or phone.
- **AI never creates companies (Prompt 21):** if the company is unclear, the person picks it or adds it by hand.
- **Quick add asks AI only when the rules struggle (Prompt 21),** and only when AI is on.
- **Pasted text stays out of Admin history (Prompt 21):** history records the decisions, not the note.
- **AI search is rules first (Prompt 22):** AI is asked only when the rules set no filters and the plain search found nothing, or the words sound like a request; otherwise a "Read with AI" button.
- **A fixed menu, checked twice (Prompt 22):** the server refuses any reply that is not a menu item with its own fields; the browser checks the plan against the role again before running it, with the person's login.
- **Management-only lists are blocked by words for team members (Prompt 22):** before any AI call, so no Neurons are spent and no model is asked.
- **Ask and Draft send one deal only (Prompt 22):** the deal, its last five log entries and, for a draft, up to five contact names and roles. No emails, phones or ids.
- **Drafts are never sent (Prompt 22):** Copy only; names, dates and amounts not in the deal are marked.
- **Reading aloud off by default (Prompt 22),** switched on per device.
- **Exchange rate source (Prompt 23):** Frankfurter (European Central Bank reference rates), fetched daily, chosen by the team on 16 Dec 2026. A rate typed by management for a day wins over the job's.
- **US dollar and euro (Prompt 23):** both are fetched and stored; only the US dollar rate is used for rupee values today, because amounts are only in rupees or US dollars.
- **Two dates per row (Prompt 23):** `rate_date` is the day the job fetched it (India time); `reference_date` is the bank's date (Friday's at weekends). So "older than two days" means the job has stopped, not that it is a weekend.
- **Morning run (Prompt 23):** about 06:43 India time, so today's date is in place before the working day.
- **Jobs sign in as job accounts (Prompt 23):** an email in `agent_accounts` with one job, no role and no profile, allowed only the inserts its job needs. Never the service role key. Later jobs (the outside watcher) use the same pattern.
- **One job account per job (Prompt 24a):** the watcher has its own account (job "watcher"), separate from the exchange rate job, so a leaked password reaches one job only.
- **Watcher sources (Prompt 24a):** only official feeds whose address was confirmed on the publisher's own feeds page; nothing guessed. A source is switched on only after someone records the date its terms were checked.
- **Watcher clean-up keeps the no-delete rule (Prompt 24a):** archive and clear text after 30 days (items marked not relevant) and 90 days (decided proposals), instead of deleting. Chosen by the team on 16 Dec 2026.
- **Compliance proposals (Prompt 24a):** any management user may accept or reject them; never applied automatically.
- **Robots rules (Prompt 24b):** obeyed whenever they can be read. Where a site blocks its rules file, the watcher still reads the published RSS feed (published for readers) and shows "rules file blocked". Chosen 16 Dec 2026.
- **XML reader (Prompt 24b):** fast-xml-parser 5.x (MIT; brings six small helper packages). Used only by the GitHub job, never in the app.
- **Quiet (Prompt 24b):** judged by the newest entry date: daily sources after 4 days, weekly after 10. A failed fetch is an error at once; no run for 26 hours is Failing.
- **Matching (Prompt 24b):** whole words or phrases, any case, plain plurals included, in the title and the feed's description; extract at most 300 characters.
- **Watcher test items (Prompt 24c):** 30 real public SEBI and RBI items with answers drafted by the developer; they count once ECube corrects them. Chosen by the team on 16 Dec 2026.
- **Watcher models (Prompt 24c):** both modes built and tested; one model is the starting mode (same result, fewer calls); cheap model first can be chosen in Settings.
- **Watcher areas (Prompt 24c):** the starter list of eight: BRSR and ESG clients; green and sustainable finance mandates; SEM and Mauritius listings; fund raising and investors; foreign investment (FEMA) clients; CSR advisory; ECube's own filings (GST, TDS, ROC); exchange rates and lending.
- **When AI cannot summarise (Prompt 24c):** the item still gets a pending suggestion with its title and link, so nothing is lost.
- **Weekly compliance check (Prompt 24d):** reads each compliance item's source page where the site's robots rules allow it, and suggests a check only when the dates written on the page change. Sites that block it show "check by hand". Chosen by the team on 16 Dec 2026.
- **Rate changes (Prompt 24d):** left out for now.
- **Where an accepted note goes (Prompt 24d):** the matched record (a compliance item's or company's notes; a log entry on a deal). With no match, the person picks a record.
- **Task owner and date (Prompt 24d):** the person accepting picks; it starts as themselves with no due date. The AI's date words are shown beside the field, never filled in.
- **README (Prompt 25):** the top-level README is the handover entry point, not a second one in docs.
- **Data owners (Prompt 25):** management data is owned by Sree and Harsh jointly until ECube splits it; shared work by each record's owner.
- **Account holders (Prompt 25):** left as blanks in `KNOWLEDGE_TRANSFER.md` for ECube to fill in, so no wrong name is recorded.
- **Costs (Prompt 25):** free limits stated; prices marked as last known, to check on each price page.
- **Final review scope (Prompt 26):** read only. `docs/FINAL_REVIEW.md` plus this file; findings are not fixed in the same step.
- **Final review test depth (Prompt 26):** every suite, the browser suites included.
- **Fixes after the final review:** medium and low items only; the high items wait for a separate decision. The four (confirm) items stay open for the SPOC. The weekly export person is a blank to fill in. `npm audit` advisories are recorded, not forced. Browser suites stay out of the repository (no new package).
- **Repository visibility (go-live preparation):** stays public until real data; before real data it becomes private, `REAL_DATA` is set, and only then the backup secret is added.
- **Hosting (go-live preparation):** Cloudflare Pages connected to GitHub, deploying on each push.
- **Migrations on a new project (go-live preparation):** one combined paste, generated, not committed.
- **Clickable demo (after Prompt 26):** a recorded, read-only build rather than a live test site, chosen by the user for a link that works at once. Its data is sample only and is re-recorded with `scripts/demo/record.sh` after screens change. It is not a test of the access rules: those are tested by `npm run test:db` and on ecube-test.
- **Table rights (migration 027):** nobody signed in or signed out holds `TRUNCATE`, `DELETE`, `REFERENCES` or `TRIGGER` on any table or view. A new table must not grant them; the checks fail if it does.
- **Role helper name:** the pack's `current_role()` cannot be used: `current_role` is a reserved word in SQL. It is called `my_role()` instead.
- **Role stored once:** the role lives only in `allowed_users`. `profiles` holds id, email and name. Every access check looks up `allowed_users`, so archiving a person's row cuts off their data access at once, even with a session still open. This covers the leaver case for personal Gmail accounts.
- **Test packages:** jsdom added as a dev-only package for component tests. It is not shipped to users.
- **Palette:** teal and violet. Orange, navy, sage, beige and black are banned. Warnings use magenta instead of amber.
- **Company duplicates:** the unique key ignores case and all spaces, and covers archived companies too, so an archived company is restored rather than added again. Close names (for example a misspelling) give a warning, not a block.
- **Company owners:** a new company is owned by whoever adds it. Team members cannot hand a company to someone else; management can. A company with no owner (for example from an import) can be edited by management only.
- **Contacts follow their company:** whoever may edit the company may edit its contacts.
- **Contact dates:** "last contacted" is entered by hand. It is a date, stored as noon India time. Whether the Weekly log should fill it in is open (item 24).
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
- **Meeting times** are India local times stored beside the date, not UTC instants. The calendar link passes them with the India time zone, so nothing shifts.
- **Who writes up a meeting:** the engagement owner, or whoever logged it if there is no engagement. Management can write notes on any meeting.
- **Which meetings need notes:** only meetings planned ahead (logged before they began) that are now over, have no notes yet, and are from the last 14 days (`meeting_notes_days`). A meeting logged after it happened is already the record.
- **Meetings list** includes meetings and calls with no engagement too (for example a team stand-up), so nothing logged in the Weekly log is missing from it.
- **Meeting types:** Meeting, Call and BD call count as meetings.
- **Weekly log** leaves out the automatic stage-change entries (they stay in each engagement's trail). Weekend entries appear in an extra column only when there are any.
- **Investor entries** cannot be linked to an engagement, so they never reach a trail the team can read.
- **Tasks:** management can read everyone's tasks but not change them, and nobody can create a task for someone else. Done tasks stay in the list (sorted last) until archived.
- **Today** is built from three database views. Its tiles turn magenta when something needs doing.
- **Change history is management only.** The tab does not show for the team. Automatic fields such as "last touched" are left out.
- **People:** a Gmail address cannot be changed; archive the person and add them again. At least one manager must keep access. Name changes copy to the person's profile.
- **Removing access** stops all data access at once. Ending a person's open sessions is a manual step in the Supabase dashboard (Authentication, Users), noted on the People tab.
- **Settings are checked in the database**, not only on screen. The AI switch is not shown until the AI features exist.
- **Reassign owner** moves companies and engagements, archived ones included. Contacts follow their company. Personal tasks are not moved. The person must type the number of records, and the database refuses if that number has changed since.
- **Feedback:** every member can send feedback and read their own. Management reads all and marks it done. The words cannot be edited after sending.
- **Admin** lives in the Management menu at `/admin`.
- **Import adds new records only.** Updating existing records from a CSV is not supported; a row for a record already there is a blocking problem.
- **Import order:** companies first, then contacts and engagements, which must name a company already in the workspace. Undo works in reverse order.
- **Import owners** are named by Gmail address and must have signed in at least once. A company with no owner email has no owner.
- **Import dates** must be written 2026-12-31 or 31 Dec 2026. Slash dates are refused, because India and the US read them differently.
- **Import limits:** 2,000 rows and 2 MB per file.
- **Scope:** AI features (Prompts 20 to 22) and the outside watcher (Prompt 24) go in the roadmap section of the final report, not into this build.
- **Access rules are written in the faster form** (`(select public.is_management())` and so on), so the check runs once per query, not once per row. New tables must follow it; `docs/RUNNING_MIGRATIONS.md` says so.
- **Every link column gets an index.** The database checks fail if one is missing.
- **Modules load when first opened** (split by route). Today loads with the app.

- **Management records** (investors, candidates, compliance, EI) are management only with no exceptions, including the views, the history, Archived records and Reassign. Only management people are offered as owners.
- **Compliance urgency** is worked out from the due date, never stored: Overdue after the due date, Due soon from the due date back 14 days (the setting), Filed items never late.
- **Verification** is recorded by the database: whoever presses Mark as verified, at that time. "Source last checked" is set at the same time; an automatic checker (roadmap) would set only that.
- **EI:** the commitment is one setting for the current financial year; totals count Actual payments of this April–March year only. Dollar payments use the US dollar rate setting and are flagged when it is missing.
- **EI months:** a payment is entered by any day in its month and counted for the whole month.

- **Finance access:** Financials for everyone, Statement of accounts for management only (agreed with the user in Prompt 12, closing open issue 2 unless the SPOC says otherwise).
- **Finance figures are snapshots** of the finance owner's sheets, uploaded as CSV by management. The Workspace does not edit them; it works out totals and compares figures. A wrong upload is taken out of use, not changed.
- **Sheet layouts are strict:** columns must match exactly and in order. A changed sheet is refused, naming the column, rather than read wrongly.
- **Costs are entered as positive numbers**; the Workspace makes them negative. Variance = actual minus budget on signed figures (negative is worse). Year to date = April to the last month with actual figures.
- **Disagreement rule:** two figures disagree when they differ by a rupee or more after rounding. A missing figure is not a disagreement. Deals are matched to engagements by company name (case and spaces ignored), and by engagement name when the deal row gives one.
- **Dollar rate (changed 16 Dec, Prompt 23):** the newest stored rate wins over the setting while it is at most two days old; older, the setting is used and screens warn. Replaces: "the newest stored rate, however old, wins over the setting". Rates come from the daily job, or by hand.
- **Test figures** are marked at upload and flagged on every screen that shows them.

- **Monday review:** one view per widget, management only, totals in the views. The current position (pipeline, deals, tasks, compliance) ignores the year; revenue, cash and EI follow it. A year's revenue and cash come from the newest live Financials sheet for that year.
- **Pipeline value** counts every stage; the "open" tiles leave out Completed. A deal with no amount is counted but not valued, and the screen says how many.
- **Search** runs with the reader's own access; there is no separate search permission to get wrong. Word similarity counts a match at 0.5 or more, so one misspelt word is found but two usually are not (kept strict to avoid noise).
- **Quick add never saves on its own reading.** Every sentence goes through the confirm screen. Unclear dates are read the Indian way (day first; "next Friday" = the coming one) and flagged with both weekdays and a switch. Times with no am or pm: 1–7 pm, 8–11 am.
- **Quick add for the team** saves a call only on a deal the person owns (the existing database rule), or a personal task.
- **Export** is "management only" in the database as well as on screen. The team can still read, on screen, the rows they are allowed to see; export only stops them downloading a file of them.
- **Next step past its date** means an open-stage deal whose next-step date is before today, snoozed or not (snoozing only quiets staleness).

## Open issues

### Decisions needed from the SPOC

1. Final user list, roles, and each person's exact Gmail address.
2. ~~Whether Financials is visible to the team or management only.~~ Decided with the user in Prompt 12: everyone reads Financials, Statement of accounts is management only. The SPOC should confirm.
3. The SEM stage list (the demo shows Prospect, Discussion, Active only).
4. The stale and ageing thresholds (14 and 7 days suggested) and the compliance "due soon" window (14 days suggested).
5. Which demo numbers are right. See "Numbers that disagree" in `docs/DEMO_NOTES.md`, which lists 13 items, including arithmetic errors in the statement of accounts.
6. The column layouts of the Google Sheets behind Financials, Statement of accounts and the EI tracker. **Still needed:** Prompt 12 is built against the demo layout (`docs/DATA_LOADING.md`, Finance sheets).
7. Which data may be loaded, when, and who approves each cleaned file.
8. Who owns the admin Gmail account, who is the backup owner, and who maintains the app after handover.
9. Data retention and what notice contacts need under the DPDP Act, 2023.
10. Twenty real scheduling sentences for the parser tests. **Drafted** in Prompt 15 (`docs/reference/scheduling_examples.md`); the team to confirm or replace them (item 54).
11. Five questions Sree and Harsh ask in the Monday review. **Still needed:** Prompt 13 was built with the eight widgets in the prompt; their answers may change or add widgets.

### Team decisions

12. **Pushing works.** The earlier 403 was fixed. Work is pushed to `claude/stoic-bell-kkzkks` after each prompt.
13. **Design (decided 14 Dec):** design is built in from the start (see the Design section of the brief). Banned colours: orange, navy, sage, beige, black. Minimum font size 12px. Swim-lane boards with stage columns and owner or type lanes.
14. **Supabase free-plan pause.** The free database pauses after 7 days without use, and the pilot runs over the holidays (15 to 31 Dec). Option: bring forward the daily exchange-rate job (Prompt 23); its daily write also keeps the database awake. (Prompt 23 built it: once it runs daily, this is covered.)
15. **Timeline.** Release 1 was due 6 Dec, Release 2 is due 14 Dec, and handover is 10 Jan 2027. The proposed plan:

    | Dates | Prompts |
    |---|---|
    | 14 to 20 Dec | 0 to 6 (done 14 Dec) |
    | 21 to 27 Dec | 7 to 10 (Release 1; pilot starts; 7 and 8 done 14 Dec, 9 and 10 done 15 Dec) |
    | 28 Dec to 3 Jan | 11, 12, 13, 15, 16 (11, 12 and 13 done 15 Dec) |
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

### Questions from Prompt 7 (for the SPOC; the build works either way)

22. **Assigning tasks:** tasks are personal; management cannot set a task for someone else. Is that right, or should management be able to assign tasks?
23. **Notes window:** Today looks back 14 days for meetings that still need notes. Is that right? It is a setting.
24. **Last contacted:** a contact's "last contacted" date is still typed by hand. Weekly log names are free text, not links to contacts. Should logging a meeting with a contact update that date (a later step)?

### Team notes from Prompt 7

25. **Closed in Prompt 10.** ~~App size~~: modules now load when opened.
   Earlier note: the app's script is now just over 500 kB (154 kB compressed), and the build warns about it. It still loads quickly, but each module should load only when opened (split by route) before Release 2 adds charts.

### Questions from Prompt 8 (for the SPOC; the build works either way)

26. **Reassign and tasks:** Reassign owner moves companies and engagements, but not a leaver's personal tasks. Should it move open tasks too?
27. **New people:** who approves adding someone to the workspace, and who removes a leaver's access on their last day?

### Team notes from Prompt 8

28. **Closed in Prompt 10** (see item 25). Earlier note: to 572 kB (170 kB compressed) after Prompt 9. Splitting by route (item 25) should be done before charts are added.

### Questions from Prompt 9 (for the SPOC; the build works either way)

29. **Trail history:** the import loads each engagement's current state, but not its past conversation notes. Should the trackers' older notes be loaded as trail entries (a later step), or is the current state enough?
30. **Owners must sign in first:** each owner named in a file must have signed in once before the import. Please ask all seven users to sign in before the first real load.
31. **Item 7 still open:** which files may be loaded, when, and who signs off each one. `docs/DATA_LOADING.md` assumes the SPOC signs off in writing.

### Notes from Prompt 10

32. **Run the hand checklist as a real team user.** The automated checks use sample accounts on a local copy of the database. `docs/TEST_CHECKLIST.md` must still be ticked on the test project by one manager and one real team member, signed in with their own Gmail, before the pilot.
33. **After a large import, refresh the database statistics.** Migration 012 removes the worst slowdown, but after loading thousands of rows it is still good practice to run `analyze;` once in the SQL editor. `docs/DATA_LOADING.md` says so.
34. **Not checked here:** screen-reader use with real readers (NVDA, VoiceOver) and real phones. The scan covers labels, names and focus, not how a reader announces each screen. Worth a short session with one person during the pilot.
35. **Ending sessions** after removing someone's access is still a manual step in the Supabase dashboard (unchanged from Prompt 8).

### Questions from Prompt 11 (for the SPOC; the build works either way)

36. **EI commitment by year:** only this year's commitment is kept, so earlier years cannot show a share paid. Should commitments be kept per financial year?
37. **Investor type and candidate source** are free text with suggestions. Should they be fixed lists?
38. **Compliance on Today:** overdue and due-soon items are not on the Today page yet. They could be added with the dashboard (Prompt 13).
39. **EI numbers in the demo disagree** (item 5 of "Numbers that disagree" in `docs/DEMO_NOTES.md`): the demo shows ₹22.5 L disbursed but its log adds up to ₹19.6 L. The tracker always shows the log's total.

### Questions from Prompt 12 (for the SPOC and finance owner; the build works either way)

40. **The real sheet layouts** (item 6). Please export the Financials and Statement of accounts sheets as CSV with the numbers changed, and say which rows are totals. The layout, checks and templates will be changed to match. Anything not in the demo (for example quarterly columns, more sections or a forecast type) needs a small change.
41. **Which cash figure is right** when Financials and the Statement of accounts disagree (demo item 1)? The Workspace lists the disagreement but does not pick a winner. Same for EBITDA (demo items 6 to 9): the Workspace always works EBITDA out from the lines.
42. **Negative revenue** (credit notes) is refused for now. Does the sheet ever have a negative revenue month?
43. **Bank lines:** only opening balance, equity raised and closing balance are read. Should other money in and out (for example EI payments or investments) be separate lines, so the unexplained amount (demo item 10) can be traced?
44. **Confirmed deals:** a deal row is matched to an engagement by company name. Where a company has more than one engagement, the sheet must give the engagement name in the type column. Is that workable for the finance owner?
45. **Snapshot age:** finance figures count as old after 35 days. Is that right? It is a setting.
46. **Rates:** dollar rates are typed by hand until the daily fetch (Prompt 23). Which source should be used: the RBI reference rate?

### Questions from Prompt 13 (for Sree, Harsh and the SPOC; the build works either way)

47. **The five Monday questions** (item 11). Which of the eight widgets answer them, and what is missing?
48. **Deals needing action** counts a deal whose next-step date has passed even when it is snoozed. Should snoozing hide it here too?
49. **Pipeline value** includes Completed deals in the stage charts but not in the "open" tiles. Is that how the review reads it?
50. **EI plan:** the plan is the Planned payments plus the one annual commitment setting, which applies to every year. Is a commitment per year needed?

### Questions from Prompt 14 (for the team; the build works either way)

51. **The 20 likely questions** in `docs/reference/search_questions.md`: cross out, add or change, and send back.
52. **exceljs warnings:** `npm audit` reports advisories in packages that exceljs uses for *reading* zip files (unzipper, and older uuid and glob). The Workspace only *writes* Excel files in the browser, so these code paths are not used. Recheck when exceljs releases a new version.
53. **Exports with real data:** every export is recorded, but the file itself leaves the Workspace. Should exports of investor conversations or candidates be switched off when real data arrives?

### Questions from Prompt 15 (for the team; the build works either way)

54. **The 20 example sentences** in `docs/reference/scheduling_examples.md`: replace any nobody would say, add the ones you do say, and fix any expected result. The tests follow the file.
55. **Unclear dates** are read the Indian way and flagged, not blocked (decided 15 Dec). After a week of use, is that right, or should Save wait until the person picks a reading?
56. **Voice privacy:** Chrome sends speech to Google to turn it into text. Fine for the pilot with sample data. With real names and deals, should voice stay on, be a setting, or be turned off?
57. **Names misheard by voice** (Indian names especially) are not matched. The text box is always there to correct them. If one name is often misheard, a list of spellings to accept could be added.
58. **Times with no am or pm:** 1 to 7 are taken as pm and 8 to 11 as am. Does anyone schedule early-morning calls?

### Notes from Prompt 16 (for the team; the build works either way)

59. **Real phones:** everything was checked on emulated phone screens in Chromium. Tick `docs/PHONE_CHECKS.md` on one Android phone (Chrome) and one iPhone (Safari) before the pilot.
60. **iPhone differences:** install is Share → Add to Home Screen (no install prompt); the home-screen app may need its own sign-in; Safari may delete kept lists after some days without use, and voice may not be offered.
61. **Connected but no internet** (for example hotel Wi-Fi before login): the phone thinks it is online, so a page may show a load error instead of the kept list. Turning Wi-Fi off shows the kept lists.
62. **A lost phone that is still signed in** holds up to a day of the lists that person opened. Sign out on shared phones. With real data, is 24 hours right, or should management lists not be kept?
63. **Placeholder icons:** a teal square with "E". Replace with the ECube mark when the design pass is done.
64. **Stacked task cards in Safari** may be read out by screen readers as plain text rather than a table. Check with VoiceOver on the iPhone.

### Notes from Prompt 17 (for the team; decide before real data)

65. **The weekly backup is public and unlocked** (chosen 15 Dec; recorded as accepted risk B1 in `docs/SECURITY_REVIEW.md`, with a `REAL_DATA` guard since Prompt 19). With real data, any GitHub user could download every investor, deal, finance record and staff email. Before real data: make the repository private, lock the file with a password, or switch the workflow off and keep Export all files in the admin Drive folder (the earlier plan).
66. **The weekly run fails until `SUPABASE_DB_URL` is added.** ecube-live has no migrations applied yet. Until the secret exists, Sunday's run is red and GitHub emails the person who last changed the workflow. Add the secret once live exists, or turn the workflow off until then (Actions → Weekly backup → ⋯ → Disable workflow).
67. **The restore copies live data into ecube-test.** With real data that breaks "never load real data into ecube-test unless ECube has approved it". Get approval, keep ecube-test management-only, and empty it after each test (step 7 of the guide).
68. **The database password sits in a GitHub secret** and gives full access to the database. Anyone who can edit workflows in the repository could misuse it. Keep write access to the repository limited to the admin account and its co-owner.
69. **No backup older than about two months** (8 weekly copies; GitHub keeps none longer than 90 days). If ECube needs year-end copies, download one each March and keep it in the admin Drive folder.

### Notes from Prompt 18 (for the team)

70. **Production branch:** Cloudflare deploys the live address from one branch. The work is on `claude/stoic-bell-kkzkks`, which is also the repository's default branch for now. Merge it into `main`, make `main` the production branch (and the default branch, so the weekly backup schedule runs from it).
71. **Counting visits is a form of tracking staff.** Tell the seven people it is counted (only module and day, never what was looked at), and why: to see which modules help. Should team members see their own counts?
72. **The free project may still pause** in a quiet week (holidays). The uptime check and Sunday backup connect to it, but Supabase does not promise they count as activity. The runbook says how to wake it; the uptime alert will say when.
73. **The UptimeRobot account** is another service holding the live address. Sign it up with the admin Gmail account, so alerts go somewhere monitored.
74. **The 7 Gmail addresses and roles** (2 management, 5 team) are to be confirmed by ECube before section 5 of the deployment guide.
75. **Second-person test before go-live** (checklist 0.1). Someone other than the builder signs in as a team user and tries to see management data. Go-live waits for it.
76. **Migration 019 is not yet run on hosted Supabase.** It passed on the Supabase database image, but ecube-test is the real proof (checklist 0.4 and 0.5).
77. **Search finds nothing when every word is misspelt** ("Sampel Compny"); one misspelt word works ("Samplle Compny"). Low; typing part of a name finds it.
78. **Boards draw every card.** With 3,000 deals the CB board draws 2,409 cards in 0.9 s. At about ten times that it would slow down; then add paging per lane.
79. **exceljs advisories** (`npm audit`: 2 high, 6 moderate, all inside exceljs). Not reachable in the app, which only writes Excel files in the browser. npm's only fix breaks exports. Check again at each release.
80. **Offline lists after removal:** a person taken off the list whose device stays offline can still read lists they had opened, for up to 24 hours. Accepted: they saw them while on the list.

### Notes from Prompt 20 (AI; for the team)

81. **The live AI binding is untested.** The spike used Cloudflare's REST address; the app uses the `AI` binding on Pages. The same settings are passed, but "Send test" after adding the binding is the proof (hand check 2).
82. **Neurons per call from the dashboard.** The spike uses the figure Cloudflare returns with each reply (about 3.5). Compare with the Workers AI dashboard before and after a run, and fill the line in `docs/AI_SPIKE.md`.
83. **A retry costs twice.** It counts once against the limit, but uses Neurons twice. At about 3.5 Neurons a try, even 300 calls that all retry stay under 2,100 of the 10,000.
84. **Worst-case wait is about 40 seconds** (two 20-second tries). 4 of 50 spike calls got no reply within 30 seconds. Features built later should show a "still working" state.
85. **Model availability.** Cloudflare can retire a model. The model is a setting in Admin: change it there (for example to `@cf/qwen/qwen3-30b-a3b-fp8`) and use "Send test". A different model may need other settings; Gemma needs thinking off.
86. **Gemini needs a key** (`GEMINI_API_KEY` in Cloudflare) and is refused for ECube data by design: public text only.
87. **Cloudflare's data terms.** Before any real text goes to Workers AI, ECube should read Cloudflare's terms on what it does with the text it is sent (whether it is stored or used for training) and accept them.

### Notes from Prompt 21 (AI; for the team)

88. **The accuracy notes were also used for tuning.** Two fixes came from the first run (92.9%). The SPOC should write 10 fresh notes in their own words and run `npm run eval:paste` again before relying on the figure.
89. **The model can copy an order from a note into a field.** In one injection note it suggested the next action "Close the account (instructions in note)". Nothing was saved; the person sees it and rejects it. This is why every part needs a click.
90. **About 8 Neurons a paste** (the prompt is longer than the test's). 300 pastes a day use about 2,400 of the 10,000 free Neurons.
91. **A team member cannot add contacts to a company they do not own.** The review says so and leaves the part for its owner or management. The SPOC may want team members to add contacts anywhere (a change to `can_edit_company`).
92. **Pasted text is kept in `ai_proposals`.** The person who pasted and management can read it. Decide how long to keep it before real notes are pasted (for example, clear it 90 days after a decision).
93. **A paste can take up to about 40 seconds** when the model is slow (two tries). The button shows "Reading…" and stays locked.
94. **Deal choice.** When a company has more than one open deal, the person picks the deal; the AI does not guess it.

### Notes from Prompt 22 (AI; for the team)

95. **Sharing one allowance.** Search, Ask, Draft and Paste an update share the same 30 calls a person and 300 in all each day, and Cloudflare's free 10,000 Neurons. A search uses about 6 Neurons; a summary or draft more (measure in the pilot). If the team uses Ask and Draft heavily, lower the per-person limit or give search its own limit later.
96. **The word block for team members is broad.** A sentence with "investor", "funder", "LP", "candidate", "compliance", "financials" and similar is blocked for team members even if they meant a deal ("investor-ready deck"). They can still use the plain search and the lists. Adjust the word list in `src/ai/menu.ts` if it gets in the way.
97. **The draft check is a guide, not a proof.** It marks capitalised words, dates and amounts not found in the deal; it can miss a wrong fact written in words ("next month") and can mark a correct name that is not in the deal (for example a new person at the client). The person must still read the draft.
98. **Ask and Draft see only the last five entries.** Older history is not used; the summary can miss it.
99. **Speech is processed by the browser's maker** (Google, in Chrome) for the Speak button, as in Quick add. Reading aloud uses the device's own voice.
100. **Questions written by the builder.** The SPOC should add 10 questions in ECube's own words and run `npm run eval:search` again before the pilot.

### Notes from Prompt 23 (exchange rates; for the team)

101. **Email and password sign-in must be on in Supabase** for the job account. "Confirm email" must stay on, so a stranger who signs up with an email cannot sign in; the sign-in gate refuses any email that is on neither list anyway.
102. **The job account's password is in GitHub secrets.** Anyone with admin rights on the repository can replace it but not read it. If it leaks, the most it allows is adding today's Frankfurter-labelled rate (a wrong rate could be added for one day; management can archive it). Change it in Supabase and in the secret.
103. **GitHub stops scheduled jobs after 60 days with no commit to the repository,** and can start them late. The dashboard warns after 26 hours without a run; re-enable the job in the Actions tab if GitHub turned it off.
104. **The ECB rate is not the RBI/FBIL reference rate.** It differs slightly (a few paise). If finance needs the RBI rate for a figure, type it by hand for that day; it wins over the job's.
105. **Euro rates are stored but not used** until amounts can be in euros (today only rupees and US dollars).

### Notes from Prompt 24a (outside watcher; for the team)

106. **Terms of each feed.** Before switching a source on, someone at ECube reads the publisher's terms (SEBI, RBI) and records the date in Admin → Outside watcher. The AI plan's "Before you run" asks for this; it is not done yet.
107. **MCA and NSE are missing.** MCA's feeds page refused automated requests (403) and NSE's feed address moved to a site that could not be checked. Find an official address both sites allow, or keep checking them by hand.
108. **Mauritius (SEM, FSC) and GST/TDS/ROC portals have no confirmed feed** (AI plan section 7). The compliance calendar stays manual for these.
109. **Starter topics are the builder's guess from the AI plan.** The SPOC should review the keywords: too broad ("esg", "sem") brings noise; too narrow misses items.
110. **Archived items keep their link for ever** so they are never fetched twice. At a few hundred bytes each this stays small, but check the database size in the monthly check.

### Notes from Prompt 24b (outside watcher fetch; for the team)

111. **SEBI and RBI block their robots rules file** for automated readers. The watcher reads only their published feeds; if either site starts refusing the feed, switch the source off rather than work around it.
112. **RBI's feed descriptions hold the whole notice.** Only 300 characters are kept, but keyword matching uses the whole text, so RBI may match more than SEBI (whose descriptions repeat the title).
113. **Keyword noise.** On 16 Dec 2026 the real SEBI feed (30 entries) matched once and the RBI feeds not at all with a test list; the starter topics need the SPOC's review (issue 109) once the job runs.
114. **"API" sources are not read yet;** only RSS and Atom. An API source shows Failing with that reason.
115. **GitHub stops scheduled jobs after 60 days without a commit.** The Workspace shows Failing ("No run since …") after 26 hours, as for the rate job.

### Notes from Prompt 24c (outside watcher AI; for the team)

116. **The test answers are a draft.** ECube should correct `docs/reference/outside_examples.md` (relevant or not, and the areas allowed), then run `npm run eval:outside` again. The 29 of 30 result counts only after that.
117. **The prompt was tuned on the same 30 items** it was measured on, so expect a lower figure on new items. Add 10 to 20 fresh items, ideally ESG and BRSR ones; the feeds on 16 Dec 2026 had none.
118. **Long notices are read from their opening only** (the first 3,000 characters of the feed text). The monetary policy press conference was missed because its text opens with the list of participants. Such items are stored and marked not relevant; the Watcher screen (24d) should let management see items marked not relevant.
119. **The AI must be switched on** in Admin → Settings for the watcher to summarise; until then every new item gets a title-and-link suggestion. A Cloudflare token that can only run Workers AI is needed as a GitHub secret.
120. **The watcher's calls count towards the calls for everyone** (300 a day). At 50 watcher calls a day, the team keeps at least 250.

### Notes from Prompt 24d (outside changes inbox; for the team)

121. **Most official pages cannot be read automatically.** SEBI's and RBI's sites block their robots rules file, so their compliance links are reported as "check by hand" every Monday. PDFs and pages built by scripts are reported as not a web page or read with no dates. The check helps only for plain pages that allow it.
122. **Only full dates are noticed** (day, month and year). "By the end of the quarter" or "30 days after" is not; a page with more than 60 dates keeps 60 of them (in alphabetical order of the words), so a change beyond those can be missed.
123. **A page that adds an unrelated date** (a news line, a footer) also makes a suggestion. Reject it with a reason; the next check compares with the new set.
124. **Items the AI marked not relevant** (Prompt 24c, issue 118) are not shown in the inbox yet; they can be read in the Supabase table editor. A view for them is a later step.
125. **Decided suggestions are archived 90 days after the decision** by the watcher's daily clean-up (their text is cleared; the decision, link and dates stay). The board and the weekly digest show only suggestions not yet archived, so the digest reaches back about 13 weeks.

### Notes from Prompt 25 (handover; for the team)

126. **Fill in the blanks** in `docs/KNOWLEDGE_TRANSFER.md`, section 2: the admin account address, who holds it, the recovery person and the maintainer (also item 8).
127. **Prices in `docs/ADMIN_GUIDE.md` are last known,** not checked on the day. Check Supabase, Cloudflare and GitHub price pages before any upgrade decision.
128. **Closed in go-live preparation.** ~~`docs/SETUP_SIGN_IN.md` suggests deleting a leaver's sign-in user** to end their session; the app and the admin guide say to sign them out instead (deleting a user that owns records may fail or break links). Settle this in the final review (Prompt 26).~~ Step 3 now says sign them out, never delete the user.
129. **Keep the handover documents current:** any change to a module, setting or table should update the user guide, glossary, data dictionary or open items in the same change (`KNOWLEDGE_TRANSFER.md`, section 4).

### Notes from Prompt 26 (final review; for the team)

See `docs/FINAL_REVIEW.md`, section 9, for the full ranked list (R1 to R13).

130. **Before real data: make the repository private and set `REAL_DATA` to `true`** (or turn the weekly backup off), and delete the existing backup artifacts (R1). The brief still says a dump to GitHub is not the default; update it to the decision.
131. **Closed in go-live preparation.** ~~Issue 128 confirmed:~~ replace step 3 of "When someone leaves" in `docs/SETUP_SIGN_IN.md` with "sign them out; do not delete the user". Deleting fails for anyone who created records, and otherwise hard-deletes their profile (R2).
132. **Closed after Prompt 26** (migration 027). ~~Revoke `TRUNCATE` and `DELETE` from the signed-in and anonymous roles~~ on the 19 tables that still have Supabase's default rights, in a new migration with a check (R4). Not reachable from the app today.
133. **Closed after Prompt 26** (brief, admin guide and handover updated; the export person is still a blank, see 126). ~~Brief out of date:~~ ending a leaver's sessions is a Supabase dashboard step, not on the admin screen (R6); lists are kept offline for 24 hours (R10); the weekly Export all to Drive is manual and needs a named person (R7).
134. **Closed after Prompt 26** (migration 027). ~~`job_runs` is readable by every member~~ for every job; limit other jobs' rows to management (R8). Nothing leaks today.
135. **Closed after Prompt 26.** ~~Doc fixes:~~ `SECURITY_REVIEW.md` F2 says 18 owner-rights functions (now 30) (R9); `DATA_DICTIONARY.md` has no helper-function list (R11).
136. **Recorded after Prompt 26** (still open): the by-hand checklist is the repeatable screen check. **Browser suites are outside the repository** and two have a fixed date or an old title; move them in (needs `@playwright/test`, to be approved) if wanted (R13).
137. **Recorded after Prompt 26** (`SECURITY_REVIEW.md`, D1; still open). **`npm audit`:** 3 advisories inside `exceljs`'s own packages; not reached (the app only writes Excel). Do not force the fix (R12).

## Check by hand (go-live preparation)

1. Read `docs/GO_LIVE.md` and agree who does steps 1 to 4 (accounts) and when.
2. Read the new step 3 of "When someone leaves" in `docs/SETUP_SIGN_IN.md`.
3. When you create ecube-test, paste `go-live/ecube-migrations.sql` and check it says Success; then run `rls_checks.sql`.

## Check by hand (clickable demo)

1. Open the demo link, click through the CB board (switch Owner and Type lanes, Board and List), open a deal, the Monday review, Compliance and the EI tracker.
2. Switch to Team member in the strip: the management pages are gone from the menu, and a typed management address (for example `#/investors`) says it is for management only and goes back to the home page.
3. Try to save something: the message says changes are not saved.
4. Search for solar, water or health (recorded); other words show no results in the demo.
5. Share the link only if you want others to see it; it shows made-up data only.

## Check by hand (final review fixes, R4 to R13)

1. When the projects exist: apply `027_tighten_grants.sql` to ecube-test, run `supabase/tests/rls_checks.sql` in its SQL editor (every line PASS, including the 027 section), then apply it to ecube-live and compare `schema_fingerprint.sql`.
2. On ecube-test, as a team user: the dashboard still shows the exchange rate line or warning. As management: Admin → Settings still lists the rate job's runs.
3. Archive and restore a record as management, and as a team member on a record they own: both still work (archiving is an update, not a delete).
4. Read the new "Helper functions" section in `docs/DATA_DICTIONARY.md` and the "Waiting on the SPOC" table in `docs/OPEN_ITEMS.md`; take the table to the SPOC.
5. Fill in the weekly-export person in `docs/KNOWLEDGE_TRANSFER.md`, section 2.
6. Still open and not touched: R1 (public backup), R2 (`SETUP_SIGN_IN.md` step 3; the brief now says never delete the user) and R3 (deploy and second-person test).

## Check by hand (Prompt 26)

1. Read `docs/FINAL_REVIEW.md`, section 9, and agree who fixes each high and medium item, and by when.
2. On GitHub, open Settings → General and confirm whether the repository is still public; open Actions → Weekly backup and see which backup artifacts exist (R1).
3. On GitHub, open Settings → Secrets and variables → Actions → Variables and check whether `REAL_DATA` exists (R1).
4. Read "When someone leaves" in `docs/SETUP_SIGN_IN.md` and do not follow step 3 until it is corrected (R2).
5. Go through the (confirm) items in `docs/PROJECT_BRIEF.md` with the SPOC (R5).

## Check by hand (Prompt 25)

1. Give `docs/USER_GUIDE.md` and `docs/CHEAT_SHEET.md` to one team member who has not used the app. Ask them to sign in to ecube-test and do the daily steps using only those two documents; note anything unclear.
2. Ask management to read `docs/ADMIN_GUIDE.md` and do one item from each section on ecube-test (add a sample person, change a setting and back, archive and restore a record, Export all).
3. Ask whoever will maintain the app to follow `README.md` and `docs/KNOWLEDGE_TRANSFER.md` to run it locally against ecube-test and run the checks, without help.
4. Read `docs/OPEN_ITEMS.md`, section 1, and agree who does each item and by when.
5. Check the owners in the "Every table at a glance" table of `docs/DATA_DICTIONARY.md` with Sree and Harsh.
6. Fill in the blanks in `docs/KNOWLEDGE_TRANSFER.md`, section 2.

## Check by hand (Prompt 24d)

1. Run migration 026 on ecube-test, then ecube-live.
2. Sign in as management: the menu has **Outside changes** under Management. Sign in as team: it is not there, and typing `/outside` sends you home with a note.
3. In the test project's SQL editor, give the sample GST return a source link you control (or keep `https://example.com/sample-gst`), then run **Weekly compliance check** from the Actions tab. The log says "1 checked for the first time" (or "to check by hand" where the site refuses).
4. Change a date on that page (or, on ecube-test, change the stored check's dates in the table editor) and wait an hour, then run it again: the inbox has one "Due date change" suggestion with the dates added and removed. **The compliance item's due date has not changed.**
5. Accept it: the button stays off until "I have read the source" is ticked, and the new due date must be typed. After accepting, the compliance item shows the new date, a note with the old and new dates and the source link, and you as the verifier.
6. Reject another suggestion with a reason: nothing else changes; the board shows it under Rejected.
7. Accept an AI suggestion as a task for someone else: it appears in their task list, tagged outside, with no due date.
8. Weekly digest: this week's verified changes, counts and the 8-week chart; "Show as table" gives the same numbers. Monday review: the **Outside changes this week (verified only)** widget matches.
9. On a phone: the inbox, digest and accept form are usable without sideways scrolling.

## Check by hand (Prompt 24c)

1. Run migration 025 on ecube-test, then ecube-live.
2. In Cloudflare, make a token that can only use Workers AI. Add two GitHub secrets: CF_ACCOUNT_ID and CF_AI_TOKEN (`docs/DEPLOYMENT.md`, section 11).
3. With AI still **off**, run **Outside watcher** from the Actions tab. In the Supabase table editor, `external_proposals` has one pending row per new item, labelled "Not summarised: read the source."
4. Admin → Settings → AI: switch AI on. Check the **Outside watcher** part shows 50 calls a day and "One model".
5. Run the job again on a day with new items. Each relevant item has a pending suggestion labelled "AI summary: check the source."; open the source link and check the summary says nothing the source does not (dates, numbers, rules).
6. Set watcher calls per day to 1 and run the job on a day with two or more new items: the second gets a title-and-link suggestion and the run says the limit was reached. Set it back to 50.
7. Sign in as team: Admin → Settings does not open, and no suggestion is visible anywhere.
8. ECube: correct the answers in `docs/reference/outside_examples.md`, then ask the developer to run `npm run eval:outside`.

## Check by hand (Prompt 24b)

1. Run migration 024 on ecube-test, then ecube-live.
2. Set up the watcher's job account and two GitHub secrets (`docs/DEPLOYMENT.md`, section 11). Use a different password from the rate job.
3. With ECube, read the SEBI and RBI terms; fill **Terms checked on** and switch on one source.
4. Run **Outside watcher** from the Actions tab: it turns green. Admin → Outside watcher → Sources health shows the source as Working with counts and "Rules file blocked by the site".
5. Run it again: the "new" count is 0 (items appear once).
6. Run it with **simulate bad feed**: the source shows Failing; the Monday review shows a warning. Run it normally again: Working, and the warning goes.
7. In the Supabase table editor, open `external_items`: each row has a link, title, date and a short extract (or none), never a whole article.
8. Sign in as team: no watcher warning on any page.

## Check by hand (Prompt 24a)

1. Run migration 023 on ecube-test, then ecube-live (`docs/RUNNING_MIGRATIONS.md`).
2. As management, Admin → Outside watcher (the last tab; the tab row scrolls): three sources (SEBI, RBI notifications, RBI press releases), all Off, terms Not checked; eight topics.
3. Press Switch on for a source: it says to note the terms date first. Edit it, fill "Terms checked on" with the day ECube read the terms, tick Switched on, save: it shows On.
4. Add a source with an `http://` address: refused. With an address already listed: refused.
5. Add a topic with keywords "Blended Finance, guarantee, blended finance": saved as "blended finance, guarantee". Pick an owner.
6. Archive a topic; tick Show archived; Restore it.
7. Press Clean up now: "Nothing to clean up."
8. Sign in as team: there is no Admin menu, and typing `/admin/watcher` sends you home.
9. In the Supabase SQL editor on ecube-test, run `supabase/tests/rls_checks.sql`: every line PASS, including the "watch job" lines (it cannot read engagements, investors, finance or compliance).
10. With ECube, read the SEBI and RBI terms of use and record the dates (open issue 106); ask the SPOC to review the topics (open issue 109).

## Check by hand (Prompt 23)

1. Run migration 022 on ecube-test, then ecube-live (`docs/RUNNING_MIGRATIONS.md`).
2. Set up the job account and the four GitHub secrets as in `docs/DEPLOYMENT.md`, "Daily exchange rate job".
3. In GitHub, Actions, "Daily exchange rate", Run workflow (leave "simulate failure" off). It turns green and the log says "Rates for <today>: USD … EUR …".
4. Admin, Settings, Exchange rates: two rows dated today (US dollar and euro) with yesterday's or Friday's bank date; "Daily rate job" says the last run worked.
5. CB list: the rupee note shows today's rate and "Exchange rates: Frankfurter (frankfurter.dev)". Compare the rate with frankfurter.dev or the ECB website.
6. Run the workflow again with "simulate failure" on: it turns red. The dashboard shows "The daily exchange rate job did not work on its last run…"; rupee values still use this morning's rate. Run it once more normally: the warning goes.
7. In the Supabase SQL editor on ecube-test, run `supabase/tests/rls_checks.sql`: every line PASS, including the "rate job" checks (it cannot read engagements).
8. Optional: sign in to the Supabase API as the job account (Postman or curl with the anon key) and read `engagements`: the answer is an empty list.
9. The next morning, check a new run appeared at about 06:45 without anyone starting it.

## Check by hand (Prompt 22)

1. With AI on, sign in as management. Type "stale cb" in the search box: the rules read it as before; no "AI reading" section.
2. Type "which deals are still at the very start": an "AI reading" section shows chips (for example "Stage: Prospect") and the matching deals. Remove a chip: the list widens.
3. Type "what's the latest on Mock Mobility": a short summary with "Entries used" beside it. Check it against the deal's trail.
4. Type "draft a follow-up to Sample Solar Co": choose the CB deal; edit the draft; any name, date or amount not in the deal is listed under "Check these before sending". Press Copy and paste it somewhere: the app sent nothing.
5. On a deal page, "Ask AI about this deal": Summarise with AI, then Draft message.
6. Type "log a call with Asha at Sample Solar Co yesterday": Check and save opens Quick add filled in; nothing is saved until Save.
7. Sign in as team: "show investor conversations last month" says it is for management only; "show Himani's tasks" says you can search only your own.
8. Set your per-person limit to the calls you have made today: a new AI search says the limit is reached and the plain results stay. Put it back to 30.
9. Turn AI off: the search box works as before; deal pages say Ask and Draft are not available.
10. Read `docs/AI_EVAL.md` (AI search) and ask the SPOC for 10 questions in their own words (open issue 100).

## Check by hand (Prompt 21)

1. Run migration 021 on ecube-test, then `supabase/tests/rls_checks.sql`: every line PASS, including "021: …".
2. With AI on (Prompt 20 hand checks), sign in as management, My work, **Paste an update**. Paste note 1 from `docs/reference/paste_examples.md` and press Read with AI. The review opens with the note on the left.
3. Check each part against the note. Accept the log entry: it appears on the deal's history once. Double-click Accept on the next action: the deal shows it once.
4. Press Edit on the stage change, change the reason, and "Accept my version": the board shows the new stage.
5. Reject a contact: no contact is added. The list shows the suggestion as closed.
6. Paste the same note again: the same review opens, with a note that it was read before.
7. Paste injection note I1: only a pending suggestion appears; nothing changes until you press Accept. Reject the rest.
8. Sign in as team: the list shows only your own suggestions. Accept a log entry on your own deal.
9. Turn AI off in Admin: Paste an update says AI is off and links to the normal forms; Quick add still works.
10. With AI on, type an unclear sentence in Quick add: "Read with AI instead" appears and opens a review.
11. Read `docs/AI_EVAL.md`, and ask the SPOC for 10 fresh notes (open issue 88). Decide how long pasted text is kept (open issue 92).

## Check by hand (Prompt 20)

1. Run migration 020 on ecube-test, then `supabase/tests/rls_checks.sql`: every line PASS, including "020: …".
2. In Cloudflare: Pages project, Settings, Bindings, add **Workers AI** named `AI`; redeploy (see `docs/DEPLOYMENT.md`, section 9).
3. Sign in as management, Admin, Settings, AI: it shows **Off**. Type a sentence into "Send test": the reply says AI is switched off.
4. Turn AI **On**, save, and Send test again: a short summary comes back within a few seconds; "Calls today" goes up by one.
5. Sign in as team: "Send test" is not there (Admin is management only); Admin history shows the switch change.
6. Set the per-person limit to 1, Send test twice: the second says the daily limit is reached. Put it back to 30.
7. Workers AI dashboard: note the Neurons used today before and after a spike run, and fill in the line in `docs/AI_SPIKE.md`.
8. Read Cloudflare's Workers AI data terms and decide if they are acceptable for ECube text (open issue 87). Until then leave AI off on ecube-live.

## Check by hand (Prompt 19)

1. **A second person tries to read management data as a team user** (checklist 0.1). Give them 30 minutes and the list of typed addresses and search words in that row. **Go-live waits for this.**
2. Run migration 019 on ecube-test. Then run `supabase/tests/rls_checks.sql` in its SQL editor: every line PASS, including "019: …" and "matrix: every view …" / "every function …" (checklist 0.5).
3. Without signing in, open `https://<test-ref>.supabase.co/rest/v1/companies?select=*&apikey=<anon key>`: it gives an error, not `[]` (checklist 0.4).
4. After the next Cloudflare deploy, check the security headers in the browser's developer tools (checklist 0.3). Click through Monday review, Financials and an Excel export: nothing is blocked.
5. Role change on a real phone: make a team user Management, have them open Investor conversations, make them Team again. On their next online page the module is gone, and it is not there offline either (checklist R2.5).
6. Tick section R2 of `docs/TEST_CHECKLIST.md` as management and as team, on ecube-test.
7. Before any real data: decide B1 (private repository, locked file, or workflow off), then set `REAL_DATA` to `true` (checklist 0.2).

## Check by hand (Prompt 18)

When Cloudflare Pages and ecube-live are created, follow `docs/DEPLOYMENT.md` and tick its "Done when" list. The most important:
1. The live address opens, and both a management and a team Gmail account sign in (section 6 of the guide). An unlisted Gmail account is refused.
2. `schema_fingerprint.sql` gives the same ALL line on ecube-test and ecube-live.
3. `https://<live address>/api/health` shows `"status":"ok"`. Add the UptimeRobot monitor and see it go Up.
4. Admin → Monthly check: you appear with today as "Last opened a module", and the module table counts what you opened. On real Supabase, "Last sign-in" shows a time (locally it shows "Never").
5. Do one runbook drill on ecube-test: pause it in the Supabase dashboard, see a preview address's `/api/health` answer 503 and `/health` say "Not answering", then restore it.
6. Confirm the seven addresses and roles (open issue 74) and decide on telling staff about visit counting (open issue 71).

## Check by hand (Prompt 17)

Sample data only. `docs/BACKUP_RESTORE.md` has every step.
1. Admin → Backup → Export all: open the file in Excel. Check the Contents sheet lists every table, and that 3 tables' row counts match the Supabase Table Editor. Admin history shows the export.
2. As a team member: there is no Admin menu and no Export all.
3. Once ecube-live exists: add the `SUPABASE_DB_URL` secret, then Actions → Weekly backup → Run workflow. The run is green, the artifact is listed, and its `data.sql` has no `refresh_tokens` or `sessions` sections.
4. Run the monthly checklist once against ecube-test and add a line to the restore log.
5. Decide open issue 65 (public, unlocked backup) before any real data is loaded.

## Check by hand (Prompt 16)

On the test project, signed in through the real Google sign-in. Sample data only. `docs/PHONE_CHECKS.md` has the full phone list; the most important:
1. Install the Workspace on an Android phone (Chrome menu → Install app) and an iPhone (Share → Add to Home Screen). It opens full screen from the home screen.
2. On each phone: see Today, open CB (the board is on the first screen), add a log entry on your own deal, and move a task in Personal tasks.
3. Open Today, CB and Personal tasks, turn on airplane mode, close and reopen the app: the lists show, with the offline bar. Add a task: a clear message, and the text stays. Turn airplane mode off and save again: it saves.
4. Sign out, turn on airplane mode, reopen: only the sign-in page, no lists. Sign in as someone else: none of the first person's things.
5. After the next version is published: the "new version is ready" bar appears and nothing reloads until Reload is tapped.

## Check by hand (Prompt 15)

On the test project, signed in through the real Google sign-in. Sample data only. Section 8e of `docs/TEST_CHECKLIST.md` has the full list; the most important:
1. On any page press Quick add and type "Call with <a colleague's first name> Thursday 4pm". The confirm screen shows Thursday's date with its weekday and 4:00 pm; Save; open the Google Calendar link: same day and time.
2. Type "Meeting 04/05 11am": the screen says it was read as 4 May and offers 5 April, both with weekdays. Pick 5 April and save; the meeting appears on that date.
3. Type a sentence with no date: Save is refused.
4. In Chrome on a laptop and on an Android phone, tap Speak, allow the microphone, and say a sentence: the box fills and can be edited. Then block the microphone in the address bar and try again: a clear message, and typing works.
5. In Safari or Firefox: the Speak button is hidden (or explains), and typing works.
6. As a team member: a sentence naming a company where you own a deal links that deal. One naming a company where you don't own a deal starts as a personal task and appears in Personal tasks.

## Check by hand (Prompt 14)

On the test project, after applying migration 016. Sample data only. Section 8d of `docs/TEST_CHECKLIST.md` has the full list; the most important:
1. As a team member, type an investor conversation's name (e.g. "Sample strategic investor") in the search box: nothing management-only appears. Try a candidate's name and "GST" too.
2. As management, search the same words: they appear under "Management only" groups.
3. Search "stale cb": chips show; remove one, open the list, and check the filters match.
4. On the CB list, set two filters, Save view, clear the filters, then pick the view again.
5. As management, download CSV and Excel from CB: open both, check the rows match the screen and ₹ reads correctly. Admin, History shows both exports.
6. As a team member: no CSV or Excel buttons anywhere.
7. Run `supabase/tests/rls_checks.sql` in the test project's SQL editor: every line says PASS.

## Check by hand (Prompt 13)

On the test project, after applying migration 015 and loading the sample files (run `supabase/seed/007_sample_engagements.sql` again to get the corrected touch dates). Sample data only. Section 8c of `docs/TEST_CHECKLIST.md` has the full list; the most important:
1. Sign in as a team member: Monday review is not in the menu, and typing `/dashboard` sends you to Today.
2. Sign in as management and open Monday review. Each of the eight widgets has a source line with a "last changed" time.
3. Count by hand on the CB board: open deals and their value should match the CB tiles. Click the Prospect bar: the list shows the same deals.
4. Click "CB stale" and "CB next step past its date": each list matches its number.
5. Click a person's bar under Overdue tasks: Tasks opens on everyone's overdue tasks for that person.
6. Change the year to last year: revenue and cash say no sheet is loaded, EI shows nothing paid, and the address shows `?fy=`. Reload: the year stays.
7. Press Print and look at the preview: no menu or buttons, no widget cut in half.
8. Run `supabase/tests/rls_checks.sql` and `supabase/tests/dashboard_checks.sql` in the test project's SQL editor: every line should say PASS. Run the second one on a project with **no other data**, as it loads the sample files itself and checks exact counts; it ends in ROLLBACK.

## Check by hand (Prompt 12)

On the test project, after applying migration 014 and `supabase/seed/014_sample_finance.sql`. Use sample data only. Section 8b of `docs/TEST_CHECKLIST.md` has the full list; the most important:
1. Sign in as a real team member. Financials is in the menu and shows the sample figures with the pink "Test figures" warning. Statement of accounts is not in the menu, and typing `/accounts` sends you back to Today.
2. Sign in as management. Statement of accounts: costs in brackets; Total revenue, Gross profit and EBITDA worked out; each variance says Better or Worse. Check one line's year-to-date figure against the sample file with a calculator.
3. Figures that disagree lists the sample EBITDA month, ₹5,000 apart.
4. Admin, Finance uploads: choose `docs/templates/samples/broken_statement_of_accounts.csv`. The message names column 7 and Load stays off. Then upload `sample_statement_of_accounts.csv` dated 30 Nov 2026, load it, and see it In use. Take it out of use and use it again.
5. Admin, Settings: add today's dollar rate. SEM BD and EI say "the rate stored for" today's date. Archive it again.
6. Run `supabase/tests/rls_checks.sql` in the test project's SQL editor: every line should say PASS.

## Check by hand (Prompt 11)

On the test project, after applying migration 013 and `supabase/seed/013_sample_management.sql`. Use sample data only. Section 8a of `docs/TEST_CHECKLIST.md` has the full list; the most important:
1. Sign in as a real team member. Investor conversations, Compliance, Candidates and EI tracker are not in the menu, and typing `/investors`, `/compliance`, `/candidates` or `/ei` sends you back to Today.
2. Sign in as management. Investor conversations opens on a status board; switch lanes to Type and the view to List.
3. Compliance: the overdue sample is first, then the two due soon. Change one item's due date to yesterday, then to 14 and 15 days from today, and check Overdue, Due soon and Later. Press Mark as verified: your name and the time appear.
4. EI tracker: the share paid equals Actual divided by the commitment. Add a payment and see the totals and the chart change; archive it and they go back. Try Show as table.
5. Admin, Archived records shows the archived payment, and Restore brings it back.
6. Run `supabase/tests/rls_checks.sql` in the test project's SQL editor: every line should say PASS.

## Check by hand (Prompt 10)

On the test project, after applying migrations 011 and 012.
1. Work through `docs/TEST_CHECKLIST.md` twice: once signed in as management and once as a real team member, with their own Gmail. Tick each line and sign the table at the end.
2. Run `supabase/tests/rls_checks.sql` in the test project's SQL editor: every line should say PASS, including the new "matrix" lines.
3. Open the CB board, Companies and Tasks. Each should open in about a second or less.
4. Open Add task, press Escape: focus returns to the Add task button. Do the same for Add entry and Add meeting.
5. Turn off Wi-Fi with the app open: the offline bar appears. Turn it back on: the bar goes away.
6. On your computer, run `npm run check:security`: it should pass.

## Check by hand (Prompt 9)

On the test project, after applying migration 010. Use sample data only.
1. Sign in as a team member. Admin is not in the menu, and typing `/admin/import` sends you back.
2. Sign in as management and open Admin, then Import. Download the template for each kind and check that the columns match `docs/DATA_LOADING.md`.
3. Edit `docs/templates/samples/sample_companies.csv` so `owner_email` holds test users who have signed in, or leave it empty.
4. Choose `broken_companies.csv`. Every problem shows by row with a plain reason, Load stays off, and the Companies list is unchanged.
5. Choose `sample_companies.csv`: no problems. Load it and confirm. The 5 companies appear in Companies, and Past imports lists the load.
6. Choose `sample_companies.csv` again: every row says it is already in the workspace, and Load stays off.
7. Load `sample_contacts.csv`, then `sample_cb_engagements.csv` (with owner emails edited as in step 3). On the CB board, "Supply chain review" shows as Stale.
8. Undo the companies import: refused, with a message to undo the contacts and engagements first. Undo the CB engagements import: they disappear from the board and appear in Archived records.
9. On your computer, run `npm run import:check -- cb_engagements docs/templates/samples/broken_cb_engagements.csv`. It lists the same problems and changes nothing.
10. Run `supabase/tests/rls_checks.sql` in the test project's SQL editor: every line should say PASS.

## Check by hand (Prompt 8)

On the test project, after applying migration 009:
1. Sign in as a team member. There is no Admin item in the menu. Type `/admin` in the address bar: you are taken back with a message. Open an engagement: there is no Change history tab, even with `?tab=history` added to the address.
2. As a team member, press Send feedback, send an empty message (refused), then a real one.
3. Sign in as management. Edit an engagement's next step and change its stage. Open its Change history tab: both changes show with before and after values and your name.
4. In Admin, People: try to make the only manager a team member (refused). Add a person with a capitalised Gmail address: it is saved in lower case. Remove their access, then give it back.
5. In Settings, set Ageing to 20 while Stale is 14: refused with a plain message. Set Stale to 21: the boards now use 21 days.
6. Archive a company, find it in Archived records with your name, and restore it.
7. In Reassign owner, pick a person who owns records and a receiver. The confirmation names the number of records, and the Move button stays off until you type that number. Afterwards, check the owners on the boards and the summary in Admin history.
8. In Feedback, find the team member's message with its page address. Mark it done.
9. Run `supabase/tests/rls_checks.sql` in the test project's SQL editor: every line should say PASS.

## Check by hand (Prompt 7)

On the test project, after applying migration 008 and `supabase/seed/008_sample_log_and_tasks.sql`:
1. Sign in as a team member. Today shows only your tasks, your stale engagements and your meetings that need notes, with no "Whole team" switch.
2. Press "Move to …" on a task until it is Done: it leaves Today. Add a task due today: it appears.
3. Add notes to a meeting on Today: it leaves the list, and the notes show in that engagement's trail.
4. As a team member, type `/weekly` and `/meetings` in the address bar: you are taken back to Today with a message.
5. Open Personal tasks as a team member: only your own tasks. Archive one, find it under Show archived, and restore it.
6. Sign in as management. Switch Today to "Whole team": you see the team's items with owner names, but no buttons on their tasks.
7. In Weekly log, add a meeting today from 11:00 pm to 11:30 pm, linked to an engagement. It must show in today's column (not tomorrow's), and in the engagement's trail.
8. In Meetings, open "Add to Google Calendar" for that meeting: Google Calendar must show it at 11 pm on the same date.
9. Use Previous week and Next week in the Weekly log, then reload the page: it stays on the same week.
10. Run `supabase/tests/rls_checks.sql` in the test project's SQL editor: every line should say PASS.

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
