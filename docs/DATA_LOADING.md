# Loading data from CSV files

How companies, contacts and engagements get into the workspace from ECube's trackers.

**Never load real data into the live project until ECube has signed off.** On the test project, use the sample files only.

## What can be loaded

| File | Template | What each row is |
|---|---|---|
| Companies | `docs/templates/companies.csv` | One company. |
| Contacts | `docs/templates/contacts.csv` | One person at a company already in the workspace. |
| CB and advisory engagements | `docs/templates/cb_engagements.csv` | One CB engagement for a company already in the workspace. |
| SEM engagements | `docs/templates/sem_engagements.csv` | One SEM mandate for a company already in the workspace. |

Load in this order: companies, then contacts and engagements. A row that names a company not yet in the workspace is refused.

The templates hold the exact column names and nothing else. The same templates can be downloaded from the import screen. Sample files are in `docs/templates/samples/`: `sample_*.csv` files load cleanly, and `broken_*.csv` files show what the checks catch.

## Columns

Required columns are in bold. Dates are written `2026-12-31` or `31 Dec 2026`. Dates like `03/04/2026` are refused, because India and the US read them differently. Amounts are digits, with or without commas (`300000` or `3,00,000`), and need a currency: `INR` or `USD`. Leave a cell empty when the value is not known; "TBD" is refused.

**Companies:** **name**, sector, notes, owner_email.
- If owner_email is empty, the company has no owner, and only management can edit it.

**Contacts:** **company_name**, **name**, role, email, phone, last_contacted (a past date).

**CB engagements:** **company_name**, name, type, **stage**, **owner_email**, amount, currency, **next_action**, next_action_date, delivery_date, payment_status, summary, last_activity_date.
- type: Bespoke, E-learning, Training or Partnership.
- payment_status: Pending, Part paid or Paid.

**SEM engagements:** **company_name**, name, **stage**, **owner_email**, country, instrument, size, size_currency, exchange, amount, currency, **next_action**, next_action_date, summary, last_activity_date.
- instrument: Debt, Equity or Debt + equity.
- size is the mandate size, for example a $30M bond. amount is ECube's own fee.

Rules that apply to every engagement file:
- **stage** is a stage name exactly as the board shows it, in any letter case.
- **owner_email** must belong to someone who can sign in and **has signed in at least once**. Ask every owner to sign in before an import.
- **last_activity_date** sets freshness. Leave it empty and the engagement counts as touched on the day of the import, so it shows as fresh. Fill it in from the tracker so stale work shows as stale.
- **Cleaning tracker text:** next steps in the trackers sometimes carry text instead of a date ("ASAP", "Sep 2026"). Put the action in next_action and a real date, or nothing, in next_action_date.

## Steps

1. **Prepare.** Copy the tracker's rows into the template in Google Sheets or Excel. Keep the first row exactly as it is. Save or download as CSV (comma separated, UTF-8).
2. **Approve.** The SPOC (or whoever ECube names) checks the cleaned file and confirms in writing that it may be loaded, and into which project. Keep that confirmation with the file.
3. **Check on your computer (optional).** Run `npm run import:check -- companies path/to/file.csv`, and use `contacts`, `cb_engagements` or `sem_engagements` for the other files. This reads the file only: it does not sign in, send anything or change data. It cannot check against data already in the workspace.
4. **Check in the workspace.** Sign in as management, open Admin, then Import. Choose what is in the file, then choose the file. The workspace checks it and changes nothing:
   - **Must fix** problems block the load: missing or wrong values, rows repeated in the file, companies or engagements already in the workspace, unknown stages or owners.
   - **Look at** items do not block it: a column not in the template (ignored), or a company name close to one already there. Check that it is really a different company.
5. **Fix and repeat.** Fix the rows marked Must fix in the spreadsheet, save as CSV again, and choose the file again.
6. **Load.** When no problems remain, press Load and confirm. Every row goes in together, or none does. Each record's history shows it was added by you, and the load is listed under Past imports.
7. **Check.** Open the boards and lists and spot-check a few records against the tracker.
8. **After a large load (several hundred rows or more),** open the project's SQL editor and run `analyze;` once. It refreshes the database's statistics so lists stay fast. It reads data only and changes nothing.

