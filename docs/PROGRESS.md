# Progress

Each prompt from the prompt pack adds a line under Done, records decisions, and updates Open issues.

## Done

- **Prompt 0 (14 Dec 2026):** Added `docs/PROJECT_BRIEF.md`, `CLAUDE.md`, this file and `docs/DEMO_NOTES.md`. Copied the SPOC's demo into `docs/reference/`. No application code.

## Decisions

- **Platform:** Option 1 from the midterm report. React, Vite and TypeScript with Supabase, hosted on Cloudflare Pages, built with Claude Code, on a zero-cost set-up.
- **Sign-in:** ECube has no Google Workspace and uses personal Gmail accounts. Google sign-in with an External consent screen and basic scopes only (openid, email, profile). `allowed_users` is the only gate.
- **Account ownership:** a dedicated admin Gmail account owns GitHub, Supabase, Cloudflare and Google Cloud, with two-step verification and a second co-owner. Finance sheets and backups live in Drive folders owned by that account.
- **Leavers:** remove from `allowed_users`, revoke sessions, reassign records. All three are supported from the admin screen.
- **Activities access is per row.** Engagement-linked, non-Investor activities are readable by all users. Unlinked and Investor activities are management only. The Weekly log and Meetings screens are management only.
- **Personal tasks for every user.** Each user sees only their own; management can read all.
- **Import:** a management-only import screen in the app with a dry run, using the user's session. No Node script with tokens or keys.
- **Export:** buttons for management only. Treated as convenience, not a security control.
- **PWA:** the app shell is cached; data is not cached offline in version 1. Caches are cleared on sign-out.
- **Backup:** Export all to Excel, saved weekly to the admin-owned Drive folder, with a monthly restore test. No database dumps in GitHub Actions artifacts.
- **Scope:** AI features (Prompts 20 to 22) and the outside watcher (Prompt 24) go in the roadmap section of the final report, not into this build.

## Open issues

### Decisions needed from the SPOC

1. Final user list, roles, and each person's exact Gmail address.
2. Whether Financials is visible to the team or management only.
3. The SEM stage list (the demo shows Prospect, Discussion, Active only).
4. The stale and ageing thresholds (14 and 7 days suggested) and the compliance "due soon" window (14 days suggested).
5. Which demo numbers are right. See "Numbers that disagree" in `docs/DEMO_NOTES.md`, which lists 13 items, including arithmetic errors in the statement of accounts.
6. The column layouts of the Google Sheets behind Financials, Statement of accounts and the EI tracker.
7. Which data may be loaded, when, and who approves each cleaned file.
8. Who owns the admin Gmail account, who is the backup owner, and who maintains the app after handover.
9. Data retention and what notice contacts need under the DPDP Act, 2023.
10. Twenty real scheduling sentences for the parser tests (Prompt 15).
11. Five questions Sree and Harsh ask in the Monday review (Prompt 13).

### Team decisions

12. **Repository visibility.** `saikrishna007/ECube-workspace` is currently **public**. The demo and these notes contain client names, deal sizes and a P&L. Make the repo private before pushing them, and transfer it to the admin account at handover.
13. **Design timing.** The pack leaves styling to the end (Prompt 99). The SPOC designed the demo's look, so an unstyled app may read as a step backwards in reviews. Option: put the demo's design tokens in `src/ui/` early, while keeping design separate from logic.
14. **Supabase free-plan pause.** The free database pauses after 7 days without use, and the pilot runs over the holidays (15 to 31 Dec). Option: bring forward the daily exchange-rate job (Prompt 23); its daily write also keeps the database awake.
15. **Timeline.** Release 1 was due 6 Dec, Release 2 is due 14 Dec, and handover is 10 Jan 2027. The proposed plan:

    | Dates | Prompts |
    |---|---|
    | 14 to 20 Dec | 0 to 6 |
    | 21 to 27 Dec | 7 to 10 (Release 1; pilot starts) |
    | 28 Dec to 3 Jan | 11, 12, 13, 15, 16 |
    | 4 to 10 Jan | 14, 17, 18, 19, 23, 25 |

### Environment notes

16. The build session cannot reach Supabase or Cloudflare. Migrations are tested against a local Postgres with a stand-in for Supabase's `auth` schema. Creating the projects, applying migrations and deploying are manual steps for the team.
