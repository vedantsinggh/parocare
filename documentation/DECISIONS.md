# Decisions and open questions

## Decided

| Decision | Basis |
|---|---|
| Follow the PRD where other material differs | Frozen Founder requirements take precedence |
| One email address belongs to one agency | Approved 30 Nov 2026 |
| Access token in memory; refresh token in a secure cookie | Approved 30 Nov 2026; replaces the PRD's browser-storage sessions |
| Standard roles plus individual extras; no role editor in Phase 1 | Approved 30 Nov 2026 |
| Office staff may grant caregiver-role permissions they do not hold | Needed so caregivers can be invited |
| Permissions are `module.submodule.action` strings, identical in both apps | Web catalog convention |
| Caregivers get `selfService.*` permissions limited to their own records | Need-to-know requirement |
| Employee and contractor engagements are separate records | PRD |

## Scheduling eligibility rules

Approved 1 Dec 2026. The same rules apply to every agency for now; per-agency settings can be added later.

| Case | Result |
|---|---|
| Employee and contractor engagements | One at a time; can change over time |
| Outside recorded availability | Blocked |
| No availability recorded | Warning |
| Required credential missing or not valid on the visit date | Blocked |
| Missing skill, or above preferred weekly hours | Warning |
| Credential shown as expiring | Within 30 days |
| Credential types | Created by each agency; none preset |
| Time off | Whole days |

## Verification: choices made while building

Not yet confirmed by the product team.

| Choice | Detail |
|---|---|
| Review tolerance | 15 minutes, set per agency in Settings (0–240) |
| What is flagged | Not covered, no clock-in, no clock-out, late start, early finish, short, long |
| What "short" means | Small lateness and early leaving that add up past the tolerance; larger ones are named on their own |
| Decisions | Accept the clocked times, record actual times, or not worked; each needs a reason. Decisions are never edited: a later one counts |
| Who decides | Anyone with `verification.exceptions.review`; recording times also needs `verification.clock.correct`. Owners, Admins and Schedulers have both |
| Caregiver told of a correction | No |
| Queue window | The last two months |

## Scheduling, coverage and clock: choices made while building

Not yet confirmed by the product team. Each is small to change.

| Choice | Why |
|---|---|
| Only missing or expired credentials can be overridden, by Owner and Admin, with a reason | Suggested earlier; a clash, exclusion or time off should never be overridden |
| Once published, a visit's changes reach the caregiver at once; publishing covers drafts only | Nobody should work from a stale schedule |
| A week with conflicts cannot be published | The mockup shows zero conflicts remaining |
| Visits can be added only for active clients; a status change flags future visits and cancels nothing | Acceptance scenario E |
| A series creates visits 12 weeks ahead, topped up weekly, and pauses while the client is not active | |
| A contractor's confirmed visit cannot change in time, place or service; it must be reopened and offered again | They accepted specific terms |
| Offers show the city and service, not the client or address, until confirmed | Need to know |
| Clock-in is allowed on the day of the visit until it ends; clock-out until the end of the next day | Otherwise the office records the time (subphase 10) |
| Entry instructions are hidden from the caregiver once the visit is over | Need to know |
| Emails never name a client | Email is not private enough |
| Linking a caregiver to an account needs `identity.accounts.update` (Owner, Admin) | It decides whose records an account opens |
| Contractor offers need a deadline; blank unless the agency sets a default | Not to be invented |

## Defaults in use, change if wrong

| Default | Where it matters |
|---|---|
| Open configuration (rates, offer deadline, geofence, approvers) stays blank; nothing is invented | Settings, scheduling, billing |
| Pay periods every two weeks, counted from Monday 5 January 2026; an agency setting (weekly and twice-monthly also offered) | Subphase 11 |
| Timesheet approval limited to Owner and Admin (`timesheets.periods.approve`); Schedulers may submit | Subphase 11 |
| Pay and bill rates blank until entered; timesheets and drafts then show hours only, no amounts | Subphases 11–12 |
| No tax unless a client's agreement sets a percentage | Subphase 12 |
| Grants-screen wildcards such as `scheduling.*` are shorthand; exact strings are stored | Permissions |
| Token lifetimes: access 15 minutes, session 14 idle days, invitation 7 days, reset 1 hour | Identity |
| Deployment on AWS in a Canadian region (suggested, not required by any document) | Subphase 16 |

## Open questions for the product team

### Timesheets: built with defaults, confirm

Built with the defaults shown. Each can be changed: period and approvers in settings or permissions, rates per engagement.

| # | Question | Options | Current default |
|---|---|---|---|
| 1 | How long is a timesheet period? | Weekly, every two weeks, or twice a month | Every two weeks from Monday 5 January 2026 |
| 2 | Who approves timesheets? | Owners and Admins, also Schedulers, or a named person | Owners and Admins |
| 3 | What are the pay rates? | Per caregiver, per engagement type, or per service | Per engagement, left blank |

### Needed later

4. Bill rates and tax handling for invoice drafts. Built: one hourly rate per client agreement, blank until entered; tax only if the agreement sets a percentage; a rate per service is not supported.
5. Which email service for the pilot? Development uses SMTP.
6. Is the 4-hour offer deadline in the settings mockup approved, or blank per agency?
7. Is the override rule above right: Owners and Admins, for credentials only, with a reason?
8. Are the verification choices above right: 15-minute tolerance and the meaning of "short"?
9. Will any caregiver work for two agencies on Parocare? The current design needs a separate email for each.
10. Does the authorization PRD's role management need screens in Phase 1?
11. Which parts of the general [frontend handover](./reference/Frontend-Observability-Handover.md) are intended for Parocare?
12. Should the repository stay public?

Still unset by the requirements: offer deadlines, rates, geofence policy, approvers, pilot pricing, and whether to enable drag-and-drop, GPS or signatures.
