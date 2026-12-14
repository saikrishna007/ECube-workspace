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

Calls, meetings and notes. On an engagement they form its conversation trail; later the Weekly log will use the same table.

| Column | Type | Required | Meaning and rules |
|---|---|---|---|
| `engagement_id` | id of an engagement | no | Empty for activities not tied to a deal (Weekly log, later). |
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
