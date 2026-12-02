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
| Timesheet approval limited to Owner and Admin | Subphase 11 |
| Grants-screen wildcards such as `scheduling.*` are shorthand; exact strings are stored | Permissions |
| Token lifetimes: access 15 minutes, session 14 idle days, invitation 7 days, reset 1 hour | Identity |
| Deployment on AWS in a Canadian region (suggested, not required by any document) | Subphase 16 |

## Open questions for the product team

1. Which email service for the pilot? Development uses SMTP.
2. Is the 4-hour offer deadline in the settings mockup approved, or blank per agency?
3. Who approves timesheets? Is the override rule above right?
4. Pay rates, bill rates and tax handling?
5. Timesheet period length?
6. Will any caregiver work for two agencies on Parocare? The current design needs a separate email for each.
7. Does the authorization PRD's role management need screens in Phase 1?
8. Which parts of the general [frontend handover](./reference/Frontend-Observability-Handover.md) are intended for Parocare?
9. Should the repository stay public?

Still unset by the requirements: offer deadlines, rates, geofence policy, approvers, pilot pricing, and whether to enable drag-and-drop, GPS or signatures.
