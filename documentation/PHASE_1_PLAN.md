# Parocare Phase 1: subphase plan

## Context
Phase 1 lets private-pay BC home-care agencies (pilot: 10–60 caregivers) run scheduling, replacements, visit verification, timesheets and invoice drafts in Parocare. The monorepo has a backend slice (`users`, `health`), a web skeleton (two placeholder pages, packages, permission catalog), a PRD and 35 SVG screens. Almost no product behaviour exists. This plan takes it to a pilot that passes acceptance scenarios A–L.

**Sources, in order of precedence:** Founder requirements → [PRD](../parocare-web/docs/PRD-Phase-1.md) → existing code and [`AGENTS.md`](../parocare-web/AGENTS.md) → [design system](./DESIGN_SYSTEM.md) and [reference documents](./reference/).

## Progress (2026-12-06)

| Subphase | Status |
|---|---|
| 0 · Baseline | Done, merged |
| 1 · Shared platform | Done, merged |
| 2 · Auth and identity | Done, merged |
| 3 · Agency settings and notifications | Done, merged |
| 4 · Clients, 5 · Caregivers | Done, merged |
| 6 · Scheduling, 7 · Series and publication | Done, merged |
| 8 · Coverage, 9 · Caregiver mobile web and clock | Done, merged |
| 10 · Verification | Done, on branch `feat/phase1-verification` |
| 11 · Timesheets, 12 · Billing drafts, 13 · Incidents | Done with default answers, on branch `feat/phase1-hours-money-incidents` |
| 14 · Dashboard and reports | **Next** |
| 15–16 | Not started |

The findings table below describes the code **before** subphase 0. Findings assigned to subphases 0–9 are resolved; permission strings assigned to later subphases are still to be added.

## Findings that shape the plan (from reading the code)
| Finding | Fixed in |
|---|---|
| `useCan`/`<Can>` always read the `parocare.web.session` store, so the admin app would check the wrong session | 1 |
| Backend permissions are `users.*`; web catalog is `identity.accounts.*` | 2 |
| `PaginatedEnvelope` on web expects `message`; backend `paginated()` sends none. API client drops `pagination`, and parses JSON unguarded | 1 |
| `.env.example` CORS origin is `:3000`; the apps run on `:3001`/`:3002` | 0 |
| `globals.css` colors differ from the documented hex tokens; no success/warning/info tokens; Inter not loaded | 1 |
| JWT principal requires `tenantId`, so platform operators cannot authenticate | 2 |
| No login; `password_hash` is NOT NULL (invites have no password); email unique only per tenant | 2 |
| `tests/architecture.test.ts` guards only the `users` module | 0 |
| Catalog lacks strings for: constraint override, visit cancel, offer respond, own-schedule access, agreement create, notification update, support-session end, audit read | added per subphase |
| Local default Node is 20 (repos need 22+; 22 is installed in nvm). Docker daemon was not running | 0 |

## Working defaults (change if the team answers otherwise)
- **Docs:** `HANDOVER_DOC.md` mentions FastAPI, leads, branches, Aadhaar/PAN, and `DESIGN_SYSTEM.md` uses document/loan examples. Take only their stack, testing, PII and visual rules. Backend stays Fastify + Postgres.
- **Permissions:** three-part `module.submodule.action` everywhere. Wildcards on the grants mockup are shorthand; store exact strings.
- **AuthZ:** role bundles + per-user extras (per `parocare-backend/prd.md`). Seeded Owner/Admin/Scheduler/Caregiver roles; grants screen shows "from role" vs "additional". No role editor yet.
- **Caregiver scope:** own data only, through `/api/v1/me/...` routes that derive the caregiver from the token.
- **Login:** email globally unique (one agency per email). Short-lived access token in memory; rotating refresh token in an httpOnly cookie. Update `AGENTS.md` for this.
- **Engagements:** employee and contractor are separate records.
- **Open configs** (rates, offer deadline, geofence, approvers): nullable settings with no invented default; the action asks or blocks when unset. The mockup's "4 hours" is not seeded.
- **Delivery:** one person or small team, sequential vertical slices (migration → API → screens → tests). Deploy to a Canadian AWS region (my suggestion, not in the docs).

