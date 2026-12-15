# Data dictionary

What each table holds, in plain words. Every table also has the standard columns:

| Column | Meaning |
|---|---|
| `id` | Unique id, made by the database. |
| `created_at`, `updated_at` | When the row was added and last changed. Set by the database. |
| `created_by` | Who added the row. Set by the database; cannot be changed. |
| `deleted_at` | Empty for live rows. Set when the row is archived. Rows are never deleted. |

Every change to the tables below is also written to `audit_log` (changed fields only).

## companies (migration 006)

One row per organisation ECube works with or is talking to.

| Column | Type | Required | Meaning and rules |
|---|---|---|---|
| `name` | text | yes | Company name, up to 200 characters. Spaces are tidied before saving (no leading, trailing or double spaces). |
| `name_key` | text | made by the database | The name in lower case with every space removed. Must be unique across all companies, archived ones included, so "Sample Solar Co", "SAMPLE  solar co" and "SampleSolarCo" are the same company. An archived company is restored, not added again. |
| `sector` | text | no | Industry, free text up to 100 characters, e.g. Energy. The form suggests sectors already in use. |
| `notes` | text | no | Up to 5,000 characters. |
| `owner_id` | id of a person (`profiles`) | no | The person who looks after the company. Defaults to whoever adds it. Only management can choose someone else. |

**Who can do what:** everyone on the Workspace list reads all companies. Team members add companies they own and edit only their own. Management adds and edits any company and reassigns owners. Nobody can delete.

**Close matches:** `similar_companies(search, exclude)` returns up to five companies whose names are the same or close to what is being typed (trigram similarity of 0.3 or more, or one name containing the other). Archived companies are included and marked. It runs as the user, so it sees only what the user may read.

## contacts (migration 006)

People at a company.

| Column | Type | Required | Meaning and rules |
|---|---|---|---|
| `company_id` | id of a company | yes | The company this person works at. |
| `name` | text | yes | Up to 200 characters. |
| `role` | text | no | Job title, up to 200 characters. |
| `email` | text | no | Stored in lower case; must look like name@example.com. |
| `phone` | text | no | 6 to 25 characters: digits, spaces, + ( ) and - only. |
| `last_contacted_at` | date and time | no | When someone at ECube last spoke to this person. Entered by hand for now; the Weekly log will update it later. Cannot be in the future. |

**Who can do what:** everyone reads all contacts. Whoever may edit the company (its owner or management) adds, edits and archives its contacts. Nobody can delete.

**Review contacts:** a contact is listed for review when `last_contacted_at` is empty or older than the `contact_review_months` setting (6 by default). Contacts at archived companies are left out.

## company_summary (view, migration 006)

The company list. One row per company with the owner's name, the number of live contacts (`contact_count`) and the latest `last_contacted_at` among them. Counts are worked out when read, never stored. The view obeys each user's access rules.

## settings added in migration 006

| Key | Default | Meaning |
|---|---|---|
| `contact_review_months` | 6 | A contact not touched for this many months appears in Review contacts. |

## engagements (migration 007)

One row per deal, for both pipelines. `track` says which: `cb` (CB and advisory BD) or `sem` (SEM BD).

| Column | Type | Required | Meaning and rules |
|---|---|---|---|
| `company_id` | id of a company | yes | The client or issuer. |
| `track` | cb or sem | yes | Which pipeline. Cannot change after the engagement is added. |
| `name` | text | no | Short label shown under the company name, e.g. "Ethics module". Up to 120 characters. |
| `type` | text | no | CB only: bespoke, e_learning, training, partnership. |
| `stage_id` | id of a stage | yes | Must be a live stage of the same track. Change it with the Change stage button (see below). |
| `owner_id` | id of a person | yes | Defaults to whoever adds it. Only management can choose someone else. |
| `amount`, `currency` | number, INR or USD | no | ECube's fee or value. Both empty means not known yet. A rupee equivalent is shown using the `usd_inr` setting until exchange rates arrive. |
| `summary` | text | no | Up to 2,000 characters. |
| `next_action` | text | yes | The next step. Up to 300 characters. |
| `next_action_date` | date | no | When the next step is due. Shown as Overdue when past. |
| `delivery_date`, `payment_status` | date, text | no | CB only. Payment: pending, part_paid, paid. |
| `country`, `instrument`, `size`, `size_currency`, `exchange` | | no | SEM only. Instrument: debt, equity, debt_equity. Size is the mandate size, e.g. $30M. |
| `links` | list | no | Up to 20 links, each a name and an https:// address. |
| `last_touched_at` | date and time | made by the database | Moved forward by a stage change or by an activity dated today or earlier. Cannot be set by hand. |
| `snoozed_until`, `snooze_reason` | date, text | no | Both or neither. The end date must be between tomorrow and 90 days ahead. |

