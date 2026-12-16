# Admin guide

For management (Sree and Harsh) and whoever maintains the Workspace. Everything here is in **Admin** (Management menu) unless it says otherwise. Longer procedures live in their own documents; this guide links to them rather than repeating them.

## 1. People

**Admin → People.** The list of who may sign in, and their role.

- **Add someone:** their exact Gmail address, name and role (management or team). They can then sign in with Google. Ask them to sign in once before you import records they own.
- **Change a name or role:** edit the row. A role change applies to their data access at once; their menu follows when they reload.
- **A Gmail address cannot be changed.** Remove the person and add them again with the new address.
- **At least one person must stay in management.** The app refuses to remove or demote the last one.

### When someone leaves (same day)

1. **Admin → People → Remove access.** All their data access stops at once, even if they are still signed in.
2. **End their open sessions:** Supabase dashboard → **Authentication → Users** → find them → sign them out. (A manual step; their data access has already stopped.)
3. **Admin → Reassign owner:** move their records to someone else (section 4). Their personal tasks are not moved (open item).
4. Check Admin → Monthly check next month: they should show no sign-ins.

ECube cannot switch off a personal Gmail account, so step 1 is what matters. **Give access again** restores a removed person.

## 2. Settings

**Admin → Settings.** Changes apply at once and are recorded in Admin history.

