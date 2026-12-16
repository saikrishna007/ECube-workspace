# ECube Workspace: project brief

Source of truth for scope. If the SPOC changes a rule, change it here, not in individual prompts.
Items marked **(confirm)** are open decisions tracked in `docs/PROGRESS.md`.

## Purpose

One internal web app for ECube Investment Advisors (Mumbai) that replaces separate Excel and Google Sheet trackers.
Seven users. Works on a laptop and as an installable phone app (PWA). Zero cost to build and run.

## Users and roles

Two roles. **management:** Sree, Harsh. **team:** Himani, Shikha, Shankar, Devangana, Lakshmi. (confirm)

- ECube has no Google Workspace. Users sign in with Google using **personal Gmail accounts**.
- Only emails in the `allowed_users` table may sign in. Emails are matched case-insensitively. Collect each person's exact Gmail address.
- The Google OAuth consent screen is **External**, requesting only `openid`, `email`, `profile`. No other Google scopes in version 1.
- management reads and edits everything, archives, restores, exports, and manages users and settings.
- team reads CB and advisory BD, SEM BD and Companies (and Financials, if confirmed). Team members edit records they own and their own tasks.
- **Leavers:** ECube cannot disable a personal Gmail account. Off-boarding is: remove from `allowed_users`, revoke the user's sessions, reassign their records. Removing and reassigning are on the admin screen; removing stops all data access at once. Ending open sessions is done in the Supabase dashboard (Authentication → Users, sign the user out; never delete the user), because only the service role key could do it from the app, and the app never holds that key (decided in the final review, Prompt 26).

## Accounts and ownership

All service accounts (GitHub, Supabase, Cloudflare, Google Cloud) are owned by **one dedicated admin Gmail account** created for this app, with two-step verification on. A second ECube person gets co-owner or recovery access on each service. No service belongs to an individual's personal account.
Shared Google Drive folders for finance sheets and backups are owned by the admin account.

## Modules (12)

1. **CB and advisory BD:** pipeline board. Types: Bespoke, E-learning, Training, Partnership. Stages: Prospect, Discussion, Proposal, Active, Completed. Fields: company, type, summary, owner, amount, currency, delivery date, payment status (Pending, Part paid, Paid), next action, next action date, links.
2. **SEM BD:** mandates on the Stock Exchange of Mauritius route. Fields: company, country, instrument (Debt, Equity, Debt + equity), size, currency, exchange, stage (Prospect, Discussion, Active; confirm), owner, next action, next action date, links.
   CB and SEM share one `engagements` table with a `track` column, plus a `stages` table.
3. **Companies:** one record per organisation. Shows all its engagements. Contacts belong to companies.
4. **Financials:** revenue, EBITDA, cash and pipeline summary, read from saved Google Sheet snapshots. Visibility to team: (confirm).
5. **Weekly log:** activities by date, Monday to Friday. Types: Meeting, Call, BD Call, Investor, Review, Planning, Internal. Fields: date, title, note, people (several), module tag, optional engagement.
6. **Meetings:** activities of type Meeting or Call, linked to engagement history, with notes after the meeting.
7. **Statement of accounts:** monthly actuals against budget and bank position, from snapshots.
8. **Investor conversations:** name, type, status (In progress, Onboard, Stalled, Closed), notes, owner.
9. **Compliance:** title, authority, period, due date, status (Pending, In progress, Filed), owner, source link, last verified date. Due soon is calculated (within 14 days; confirm).
10. **Candidates:** name, role, source, stage (Review, Assessment, Interview, Offer, Joined, Rejected), notes.
11. **EI tracker:** Earth Inherited annual commitment (a setting) and a disbursement log (investee, month, amount, Actual or Planned).
12. **Personal tasks:** title, due date, priority (High, Medium, Low), status (To Do, In Progress, Done), tag, owner.

### Access by module

| Module | team | management |
|---|---|---|
| 1 to 3 | read all; edit own | read and edit all |
| 4 Financials | read (confirm) | read; upload snapshots |
| 5 to 11 | no access | read and edit all |
| 12 Personal tasks | own tasks only | own tasks; can read all |

Personal tasks are available to **every** user (the Today panel and the phone "tick a task" action need it). Each user sees only their own tasks. Management can read everyone's.

### Activities: one table, row-level access

`activities` holds both the weekly log and the conversation trail on engagements. Read access is decided **per row**, not per table:

- An activity linked to a CB or SEM engagement, of any type other than Investor, is readable by everyone (it is part of that deal's trail).
- An activity with no engagement, or of type Investor, is **management only**.
- Team users create and edit activities only on engagements they own. Management can create and edit any activity.

The Weekly log and Meetings screens are management only. The team sees activities only through engagement trails and their own Today panel.

## Data rules

- Every table has `id`, `created_at`, `updated_at`, `created_by` and `deleted_at` (archive). No hard deletes.
- Owned records have `owner_id`. Team users edit only their own. Management edits all.
- Amounts are stored as a number plus a currency (INR or USD). A rupee equivalent is shown using the latest `fx_rates` row, or else the `usd_inr` setting, with the rate's date.
- Indian number format (lakh, crore). The financial year runs April to March. Dashboards default to the current year.
- Dates are in Indian time (Asia/Kolkata).
- Stale engagement: no activity in 14 days (setting `stale_days`). Ageing starts at 7 days (setting `ageing_days`). Snoozing needs a reason and an end date.
- Moving a stage backwards needs a one-line reason, saved in the trail.
- Required on engagements: company, owner, stage, next action.
- Company names are unique, ignoring case and spacing.
- `audit_log` records who changed what, when, and the old and new values, for engagements, investor conversations and compliance items.
- Totals are calculated in views and never stored.

## Tables

allowed_users, profiles, settings, stages, companies, contacts, engagements, activities, tasks, investor_conversations, candidates, compliance_items, ei_disbursements, sheet_snapshots, fx_rates, audit_log, feedback.
Later: ai_proposals, ai_usage, external_sources, source_status, watch_topics, external_items, external_proposals.

## Integrations

- Google sign-in through Supabase Auth, using personal Gmail accounts.
- Google Calendar: an Add to Google Calendar link on each meeting, built from the URL template. No API.
- Google Sheets: read-only. Version 1 is a CSV upload by management, saved as a dated snapshot. Automatic reading comes later, using a service account that the sheet is shared with.

## Data import

Data is loaded through a **management-only import screen in the app**, using the signed-in user's session so the database rules apply. It offers a dry run that lists errors and near-duplicate companies and changes nothing. The real run inserts only when the dry run has no blocking errors. There is one CSV template per tracker.

## Voice and scheduling

A typed or spoken sentence (browser speech recognition, English (India)) is read by rules: chrono-node plus name matching. The result is always shown on a confirm screen before saving. Voice works in Chrome; the text box always works.

## Search and export

- One search box across companies, contacts, engagements and notes, run with the user's own session. Filters and sorting on every list.
- Export (CSV and Excel) buttons are shown to management only. This is a convenience, not a security control: a user can always retrieve rows they are allowed to read. Data protection comes from the database rules.

## Phone (PWA)

The app is installable. The service worker caches the **app shell only**, not data. Lists a person has opened are kept on the device for up to 24 hours so they can be read offline (decided in Prompt 16). Saving while offline shows a clear message and keeps the user's text in the form. All caches and kept lists are cleared on sign-out, when the person changes, and when their role changes or they are removed.

## Backup

- **Default:** an Export all button (management) that writes every table to one Excel file, saved weekly to a Drive folder owned by the admin account. This is a manual step by a named person (`KNOWLEDGE_TRANSFER.md`, section 2); nothing does it automatically. A restore test runs monthly into the test project.
- A database dump to GitHub Actions artifacts is **not** the default: it would place investor and finance data on a third-party service.

## Design

Design is built in from the start, not left to a final pass. It is kept in `src/ui/` so it can change without touching module logic.

- **Banned colours:** orange, navy, sage, beige, black. This includes near-equivalents such as amber, tan, cream, olive-grey, midnight blue and pure black text.
- **Minimum font size:** 12px everywhere, including chart labels, tags and table headers.
- **Swim lanes:** pipelines and status modules are boards with stage columns and horizontal lanes. Lanes group by owner or by type (switchable). This applies to CB and advisory BD, SEM BD, investor conversations, candidates and compliance.
- **Charts:** used where they answer a business question (dashboard, financials, statement of accounts, EI tracker, pipeline). Each chart states its source and as-of date. No decorative charts.

## Data sources

The demo's data is dummy. Real data arrives later as clean CSV files or from other sources, and is stored only in the Supabase database behind the access rules. The workspace never hard-codes figures. Every number on screen comes from a table, a view or a dated snapshot, and screens show a clear empty state until data is loaded.

## AI (later, optional)

- Provider, model and on/off are settings. All model calls go through one function in `src/ai/`.
- AI proposes and a person confirms. The model never writes database queries; it chooses from a fixed menu.
- Everything works with AI off.

## Security

- Row level security on every table, always. Management data is protected in the database, not only in the menu.
- No service role key in the app or in the repository. `.env` is never committed.
- No real investor, deal or finance data in development or in prompts.

## Non-goals

Full accounting, automatic compliance filing, app-store apps, WhatsApp alerts, file uploads (links to Drive only), automatic Gmail logging.

## Releases

- **Release 1:** login and roles, Companies, CB and SEM engagements, weekly log, meetings, tasks, Today panel, audit, import.
- **Release 2:** investor conversations, compliance, candidates, EI tracker, financials, statement of accounts, dashboard, search and export, voice and scheduling, PWA, backup, deployment.
- **Roadmap only (final report):** AI features (Prompts 20 to 22) and the outside-information watcher (Prompt 24).