**Who can do what:** everyone reads all engagements. Team members add engagements they own and edit only their own. Management edits all and reassigns owners. Nobody can delete.

**Stage changes** go through `change_engagement_stage(engagement, stage, reason)`. Moving to an earlier stage needs a one-line reason; without one the database refuses, even for a direct update. Every stage change is written to the trail as an activity of type `stage_change`, with the reason as its note.

**History:** every edit is recorded in `audit_log`, except the automatic `last_touched_at` moves.

## activities (migration 007)

Calls, meetings and notes. On an engagement they form its conversation trail; the Weekly log and Meetings (migration 008) use the same table.

| Column | Type | Required | Meaning and rules |
|---|---|---|---|
| `engagement_id` | id of an engagement | no | Empty for activities not tied to a deal (for example a team stand-up in the Weekly log). |
| `type` | text | yes | meeting, call, bd_call, email, note, investor, review, planning, internal, or stage_change (written by the database). |
| `date` | date | yes | India date. Defaults to today. |
| `title` | text | yes | Up to 200 characters. |
| `note` | text | no | Up to 5,000 characters. |
| `people` | list of names | no | Who took part, up to 30. |
| `module_tag` | text | no | Which module it came from, e.g. cb or sem. |

**Who can read:** decided per row. An activity on an engagement, of any type except Investor, is readable by everyone (it is part of that deal's trail). Anything with no engagement, or of type Investor, is management only.
**Who can write:** team members add and edit activities only on engagements they own, and never of type Investor or without an engagement. Management can add and edit any activity.

**Touches:** an activity dated today or earlier moves its engagement's `last_touched_at` forward to the end of that day (India time), or to now if that is earlier. An old activity therefore does not make a deal look freshly worked, and a planned (future) one does not count.

## engagement_freshness (view, migration 007)

| Column | Meaning |
|---|---|
| `days_since_touch` | Whole India days since `last_touched_at`. |
| `freshness` | `fresh`, `ageing` (from `ageing_days`, 7), `stale` (from `stale_days`, 14), or `closed` for finished stages. A snoozed engagement is `fresh` up to and including its `snoozed_until` date. |
| `is_snoozed` | True while the snooze is running. |

Days change at midnight India time, not UTC. The rule itself is the function `freshness_of(...)`, which the database checks test around midnight.

## engagement_list (view, migration 007)

Every engagement column plus company name, owner name, stage name, position and whether it is finished, freshness, and `amount_inr` (the rupee equivalent; empty for dollar amounts until a rate is set). Used by the boards, lists and detail pages. Obeys each user's access rules.

## activities: columns added in migration 008

The Weekly log and Meetings use the same `activities` table as engagement trails, so an entry linked to an engagement shows in both places.

| Column | Type | Required | Meaning and rules |
|---|---|---|---|
| `start_time` | time of day | no | India local time, stored next to `date` (never as a UTC instant), so an 11 pm meeting stays on its own date. Meetings, calls and BD calls only. |
| `end_time` | time of day | no | Must be after `start_time`; needs a start time. Meetings and calls only. |
| `after_note` | text | no | Notes written after the meeting: what was agreed and what happens next. Up to 5,000 characters. Meetings and calls only. |

`module_tag` is now chosen in the Weekly log form: general, cb, sem, financials, investors, compliance, candidates or ei.

## activity_list (view, migration 008)

Every activity with the engagement, company and people names a list needs. Rows follow the per-row rules of `activities`.

| Column | Meaning |
|---|---|
| `company_name`, `engagement_name`, `track` | The linked engagement, if any. |
| `responsible_id`, `responsible_name` | Who should write it up: the engagement owner, or for an activity with no engagement, whoever logged it. |
| `is_meeting` | Meeting, call or BD call. |
| `is_past` | The meeting is over (its end time, or its start time, or the end of its day, has passed in India time). |
| `needs_notes` | A meeting that was planned ahead (logged before it began), is over, has no `after_note`, and is no older than `meeting_notes_days`. An activity logged after it happened is already the record, so it never needs notes. |

Helper functions: `activity_starts_at(date, start_time)` and `activity_ends_at(date, start_time, end_time)` turn an India date and time into an instant.

## tasks (migration 008)

Personal to-do lists. Every user has one.

| Column | Type | Required | Meaning and rules |
|---|---|---|---|
| `owner_id` | id of a person | yes | Always the person who added it. Cannot be handed to someone else. |
| `title` | text | yes | Up to 200 characters. |
| `priority` | text | yes | high, medium (default) or low. |
| `status` | text | yes | todo (default), in_progress or done. |
| `due_date` | date | no | India date. |
| `tag` | text | no | One short word, up to 30 characters, to group tasks. |
| `done_at` | date and time | no | Set by the database when the status becomes done; cleared if it moves back. Cannot be set by hand. |

**Who can read:** each member reads only their own tasks. Management reads everyone's.
**Who can write:** each member adds and edits only their own. Management cannot change other people's tasks. Archive with `deleted_at`; no hard deletes.

## task_list (view, migration 008)

Tasks with `owner_name`, `is_mine`, `due_state` (overdue, today or later, in India time; empty for done tasks or tasks with no date) and `days_overdue`.

## Today panel views (migration 008)

| View | What it lists |
|---|---|
| `today_tasks` | Tasks not done, due today or earlier. |
| `today_stale_engagements` | Engagements whose freshness is `stale`, not archived. |
| `today_meetings_without_notes` | Activities where `needs_notes` is true, on engagements that are not archived. |

Each has `person_id`, `person_name` and `is_mine`. Today shows the `is_mine` rows; the management "Whole team" view shows them all. Each view still follows its table's access rules.

## Setting added in migration 008

| Key | Default | Meaning |
|---|---|---|
| `meeting_notes_days` | 14 | How many days back Today looks for meetings that still need notes. |

## audit_log changes in migration 009

The action list adds `reassign`. Each Reassign owner run writes one summary row: `table_name` is `reassign`, `record_id` is the person the records came from, and `new_values` holds `owner_id` (who received them), `companies` and `engagements` (how many moved). Each moved record also gets its own `update` row.

## audit_list (view, migration 009)

`audit_log` with `changed_by_name`. It follows the audit_log access rule (management only).

## allowed_users rules added in migration 009

| Rule | Message code |
|---|---|
| The Gmail address cannot change after adding. | `ECUBE_EMAIL_FIXED` |
| At least one person with access must be in management. | `ECUBE_LAST_MANAGER` |
| The name cannot be blank. | constraint `allowed_users_name` |

A name change also updates `profiles.name`.

## settings checks added in migration 009

| Key | Allowed values |
|---|---|
| `stale_days`, `ageing_days`, `due_soon_days`, `meeting_notes_days` | Whole numbers from 1 to 365. `ageing_days` must be fewer than `stale_days`. |
| `contact_review_months` | Whole numbers from 1 to 60. |
| `usd_inr` | Empty, or more than 0 and less than 1,000. |
| `ei_annual_commitment` | Empty, or 0 or more (rupees). |
| `ai_enabled` | true or false. |

Wrong values are refused with `ECUBE_SETTING_VALUE` or `ECUBE_SETTING_AGEING_STALE`.

## archived_records (view, migration 009)

| Column | Meaning |
|---|---|
| `table_name` | companies, contacts, engagements or activities (automatic stage-change entries are left out). |
| `id` | The archived record. |
| `label` | Its name, as shown in the list. |
| `detail` | Extra context: a company's sector, a contact's company, an engagement's track, an activity's type and date. |
| `deleted_at` | When it was archived. |
| `archived_by`, `archived_by_name` | Who archived it, from the latest archive entry in history. |

Each row still follows its table's access rules.

## Reassign functions (migration 009)

| Function | What it does |
|---|---|
| `reassign_counts(person)` | How many companies and engagements the person owns, archived ones included. Management only. |
| `reassign_owner(from_person, to_person, expected_total)` | Moves them all to `to_person` in one step. Refused unless the caller is management, the two people differ, the receiver has access, and the total still equals `expected_total`. |

Messages: `ECUBE_REASSIGN_NOTHING`, `ECUBE_REASSIGN_COUNT_CHANGED`, `ECUBE_REASSIGN_PEOPLE`, `ECUBE_REASSIGN_TARGET`. Contacts follow their company. Personal tasks are not moved.

## feedback (migration 009)

| Column | Type | Meaning |
|---|---|---|
| `id` | uuid | Key. |
| `page` | text, up to 500 characters | The page address it was sent from. |
| `message` | text, 1 to 2,000 characters | What the person wrote. |
| `status` | `new` or `done` | Set by management. |
| `created_by`, `created_at`, `updated_at`, `deleted_at` | | Standard columns. `created_by` is set by the database. |

Access: every member can send feedback and read their own. Management reads all and changes the status. The page and message cannot be edited (`ECUBE_FEEDBACK_FIXED`). Changes are recorded in history.

## feedback_list (view, migration 009)

`feedback` with `sent_by_name`.

## import_batches (migration 010)

The import log: one row per load from the import screen.

| Column | Type | Meaning |
|---|---|---|
| `id` | uuid | Key. Records added by the load carry it in `import_id`. |
| `kind` | text | `companies`, `contacts`, `cb_engagements` or `sem_engagements`. |
| `file_name` | text, up to 255 characters | The file that was loaded. |
| `row_count` | integer | Rows in the file. |
| `status` | `loaded` or `undone` | Set to `undone` by `undo_import`. It cannot go back. |
| `undone_at` | timestamptz | When it was undone. |
| `created_by`, `created_at`, `updated_at`, `deleted_at` | | Standard columns. |

Access: management only. Kind, file name and row count cannot change (`ECUBE_IMPORT_FIXED`). Changes are recorded in history.

## import_id (migration 010)

`companies`, `contacts` and `engagements` gain `import_id`, the load that added the record (empty for records added by hand). Only `import_rows` can set it, and it never changes (`ECUBE_IMPORT_ID_FIXED`).

## import_list (view, migration 010)

`import_batches` with `created_by_name`, `added_count` (records the load added) and `live_count` (those not archived).

## Import functions (migration 010)

| Function | What it does |
|---|---|
| `import_rows(kind, file_name, rows, dry_run)` | Management only, runs as the caller. `rows` is the cleaned rows from the import screen, each with its spreadsheet `row` number. With `dry_run` true, it returns `{errors, warnings}` and changes nothing. With `dry_run` false, it refuses if there are any errors (`ECUBE_IMPORT_HAS_ERRORS`); otherwise it adds every row in one transaction and returns `added` and `batch_id`. Up to 2,000 rows. |
| `import_check(kind, rows)` | The database checks behind the dry run. Management only. |
| `undo_import(batch, expected_total)` | Archives the live records of a load and marks it undone. Refused if the count has changed (`ECUBE_IMPORT_COUNT_CHANGED`), if it was already undone, or, for a companies load, while contacts or engagements under those companies are live (`ECUBE_IMPORT_HAS_CHILDREN`). |
| `import_owner(owner_email)` | The person an email names, if they have signed in and still have access. |

Codes the database check reports:

| Code | Blocks the load? | Meaning |
|---|---|---|
| `company_exists`, `company_archived` | yes | The company is already there (name compared ignoring case and spaces). |
| `company_missing`, `company_is_archived` | yes | A contact or engagement names a company that is not there, or is archived. |
| `contact_exists` | yes | Same name or email at that company. |
| `engagement_exists` | yes | Same company, pipeline and engagement name. |
| `stage_unknown` | yes | Not an active stage of that pipeline. |
| `owner_unknown` | yes | Not someone who can sign in, or they have not signed in yet. |
| `company_similar` | no | A close company name is already there. |

When an engagement row has `last_activity_date`, `last_touched_at` is set to the end of that day, India time.

## Indexes (migration 011)

Every link column (`created_by` on each table, and the others already present) has an index. Three more serve filtered lists: `tasks (owner_id, due_date)` and `engagements (track, stage_id)` for live records, and `audit_log (table_name, changed_at desc)`.

## Access rules and engagement_list (migration 012)

The access rules are unchanged in meaning; they are rewritten so each check runs once per query. `engagement_list` works out freshness directly instead of joining `engagement_freshness`, keeps the same columns in the same order, and adds `import_id` at the end.

## Management modules (migration 013)

All four tables are **management only**: the team can read, add, change and archive none of them, and every view below also checks for management, so no view can show the team what its table hides. No delete; archive with `deleted_at`. Every change is in the history (`audit_log`).

### investor_conversations

| Column | Type | Notes |
|---|---|---|
| `name` | text | Required, up to 200 characters. |
| `type` | text | Free text, e.g. Strategic, Impact fund. Up to 100. |
| `status` | text | `in_progress`, `onboard`, `stalled` or `closed`. |
| `notes` | text | Up to 5,000. |
| `owner_id` | uuid | A person (profiles). Defaults to whoever adds it. |
| `last_contacted_at` | timestamptz | Set from the form or with Contacted today (midday India time on that day). |

### candidates

| Column | Type | Notes |
|---|---|---|
| `name` | text | Required, up to 200. |
| `role`, `source` | text | Free text, up to 200 each. |
| `stage` | text | `review`, `assessment`, `interview`, `offer`, `joined` or `rejected`. |
| `notes`, `owner_id` | | As above. |

### compliance_items

| Column | Type | Notes |
|---|---|---|
| `title` | text | Required, up to 200. |
| `authority`, `period` | text | Free text, up to 200 and 100. |
| `due_date` | date | Optional. |
| `status` | text | `pending`, `in_progress` or `filed`. |
| `source_url` | text | Must start with http:// or https://, up to 500. |
| `notes`, `owner_id` | | As above. |
| `last_checked_at` | timestamptz | When the source was last looked at. Set with Mark as verified; an automatic checker (roadmap) would set only this. |
| `last_verified_by`, `last_verified_at` | uuid, timestamptz | Who confirmed the details against the source, and when. Stamped by the database (`compliance_verify_stamp`): any change to `last_verified_at` records the signed-in person and the current time; nobody can write another name or time. |

### ei_disbursements

| Column | Type | Notes |
|---|---|---|
| `investee` | text | Required, up to 200. |
| `month` | date | Always the first of the month. |
| `amount` | numeric(14,2) | Above zero. |
| `currency` | text | `INR` (default) or `USD`. |
| `kind` | text | `actual` or `planned`. |
| `notes` | text | Up to 2,000. |

### Views and functions

| Name | What it gives |
|---|---|
| `investor_list`, `candidate_list` | The table plus `owner_name`. |
| `compliance_list` | The table plus `owner_name`, `verified_by_name`, `days_left` (due date minus today, India time) and `due_state`. |
| `compliance_due_state(due, status, today, soon_days)` | `filed` for filed items; `no_date`; `overdue` when the due date has passed; `due_soon` from today up to `soon_days` ahead (setting `due_soon_days`, 14); otherwise `later`. |
| `ei_list` | Payments plus `fy_start` (first year of the April–March year) and `amount_inr` (dollars at the `usd_inr` setting; empty when no rate is set). |
| `ei_summary` | One row for this financial year: `commitment` (setting `ei_annual_commitment`), `disbursed` (sum of Actual), `planned`, `percent_disbursed`, `missing_rate` (dollar payments left out for lack of a rate), `actual_count`. Archived payments do not count. |
| `ei_monthly` | Twelve rows, April to March of this financial year, with `actual` and `planned` totals in rupees. |
| `fy_start_year(date)` | 2026 for any day from 1 Apr 2026 to 31 Mar 2027. |

`archived_records` now also lists the four new kinds. `reassign_counts` returns `investors`, `candidates` and `compliance` as well, and `reassign_owner` moves those records too.

The setting `ei_annual_commitment` is now readable by management only.

## Finance snapshots and exchange rates (migration 014)

Finance figures come from the finance owner's Google Sheets as CSV uploads. Each upload is a **snapshot**; older ones are kept. Screens use the newest live snapshot of each sheet (latest financial year, then latest snapshot date, then latest upload). The column layouts follow the SPOC's demo until the real sheets are shared (see `docs/DATA_LOADING.md`).

**Access.** Financials snapshots: every member reads them. Statement of accounts snapshots: management only, from the table and from every view (each repeats the management check). Only management uploads, and an upload is never edited, only taken out of use (`deleted_at`) or used again. Exchange rates: every member reads; management adds and archives.

**Signs and totals.** Costs are entered as positive numbers and stored that way; the views make them negative (`signed`). Gross profit, EBITDA, year to date and variance are worked out by the views and never stored. Variance is actual minus budget on signed figures, so a negative variance is always worse than budget. Year to date is April to the last month with an actual revenue or cost figure (`through_no`), for actual and budget alike.

### sheet_snapshots

| Column | Type | Notes |
|---|---|---|
| `source` | text | `financials` or `statement_of_accounts`. |
| `fy_start` | integer | First year of the April–March year (2026 for FY27). |
| `as_of` | date | The date the sheet's figures are correct to. Not in the future, not before the year starts, at most a year after it ends. Actual figures for later months are refused. |
| `rows` | jsonb | The sheet, one object per row: `group`, `name`, `type`, `value`, `months` (12 numbers or nulls, April first). Checked by `snapshot_rows_problem`. |
| `file_name` | text | The uploaded file's name. |
| `is_sample` | boolean | Marked as test figures at upload; screens then show a warning. |
| `fetched_at`, `uploaded_by` | timestamptz, uuid | Set by the database at upload, whatever is sent. |

Rows by sheet:

| Sheet | group | name | type | value | months |
|---|---|---|---|---|---|
| Statement of accounts | `revenue`, `cost_of_delivery`, `operating_expenses` | the line, e.g. Salaries | `actual` or `budget` | — | zero or more |
| Statement of accounts | `bank` | `opening_balance`, `equity_raised` or `closing_balance` | `actual` | — | balances may be negative; equity raised zero or more |
| Financials | `revenue` | business unit | `actual` or `budget` | — | zero or more |
| Financials | `ebitda` | — | `actual` or `budget` | — | signed (a loss is negative) |
| Financials | `cash_balance` | — | `actual` | — | month-end balance |
| Financials | `confirmed_pipeline` | scenario, e.g. Base | — | one figure | — |
| Financials | `deal` | company, as named in the Workspace | engagement name, or empty | rupees | — |

Totals such as "Total revenue", "Gross profit" or "EBITDA" are refused as Statement of accounts lines: the Workspace works them out.

### fx_rates

| Column | Type | Notes |
|---|---|---|
| `rate_date` | date | Not in the future. One live rate per day. |
| `base`, `quote` | text | `USD` and `INR` only, for now. |
| `rate` | numeric(12,4) | Rupees per US dollar, above 0 and below 1,000. |
| `source` | text | Where it is from, up to 120 characters. Defaults to "Entered by hand". |
| `fetched_at` | timestamptz | Set by the database. A saved rate is never edited: archive it and add the right one. |

### Views and functions

| Name | Who | What it gives |
|---|---|---|
| `fx_current` | all | One row: `rate` (newest stored rate, else the `usd_inr` setting), `source` (`rates` or `setting`) and `as_of` (the rate's date, or when the setting last changed). `engagement_list.amount_inr` and `ei_list.amount_inr` now use it. |
| `snapshot_current` | all (team: Financials only) | The snapshot in use for each sheet, with `through_no`/`through_month`, `age_days`, `stale_days` (setting `snapshot_stale_days`, 35) and `is_stale`. |
| `snapshot_values` | all (team: Financials only) | Every filled cell of the current snapshots, with `month` and `signed`. |
| `financials_summary` | all | Revenue and EBITDA year to date (actual, budget, variance), full-year revenue budget, latest cash balance and its month, confirmed pipeline and its scenario. |
| `financials_monthly` | all | Twelve months: revenue and EBITDA, actual and budget. |
| `financials_units` | all | Revenue by business unit, year to date. |
| `financials_deals` | all | Confirmed deals listed in the sheet. |
| `soa_lines` | management | Each line: `actual_months`, `budget_months`, `ytd_actual`, `ytd_budget`, `full_year_budget`, `variance` (signed). |
| `soa_totals` | management | The same for `total_revenue`, `total_cost_of_delivery`, `gross_profit`, `total_operating_expenses` and `ebitda`. |
| `soa_bank` | management | Opening balance, equity raised up to the latest closing month, closing balance and month, and `other_movement` (closing less opening less equity raised). |
| `finance_mismatches` | management | Figures that disagree: Financials cash against the bank closing balance, total revenue and EBITDA (actual and budget) by month, when both snapshots are for the same year; and each Financials deal against the matching engagement's rupee amount (`deal`, or `deal_not_found`, `deal_many`, `deal_no_amount`). |
| `figures_disagree(a, b)` | | True when both are present and differ by a rupee or more after rounding to the rupee. |
| `snapshot_rows_problem(source, rows, fy, as_of)` | | The database's own check of an upload's rows; null when fine. |

New setting `snapshot_stale_days` (35): Financials and Statement of accounts show a warning when their snapshot is older.

## Monday review (migration 015)

No new tables. One view per dashboard widget, all **management only** (each checks `is_management()` and runs with the reader's access). Every view has `last_updated`: the newest change to the records behind it (for sheets, when the file was loaded). Views marked "by year" have `fy_start`, the April the financial year starts in.

| View | By year | One row per | What it gives |
|---|---|---|---|
| `dash_pipeline_by_stage` | no | stage (both tracks, empty stages too) | `deal_count`, `value_inr`, `no_amount_count`, `no_rate_count`, `usd_count`, `usd_amount`, `usd_value_inr`; per track `track_open_count`/`track_open_value_inr` (stages other than Completed); for both tracks `all_usd_count`, `all_usd_amount`, `all_usd_value_inr`, `all_no_rate_count`, `all_no_amount_count`; the rate used (`usd_inr`, `rate_source`, `rate_as_of`). |
| `dash_deals_needing_action` | no | live deal in an open stage that is stale or past its next-step date | `is_stale`, `is_overdue`, `days_overdue`, `days_since_touch`, owner, stage; per track `track_stale_count`, `track_overdue_count`. |
| `dash_overdue_tasks` | no | person with an open task due before today | `overdue_count`, `high_count`, `oldest_due_date`, `most_days_overdue`, `total_overdue`. |
| `dash_revenue_budget` | yes | month of the newest live Financials sheet for each year | `revenue_actual`, `revenue_budget`, `through_no`, `ytd_actual`, `ytd_budget`, `ytd_variance` (actual minus budget), `full_year_budget`, the file, its date and `is_sample`. |
| `dash_cash` | yes | year with a live Financials sheet | `cash_balance` and `cash_month` (latest month-end in the sheet), the file, its date and `is_sample`. |
| `dash_ei_plan` | yes | month, from last year (or the first payment) to this year (or the last payment) | `actual`, `planned` (rupees); per year `fy_actual`, `fy_planned`, `fy_percent_paid`, `fy_usd_count`, `fy_no_rate_count`; `commitment` and the rate used. |
| `dash_compliance` | no | authority with something overdue or due soon | `overdue_count`, `due_soon_count`, `first_due_date`, `total_overdue`, `total_due_soon`, `soon_days`. |

## Search, saved views and export (migration 016)

### saved_views

A person's named set of list filters. Each person sees and changes only their own. No delete: removing a view sets `deleted_at`.

| Column | Type | Notes |
|---|---|---|
| `id` | uuid | |
| `user_id` | uuid | The owner; set to the signed-in person. |
| `page` | text | The list's address, e.g. `/cb`. |
| `name` | text | 1 to 60 characters, unique per person and list (ignoring case). |
| `query` | text | The filters as they appear in the address, e.g. `owner=…&freshness=stale`. Up to 1,000 characters. |
| `created_at`, `updated_at`, `created_by`, `deleted_at` | | Standard. |

### Functions

| Function | Who | What it does |
|---|---|---|
| `search_all(q)` | signed-in members | Searches companies, contacts, deals, activities and notes, investor conversations, candidates and compliance, with the reader's own access. Returns `kind`, `id`, `title`, `detail`, `snippet`, `track`, `link_id`, `on_date` and `rank`, at most 25 per kind. Needs 2 to 100 characters. |
| `export_rows(list, ids, file_format, filters)` | management only | Returns the given rows of a list's view (in the order given, at most 20,000) and records the export. Lists: companies, cb, sem, tasks, activities, investors, candidates, compliance, ei. |
| `log_export(...)` | management only | Writes the history entry for an export (`audit_log`, table `export`, action `export`, with list, format, rows and filters). |

Trigram indexes support the search on company, contact, deal, activity, investor, candidate and compliance names and text.

