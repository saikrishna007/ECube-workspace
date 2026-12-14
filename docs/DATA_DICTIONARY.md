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