## Subphases
Size: S, M, L (relative). Each lists its exit check.

### Milestone 1: Foundation

**0 · Baseline (S)**
- Node 22 (`.nvmrc`), Docker up, both packages install; get typecheck/lint/test/build green locally and in `.github/workflows/ci.yml`.
- Fix CORS and env examples. Generalize the architecture test to every `src/modules/*`.
- Add the design system to the repo (done: [DESIGN_SYSTEM.md](./DESIGN_SYSTEM.md)).
- Exit: CI green; both apps and API start; `/ready` returns 200.

**1 · Shared platform (L)**
- Backend: request-scoped transaction/unit of work; append-only audit log; transactional outbox + worker; idempotency store; shared repository conventions (tenant filter, soft delete, `version`); OpenAPI output; pagination envelope fix.
- Web: tokens in `packages/ui/src/styles/globals.css`; shadcn primitives; app shell, nav from `shell/nav.ts` (add Dashboard, Staff, Notifications); table, drawer, dialog, status badge, loading/empty/error/no-access states; TanStack Query; API client with pagination, `put`, typed errors; generated API types; session store injected into permission hooks.
- Tooling: React Testing Library, Playwright, pre-commit hooks.
- Exit: a demo list page in each app uses the shell and client; outbox and idempotency integration tests pass.

**2 · Auth and identity (L)** — screens `auth 01–02`, `identity 01–03`
- Turn `modules/users` into `identity`: invite, activate, login, refresh, logout, password reset, deactivate; roles, grants, effective permissions; last-owner protection.
- `platform` principal and `/api/platform/v1` guard. Seed CLI for a pilot tenant and owner (until subphase 15).
- Permission parity test: backend strings match `packages/permissions/src/catalog.ts`.
- Exit: invite → activate → login works; deactivated user is rejected; cross-tenant tests pass (G).

**3 · Agency settings and notifications (M)** — `agency 01`, `auth 03`
- Settings (name, timezone, ops email, nullable open configs).
- Notifications consume the outbox: in-app inbox plus email behind a provider port (dev adapter first); delivery states, retries, phone-follow-up flag.
- Exit: forced email failure shows delivery state and flag (H).

### Milestone 2: Records

**4 · Clients (M)** — `clients 01–03`
- Records, contacts with authority, requirements/exclusions, locations, status lifecycle with history.
- Status-change impact preview behind a port that subphase 6 fills with real visits.
- Exit: CRUD, status history and permission tests pass.

**5 · Caregivers (L)** — `caregivers 01–03`
- Profiles, engagements, skills/credentials with expiry, availability and exceptions, time off, preferred weekly hours (guidance only).
- One pure **eligibility policy** (credentials, availability, exclusions, overlap, travel = known/unknown) returning hard block / warning / plain-language reasons. Reused by 6, 8 and confirm.
- Exit: table-driven eligibility tests, including expiry on the visit date.

### Milestone 3: Operations core

**6 · Scheduling: visits and assignment (L)** — `scheduling 01–04`
- Visits, assignments, cancel, weekly/daily grid, drawer with quick actions, click-to-edit (no drag-and-drop).
- Server-side constraints; override needs a new permission plus reason, audited.
- Double-booking prevented in the database (range exclusion constraint; confirm PGlite supports `btree_gist`, else test on real Postgres) plus `version` checks.
- Connect client status and time-off impact to real visits.
- Exit: concurrent assignment test yields one winner (C); credential block/override (D); hospitalized client flags future visits, history intact (E).

**7 · Series and publication (L)** — `scheduling 05`
- Recurrence in agency local time; this / this-and-future / entire series; completed visits never rewritten.
- Check that Node and Postgres timezone data reflect BC's 2026 daylight-time change; test recurrence across date boundaries.
- Publish week: summary, notifications, open shifts stay uncovered.
- Exit: recurring create → publish → caregivers notified (A).

