# Demo notes

Notes on `docs/reference/ECube_Workspace_Demo.html`, the SPOC's demo. It is the reference for modules, fields, stages and statuses. **Do not copy its styling or treat its numbers as real.** All of its data is hard-coded sample data.

## How the demo works

- A single HTML file. All data is hard-coded in the page. Nothing is saved, except personal tasks, which use the artifact host's `window.storage`.
- **Management section:** hidden until the logo is clicked three times and the PIN `1234` is entered. The PIN is stored in the page source and the unlock is a browser-side flag. This is not security; the real app uses login and database rules.
- The signed-in user is shown as "Harsh, Chief of Staff" (fixed).
- The header shows the screen title, a badge naming the screen's owners, the live date and an "Add entry" button. The button only works on the Weekly log.
- Clicking a record opens a detail panel that replaces the screen. A Back button returns to the screen.

## Navigation and owners shown in the header badge

| Section | Module | Badge (owners) |
|---|---|---|
| Workspace | CB and advisory BD | Shikha, Himani, Shankar |
| Workspace | SEM BD | Devangana |
| Workspace | Companies | All team |
| Workspace | Financials | All team |
| Management | Weekly log | Sree, Harsh |
| Management | Meetings | Sree, Harsh |
| Management | Statement of accounts | Sree, Harsh |
| Management | Investor conversations | Sree, Harsh |
| Management | Compliance | Harsh, Sree |
| Management | Candidates | Harsh, Sree |
| Management | EI tracker | Harsh, Sree |
| Management | Personal tasks | Harsh |

## Users

Sree, Harsh, Himani, Shikha, Shankar, Devangana, Lakshmi (7).
Avatar colours in the demo (for the design pass): Sree #7C3AED, Harsh #2563EB, Himani #D97706, Shikha #DC2626, Lakshmi #059669, Shankar #0891B2, Devangana #6B7280.
**Gap:** Lakshmi is missing from the People checkboxes in the add-entry form, although she appears in the log data.

## 1. CB and advisory BD

Kanban board with five stages: **Prospect, Discussion, Proposal, Active, Completed.** Completed cards are faded.
Card fields: company, sub-label (engagement name), one-line description, type tag, owner first name.
Types: **Bespoke, E-learning, Training, Partnership.**

| Stage | Company / engagement | Type | Owner |
|---|---|---|---|
| Prospect | ABG, Green products | Bespoke | Himani |
| Prospect | Grasim, Leadership | Bespoke | Shikha |
| Prospect | FICCI, Training | Training | Shikha |
| Discussion | Indorama | E-learning | Himani |
| Discussion | TSSC, New engagement | E-learning | Shankar |
| Proposal | Dalmia, Human rights | Bespoke | Himani |
| Proposal | Earth Inherited, ESG 1.0 | Partnership | Shikha |
| Active | Apollo Tyres | E-learning | Himani |
| Active | BSES, Ethics module | E-learning | Shankar |
| Active | Oxford Blavatnik | Partnership | Himani |
| Completed | Earth Inherited, Biodiversity | Bespoke | Himani |
| Completed | TSSC, Skill dev | E-learning | Shankar |

Six of these cards have no detail record, so clicking them does nothing: ABG, Grasim, FICCI, Indorama, TSSC New engagement, Earth Inherited ESG 1.0. On the SEM list, Brilliant Idea Planet has none either.

## 2. SEM BD

List with columns: **Company (with a description line), Country, Type (instrument), Size, Stage.**
Instruments: **Debt, Equity, Debt + equity.** Stages seen: **Prospect, Discussion, Active.** The full SEM stage list is not in the demo (confirm).

| Company | Description | Country | Instrument | Size | Stage |
|---|---|---|---|---|---|
| Concentrix / Uganda | Green bond, Sukuk + EU taxonomy | Uganda | Debt | $30M | Active |
| Jibu | Water access infrastructure | Kenya | Debt + equity | $19M | Discussion |
| Mufin Green Finance | Green lending portfolio | India | Debt | TBD | Discussion |
| Brilliant Idea Planet | Green equity listing | Multi | Equity | TBD | Prospect |

The detail records also show an **Exchange** field (for example "SEM, Mauritius").

## 3. Companies

A grid of cards: name, one line of context, a status tag. It shows only four companies: Apollo Tyres (Payment pending), Dalmia Bharat (Proposal sent), BSES Yamuna (CB Active), Concentrix / Uganda (SEM Active). There is no company record of its own: clicking a card opens one of the company's engagement records.
In the real app, Companies is a proper table and engagements link to it.

## Engagement detail (the "trail")

Opened from the CB, SEM, Companies and Meetings screens. Fields:

