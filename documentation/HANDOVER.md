# Handover — 6 December 2026

Earlier: [30 November 2026](./history/HANDOVER-2026-11-30.md).

## Summary

Subphases 0–13 of [the plan](./PHASE_1_PLAN.md) are built. Up to `2db21c7` they are merged into `main` on the fork, with CI green; 0–9 are also merged upstream (PR #1). An agency can keep clients and caregivers, plan and publish a schedule, cover absences, have caregivers clock in and out on a phone, check visits, run timesheets, draft invoices and track incidents. Subphases 11–13 use default answers that the product team still has to confirm (see [DECISIONS.md](./DECISIONS.md)). Next: decide on a UI pass against the mockups, then subphases 14–16.

To see it working, follow [GETTING_STARTED.md](./GETTING_STARTED.md), then [SAMPLE_DATA.md](./SAMPLE_DATA.md).

## Delivered since 30 November

| Subphase | Delivered |
|---|---|
| 3 · Settings and notifications | Agency settings, in-app inbox, SMTP email with tracked delivery, retries and a phone follow-up list |
| 4 · Clients | Records, contacts, requirements and exclusions, locations, status changes with impact and history |
| 5 · Caregivers | Profiles, engagements, credentials, availability, time off; one shared eligibility policy |
| 6 · Scheduling | Weekly grid, visits, assignment rules, overrides, double-booking prevention |
| 7 · Series and publication | Weekly repeats, edits to one, future or all, publishing |
| 8 · Coverage | Call-offs, suggestions, contractor offers, expiry and escalation |
| 9 · Caregiver mobile web | Own schedule, clock, notes, offers and time off; caregiver sign-in accounts |
| Tooling | `npm run seed` sample data |

## Verification

Run from a clean copy of the files Git tracks, and by CI.

| Check | Result |
|---|---|
| Backend tests (embedded Postgres and PostgreSQL 16) | 276 passed, 11 skipped: concurrency cases that run only on a real server, where they passed |
| Web tests | 43 passed |
| End-to-end tests | 15 passed |
| Real email through Gmail | All 11 expected messages received; no client names or addresses in them |
| Breaking 33 safety rules on purpose | 29 noticed at first; tests added for the other 4, then all noticed |
| Load: 60 caregivers, 6,320 visits, 2,019 random concurrent actions | No server errors, deadlocks or double bookings |
| Accessibility scan of the main screens | No violations |
| Upgrading a copy of a development database | Every row count kept |

Acceptance scenarios A–J and L have automated tests. K (billing) belongs to subphase 12; F (corrections) is only partly covered until subphase 10: clock evidence cannot be altered, but the office cannot add a correction yet.

Not tested: real phones, screen readers, a deployed environment.

## Found along the way

- **Node's timezone data is wrong for BC after November 2026.** Agency time uses bundled data instead (`src/shared/time/zoned.ts`). Keep `moment-timezone` current.
- **A `coverage/` ignore rule hid the coverage module from Git and the linter.** Both rules are now limited to test reports. Check new code from a clean copy of tracked files before calling it done.

## Update, 6 December 2026

The pull request was merged upstream. **Subphase 10, verification, is built** on branch `feat/phase1-verification`:

- The **Visits** page lists finished visits with problems: not covered, no clock-in, no clock-out, late start, early finish, short or long. A Reviewed tab shows decisions.
- The office accepts the clocked times, records the actual times, or marks a visit not worked, always with a reason. Decisions are kept in order and never edited; the clock evidence is never changed (acceptance scenario F).
- `ReviewService.worked()` gives timesheets the minutes worked for every finished visit, and says which still need a decision.
- The tolerance is an agency setting, 15 minutes by default.

Tests: backend 308 passed, 12 skipped (PostgreSQL only); web 43; browser 16. Deliberately breaking each of the 18 verification rules is noticed by the tests. On the first browser run one older test timed out while the development server compiled from cold; it passed in two full runs after.

## Update, 6 December 2026 (later): subphases 11–13

Built on branch `feat/phase1-hours-money-incidents` with default answers to the open questions (see [DECISIONS.md](./DECISIONS.md)):

- **Timesheets.** Pay periods every two weeks from Monday 5 January 2026, or weekly or twice a month (Settings). A finished period is submitted once every visit in it is decided; Owners and Admins approve or reopen. Approval freezes each caregiver's hours and pay into append-only lines, so later rate changes do not alter it. Employee and contractor hours are kept apart. Once a period is submitted, its visits cannot be reviewed again until it is reopened. Pay rates sit on each engagement and are shown only to those with `timesheets.payables.read`.
- **Billing.** Each client has dated agreements, which may not overlap: bill for worked or scheduled hours, an hourly rate, a minimum per visit, round-up minutes and tax. An invoice draft takes a finished range of up to 92 days. Its visits must be decided and not on another live draft (a database index enforces billing once), and the draft lists the visits left out and why. Drafts are numbered INV-1, INV-2, and so on; they can be marked ready or voided, and voiding frees their visits. There are no payments or sending.
- **Incidents.** INC numbers, severity, owner (told by notification), links to a client, caregiver or visit, an append-only timeline of notes and actions, resolve and reopen.
- Screens: Timesheets (periods and a period page), Billing (drafts, agreements, a draft page, and a Billing tab on each client), Incidents (list, report and a detail page with the timeline), the settings fields for pay periods, and a pay rate on engagements.

Tests: backend 346 passed and 13 skipped (PostgreSQL only); web 49; browser 19. Deliberately breaking each of 16 new rules is noticed. The local database is migrated to 0008 (backup in `~/parocare-backups`). The sample data is not reseeded, because the seed leaves an agency with caregivers alone; a fresh owner gets agreements without rates and two incidents.

Not built: picking a visit when reporting an incident in the screens (the API accepts it), and exporting timesheets.

## End of day, 6 December 2026

- The user tested the new screens. Two messages confused them, so the invoice draft dialog now fills in the last date that can be billed. All error messages and help text in timesheets, billing, incidents and engagements were rewritten in plain words. The user wants messages that don't sound machine-written.
- The agency's "today" is Vancouver time, which is behind India. Late in the evening in Vancouver, "yesterday" there is two days ago in India. This caused one mix-up.
- Subphases 10–13 were merged into `main` on the fork by fast-forward. This handover commit is on `feat/phase1-hours-money-incidents` only. There is no upstream pull request for 10–13 yet; ask before raising one.
- Tests at the end: backend 346 passed and 13 skipped; web 49; browser 19; CI green.

## Next

1. **UI pass (proposed, not yet agreed).** The screens work but have not been compared with the mockups in `parocare-web/design`. The proposal is to go module by module, starting with schedule, coverage and visits, before building 14. The user asked "when do we do the UI"; ask whether to do it next or after 14–15.
2. Subphase 14, dashboard and reports; 15, admin portal; 16, hardening and pilot.
3. Bring in the product team's answers on pay periods, approvers, rates and tax when they arrive.

## Subphase 14, dashboard and reports

## Earlier: subphase 11, timesheets (now done)

Periods, submit, approve and lock; employee and contractor payables kept separate from client billable; built on `ReviewService.worked()`. Three questions are open with the product team: period length, who approves, and pay rates. They are listed in [DECISIONS.md](./DECISIONS.md); build so each is easy to change once answered.

## Earlier: subphase 10, verification (now done)

Screens `verification 01–02`: exceptions (short visits, missing clock-outs, missed visits), a review queue, and corrections added beside the original evidence. The sample data already contains such visits. Decide what counts as short.

## Known gaps

| Gap | When |
|---|---|
| Forgotten clock-outs and missed visits cannot be corrected | Subphase 10 |
| Dashboard and Reports pages do not exist yet, though their menu items do | Subphase 14 |
| Publishing about 560 visits takes about 3 seconds; large series edits are similar | Subphase 16 |
| Viewing client records is not logged, only changes | Privacy review |
| Pickers show the first 100 clients or caregivers | Open |
| Email uses SMTP; a personal Gmail account is unsuitable for a pilot with client information | Before pilot |
| Notification times use the browser's timezone data, which may share Node's fault | Open |
| Sign-in limits are per network address; no cleanup of expired sessions, keys and events | Subphase 16 |
| Admin portal has no screens | Subphase 15 |
| `npm audit` reports `cross-spawn`, a development dependency, for a Windows-only flaw; production dependencies report none | Open |

## Before a pilot

- The database role that runs migrations must be allowed to create the `btree_gist` extension.
- The web apps and API must share a site, or sign-in cookies are not sent.
- This repository is public; confirm that is intended.
- Answer the questions in [DECISIONS.md](./DECISIONS.md), especially the choices not yet confirmed there.

## Working practice

- Branch, push, let CI pass, then merge. The pull request to the upstream repository follows this fork's `main`.
- Never edit an applied migration. After route changes: `npm run openapi:export`, then `npm run api:types` in the web app.
- Permission strings change in both catalogs; a test keeps them identical.
