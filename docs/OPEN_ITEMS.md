# Open items

What is not done, not decided, or not as good as it could be. Numbers in brackets are the open issues in [`PROGRESS.md`](PROGRESS.md), where each has its full note. Closed issues (2, 12, 13, 15, 25, 28) are left out. Status as of 16 Dec 2026.

## 1. Before go-live (must be done before real data)

The steps in order are in [`GO_LIVE.md`](GO_LIVE.md).

| Item | Why it matters | Who |
|---|---|---|
| **Create ecube-test, ecube-live and Cloudflare Pages; apply migrations 001 to 027** (16, 76) | Nothing is deployed yet. Everything was tested on local copies of Supabase's database. | Maintainer, following `DEPLOYMENT.md` |
| **Make the repository private and move it to the admin account** (65, 68) | The weekly backup files are public today: with real data, anyone could download every record. | Admin account holder |
| **Second-person test** (75; `TEST_CHECKLIST.md` 0.1) | Someone other than the builder signs in as a team user and tries to see management data. Go-live waits for it. | A team member and management |
| **Tick the hand checklist and the phone checks** (32, 59) | Automated checks used sample accounts and emulated phones. | One manager, one team member, on ecube-test |
| **Confirm the 7 Gmail addresses and roles** (1, 74) | Needed before adding people to live. | ECube |
| **Weekly backup secret and the uptime monitor** (66, 73) | The Sunday backup fails until `SUPABASE_DB_URL` is added; UptimeRobot should be signed up with the admin account so alerts reach someone. | Maintainer |
| **Production branch `main`** (70) | Work is on `claude/stoic-bell-kkzkks`; Cloudflare and the scheduled jobs should run from `main`. | Maintainer |
| **Data sign-off: which files, when, approved by whom** (7, 31) | `DATA_LOADING.md` assumes the SPOC signs off in writing. | SPOC |
| **Privacy: retention and notice under the DPDP Act, 2023** (9, 18) | Contacts' details are visible to the whole team; no retention period is set. | ECube |
| **Real finance sheet layouts** (6, 40) | Financials and Statement of accounts are built on the demo layout. Real CSV exports (numbers changed) are needed to adjust the columns. | Finance owner |
| **Decide on voice, exports and offline lists with real data** (53, 56, 62) | Voice sends speech to Google; exports leave the Workspace; phones keep a day of lists offline. | Management |
| **Before AI sees real text: read Cloudflare's data terms; decide how long pasted notes are kept** (87, 92) | Only if AI is switched on. | Management |
| **Who holds the admin account, the backup owner, and who maintains the app** (8) | Blanks in `KNOWLEDGE_TRANSFER.md`, section 2. | ECube |

## 2. Decisions waiting on ECube (the app works either way)

Most are settings or small changes; none blocks the pilot.

**Waiting on the SPOC: the four items marked (confirm) in `PROJECT_BRIEF.md`.** Walk through these together; each was built the recommended way and is easy to change (`FINAL_REVIEW.md`, R5).

| Item | Built as | To change |
|---|---|---|
| Users and roles (1, 74) | Management: Sree, Harsh. Team: Himani, Shikha, Shankar, Devangana, Lakshmi | Admin → People |
| SEM stages (3, 21) | Prospect, Discussion, Active | A row in the stages table |
| Team access to Financials (brief, module 4) | Team members read Financials | A new migration changing the snapshot read rule |
| Compliance "due soon" (4) | Within 14 days | Setting |


- **SEM stages** (3, 21): built as Prospect, Discussion, Active (a table row; changes without code).
- **Day counts** (4, 19, 20, 23, 45): stale 14, ageing 7, due soon 14, contact review 6 months, snooze up to 90 days, notes window 14, finance old after 35. All settings except the snooze limit.
- **Numbers that disagree in the demo** (5, 39, 41): which cash and EBITDA figures are right. The app lists disagreements and does not pick one.
- **Monday review questions** (11, 47): Sree and Harsh's five questions may change or add widgets. Also: should snoozed deals leave "needing action" (48), and is Completed in the pipeline value right (49)?
- **Fixed lists or free text** (17, 37): sectors, investor types, candidate sources are free text with suggestions.
- **Who approves new people and removes leavers** (27).
- **Example sentences and questions written by the builder** (10, 51, 54, 88, 100, 116, 117): the team should correct `docs/reference/` files and rerun the evaluations.
- **Unclear dates and times** (55, 58): 04/05 is read as 4 May and flagged; 1 to 7 without am/pm is afternoon.
- **Negative revenue, bank lines, matching deals by name** (42, 43, 44).
- **Rate source** (46, 104): the daily job uses European Central Bank rates (Frankfurter), a few paise from the RBI reference rate.
- **Visit counting** (71): tell the team what is counted; should they see their own counts?
- **Feed terms and topics** (106, 109): someone at ECube checks SEBI's and RBI's terms before switching sources on, and reviews the starter keywords.

