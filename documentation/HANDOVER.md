# Handover — 1 December 2026

Earlier: [30 November 2026](./history/HANDOVER-2026-11-30.md).

## Summary

Subphases 0–9 of [the plan](./PHASE_1_PLAN.md) are built: milestones 1 (foundation), 2 (records) and 3 (core operations). An agency can keep clients and caregivers, plan and publish a schedule, cover absences, and have caregivers clock in and out on a phone. Next is subphase 10, verification.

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

## Next: subphase 10, verification

Screens `verification 01–02`: exceptions (short visits, missing clock-outs, missed visits), a review queue, and corrections added beside the original evidence. The sample data already contains such visits. Decide what counts as short.

## Known gaps

| Gap | When |
|---|---|
| Forgotten clock-outs and missed visits cannot be corrected | Subphase 10 |
| Dashboard, Visits, Timesheets, Billing, Incidents and Reports pages do not exist yet, though their menu items do | Subphases 10–14 |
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