**8 · Coverage (L)** — `coverage 01–02`, plus a minimal mobile offer accept/decline page
- Call-offs, queue, suggestions (no match %), replacement impact preview, employee assign, contractor offer states, expiry job, escalation, eligibility recheck at confirm. Coverage proposes; Scheduling commits.
- Exit: B, I, J pass; unanswered offer never counts as covered.

**9 · Caregiver mobile web and clock (M)** — `caregiver-web 01–02`
- My schedule, offers, visit detail, clock in/out, notes. Idempotent clocks with safe retry; GPS and signature off.
- Exit: contractor clock without coordinates records (L); deep link to another client returns not found.

### Milestone 4: Hours to money
Keep preferred, scheduled, actual, employee payable, contractor payable and client billable as separate fields. Integer minutes; integer cents with currency.

**10 · Verification (M)** — `verification 01–02`
- Exception detection (short, early leave, missing clock-out; thresholds configurable), review queue, append-only corrections.
- Exit: correction keeps original evidence (F).

**11 · Timesheets (M)** — `timesheets 01–02`
- Periods, submit, approve, lock; separate employee and contractor payables; exceptions block approval. No statutory payroll.
- Exit: totals reconcile to verified minutes; approved period immutable.
- Needs decision: approvers, period length, rates.

**12 · Billing drafts (M)** — `billing 01–02`
- Effective-dated agreements (basis, minimum, rounding), drafts from approved actuals with line traceability; no payments.
- Exit: draft matches approved actuals and agreement (K); regeneration does not double-bill.
- Needs decision: bill rates, tax handling.

### Milestone 5: Oversight and launch

**13 · Incidents (S)** — `incidents 01–02`: records, severity, owner, actions, resolution, linked visit. Exit: lifecycle tests.

**14 · Dashboard and reports (M)** — `dashboard 01`, `reporting 01`: action-queue read model; six fixed reports; permission-checked CSV with formula-injection escaping. Exit: counts match source modules.

**15 · Admin portal (M)** — `admin 01–03`: create agency + owner invite, activate/suspend (suspension blocks tenant access), time-limited audited support sessions with visible indicator. Exit: expiry enforced server-side; web app cannot import platform permissions.

**16 · Hardening and pilot (L)**
- Playwright journey and A–L suite in CI; WCAG 2.2 AA and mobile pass; load check at 60 caregivers; rate limits per route.
- Security review; PII scrubbing in logs and error monitoring (GlitchTip); BC privacy (PIPA) review of residency and retention.
- DEV/PROD, migrations as a deploy step, backups with a tested restore, email domain setup, runbook, pilot onboarding.
- Exit: A–L pass on the deployed DEV environment; restore drill done.

## Order and parallel work
0→1→2→3→4→5→6→7→8→9→10→11→12→14→15→16. With more people: 4 and 5 run in parallel; 13 any time after 6; 15 any time after 3. Deployment of DEV can start after 2.

## Not in Phase 1
SMS, AI phone agent, SOS, auto-reshuffle, report builder, client portal, native apps, multi-branch, payments/payroll, SaaS checkout, signature and contractor GPS (off), drag-and-drop, match scores.

## Screens the mockups lack
Password reset, create/edit forms for clients, caregivers and agencies, caregiver offer response and visit detail, no-access, support-session banner. Build from existing patterns and get them reviewed.

## Verification (every subphase)
- Node 22. Backend: `npm run typecheck && npm run lint && npm test`; `docker compose up -d && npm run db:migrate && npm run dev`.
- Web: `npm run typecheck && npm run lint && npm test && npm run build`; Playwright against the running API from subphase 1.
- Each new endpoint: tenant-isolation, permission-denied and version-conflict tests.
- Each screen: the checklist in [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md) §14, compared with its SVG.

## Execution
Before each subphase, write a short design note (data model, endpoints, permissions) and confirm its open decisions.
