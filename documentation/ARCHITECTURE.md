# Architecture

Technical design. The sections up to Web describe subphases 0–2; Operations covers subphases 4–9. Planned work is in [PHASE_1_PLAN.md](./PHASE_1_PLAN.md).

## Overview

```text
parocare-web                          parocare-backend
  apps/web    (agency, :3001) ──┐
  apps/admin  (platform, :3002) ┼── HTTPS ──▶ Fastify API (:3000) ──▶ PostgreSQL
  packages/{ui,api,auth,        │                     │
            permissions}  ──────┘                     └─ outbox worker ──▶ mailer
```

The two halves share no runtime code. They agree through the HTTP envelope, the permission strings and types generated from `openapi.json`.

## Backend

Fastify, Zod, Drizzle, PostgreSQL.

```text
route → application service → repository interface
                                      ▲
                          Drizzle repository → database
```

`domain`, `application`, `infrastructure` and `presentation` layers per module, enforced by `tests/architecture.test.ts`.

### Shared platform

| Concern | Design |
|---|---|
| Transactions | `UnitOfWork.run` makes repositories, audit and outbox join one transaction. A nested run is a savepoint |
| Audit | `audit_log`; database triggers reject update, delete and truncate. Identifiers only |
| Events | Written to `outbox_events` with the change. A worker claims them with `SKIP LOCKED`, retries with backoff and marks permanent failures. At least once, so handlers must tolerate repeats |
| Idempotency | Optional `Idempotency-Key` header on writes. Key and work commit together; a repeat replays the response; reuse for a different request is rejected |
| Concurrency | Integer `version` on records; stale updates return 409 |
| Tenancy | `tenant_id` comes from the signed-in account; `activeInTenant()` starts tenant queries |

### Identity

| Item | Design |
|---|---|
| Access token | JWT, 15 minutes, names only the account and audience (`agency` or `platform`) |
| Per request | Account status, agency status and permissions are read from the database |
| Refresh token | Random value in an `httpOnly`, `SameSite=Strict` cookie; only its hash is stored. Rotated on use; 14 idle days. Reuse after 10 seconds revokes the whole sign-in |
| Cookie routes | Refuse origins other than the apps |
| Links | Invitation 7 days, reset 1 hour, single use, hashed, created when the mail is sent; token in the URL fragment |
| Passwords | bcrypt, 12 characters minimum, 72 bytes maximum |
| Operators | Separate table and audience; only `/api/platform/v1` |

Deployment constraint: the apps and API must be on the same site, or the cookie is not sent.

### Roles

Defined in `modules/identity/domain/roles.ts`. Effective permissions are all role permissions plus personal extras. There are no removals.

| Role | Holds |
|---|---|
| Owner | All office permissions |
| Admin | Same as Owner, but cannot change an Owner |
| Scheduler | Clients, caregivers, scheduling, coverage, verification, incidents, reports, notifications; view and submit timesheets; invoice drafts; view billing agreements and agency settings |
| Caregiver | `selfService.*` (own records only) and notifications |

Rules: nobody grants a permission they lack (except caregiver-role permissions, so office staff can set up caregivers); only an Owner adds or changes an Owner; one active Owner always remains, checked under an agency lock.

### Data model

| Table | Holds |
|---|---|
| `agencies` | Tenant name and status |
| `users`, `user_roles`, `user_permissions` | Accounts and their grants; email unique across agencies |
| `one_time_tokens` | Invitation and reset hashes |
| `sessions` | Refresh token hashes, grouped by sign-in |
| `platform_operators` | Parocare staff |
| `audit_log`, `outbox_events`, `idempotency_keys` | Platform tables |

### API

All routes and shapes are in [`openapi.json`](../parocare-backend/openapi.json).

| Group | Routes |
|---|---|
| Health | `/health`, `/ready` |
| Sign-in | `/api/v1/auth/{login,refresh,logout}`, `/api/v1/auth/invitations/{preview,accept}`, `/api/v1/auth/password/{forgot,reset}`, `/api/v1/me` |
| Staff | `/api/v1/identity/roles`, `/api/v1/identity/accounts` and `/{id}`, `/{id}/{grants,deactivate,reactivate,invitation}` |
| Platform | `/api/platform/v1/auth/{login,refresh,logout}`, `/api/platform/v1/me` |

Envelope: `{ success, data, message, meta }`, with `pagination` on lists, or `{ success: false, error: { code, message }, meta }`.

## Web

Next.js App Router, React 19, Tailwind 4, TanStack Query, Zustand, React Hook Form and Zod.

| Package | Role |
|---|---|
| `ui` | Design tokens and shared components |
| `api` | Fetch client: typed errors, pagination, one retry after renewing an expired token; generated types |
| `auth` | In-memory session store and auth client; refreshes are shared across calls and tabs |
| `permissions` | Permission catalog, `useCan`, `<Can>`; platform catalog for the admin app only |

Agency app pages: `/login`, `/accept-invite`, `/forgot-password`, `/reset-password`, `/`, `/staff`, `/staff/[id]`. Other navigation entries have no pages yet. Hiding in the interface is convenience; the API enforces every rule.

## CI

`.github/workflows/ci.yml`: backend (with PostgreSQL), web (including stale-type check), then end-to-end tests.

## Operations

| Concern | Design |
|---|---|
| Time | Visits hold the agency's wall clock: a date and minutes after midnight, past 1440 for overnight. Zone rules come from the bundled `moment-timezone` data in `shared/time/zoned.ts`. Never use Node's `Intl` for this: its data still has BC returning to standard time after November 2026. Keep that package current. The API sends clock times as ready-made text |
| Double booking | Three layers: the caregiver row is locked, the eligibility policy checks overlaps, and an exclusion constraint (`btree_gist`) refuses it in the database. The migration role must be allowed to create that extension |
| Lock order | Client, series, visit, caregiver, offer |
| Writing visits | Only `VisitEditor` changes a visit, so rules, notices and offer withdrawal always apply |
| Assignment | `SchedulingService` commits; `CoverageService` proposes. Only an accepted offer, rechecked at confirmation, assigns a contractor |
| Timers | Offer deadlines and series top-ups are outbox events with a future time |
| Own records | `/api/v1/me/...` takes no caregiver id; it comes from the account linked to the caregiver |
| Evidence | `clock_events` is append-only, keeps what was scheduled, and has no location columns |

Wiring for these modules is in `src/modules/operations.ts`.
