# Parocare Phase 1 technical handover — 9 December 2026

This handover summarizes the implementation currently present in the repository. It does not establish deployment, manual acceptance, or pilot readiness. Earlier project notes remain in [history](./history/HANDOVER-2026-11-30.md). `SUBPHASE_15_IMPLEMENTATION_BRIEF.txt` is a historical pre-implementation snapshot; use current source for present behavior.

## Current status

Subphases 0–15 are implemented locally. Subphase 16 hardening and pilot readiness remain outstanding, so Phase 1 is not complete. Automated checks and implementation status do not replace manual acceptance or deployed-environment validation.

## Product scope and architecture

Phase 1 serves private-pay BC home-care agencies. The backend uses Fastify, TypeScript and PostgreSQL with Drizzle, organized into domain, application, infrastructure and presentation layers. The web workspace contains two Next.js applications:

- `parocare-web/apps/web` serves agency and caregiver workflows.
- `parocare-web/apps/admin` serves platform operators.

Shared packages provide API, authentication, permissions and UI components. Agency and platform authentication remain separate. Tenant identity and authorization are enforced by the backend; frontend permission checks shape navigation and available controls.

Earlier capabilities cover identity and permissions; agency settings and notifications; client and caregiver records; scheduling, coverage and caregiver clock workflows; visit verification; timesheets; invoice drafts; and incident records. Recent workflow corrections clarify time-off decisions and replacement suggestions, preserve recorded clock-in evidence during verification, and block timesheet submission while visits remain pending or need review. Decline reasons are retained and shown to staff and caregivers. Open product questions remain in [DECISIONS.md](./DECISIONS.md).

## Subphase 14 — Dashboard and Reports

The agency app provides a permission-aware dashboard and six fixed reports with date filtering and CSV export. Visibility follows the user's reporting permissions, while the backend independently enforces access. This is not a general report builder.

Report definitions use inclusive calendar-date ranges. Approved-hours reporting uses approved timesheet snapshots and keeps employee and contractor hours separate. Continuity is the share of completed, verified visits assigned to the most frequent caregiver; unassigned completed visits remain in the denominator. Credential reporting includes missing mandatory credentials and uses the agency's local date.

## Subphase 15 — Admin Portal and Support Access

The admin portal provides platform operator sign-in, an agency directory and details, agency creation with owner invitation, and activation and suspension workflows.

Operators can start and end persisted support sessions. A session lasts 60 minutes, requires a justification, can target an active or suspended agency, and can be ended only by its originating operator. It is tenant-scoped, audited and read-only; expiry is automatic, and sessions cannot be extended or reopened. The agency app shows a persistent support-mode/read-only indicator. Backend enforcement remains authoritative, and normal agency authentication remains separate.

## Local development

See [GETTING_STARTED.md](./GETTING_STARTED.md) and [SAMPLE_DATA.md](./SAMPLE_DATA.md) for setup and seed instructions. In brief:

1. Use Node 22 as declared by the workspace manifests and `.nvmrc`.
2. Configure `parocare-backend/.env` with PostgreSQL `DATABASE_URL`, `WEB_APP_URL` and CORS origins for the local apps.
3. Start PostgreSQL, apply migrations and run the backend API.
4. Run the agency app on port 3001 and admin app on port 3002.
5. The Playwright configuration starts the backend and both apps for browser tests. Avoid conflicting API processes.

Development email may be captured by the local outbox instead of sent externally; see Getting Started for inspection or SMTP setup. Do not use real client information in an unsuitable personal email account.

## Known gaps / next

Subphase 16 remains outstanding:

- Complete security and privacy review, accessibility and mobile review, rate limiting, and load evaluation at pilot scale.
- Prepare deployment environments, migration/deployment procedures, email domain, backups and a tested restore, operational runbook and pilot onboarding.
- Complete Phase 1 A–L acceptance on the deployed environment and the restore drill.
- Manually review reporting values against known records and exercise support access across refresh, navigation, expiry and termination. Confirm the indicator remains clear across routes and responsive layouts.
- Run final cumulative backend and frontend validation and resolve any failures before pilot use. No final Phase 1 validation or manual acceptance is recorded here.

The reports and support workflows are present in source, but their pilot-scale capacity and deployed behavior have not been established by this handover.

## Development conventions

Keep applied migrations immutable. For route or schema changes, update the backend OpenAPI contract and regenerate shared API types, reviewing generated changes. Keep backend and shared permission catalogs aligned. Use the focused package and application checks during development, followed by the complete validation required for Subphase 16.
