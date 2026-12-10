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
| Who decides | Owners, Admins and Schedulers may review; recording corrected times requires additional authorization |
| Caregiver told of a correction | No |
| Queue window | The last two months |

## Product behavior to confirm

These choices are present in the implementation but have not been confirmed as product policy.

- Time-off declines currently require a reason of up to 500 characters. Caregivers receive in-app and email notices when requests are approved or declined; decline notices include the reason.
- A phone-recorded clock-in remains evidence and cannot be changed during office correction. The clock-out may be corrected. Visits that are pending or need review block timesheet submission.
- Credential overrides are limited to missing or expired credentials, require a reason, and are available to Owners and Admins. Scheduling conflicts, exclusions and time off are not overridable.
- Publishing applies changes to published visits immediately; weeks with conflicts cannot be published. Client status changes flag future visits but do not cancel them.
- Recurring visits are created 12 weeks ahead and topped up weekly; a series pauses while its client is inactive.
- A confirmed contractor visit cannot be changed in time, place or service; it must be reopened and offered again. Before confirmation, an offer shows city and service, not client or address.
- Clock-in is allowed on the visit day until the visit ends; clock-out is allowed until the end of the following day. Entry instructions are hidden after the visit.
- Emails do not name clients. Linking a caregiver account is restricted to Owners and Admins.

## Defaults in use; confirm if needed

| Default | Where it matters |
|---|---|
| Rates, offer deadlines, geofence and approvers remain unset until an agency configures them | Settings, scheduling, billing |
| Pay periods default to every two weeks from Monday 5 January 2026; weekly and twice-monthly periods are also available | Timesheets |
| Owners and Admins approve timesheets; Schedulers may submit | Timesheets |
| Pay and bill rates remain blank until entered; without rates, totals show hours only | Timesheets and invoice drafts |
| Tax is applied only when a client's agreement sets a percentage | Invoice drafts |
| Access tokens last 15 minutes; sessions last 14 idle days; invitations last 7 days; password resets last 1 hour | Identity |

## Open questions for the product team

### Timesheets: built with defaults, confirm

Built with the defaults shown. Each can be changed: period and approvers in settings or permissions, rates per engagement.

| # | Question | Options | Current default |
|---|---|---|---|
| 1 | How long is a timesheet period? | Weekly, every two weeks, or twice a month | Every two weeks from Monday 5 January 2026 |
| 2 | Who approves timesheets? | Owners and Admins, also Schedulers, or a named person | Owners and Admins |
| 3 | What are the pay rates? | Per caregiver, per engagement type, or per service | Per engagement, left blank |

### Needed later

1. Confirm invoice-draft billing rates and tax handling. The current model uses one hourly rate per client agreement, with no rate per service.
2. Which email service should be used for the pilot?
3. Is the four-hour contractor offer deadline shown in the settings mockup approved, or should it remain unset by default?
4. Are the credential-only override rule and verification choices above correct, including the 15-minute tolerance and meaning of “short”?
5. May a caregiver work for more than one agency on Parocare? The current design requires a separate email for each agency.
6. Does the authorization PRD's role management require screens in Phase 1?
7. Which parts of the general [frontend handover](./reference/Frontend-Observability-Handover.md) apply to Parocare?
8. Should the repository remain public?
9. Which deployment region should be used? A Canadian AWS region has been suggested but is not required by the current documents.

Offer deadlines, rates, geofence policy, approvers and pilot pricing remain unset. Drag-and-drop, GPS and signatures remain out of scope unless the product requirements change.

## Reporting definitions

Subphase 14 provides a dashboard and six fixed reports: visit counts, approved work hours, continuity, replacement activity, credential status, and timesheet and invoice-draft totals. Date filters use inclusive calendar dates. A period or invoice draft that overlaps the selected range is included as a whole; approved hours are not prorated. Approved work hours come from approved timesheets and classify employee and contractor hours separately.

Continuity is the share of completed, verified visits assigned to the most frequent caregiver for a client. Unassigned completed visits remain in the denominator; cancelled, pending and needs-review visits are excluded. Credential status is interpreted for the selected date (or the agency's local current date), and missing status applies to mandatory credentials only. Reports are permission-gated and can be exported as CSV.

## Support-session decisions

Subphase 15 support is time-limited, audited, and read-only. A platform operator may start a session for an active or suspended agency without changing its status. The session requires a nonblank justification and lasts exactly 60 minutes; it cannot be extended or reopened. Only the operator who started it can end it, and multiple sessions may be active for one agency at the same time.

Support access is tied to its originating operator and one target agency. The agency experience displays a persistent indicator identifying support mode and read-only access. Agency data can be viewed but not changed while support is active. Ending or expiry immediately removes support access; ordinary agency authentication remains separate. Start and end are auditable, with the operator, agency and session identified and without justification or credentials in audit details.
