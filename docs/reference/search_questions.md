# The 20 most likely questions, and how the Workspace answers them

Drafted for Prompt 14. **For the team to confirm:** cross out questions nobody asks, add ones that are missing, and send the list back. Each answer uses the search box in the header, a list's filters, or both. No AI is involved.

How the box works, in short:

- Words it knows become filters on the deals list: a person's name (owner), "my", a stage name, CB or SEM, and the words stale, ageing, fresh, overdue, today and this week. They show as chips you can remove before you open the list.
- Everything else is searched as text in companies, contacts, deals, the activity log and notes. Management also searches investor conversations, candidates and compliance. Close misspellings still match.
- You only ever see records you are allowed to see. A team member searching an investor's name gets nothing.

"Tested" says how each answer was checked with the sample data: **unit** (the word rules in `src/modules/search/words.test.ts`), **db** (`supabase/tests/rls_checks.sql`), or **browser** (the Prompt 14 browser run).

## Deals (box words become filters)

| # | Question | Type in the box, or do this | Tested |
|---|---|---|---|
| 1 | Which CB deals have gone quiet? | `stale cb` → Open the CB list | unit, browser |
| 2 | Which of my deals are going stale? | `my stale` or `my ageing` | unit |
| 3 | What does Harsh have on the go in CB? | `harsh cb` | unit, browser (with the sample name) |
| 4 | Which deals have a next step past its date? | `overdue`, or `overdue sem` for SEM only | unit, browser |
| 5 | What next steps are due this week? | `this week`, or `cb this week` | unit, browser |
| 6 | What must happen today? | `today` (deals); Today page for tasks and meetings | unit |
| 7 | Which deals are at proposal stage? | `proposal` (CB), or `sem discussion` for an SEM stage | unit, browser |
| 8 | Which of Sree's SEM deals are stale? | `sree stale sem` | unit |

## Finding a record (box text search)

| # | Question | Type in the box | Tested |
|---|---|---|---|
| 9 | Where is the record for a company? | Part of its name, e.g. `solar` | db, browser |
| 10 | Who is our contact at a company, and their number? | The person's name (the contact opens on its company page), or the company name and then the Contacts part of its page | db |
| 11 | Which deal was about a topic? | A word from the deal's name or summary, e.g. `pilot` | db |
| 12 | When did we last meet a company? | The company name, then open its deal from the results: the deal page shows each meeting with its date, newest first | db, browser (Prompt 8) |
| 13 | What did we write about a topic in meeting notes? | A word from the notes; the result shows the line around it | db |
| 14 | I can't remember the exact spelling | Type one word as you remember it: `Agritek` still finds Test Agritech. With two misspelt words, drop one. | db |

## Management only (box text search)

| # | Question | Type in the box | Tested |
|---|---|---|---|
| 15 | Which investor conversation was about a rights issue? | `rights issue` | db, browser |
| 16 | Where is a candidate in hiring? | The candidate's name | db, browser |
| 17 | When is a filing due? | Its name, e.g. `GST` or `TDS` | db |

## Lists (filters, not the box)

| # | Question | Do this | Tested |
|---|---|---|---|
| 18 | Whose tasks are overdue? | Tasks → Everyone's → Due: Overdue (filter by owner if needed) | browser (Prompt 13) |
| 19 | Which compliance items are overdue or due soon? | Compliance → Due: Overdue or Due soon | browser (Prompt 9) |
| 20 | Which companies have no owner? | Companies → Owner: No owner | browser (Prompt 5) |

Any filtered list can be saved under a name with **Save view**. Only you see your saved views. Management can download the rows shown as CSV or Excel. Each download is recorded in Admin, History.

## What the box does not do

- It does not answer totals, such as "how much EI this year". Those are on the Monday dashboard, EI and Financials pages.
- It does not read dates such as "last March". Use a list's date filter.
- A first name shared by two people is not read as an owner. Type the full name.