Loading the same file twice is safe: the second time, every row is reported as already in the workspace, and nothing loads.

## Undoing an import

Under Past imports, press **Undo import** on the load. The confirmation names how many records will be archived. Nothing is deleted; single records can be restored from Admin, Archived records.

- Undo in reverse order. The workspace refuses to undo a companies load while contacts or engagements under those companies are still live, so undo those loads first.
- Changes made to imported records after the load (for example a new stage or an activity) stay in each record's history. Undo archives the records with those changes.
- An undo cannot be reversed as a whole. Restore records one by one if needed.

## Who can do this, and how it signs in

Only management can check, load or undo, and only from the import screen while signed in. The load runs as that person, so every database rule still applies. No key or token is used outside the browser. The service role key is never used.

| Option | Decision |
|---|---|
| Import screen in the app, using the signed-in person's session | **Chosen (15 Dec 2026).** Rules apply, nothing to copy or store. |
| Node script with a pasted sign-in token | Not built. Tokens would sit in terminal history. |
| Node script with the service role key | Not built. It bypasses every rule. |

The Node script in `scripts/import/` only does the offline check in step 3.

## Limits

- Up to 2,000 rows and 2 MB per file. Split larger files.
- Only new records are added. Updating existing records from a CSV is not supported; edit them in the workspace.

## Finance sheets (Financials and Statement of accounts)

Management uploads these on **Admin, Finance uploads**. They are not imports of records: each upload is saved whole as a dated snapshot, older snapshots are kept, and screens use the newest one.

**The layouts below follow the SPOC's demo.** The finance owner has not shared the real sheets yet. When they do, the layout (and `src/modules/finance/rules.ts`, migration checks and templates) will be changed to match. Until then, the checks refuse any file whose columns differ, and say which column.

Templates: `docs/templates/statement_of_accounts.csv` and `docs/templates/financials.csv` (also downloadable on the upload screen). Samples in `docs/templates/samples/`: `sample_statement_of_accounts.csv` and `sample_financials.csv` (made-up figures, actuals to November 2026) load cleanly; `broken_statement_of_accounts.csv` (a column named July) and `broken_statement_of_accounts_rows.csv` (a total row and a negative cost) show what the checks catch.

### Statement of accounts columns

`section, line, type, apr, may, jun, jul, aug, sep, oct, nov, dec, jan, feb, mar`

- **section**: `revenue`, `cost_of_delivery`, `operating_expenses` or `bank`.
- **line**: the line's name, e.g. Salaries. For bank: `opening_balance` (in the April column), `equity_raised` (by month) or `closing_balance` (month-end).
- **type**: `actual` or `budget`. Bank lines are `actual`.
- **Months**: rupees, with or without commas (1,20,000 or 120000). Leave a month empty when there is no figure. **Enter costs as positive numbers**: the Workspace shows them in brackets and takes them away.
- Leave out totals (Total revenue, Gross profit, EBITDA): the Workspace works them out.

### Financials columns

`measure, name, type, value, apr, … , mar`

| measure | name | type | value | months |
|---|---|---|---|---|
| `revenue` | business unit | `actual` or `budget` | empty | rupees |
| `ebitda` | empty | `actual` or `budget` | empty | rupees, a loss as -5,000 or (5,000) |
| `cash_balance` | empty | `actual` | empty | month-end balance |
| `confirmed_pipeline` (one row) | scenario, e.g. Base | empty | rupees | empty |
| `deal` | company, as named in the Workspace | engagement name, or empty if the company has one engagement | rupees | empty |

### Steps

1. Export the sheet as CSV (File, Download, Comma separated values).
2. On Admin, Finance uploads, choose the sheet, the financial year and the snapshot date (the date the figures are correct to).
3. Tick "These are test figures" only for made-up files. Screens then warn about them.
4. Choose the file. The check runs at once; nothing is saved. Each problem names its row and column, e.g. "Column 7 should be 'jul' but is 'July'." Fix the sheet, export again and choose the file again.
5. When there are no problems, press Load snapshot and confirm.
6. Wrong file? In Past uploads, press Take out of use; the screens go back to the newest snapshot left. Use again brings it back.