| Setting | Today | What it does |
|---|---|---|
| Stale after (days) | 14 | A deal with no log entry for this long is Stale. |
| Ageing after (days) | 7 | Must be fewer than Stale. |
| Compliance due soon (days) | 14 | Compliance items due within this many days are Due soon. |
| Review contacts after (months) | 6 | Contacts not contacted for this long appear in Review contacts. |
| Meeting notes window (days) | 14 | How far back Today looks for meetings without notes. |
| Finance figures old after (days) | 35 | When the Financials and Statement of accounts warning appears. |
| US dollar to rupee rate (fallback) | empty | Used only when the daily rate is missing or more than two days old. |
| EI annual commitment (₹) | empty | The year's EI commitment (management only). |
| **Exchange rates** | | Add a rate by hand (it wins over the job's rate for that day). Shows the daily rate job's last runs and warnings. |
| **AI** | Off | The switch, provider, model, daily limits (30 a person, 300 in all), calls today, and **Send test**. |
| **AI → Outside watcher** | 50 a day, One model | The watcher's daily AI calls (they count towards the 300), its mode, and the cheap model's name. |

Before switching AI on with real data, read Cloudflare's terms on the text it is sent (open item).

## 3. Archived records and restore

Nothing in the Workspace is ever deleted. **Archive** takes a record out of the lists.

- **Admin → Archived records:** filter by kind (companies, contacts, deals, log entries, investors, candidates, compliance, EI), then **Restore**. It is back in the lists at once, with the restore in its history.
- Each list also has **Show archived**.
- An archived company still blocks a new company with the same name: restore it instead of adding it again.

## 4. Reassign owner

**Admin → Reassign owner.** Moves every company, deal, investor conversation, candidate and compliance item from one person to another.

1. Choose **from** and **to**. The screen counts the records.
2. Type that number to confirm. If anything changed in the meantime, nothing moves and you are asked to check again.
3. Each moved record gets a history entry, plus one summary entry in Admin history.

To give a single record to someone else, edit it and change its owner.

## 5. Feedback and history

- **Admin → Feedback:** messages from **Send feedback**, with the page they came from. **Mark done** or **Mark new**. Read them in the monthly routine.
- **Admin → Admin history:** changes to people, settings, reassignments, exports and outside decisions, with who and when.
- **Change history** on each deal (and management records): every field change, before and after.

## 6. Importing and uploading data

- **Admin → Import:** load companies, contacts and deals from the trackers as CSV. The file is always checked first and nothing changes until every row is clean; then every row goes in together, or none does. Steps, columns, sign-off and how to undo an import: [`DATA_LOADING.md`](DATA_LOADING.md). Templates are in `docs/templates/`.
- **Admin → Finance uploads:** upload the Financials and Statement of accounts sheets as CSV. Each upload is a dated snapshot; the newest is used. Take a wrong upload out of use rather than editing it. Columns: [`DATA_LOADING.md`](DATA_LOADING.md), Finance sheets.
- **Real data:** only after ECube signs off (`TEST_CHECKLIST.md`, section 0), and only into ecube-live. After a large import, run `analyze;` once in the Supabase SQL editor.

## 7. Export and backups

- **Export a list:** CSV or Excel buttons on CB, SEM, Companies, Tasks, Meetings, Investors, Candidates, Compliance and the EI log. Every export is recorded in Admin history. The file then leaves the Workspace: store it in the admin Drive folder, not on a personal device.
- **Admin → Backup → Export all:** every table in one Excel file. Do it **every week** (this is the main backup; nothing does it automatically) and before any big change, and save it in the admin Drive folder. The person who does it is named in `KNOWLEDGE_TRANSFER.md`, section 2.
- **Weekly backup:** a GitHub job saves the whole database every Sunday (about 01:47 India time) and keeps the newest 8. **Important:** the repository is public today, so these backup files can be downloaded by anyone. That is acceptable only while the data is sample data. Before real data, make the repository private (open item; the job refuses to run if `REAL_DATA` is set and the repository is public).
- **Restoring:** [`BACKUP_RESTORE.md`](BACKUP_RESTORE.md): the monthly restore test into ecube-test, and rebuilding live from a backup.

## 8. Monthly checks

**Admin → Monthly check** shows the database size against the free 500 MB, who signed in, and which modules were opened each week. Do the 9-point routine in [`RUNBOOK.md`](RUNBOOK.md) in the first week of each month (about 30 minutes) and record it in its log. It covers size, the project not paused, the uptime monitor, backups, the restore test, unused modules, leavers, matching migrations and feedback.

## 9. Scheduled jobs and the outside watcher

| Job | When (India time) | What it does | If it stops |
|---|---|---|---|
| Daily exchange rates | Every day, about 06:43 | Adds today's US dollar and euro rates from Frankfurter | The Monday review and Settings warn after 26 hours; the old rate stays in use |
| Outside watcher | Every day, about 07:19 | Reads switched-on SEBI and RBI feeds, keeps matching items, makes suggestions | Admin → Outside watcher shows the source as Failing |
| Weekly compliance check | Mondays, about 07:41 | Reads compliance source pages; suggests a check when their dates change | The job's log in GitHub Actions |
| Weekly backup | Sundays, about 01:47 | Saves the whole database | GitHub emails; check in the monthly routine |

All run in GitHub Actions and can be started by hand: GitHub → **Actions** → the job → **Run workflow**. GitHub turns off scheduled jobs after 60 days with no change to the repository; turn them back on there. Set-up: [`DEPLOYMENT.md`](DEPLOYMENT.md), sections 8 to 11.

- **Admin → Outside watcher:** sources (switch one on only after recording when ECube checked its terms), topics and keywords, source health, and **Clean up now**.
- **Outside changes:** the inbox where management accepts or rejects the watcher's suggestions ([`USER_GUIDE.md`](USER_GUIDE.md), section 15).

## 10. Costs and the upgrade path

Everything runs on free plans today. The figures below are the free limits the Workspace relies on, as last known. **Check each service's price page before deciding**; prices change.

| Service | Used for | Free limit that matters | What would push it over | Next step up (price: check the page) |
|---|---|---|---|---|
| Supabase (2 projects) | Database and sign-in | 500 MB database per project; 2 active free projects; a project **pauses after 7 days** without use | Years of log entries and finance snapshots; a quiet holiday week (pause) | Pro plan, per organisation per month (last known about US$25), which removes pausing and gives daily backups |
| Cloudflare Pages | Hosting the app and its small functions | Unlimited visits to the pages; 100,000 function calls a day; 500 builds a month | Not likely for 7 people | Workers Paid (last known about US$5 a month) |
| Cloudflare Workers AI | AI features and the watcher's summaries | 10,000 Neurons a day (about 1,200 to 2,800 AI calls, at 3.5 to 8 Neurons a call) | Heavy use of Ask and Draft | Pay per use above the free allowance |
| GitHub | Code, scheduled jobs, weekly backup | Public repository: jobs and storage free. Private: 2,000 job minutes a month and 500 MB storage | The jobs use a few minutes a day | Team plan, per user per month |
| Google Cloud | Google sign-in only | Free | — | — |
| UptimeRobot | Uptime alerts | 50 monitors, 5-minute checks | — | — |

**When to upgrade:** if the database passes 70% of 500 MB (the monthly check warns), or if pausing becomes a problem, move ecube-live to Supabase Pro first. Nothing in the app changes; follow Supabase's upgrade steps from the dashboard, signed in as the admin account. Moving the repository to private (needed before real data) stays within GitHub's free minutes.

## 11. Who to ask

- **App problems:** see [`RUNBOOK.md`](RUNBOOK.md) first.
- **Making a change to the app:** [`KNOWLEDGE_TRANSFER.md`](KNOWLEDGE_TRANSFER.md).
- **What is not built, and known limits:** [`OPEN_ITEMS.md`](OPEN_ITEMS.md).