- **Status tag.** Values seen: Active, Proposal Sent, In Discussion, Completed. These differ from the stage names (Proposal / Proposal Sent, Discussion / In Discussion). The real app uses the stage names only.
- **Track:** free text such as "CB, e-learning" or "SEM, debt + equity". In the real app this is the track plus the type or instrument.
- **Value:** "Rs. 2.8L", "$25M", "TBD".
- **Summary:** one or two sentences.
- **Meta:** two to four label and value pairs. The labels vary by record: Owner, Delivered, Value, Payment, Country, Size, Exchange, Partner, Launch, Received, Delivery, Venue, Type, Contact, Predecessor. The real app maps these to fixed fields.
- **Next steps:** a list of {date text, action}. Date texts include "Sep 2026", "ASAP", "New BD" and "New engagement". The real app needs a real next action date, so these must be cleaned during import.
- **Conversation trail:** a list of {date (month only), label, who, note, done}, newest first.

Meetings and calls (Weekly team, Soma call, IVCA meeting) are also modelled as trail records in the demo.

## 4. Financials

Banner "Live from Google Sheets — updated 2 min ago". This is static text, and nothing is read from Sheets.

- KPI tiles: Revenue YTD Rs. 18.4L (↓ Rs. 1.6L vs budget); EBITDA YTD (Rs. 15.7L) (↓ Rs. 5.7L vs budget); Cash balance Rs. 4.2L (28 Aug 2026); Confirmed pipeline Rs. 32.0L (Bear scenario, FY27).
- Donut chart, revenue by business unit YTD: CB delivery Rs. 15.2L, Advisory Rs. 3.2L.
- Bar chart, monthly revenue actual against budget (Rs. L): Apr 3.5, May 1.5, Jun 6.0, Jul 1.2, Aug 6.2.
- List "Top confirmed revenue": TSSC Skill Development Rs. 5.5L (Completed, fully paid); Apollo Tyres NBS Rs. 2.8L (Invoice raised); Concentrix / Uganda Rs. 6.8L advisory, T1 received, T2 pending (Partial).

Payment statuses seen across the demo: Pending, Invoice raised, Partial, Fully paid. The brief uses **Pending, Part paid, Paid**.

## 5. Weekly log

- A scheduling bar: a text box, a microphone button and a Schedule button, with an "AI" label. In practice it uses simple keyword rules, not AI (see the parser section below).
- Week navigation: Monday to Friday, with previous and next arrows and Last week / This week / Next week buttons. Today is highlighted, and past entries are shown as done.
- Entry fields: type tag, title, note, people (avatars, up to four, then "+n").
- Types: **Meeting, Call, BD Call, Investor, Review, Planning, Internal.**
- Add-entry form fields: Type, Title (required), Date, Module (**CB, SEM, Advisory, Finance, Compliance, General**), Note, People (at least one required). Harsh is ticked by default.
- Log entries are not linked to engagements. Their detail view says "View engagement history in CB/Advisory BD or SEM BD".
- The sample data covers 10 to 28 August 2026.

### Scheduling parser (`parseLocally`)

- **Type is taken from keywords, in this order:**
  - "call" gives Call.
  - "bd", "pitch" or "follow up" gives BD Call.
  - "investor", "funder" or "fund" gives Investor.
  - "review" or "check" gives Review.
  - "plan" or "prep" gives Planning.
  - Anything else is Meeting.
  - Because "call" is checked first, "Investor call" becomes Call.
- **People:** names are matched case-sensitively. Harsh is always added.
- **Day:**
  - "today" and "tomorrow" are understood.
  - A weekday name means its next occurrence, never today.
  - Anything else falls back to today, silently.
- **Not handled:**
  - **Times.** "4pm" is ignored.
  - **Calendar dates** such as "20 Sep".
  - **Companies.**
  - **Confirmation.** The entry is saved straight away with no confirm step.

## 6. Meetings

A list. Each row has a month ("Aug 2026"), a title, a one-line description and attendee avatars: Weekly team review; Partnership call, Oxford Blavatnik; Network outreach call; Partner meeting, event planning. Clicking a row opens a trail record.

## 7. Statement of accounts

Banner: "FY27 actuals, Apr–Aug 2026, accrual basis".
A P&L table with columns Apr, May, Jun, Jul, Aug, Actual YTD, Budget YTD, Var. Rows:

- Revenue: CB revenue, Advisory, Total revenue.
- Cost of delivery: Direct costs, Gross profit.
- Operating expenses: Salaries, Prof. services, Travel, Employee reimb., Misc.
- EBITDA.

Costs are shown in brackets, and amounts use Indian grouping (15,20,000).

- Bank position card: Opening (1 Apr) Rs. 3,50,000; Equity raised +Rs. 80,00,000; Closing (28 Aug) Rs. 2,80,000.
- EI commitment card: Annual plan Rs. 60,00,000; Disbursed YTD Rs. 22,50,000; a progress bar showing 37.5%.

## 8. Investor conversations

A list. Each row has a left-hand label, a title, a note and a tag.

