# Release 1 and 2 test checklist

Run on the **test project** with sample data only, once as a **management** user and once as a **team** user. Use two real Gmail accounts on the allowed list, signed in at the same time in two browsers (or one normal and one private window).

**Run it as an actual team user.** Do not tick the Team column by reasoning from the management run.

Tick each box when the result matches. If something does not match, write the step number, the role and what happened, and send it with **Send feedback** or to the build team.

Before you start:
- [ ] Every migration in `supabase/migrations/` is applied, in number order (see `docs/RUNNING_MIGRATIONS.md`).
- [ ] The sample data files in `supabase/seed/` have been run.
- [ ] Both users have signed in at least once.
- [ ] `supabase/tests/rls_checks.sql`, run in the SQL editor, says PASS on every line. Its last sections check every table for read, add, change and delete, and every view and function, by each role (management, team, left the company, outsider, signed out).

This checklist is the repeatable check of the screens (the browser suites used during the build are not in the repository). After a change to a screen, run at least that module's section, as both roles.

The **Typed address** rows mean: type the address straight into the browser's address bar and press Enter, without using the menu.

## 0. Before go-live: security (Release 2)

These come from `docs/SECURITY_REVIEW.md`. **Go-live waits until 0.1 and 0.2 are signed.**

| # | Check | Who | Done |
|---|---|---|---|
| 0.1 | **A second person**, not the one who built the rules, signs in as a **team** user and tries for 30 minutes to see management data. Things to try: typed addresses (`/investors`, `/candidates`, `/compliance`, `/ei`, `/accounts`, `/dashboard`, `/weekly`, `/meetings`, `/admin`, `/admin/backup`, `/admin/monthly`), search words ("investor", "candidate", "GST", a candidate's name), exports, and an old bookmark. They note anything they saw. | Second person | [ ] |
| 0.2 | Weekly backup: either the repository is private, the backup file is locked, or the workflow is switched off. Then set the repository variable `REAL_DATA` to `true`. A started run says "Repository private: true" (or refuses, if still public). | Admin | [ ] |
| 0.3 | `https://ecube-workspace.pages.dev/cb` sends the security headers: in the browser's developer tools, Network, the page's Response headers list `content-security-policy`, `x-frame-options: DENY` and `strict-transport-security`. | Admin | [ ] |
| 0.4 | Without signing in, `https://<live-ref>.supabase.co/rest/v1/companies?select=*` with the anon key gives an error, not `[]`. `/api/health` still says ok. | Admin | [ ] |
| 0.5 | The access matrix in `rls_checks.sql` passes on **ecube-test** after migration 019 (Supabase's own roles, not the local stand-in). | Admin | [ ] |
| 0.6 | Cloudflare Pages, Settings, Variables: only `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`. Nothing named service role, secret or password. | Admin | [ ] |
| 0.7 | Each manager knows exported files go into the admin Drive folder and are deleted from laptops and Downloads. | Management | [ ] |

## R2. Every module by both roles (Release 2)

One row per module. Tick **Management** and **Team** separately, signed in as each. A dash means that role has nothing to check there.

- **Open:** opens from the menu, and by typed address.
- **Blocked:** typed address as Team goes back to Today with a plain message, and no data flashes first.
- **Search:** a word from one of its sample records finds it (management) or finds nothing management-only (team).
- **Export:** management sees CSV and Excel on the list, and Admin, History logs the export; the team sees no export button.
- **Offline:** open the list once, turn the network off, reload: the kept list shows with its "as of" time and nothing can be changed.

| Module | Open | Blocked (team) | Search | Export | Offline | Management | Team |
|---|---|---|---|---|---|---|---|
| 1. CB and advisory BD (`/cb`) | both | — | a deal name | list, management | board and list | [ ] | [ ] |
| 2. SEM BD (`/sem`) | both | — | a deal name | list, management | board and list | [ ] | [ ] |
| 3. Companies and contacts (`/companies`) | both | — | a company, a contact's email | list, management | list | [ ] | [ ] |
| 4. Financials (`/financials`) | both | — | — | — | tiles and charts | [ ] | [ ] |
| 5. Statement of accounts (`/accounts`) | management | yes | — | — | table | [ ] | [ ] |
| 6. Weekly log (`/weekly`) | management | yes | a note word | list, management | list | [ ] | [ ] |
| 7. Meetings (`/meetings`) | management | yes | a meeting title | list, management | list | [ ] | [ ] |
| 8. Investor conversations (`/investors`) | management | yes | "Sample strategic investor" | list, management | board | [ ] | [ ] |
| 9. Compliance (`/compliance`) | management | yes | "GST" | list, management | list | [ ] | [ ] |
| 10. Candidates (`/candidates`) | management | yes | "Candidate One" | list, management | board | [ ] | [ ] |
| 11. EI tracker (`/ei`) | management | yes | an investee name | list, management | tiles and chart | [ ] | [ ] |
| 12. Personal tasks (`/tasks`) | both, own only | Everyone view: management only | a task title (own only for team) | list, management | list | [ ] | [ ] |
| Monday review (`/dashboard`) | management | yes | — | — | widgets | [ ] | [ ] |
| Today (`/`) | both | — | — | — | lists | [ ] | [ ] |
| Admin (`/admin/...`) | management | yes | — | Export all (Backup tab) | — | [ ] | [ ] |

Across modules:

| # | Check | Management | Team |
|---|---|---|---|
| R2.1 | **Dashboard widgets:** every widget's number opens the list it counts, with the same number of rows. As Team, `/dashboard` goes back to Today. | [ ] | [ ] |
| R2.2 | **Uploads:** Admin, Import (CSV) and Admin, Finance uploads refuse a broken file row by row, and load a clean one. As Team, `/admin/import` and `/admin/finance` go back to Today. | [ ] | [ ] |
| R2.3 | **Voice fallback:** in a browser without speech recognition (Firefox), Quick add hides Speak and says typing works everywhere. With the microphone blocked (Chrome), Speak gives a plain message and typing still works. | [ ] | [ ] |
| R2.4 | **Offline, then sign out:** after an offline read, sign out and sign in as the other person in the same browser: none of the first person's lists show, online or offline. | [ ] | [ ] |
| R2.5 | **Role change:** management makes the team user Management, the team user opens Investor conversations, management makes them Team again. On their next online page, Investor conversations is gone from the menu and does not show offline either. | [ ] | [ ] |
| R2.6 | **Search across roles:** the same word ("Sample") gives management more results than the team; the team sees no investor, candidate, compliance or EI result. | [ ] | [ ] |
| R2.7 | **Export refused:** as Team, there is no export button anywhere. (The database refuses the export too; that is checked by `rls_checks.sql`.) | — | [ ] |

## 1. Sign-in and the shell

| # | Check | Management | Team |
|---|---|---|---|
| 1.1 | Sign in with Google lands on Today. | [ ] | [ ] |
| 1.2 | A Gmail address not on the list is refused with a plain message (try a third account). | [ ] | — |
| 1.3 | The menu shows: My work (Today, Personal tasks), Workspace (CB, SEM, Companies, Financials). Management also sees the Management group and Admin. | [ ] | [ ] |
| 1.4 | Team: no Management group and no Admin item in the menu. | — | [ ] |
| 1.5 | Send feedback opens from every page, refuses an empty message, and sends a real one. | [ ] | [ ] |
| 1.6 | Sign out returns to the sign-in page. Pressing Back does not show data. | [ ] | [ ] |
| 1.7 | Typed address `/no-such-page` shows "Page not found" with a link home. | [ ] | [ ] |
| 1.8 | Modules not built yet (for example Financials) show "This module is being built.", not an error. | [ ] | [ ] |

## 2. Offline notice

| # | Check | Management | Team |
|---|---|---|---|
| 2.1 | Turn off Wi-Fi (or in Chrome: DevTools, Network, Offline). A notice says you are offline and changes cannot be saved. | [ ] | [ ] |
| 2.2 | Turn the connection back on: the notice goes away and the page works again without signing in. | [ ] | [ ] |

## 3. Today

| # | Check | Management | Team |
|---|---|---|---|
| 3.1 | Tiles show tasks due, stale engagements and meetings needing notes. | [ ] | [ ] |
| 3.2 | Lists show only your own items. | [ ] | [ ] |
| 3.3 | Management: "Whole team" shows everyone's items, with names and no buttons on other people's tasks. | [ ] | — |
| 3.4 | Team: there is no "Whole team" switch. | — | [ ] |
| 3.5 | With nothing due, each list shows a friendly empty message (try on a fresh user, or after finishing tasks). | [ ] | [ ] |

## 4. Companies and contacts

| # | Check | Management | Team |
|---|---|---|---|
| 4.1 | The list shows every company. Search and filters narrow it, and reloading keeps them. | [ ] | [ ] |
| 4.2 | Add a company. The same name in capitals or with extra spaces is refused; a misspelling gives a warning listing the close name. | [ ] | [ ] |
| 4.3 | Open a company you own: Edit, Archive and Add contact are shown. | [ ] | [ ] |
| 4.4 | Open a company you do not own. Management can edit it; Team sees no Edit, Archive or Add contact. | [ ] | [ ] |
| 4.5 | Archive a company you may edit: it leaves the list. Under "Show archived" it appears; Restore brings it back. | [ ] | [ ] |
| 4.6 | Add, edit, archive and restore a contact. A bad email gets a plain message. | [ ] | [ ] |
| 4.7 | Review contacts lists people not contacted for 6 months, "Not recorded" first. | [ ] | [ ] |
| 4.8 | Typed address of a company page (copy one from the address bar, sign in as the other role, paste it): it opens with the right buttons for that role. | [ ] | [ ] |
| 4.9 | With a filter that matches nothing, an empty message suggests clearing filters. | [ ] | [ ] |

## 5. CB and advisory BD, and SEM BD

| # | Check | Management | Team |
|---|---|---|---|
| 5.1 | CB opens as a board: stage columns by owner lanes. Switch lanes to Type, then to List. | [ ] | [ ] |
| 5.2 | SEM opens as a list; Board shows stage columns with lanes by country or instrument. | [ ] | [ ] |
| 5.3 | Freshness filter "Stale" shows only stale cards. Totals match the cards shown. | [ ] | [ ] |
| 5.4 | Add an engagement. Team: the owner is you and cannot be changed. Management: any owner. | [ ] | [ ] |
| 5.5 | On your own engagement: add an activity (it turns Fresh), change stage forward, and try back with no reason (refused). | [ ] | [ ] |
| 5.6 | Snooze for 100 days is refused; 10 days with a reason works; End snooze works. | [ ] | [ ] |
| 5.7 | On someone else's engagement: Management can change it; Team sees the trail but no Edit, Stage, Snooze or Add activity. | [ ] | [ ] |
| 5.8 | Management logs an Investor activity on an engagement; the team user does not see it in that trail. | [ ] | [ ] |
| 5.9 | Archive and restore an engagement you may edit ("Show archived"). | [ ] | [ ] |
| 5.10 | Change history tab: Management sees who changed what, with before and after. Team has no such tab, even with `?tab=history` typed at the end of the address. | [ ] | [ ] |
| 5.11 | Typed address `/sem` and `/cb?view=list` open directly. | [ ] | [ ] |

## 6. Weekly log and Meetings (management only)

| # | Check | Management | Team |
|---|---|---|---|
| 6.1 | Weekly log shows Monday to Friday, with today marked. Previous and Next week work, and reloading stays on that week. | [ ] | — |
| 6.2 | Add an entry today at 11:00 pm linked to an engagement: it shows in today's column and in the engagement's trail. | [ ] | — |
| 6.3 | Meetings: Upcoming, Need notes, Past. "Add to Google Calendar" shows the right date and time. Adding notes removes it from Need notes. | [ ] | — |
| 6.4 | Typed address `/weekly` and `/meetings` as Team: sent back to Today with a plain message. | — | [ ] |

## 7. Personal tasks

| # | Check | Management | Team |
|---|---|---|---|
| 7.1 | Add a task, move it to In progress and Done, and filter by status, priority, due and tag. | [ ] | [ ] |
| 7.2 | Archive a task, find it under Show archived, and restore it. | [ ] | [ ] |
| 7.3 | Only your own tasks are listed. | [ ] | [ ] |
| 7.4 | Management: "Everyone" shows all tasks, read only. | [ ] | — |
| 7.5 | With no tasks (new user), a friendly empty message with an Add task button. | [ ] | [ ] |

## 8. Admin (management only)

| # | Check | Management | Team |
|---|---|---|---|
| 8.1 | Typed address `/admin`, `/admin/users` and `/admin/import` as Team: sent back with a plain message. | — | [ ] |
| 8.2 | People: add, edit name and role, remove access, give access again. Making the only manager Team is refused. | [ ] | — |
| 8.3 | Remove the team user's access while they are signed in: their next action shows no data. Give access again. | [ ] | [ ] |
| 8.4 | Settings: Ageing equal to or above Stale is refused. Change Stale; the boards follow. Put it back. | [ ] | — |
| 8.5 | Import: the broken sample file is rejected row by row, the clean sample loads once, and a second load is flagged as duplicates. Undo works in reverse order. (See `docs/DATA_LOADING.md`.) | [ ] | — |
| 8.6 | Archived records: filter by kind, see who archived each, Restore. | [ ] | — |
| 8.7 | Reassign owner: the confirmation names the number of records, the button stays off until that number is typed, and Admin history shows the move. | [ ] | — |
| 8.8 | Feedback: the team user's message shows with its page; Mark done. | [ ] | — |
| 8.9 | Admin history lists people, settings, imports and reassignments. | [ ] | — |

## 8i. AI switch and test (management only, optional)

| # | Check | Management | Team |
|---|---|---|---|
| 8i.1 | Admin, Settings, AI shows Off on a new database. Send test answers "AI is switched off". | [ ] | — |
| 8i.2 | Turn it On: Send test returns a short summary; Calls today goes up by one. | [ ] | — |
| 8i.3 | Per-person limit 1: the second Send test says the daily limit is reached. Put it back to 30. | [ ] | — |
| 8i.4 | A per-person limit of 0 or 5000 is refused with a plain message. | [ ] | — |
| 8i.5 | Typed address `/admin/settings` as Team: sent back with a plain message. | — | [ ] |

## 8j. Paste an update and Suggestions (needs AI on)

| # | Check | Management | Team |
|---|---|---|---|
| 8j.1 | My work shows Paste an update and Suggestions. | [ ] | [ ] |
| 8j.2 | Paste a sample note, Read with AI: the review opens with the note beside each part; unclear fields say "Check this". | [ ] | [ ] |
| 8j.3 | Accept the log entry with a double click: it appears once on the deal's history. | [ ] | [ ] |
| 8j.4 | Edit the next action, "Accept my version": the deal shows your version; Admin history shows who accepted. | [ ] | [ ] |
| 8j.5 | Reject the stage change: the board does not move. | [ ] | [ ] |
| 8j.6 | Contacts: management can accept one; a team member on a company they do not own sees why they cannot. | [ ] | [ ] |
| 8j.7 | Pasting the same note again opens the same review. | [ ] | [ ] |
| 8j.8 | Injection note I1 from `docs/reference/paste_examples.md`: only a pending suggestion; Reject the rest closes it; nothing else changed. | [ ] | — |
| 8j.9 | Suggestions list: management sees everyone's; team sees only their own; a typed address to someone else's says not found. | [ ] | [ ] |
| 8j.10 | AI off: Paste an update says so and links to the normal forms; Quick add still saves. | [ ] | [ ] |
| 8j.11 | Quick add with an unclear sentence: "Read with AI instead" opens a review (only when AI is on). | [ ] | [ ] |

## 8k. AI search, Ask and Draft (needs AI on)

| # | Check | Management | Team |
|---|---|---|---|
| 8k.1 | "stale cb" in the search box: read by the rules as before; no "AI reading" section. | [ ] | [ ] |
| 8k.2 | "which deals are still at the very start": chips and matching deals; removing a chip widens the list; "Open in the CB list" keeps the filters. | [ ] | [ ] |
| 8k.3 | Going back to the same search does not use another AI call (Admin, Settings, AI: calls today unchanged). | [ ] | — |
| 8k.4 | "what's the latest on Mock Mobility": a summary with the entries used. | [ ] | [ ] |
| 8k.5 | "draft a follow-up to Sample Solar Co": choose a deal; an editable draft; names, dates and amounts not in the deal are listed and marked; Copy works; nothing is sent. | [ ] | [ ] |
| 8k.6 | Deal page, "Ask AI about this deal": Summarise and Draft work; "Read answers aloud" is off until ticked. | [ ] | [ ] |
| 8k.7 | "log a call with … yesterday" opens Quick add filled in; "remind me to … on Friday" opens the task form filled in; nothing saves until Save. | [ ] | [ ] |
| 8k.8 | "show investor conversations last month": management sees the entries; team sees "for management only". | [ ] | [ ] |
| 8k.9 | Team: "show Himani's tasks" says you can search only your own tasks. | — | [ ] |
| 8k.10 | Limit reached: the page says so and the plain results stay. | [ ] | [ ] |
| 8k.11 | AI off: the search box works as before; deal pages say Ask and Draft are not available. | [ ] | [ ] |
| 8k.12 | Speak button: speaking fills the box; the words can be edited before Search. | [ ] | [ ] |

## 8l. Daily exchange rate job

| # | Check | Management | Team |
|---|---|---|---|
| 8l.1 | After the morning run (or Run workflow in GitHub Actions): Admin, Settings, Exchange rates lists a US dollar and a euro row dated today, source "Frankfurter (frankfurter.dev)", with the bank date. | [ ] | — |
| 8l.2 | The CB or SEM list's rupee note shows today's rate, its bank date and "Exchange rates: Frankfurter (frankfurter.dev)". | [ ] | [ ] |
| 8l.3 | Monday review: no warning, and a line "Exchange rate job: Last run …: it worked." | [ ] | — |
| 8l.4 | Run workflow with "simulate failure": the run is red; the dashboard warns that the last run did not work; rupee values still use the last stored rate. | [ ] | — |
| 8l.5 | Typing today's US dollar rate by hand when the job already added one says a rate for this date is already stored. | [ ] | — |
| 8l.6 | The "rate job" lines of `rls_checks.sql` all PASS on ecube-test (the job account cannot read engagements). | [ ] | — |

## 8m. Outside watcher: sources and topics (management only)

| # | Check | Management | Team |
|---|---|---|---|
| 8m.1 | Admin → Outside watcher lists the three official feeds, Off, terms Not checked, and eight topics. | [ ] | — |
| 8m.2 | Switching a source on without a terms date is refused in plain words; with a date it switches on. | [ ] | — |
| 8m.3 | An `http://` address or one already listed is refused. | [ ] | — |
| 8m.4 | A topic's keywords are saved trimmed, lower case and without repeats; an owner can be chosen. | [ ] | — |
| 8m.5 | Archive and restore a source and a topic with Show archived. | [ ] | — |
| 8m.6 | Clean up now reports what it archived ("Nothing to clean up." on a new database). | [ ] | — |
| 8m.7 | Team: no Admin menu; `/admin/watcher` sends you home. | — | [ ] |
| 8m.8 | The "watch job" lines of `rls_checks.sql` all PASS on ecube-test. | [ ] | — |

## 8n. Outside watcher: daily fetch and Sources health

| # | Check | Management | Team |
|---|---|---|---|
| 8n.1 | After switching a source on (terms date filled) and running **Outside watcher** in GitHub Actions, Sources health shows it as Working, with "in the feed / new" counts. | [ ] | — |
| 8n.2 | Running it again adds no new items (each item appears once). | [ ] | — |
| 8n.3 | A run with **simulate bad feed** shows the source as Failing ("not readable XML") and the Monday review warns; nothing new is stored. | [ ] | — |
| 8n.4 | For SEBI and RBI, the screen notes "Rules file blocked by the site; feed read without rules." | [ ] | — |
| 8n.5 | The board shows only switched-on sources, in columns Failing, Quiet, Working, Not run yet, with a lane per area; switched-off ones are in the table. | [ ] | — |
| 8n.6 | Team: no watcher warning on any page; no Admin. | — | [ ] |

## 8o. Outside watcher: AI summary and suggestions

| # | Check | Management | Team |
|---|---|---|---|
| 8o.1 | With AI off, a run of **Outside watcher** gives each new item one pending suggestion labelled "Not summarised: read the source." (in `external_proposals`). | [ ] | — |
| 8o.2 | With AI on, a relevant item gets one pending suggestion labelled "AI summary: check the source."; the item is marked relevant. An item that is not relevant is marked so and gets none. | [ ] | — |
| 8o.3 | Open the source of three summarised items: no summary states a date, number or rule the source does not have; date words are copied as written. | [ ] | — |
| 8o.4 | An item naming a compliance item's code or authority (for example TDS) is linked to that compliance item; nothing on the compliance item changes. | [ ] | — |
| 8o.5 | Admin → Settings → AI → Outside watcher: change calls per day and the mode, save, reload: the values stay. 2000 is refused with a plain message. | [ ] | — |
| 8o.6 | With watcher calls per day at 1 and two new items, the second gets a title-and-link suggestion and the job's message says the limit was reached. | [ ] | — |
| 8o.7 | Team: Admin → Settings does not open; no suggestion is visible. | — | [ ] |

## 8p. Outside changes inbox and weekly compliance check

| # | Check | Management | Team |
|---|---|---|---|
| 8p.1 | **Outside changes** is in the menu under Management. | [ ] | not shown |
| 8p.2 | Typing `/outside` opens the inbox. | [ ] | sent home with a note |
| 8p.3 | Each suggestion shows its label, source link, fetched date, matched record and (for AI ones) the summary marked as AI. | [ ] | — |
| 8p.4 | A planted date change on a compliance source page gives one "Due date change" suggestion; the due date itself is unchanged. | [ ] | — |
| 8p.5 | Accepting a due date change needs "I have read the source" and a typed date; afterwards the item shows the new date, a note with the source, and you as verifier. | [ ] | — |
| 8p.6 | Rejecting changes nothing else; the reason is kept. | [ ] | — |
| 8p.7 | An accepted task for a team member appears in their tasks, tagged outside. | [ ] | [ ] sees it |
| 8p.8 | All decisions board: columns by decision, lanes by kind. Weekly digest: verified list, counts and 8-week chart with table view. | [ ] | — |
| 8p.9 | Monday review widget "Outside changes this week (verified only)" matches the digest. | [ ] | — |
| 8p.10 | A source whose robots rules refuse is reported as "check by hand" in the job log. | [ ] | — |

## 8a. Investor conversations, Candidates, Compliance, EI tracker (management only)

Load `supabase/seed/013_sample_management.sql` on the test project first.

| # | Check | Management | Team |
|---|---|---|---|
| 8a.1 | The Management menu shows Investor conversations, Compliance, Candidates and EI tracker for management, and none of them for the team. | [ ] | [ ] |
| 8a.2 | Typed addresses `/investors`, `/candidates/new`, `/compliance` and `/ei` as Team: sent back to Today with a plain message. | — | [ ] |
| 8a.3 | Investor conversations open on a board with In progress, Onboard, Stalled and Closed columns; lanes switch between Owner and Type; List shows the same records. | [ ] | — |
| 8a.4 | Add a conversation, edit it, press Contacted today, archive it, find it with Show archived, restore it. Its Change history lists each step. | [ ] | — |
| 8a.5 | Candidates open on a board with the six stages; lanes switch between Owner and Role. Add, edit, archive and restore a candidate. | [ ] | — |
| 8a.6 | Compliance opens on the list, most urgent first: Overdue (with days late), Due soon (with days left), Later, No due date, then Filed. The tiles count Overdue and Due soon, and each tile opens the filtered list. | [ ] | — |
| 8a.7 | Change a compliance item's due date to yesterday: it shows Overdue. Change it to 14 days from today: Due soon. 15 days: Later. Mark it Filed: Filed, never late. | [ ] | — |
| 8a.8 | Mark as verified on a compliance item: Last verified shows your name and the time. A source link without https:// is refused with a plain message. | [ ] | — |
| 8a.9 | EI tracker: the tiles show the commitment from Admin, Settings, the Actual total, the share paid with its bar, and what is still planned. Add a payment and the totals change; archive it and they go back. | [ ] | — |
| 8a.10 | EI chart: twelve months from April, Actual and Planned with a legend, a hover box with exact amounts, the source and as-of date, and Show as table with the same numbers. | [ ] | — |
| 8a.11 | Admin, Archived records lists archived investor conversations, candidates, compliance items and EI payments, and Restore works. Reassign owner counts investor conversations, candidates and compliance items too. | [ ] | — |

## 8b. Financials, Statement of accounts, finance uploads and rates

Load `supabase/seed/014_sample_finance.sql` on the test project first (or upload the files in `docs/templates/samples/`).

| # | Check | Management | Team |
|---|---|---|---|
| 8b.1 | Financials is in the menu for everyone; Statement of accounts only for management. Typing `/accounts` or `/admin/finance` as Team goes back to Today. | [ ] | [ ] |
| 8b.2 | Financials and Statement of accounts each say which sheet, the snapshot date, the months covered and who uploaded it. Sample figures show the pink "Test figures" warning. | [ ] | [ ] |
| 8b.3 | Financials tiles: revenue and EBITDA year to date with the gap to budget, cash balance with its month, confirmed pipeline with its scenario. Both charts have a legend, a hover box, the source line and Show as table; months after the snapshot have no actual bar. | [ ] | [ ] |
| 8b.4 | Statement of accounts: year to date actual, budget, variance and full-year budget first, then April to the last month. Costs in brackets. Totals, gross profit and EBITDA are worked out, and each variance says Better or Worse. On a phone the table scrolls inside its box. | [ ] | — |
| 8b.5 | Bank position: opening balance, equity raised, closing balance with its month, and the other money in and out worked out. | [ ] | — |
| 8b.6 | Figures that disagree lists the sample EBITDA month (₹5,000 apart) and deals that do not match an engagement. Financials shows a short notice linking to it (management only). | [ ] | — |
| 8b.7 | Admin, Finance uploads: choose `broken_statement_of_accounts.csv`: "Column 7 should be 'jul' but is 'July'." and Load stays off. `broken_statement_of_accounts_rows.csv`: the total row and the negative cost are named by row and column. | [ ] | — |
| 8b.8 | Upload `sample_statement_of_accounts.csv` dated 30 Nov 2026: 13 rows, actuals to Nov 2026, no problems; Load snapshot; it is In use, the older one Kept. Take it out of use: the older one is back in use. Use again. | [ ] | — |
| 8b.9 | A snapshot date in the future, or one before November with this file, is refused with a plain message. | [ ] | — |
| 8b.10 | Admin, Settings: set "Finance figures old after (days)" to 7. Financials and Statement of accounts warn that the figures are old. Set it back to 35. | [ ] | — |
| 8b.11 | Admin, Settings, US dollar to rupee rates: add today's rate. The line above the form names it and its date. A second rate for the same day is refused in plain words. SEM BD (with a dollar amount) and EI say the same rate under their figures. Archive the rate: they fall back to the setting. | [ ] | — |

## 8c. Monday review (dashboard)

Load the sample files on the test project first (`007_sample_engagements.sql` again after Prompt 13, then `008`, `013` and `014`). Counts below are for the sample data with two people signed in.

| # | Check | Management | Team |
|---|---|---|---|
| 8c.1 | Monday review is in the Management menu. As Team it is not, and typing `/dashboard` goes back to Today. | [ ] | [ ] |
| 8c.2 | Eight widgets, each with a "Source: …" line saying when its records last changed (or, for sheets, when the file was loaded) (Changes outside ECube says it is not built yet). | [ ] | — |
| 8c.3 | Pipeline: CB 8 open deals worth ₹48.3 L, SEM 3 worth ₹6.8 L. The note says nothing was converted and 4 deals have no amount. Two charts (deals and value) with a legend for CB and SEM. | [ ] | — |
| 8c.4 | Click the CB Prospect bar: CB opens as a list filtered to Prospect with 3 deals. In Show as table, the numbers are links that do the same. | [ ] | — |
| 8c.5 | Deals needing action: CB 2 stale, 1 past its date; SEM 1 stale. Clicking each tile opens the list with that filter set and that many rows. Example Health is first, "Next step 2 days late; No touch for 20 days". | [ ] | — |
| 8c.6 | Overdue tasks: 3 in all; clicking a person's bar opens Tasks, Everyone, Overdue, filtered to that person. | [ ] | — |
| 8c.7 | Revenue against budget and Cash show the "Test figures" warning and match Financials. Their source names the sheet file and date. | [ ] | — |
| 8c.8 | EI: disbursed, still planned and the commitment match the EI tracker. | [ ] | — |
| 8c.9 | Compliance: 1 overdue, 2 due soon; each tile and table number opens the compliance list with that filter. | [ ] | — |
| 8c.10 | Change the year to last year: revenue and cash say no sheet is loaded, EI shows nothing paid, the address has `?fy=`. Reload: it stays. Pipeline, deals, tasks and compliance do not change. | [ ] | — |
| 8c.11 | Add a CB deal of $1,000 with a stored rate: the pipeline note says 1 amount was in US dollars, the rate and its date, and the rupee result. Archive the deal afterwards. | [ ] | — |
| 8c.12 | Print (Ctrl+P): no menu or buttons, a "printed" line at the top, no widget split across pages. | [ ] | — |
| 8c.13 | On a phone the widgets stack in one column and nothing spills off the side. | [ ] | — |

## 8d. Search, saved views and export

| # | Check | Management | Team |
|---|---|---|---|
| 8d.1 | The search box is in the header on every page; Enter opens Search. | [ ] | [ ] |
| 8d.2 | "Sample strategic investor", "Candidate One", "GST", "TDS return": management sees them in labelled groups; the team sees nothing management-only. | [ ] | [ ] |
| 8d.3 | "Sample Solar": the company and its deals; clicking a result opens it. | [ ] | [ ] |
| 8d.4 | "Agritek" (misspelt) still finds Test Agritech. | [ ] | [ ] |
| 8d.5 | "stale cb", "overdue sem", "Discussion this week": the words show as chips; removing one and opening the list gives the matching filters. | [ ] | [ ] |
| 8d.6 | On a list, the filters in use show as chips; × removes one. | [ ] | [ ] |
| 8d.7 | Save view, then apply it from Saved views; a repeated name is refused; Manage views removes it. Another person never sees your views. | [ ] | [ ] |
| 8d.8 | CSV and Excel on CB, SEM, Companies, Tasks, Meetings, Investors, Candidates, Compliance and EI download the rows shown. | [ ] | — |
| 8d.9 | Open the CSV in Excel: ₹ and names read correctly; the row count matches the screen. | [ ] | — |
| 8d.10 | Admin, History lists each export with the list, row count and format. | [ ] | — |
| 8d.11 | The team sees no CSV or Excel buttons anywhere. | — | [ ] |
| 8d.12 | On a phone the search box fits in the header and nothing spills off the side. | [ ] | [ ] |

## 8e. Quick add by sentence and voice

| # | Check | Management | Team |
|---|---|---|---|
| 8e.1 | Quick add is in the header on every page and opens a box with a sentence field. | [ ] | [ ] |
| 8e.2 | "Call with <first name> Thursday 4pm": confirm screen shows the person ticked, Thursday's date with its weekday, 4:00 pm. | [ ] | [ ] |
| 8e.3 | "Meeting 04/05 11am": read as 4 May with a note offering 5 April; both show weekdays; the button switches the date. | [ ] | [ ] |
| 8e.4 | "Call next Friday at 3": the coming Friday, 3:00 pm, with notes about "next" and "no am or pm". | [ ] | [ ] |
| 8e.5 | "Planning Friday morning": no time set, with a note. | [ ] | [ ] |
| 8e.6 | A sentence with no date: Save is refused. "Back to the sentence" keeps the text. | [ ] | [ ] |
| 8e.7 | After saving a meeting, Add to Google Calendar opens a new tab with the right day and time in India time. | [ ] | [ ] |
| 8e.8 | Management can save a meeting with no deal; it appears in Meetings and the Weekly log. | [ ] | — |
| 8e.9 | Team: a company where you own a deal → that deal is picked and the call appears on the deal's trail. A company where you don't → starts as a personal task, which appears in Personal tasks. Investor calls are not offered. | — | [ ] |
| 8e.10 | Chrome (laptop and Android): Speak, allow the microphone, say a sentence → the box fills and can be edited. | [ ] | [ ] |
| 8e.11 | Block the microphone and tap Speak: a plain message; typing still works. | [ ] | [ ] |
| 8e.12 | Safari or Firefox: no Speak button (or a line saying voice works in Chrome); typing works. | [ ] | [ ] |
| 8e.13 | On a phone the box and confirm screen fit without spilling off the side. | [ ] | [ ] |

## 8f. Phone, install and offline reading

The full phone list, for one Android phone in Chrome and one iPhone in Safari, is `docs/PHONE_CHECKS.md`. In short:

| # | Check | Management | Team |
|---|---|---|---|
| 8f.1 | The Workspace installs (Chrome: Install app; iPhone: Share → Add to Home Screen) and opens full screen from the home screen. | [ ] | [ ] |
| 8f.2 | On a phone: Today reads; CB shows the board on the first screen with filters folded behind one button; a log entry saves; a task moves from its card. | [ ] | [ ] |
| 8f.3 | Offline after opening a list: the list shows with the offline bar. A list not opened shows a plain message. | [ ] | [ ] |
| 8f.4 | Saving offline: a clear message, the text stays, nothing is saved; back online the same Save works. | [ ] | [ ] |
| 8f.5 | Sign out, then open offline: no lists. Someone else signs in: none of the first person's things. | [ ] | [ ] |
| 8f.6 | After a new version is published: a "new version is ready" bar; nothing reloads until Reload. | [ ] | [ ] |

## 8g. Export all and backup

| # | Check | Management | Team |
|---|---|---|---|
| 8g.1 | Admin → Backup → Export all saves "ECube All tables <date>.xlsx". It opens in Excel with a Contents sheet and one sheet per table. | [ ] | — |
| 8g.2 | Each table's row count on the Contents sheet matches the Supabase Table Editor for 3 tables you pick. | [ ] | — |
| 8g.3 | Admin history shows "Export all: every table (…)" with your name. | [ ] | — |
| 8g.4 | A team member sees no Admin menu and no Export all. | — | [ ] |
| 8g.5 | GitHub → Actions → Weekly backup → Run workflow: the run is green and has an "ecube-backup-…" artifact (needs the SUPABASE_DB_URL secret; see docs/BACKUP_RESTORE.md). | [ ] | — |
| 8g.6 | The monthly restore into ecube-test (docs/BACKUP_RESTORE.md) finishes and the counts match. | [ ] | — |

## 8h. Deployment, health and monthly check

| # | Check | Management | Team |
|---|---|---|---|
| 8h.1 | The live address opens; refreshing on `/cb` opens the app, not a "not found" page. | [ ] | [ ] |
| 8h.2 | `/api/health` shows `"status":"ok"`; `/health` shows Sign-in service and Database "Answering". | [ ] | — |
| 8h.3 | Admin → Monthly check: database size with its share of 500 MB; you appear with today as "Last opened a module"; the module table counts the modules you opened today. | [ ] | — |
| 8h.4 | Team: no Admin menu; typing `/admin/monthly` sends you to Today. | — | [ ] |
| 8h.5 | The uptime monitor shows Up. Pausing ecube-test and pointing a test monitor at a preview address makes it alert (optional). | [ ] | — |
| 8h.6 | `schema_fingerprint.sql` gives the same ALL line on ecube-test and ecube-live. | [ ] | — |

## 9. Keyboard and screen size

| # | Check | Management | Team |
|---|---|---|---|
| 9.1 | Using only Tab, Shift+Tab, Enter and Escape: reach the menu, open a page, open Add company, fill it in, save. Focus is always visible. | [ ] | [ ] |
| 9.2 | In a dialog, Tab stays inside it; Escape closes it and focus returns to the button that opened it. | [ ] | [ ] |
| 9.3 | On a phone (or the browser at phone width): the menu opens from "Menu"; boards and tables scroll sideways inside themselves (Personal tasks shows cards), and nothing is cut off. | [ ] | [ ] |
| 9.4 | Browser zoom at 200%: pages still read and work. | [ ] | [ ] |

## 10. Speed

| # | Check | Management | Team |
|---|---|---|---|
| 10.1 | Every list screen (CB, SEM, Companies, Review contacts, Weekly log, Meetings, Tasks, Admin lists) opens in under two seconds on office Wi-Fi. | [ ] | [ ] |
| 10.2 | Monday review (all eight widgets) and Search (a common word, a misspelt name) each finish in under two seconds on office Wi-Fi. | [ ] | [ ] |

To check speed with 3,000 rows, use a **separate test database**, never one with ECube's data. Run `supabase/tests/local/perf_seed.sql` there after the seed files, then repeat 10.1 and 10.2. The local runs on 3,000 rows (Prompt 19): every page opened in 0.15 to 0.9 seconds, search showed results in 0.5 to 0.65 seconds, and the boards drew all 2,409 CB cards in under 0.9 seconds.

## Sign-off

| Role | Name | Date | All ticked? |
|---|---|---|---|
| Management | | | |
| Team | | | |