## 3. Deferred features (not built)

| Feature | Note |
|---|---|
| Management assigning tasks to others (22) | Tasks are personal. (An accepted outside suggestion can create a task for someone.) |
| Reassign moving a leaver's open tasks (26) | Reassign moves companies, deals, investors, candidates and compliance items only. |
| Loading the trackers' older conversation notes as trail entries (29) | Import loads each deal's current state. |
| Contact "last contacted" updated from log entries (24) | Typed by hand. |
| Compliance on the Today page (38) | It is on the Monday review. |
| EI commitment per financial year (36, 50) | One commitment setting applies to every year. |
| Reading Google Sheets automatically | Version 1 is a CSV upload by management. |
| Amounts in euros (105) | Euro rates are stored but amounts are rupees or US dollars only. |
| Paging cards on very large boards (78) | Fine up to a few thousand deals. |
| Outside watcher: API sources, MCA, NSE, SEM/FSC, GST/TDS/ROC portals (107, 108, 114) | Only RSS and Atom feeds; SEBI and RBI listed. |
| A view of items the AI marked not relevant (118, 124) | Readable in the Supabase table editor. |
| Rate changes from outside suggestions | Left out (decided 16 Dec 2026); such a suggestion can become a note or task. |
| The ECube logo as the app icon (63) | A placeholder "E" for now. |
| Out of scope altogether | Full accounting, automatic compliance filing, app-store apps, WhatsApp alerts, file uploads, automatic Gmail logging, sending messages for people. |

## 4. Known limits

**Hosting and backups**
- The free Supabase project pauses after 7 days without use (14, 72). The daily jobs should keep it awake; the runbook says how to wake it.
- Backups go back about two months only (69). Download a copy each March for the year-end.
- GitHub stops scheduled jobs after 60 days with no commit (103, 115); the app warns when a job has not run for 26 hours.
- Restoring copies live data into ecube-test (67): needs ECube's approval with real data.

**Access and devices**
- Ending a removed person's open session is a manual step in Supabase (35); their data access already stops at once.
- A removed person whose phone stays offline can read lists they had opened for up to 24 hours (80).
- iPhone differences: no install prompt, kept lists may be cleared, voice may not be offered (60, 64). Captive Wi-Fi can hide the offline lists (61).
- Screen readers were not tested with real readers (34).
- Every owner named in an import file must have signed in once (30). After a large import, run `analyze;` (33).

**Search, voice and AI**
- Search finds nothing when every word is misspelt (77). Voice may mishear Indian names (57).
- AI replies can take up to about 40 seconds (84, 93). Ask and Draft see only a deal's last five entries (98). The draft check can miss a wrong fact written in words (97).
- A note can carry an instruction the AI copies into a field (89); nothing is saved until a person accepts.
- Team members' AI questions with words such as "investor" or "candidate" are blocked, even about a deal (96).
- All AI features share 30 calls a person and 300 a day, including 50 for the watcher (95, 120). Cloudflare may retire a model (85); the model is a setting.
- The live AI binding and Neurons per call are to be confirmed on Cloudflare (81, 82). About 8 Neurons a paste and 6 a search; a retry uses Neurons twice but counts once (83, 90).
- AI is off until management switches it on; until then the watcher makes title-and-link suggestions only (119). Gemini is refused for ECube data and needs a key (86). Speech for the Speak button is processed by Google in Chrome (99).
- A team member cannot add contacts to a company they don't own from a pasted note (91). The person picks the deal when a company has several (94).

**Outside watcher and compliance check**
- SEBI and RBI block their robots rules file: the watcher reads only their feeds, and their compliance pages are always "check by hand" (111, 121).
- Only full dates are noticed on compliance pages; an unrelated new date also makes a suggestion; at most 60 dates a page (122, 123).
- Long notices are judged from their opening only (118). RBI's longer feed text matches more keywords (112, 113).
- Decided suggestions are archived after 90 days, so the weekly digest reaches back about 13 weeks (125).
- The watcher's and rate job's passwords are GitHub secrets (102); the job accounts can only add their own rows. Email and password sign-in must stay on in Supabase for them, with "Confirm email" on (101).
- Archived outside items keep their link for ever so they are never fetched twice; watch the database size (110).

**Libraries**
- `npm audit` reports advisories inside exceljs's file-reading code, which the app does not use (52, 79). Recheck at each release.