| Label | Name | Note | Tag |
|---|---|---|---|
| Closed | Strategic investor | Equity tranche received Q4 FY26 | Onboard |
| Closed | Rights issue, existing shareholders | Q1 FY27, all participated | Closed |
| Stalled | Overseas strategic partner | No response after follow-ups | Stalled |
| Active | Impact fund, funder list | Proposal and contacts expected soon | In progress |

The demo uses two status-like fields (label and tag). The brief uses one status: **In progress, Onboard, Stalled, Closed.**

## 9. Compliance

| Item | Detail | Status |
|---|---|---|
| TDS filing, Q1 FY27 | Apr–Jun 2026 | Filed |
| GST return, August 2026 | Due 20 Sep 2026 | Due soon |
| Statutory audit, FY26 | — | In progress |
| ROC annual filing | Due Sep 2026 | Pending |

Statuses seen: Filed, Due soon, In progress, Pending. In the real app, "Due soon" and "Overdue" are calculated from the due date, not stored.

## 10. Candidates

| Name | Role | Source | Stage |
|---|---|---|---|
| Ananya R. | ESG Analyst | LinkedIn referral, 3 years experience | Interview |
| Karan M. | Financial Analyst | Internal referral | Assessment |
| Pooja S. | Content and partnerships | Direct application | Review |

Stages seen: Review, Assessment, Interview. The brief adds Offer, Joined, Rejected.

## 11. EI tracker

Banner "Live from Google Sheets" (static).

- KPI tiles: Total commitment FY27 Rs. 60L; Disbursed YTD Rs. 22.5L (37.5% of annual plan).
- Disbursement log, each with the kind Actual: Investee A, Apr advance, Rs. 60,000; Investee B, May, Rs. 5,00,000; Investee B, Jul, Rs. 6,00,000; Investee B, Aug, Rs. 8,00,000.

## 12. Personal tasks

- Filters: All, To do, In progress, Done.
- Add form fields: title (required), priority (High, Medium, Low), tag (CB, SEM, Advisory, Finance, Compliance, General), due date, status (To Do, In Progress, Done).
- Clicking the checkbox cycles the status. The × button deletes for good (the real app archives instead).
- Sorting: Done items last, then by priority. Overdue dates are shown in red.
- Eight sample tasks, due 31 Aug to 15 Sep 2026.

## Numbers that disagree

Each of these needs one source and one owner in the data dictionary. **None should be loaded as real data.**

| # | Item | Where | Values | Notes |
|---|---|---|---|---|
| 1 | Cash balance on 28 Aug 2026 | Financials vs Statement of accounts | Rs. 4.2L vs Rs. 2.80L | Same date, different figures |
| 2 | Concentrix deal size | SEM list vs detail | $30M vs $25M | |
| 3 | Jibu deal size | SEM list vs detail | $19M vs $15M | |
| 4 | Concentrix owner | SEM badge vs detail | Devangana vs Sree | Badge may name the module owner, not the deal owner |
| 5 | EI disbursed YTD | EI tiles and SOA card vs EI log | Rs. 22.5L vs log total Rs. 19.6L | The log may be incomplete |
| 6 | August EBITDA | Statement of accounts | Shown Rs. 94,000; the rows add up to **Rs. 14,000** | Gross profit 4,80,000 minus opex 4,66,000 |
| 7 | EBITDA YTD (actual) | SOA, and Financials tile | Shown (Rs. 15,68,000); the rows add up to **(Rs. 16,48,000)** | Follows from #6. The Financials tile (Rs. 15.7L) inherits the error |
| 8 | EBITDA YTD (budget) | Statement of accounts | Shown (Rs. 10,00,000); the budget rows add up to **(Rs. 11,00,000)** | GP 14,00,000 minus opex 25,00,000 |
| 9 | EBITDA variance | SOA and Financials tile | Shown (5,68,000); should be **(5,48,000)** if #7 and #8 are corrected | |
| 10 | Bank position | Statement of accounts | 3.5L opening + 80L raised, closing 2.8L | About Rs. 80.7L out in five months. The EBITDA loss and EI disbursements explain about Rs. 36 to 39L. The rest is unexplained (investments? One Planet?) |
| 11 | Monthly revenue chart | Financials | Bars are not drawn to the labelled values; budget bars imply Rs. 5L a month vs SOA budget of Rs. 4L a month | Display only |
| 12 | BSES engagements | Companies vs CB board | "2 active engagements" vs one BSES card | |
| 13 | Dalmia status | Companies vs CB board | "1 active engagement" vs stage Proposal | |

## What the real app must add beyond the demo

- Real login and database rules in place of the PIN.
- Stored data (nothing is saved in the demo).
- Real dates on next actions and trail entries (the demo uses month text and "ASAP").
- Companies as their own records, with engagements linked to them.
- Times in scheduling, and a confirm screen before saving.
- Weekly log entries linked to engagements.
- Archive instead of delete.
