> **Reference copy, added 2026-11-30.** The original Phase 1 handoff pack. Repository and install details were replaced because they described the old hosting. Its build status section is out of date. Where it differs from the code or [../DECISIONS.md](../DECISIONS.md), those win.

# Parocare Phase 1 — Complete Handoff Pack

**Download this file** as the single teammate pack: product intent, design system, all UI screens, Figma/FigJam links, architecture, repos, and local install.

| Field | Value |
| --- | --- |
| Product | Parocare — multi-tenant SaaS for private-pay home-care agencies in British Columbia |
| Phase | Phase 1 (pilot: ~10–60 caregivers) |
| Design host | **Figma + FigJam** (not Canva — no Canva boards were created) |
| Code host | GitHub monorepo (this repository) |
| Surfaces | Agency web · Caregiver mobile web · Parocare admin |
| PRD (markdown) | `docs/PRD-Phase-1.md` |
| PRD (PDF) | `docs/Parocare-Phase-1-PRD.pdf` |

Frozen Founder requirements take precedence over any conflicting implementation convenience.

---

## 1. Quick links (open these first)

### Design — Figma / FigJam

| What | Link |
| --- | --- |
| **Master Design file (all 35 screens)** | https://www.figma.com/design/R5lOlF0pCnpQrGQSH8XYGy |
| FigJam — modules map | https://www.figma.com/board/UPZ6V2NY5NXaHVys3BQSEt |
| FigJam — primary ops journey | https://www.figma.com/board/4Ut1tBAnRZsx1qpJhV6B1Y |
| Legacy PNG dump (reference only) | https://www.figma.com/design/DtSlcsVWalXaBBWK1Xzs42 |

### Per-module Figma Design files

| Module | Figma file |
| --- | --- |
| Auth | https://www.figma.com/design/Lc04rgLrsp1o4ZHYCTE0GJ |
| Dashboard | https://www.figma.com/design/uUflSYGWE3CFUpFEugBsZj |
| Clients | https://www.figma.com/design/AanWpLFH9gCLiiuhtIvx7A |
| Caregivers | https://www.figma.com/design/rFOKNk1QdZj1ZrT4wTIQnX |
| Scheduling | https://www.figma.com/design/iql9CJNVC4XGPbEOxcYf5D |
| Coverage | https://www.figma.com/design/nfeayFk7mUNY0tJF8hTBVl |
| Caregiver web | https://www.figma.com/design/PcI96gLViSEdc1ytZnlkDA |
| Verification | https://www.figma.com/design/yevoW2Eg1Fn7BsRlHujaRz |
| Timesheets | https://www.figma.com/design/tjRwfQn6P5vQpHTV6d7qM4 |
| Billing | https://www.figma.com/design/UaGl69z6KA9rs842TUEnlN |
| Incidents | https://www.figma.com/design/VJsr2EUEl4khkFfEFVTRcl |
| Reporting | https://www.figma.com/design/392YNDLxnKEw1fx9iJEP52 |
| Identity | https://www.figma.com/design/xNSgni5eYr6YOiN5ZXZHuB |
| Agency | https://www.figma.com/design/J3FRTF88nAQ7MDR2Ly6t5X |
| Admin | https://www.figma.com/design/u9XKRcfeO2Z9TWOow2PSwH |

> **Note on “Canva”:** Designs live in **Figma Design** (editable screens) and **FigJam** (flow maps). There is no Canva file for Phase 1.

### Code

The backend and web app now live together in this GitHub repository. See [../GETTING_STARTED.md](../GETTING_STARTED.md).

---

## 2. What the client wants

### Problem

BC private-pay home-care agencies run scheduling, replacements, visit verification, timesheets, and billing across spreadsheets/email. That causes uncovered shifts, lost clock evidence, and invoice drafts that don’t match approved work.

### Phase 1 outcome

Agencies manage **scheduling, replacements, verified visits, timesheets, and client invoice drafts** inside Parocare instead of repeatedly exporting to spreadsheets.

Parocare provides software. It does **not** supply caregivers.

### Who uses it

| Role | Product | What they do |
| --- | --- | --- |
| Owner / admin | Agency web | Settings, staff, permissions, agreements, oversight |
| Scheduler / coordinator | Agency web | Clients, caregivers, schedule, coverage, verification, timesheets, drafts, incidents, reports |
| Caregiver (employee or contractor) | Mobile web | Own schedule, offers, clock in/out, basic notes |
| Parocare operator | Admin portal | Create / activate / suspend agencies; time-limited support sessions |
| Client / family | — | **No self-service portal in Phase 1** |

### Explicitly deferred (do not build)

| Deferred | Boundary |
| --- | --- |
| SMS / broad messaging | Email + in-app only |
| AI phone agent | Not Phase 1 |
| Lone-worker / SOS | Not Phase 1 software |
| Auto week-wide reshuffle | Suggest only; never silently rework confirmed visits |
| Custom report builder | Fixed reports only |
| Client/family portal | Agency manages client data |
| Native mobile apps | Responsive mobile web first |
| Multi-branch orgs | Single agency tenant |
| Payment collection / payroll / full accounting | Drafts + payable summaries only |
| SaaS self-checkout for Parocare billing | Must not be invented |
| Signature module | Optional, **default OFF** |
| Contractor GPS | **OFF** until Founder approval |
| Drag-and-drop scheduling | Click-to-edit first |
| Match-% scores | Plain-language eligibility only |

---

## 3. Design system & UI patterns

### Tokens

| Token | Value |
| --- | --- |
| Font | **Inter** 400 / 500 / 600 / 700 |
| Primary / hover | `#2563EB` / `#1D4ED8` |
| Background / surface | `#F8FAFC` / `#FFFFFF` |
| Text primary / secondary | `#0F172A` / `#64748B` |
| Border / muted | `#E2E8F0` / `#F1F5F9` |
| Success | `#16A34A` |
| Warning | `#D97706` |
| Error | `#DC2626` |
| Info | `#0284C7` |
| Radius | controls ~6px; inputs/buttons 6–8; cards 8–12; dialogs 12 |
| Shell | sidebar ~248px |

Encoded in mockups and in `packages/ui/src/styles/globals.css`.

### Interaction patterns

1. **Page shell:** sidebar nav + page title + one primary action + filters/toolbar + content  
2. **Status:** color always paired with text label (never color alone)  
3. **Scheduling:** **click visit → drawer + quick actions**. **No drag-and-drop** until Founder decision  
4. **Series edits:** this occurrence · this and future · entire series (completed visits never rewritten)  
5. **Constraints:** hard block vs warning vs override-with-reason (permission + reason, server-side)  
6. **Coverage:** eligibility first; plain language; employees assign; contractors **must** get offer-and-acceptance  
7. **Hours/money (keep distinct):** preferred target · scheduled · actual · employee payable · contractor payable · client billable  
8. **Notifications:** email + in-app; SMS deferred  
9. **Caregiver GPS/signature:** OFF / optional default OFF  
10. **Admin support:** time-limited, audited — never permanent unrestricted access  

### Frontend stack conventions

| Concern | Choice |
| --- | --- |
| Framework | Next.js App Router, React 19, TypeScript |
| Styling | Tailwind v4 + tokens in `packages/ui` (no React `style={{}}`) |
| Components | shadcn/ui in `packages/ui` |
| Forms | React Hook Form + Zod |
| Server data | TanStack Query |
| Session | Zustand (`packages/auth`) |
| Permissions UI | `useCan` / `<Can>` from `@parocare/permissions` |

---

## 4. All UI screens (35) + meaning

Layer naming: `module__NN-name.svg`

| # | Module | Layer | What it shows |
| --- | --- | --- | --- |
| 1 | Auth | `auth__01-login` | Agency staff sign-in |
| 2 | Auth | `auth__02-accept-invite` | Invite activation |
| 3 | Auth | `auth__03-notifications-inbox` | Offers / schedule / exceptions inbox |
| 4 | Dashboard | `dashboard__01-ops-home` | Action queue (uncovered, offers, clocks, incidents) |
| 5 | Clients | `clients__01-client-list` | Status filters Inquiry → Discharged |
| 6 | Clients | `clients__02-client-detail` | Contacts / requirements / locations |
| 7 | Clients | `clients__03-status-change` | Future-visit impact; history preserved |
| 8 | Caregivers | `caregivers__01-caregiver-list` | Employee vs contractor paths |
| 9 | Caregivers | `caregivers__02-caregiver-detail` | Credentials; hard-block if missing |
| 10 | Caregivers | `caregivers__03-time-off-inbox` | Approve/decline; flag affected visits |
| 11 | Scheduling | `scheduling__01-weekly-schedule` | Weekly grid; click cells; **no DnD** |
| 12 | Scheduling | `scheduling__02-visit-drawer-quick-actions` | Selected visit → drawer + quick actions |
| 13 | Scheduling | `scheduling__03-edit-visit-dialog` | Edit visit + series scope |
| 14 | Scheduling | `scheduling__04-constraint-conflict` | Hard block / warning / override |
| 15 | Scheduling | `scheduling__05-publish-week` | Publish summary; open shifts stay uncovered |
| 16 | Coverage | `coverage__01-coverage-queue` | Call-offs / escalations |
| 17 | Coverage | `coverage__02-suggestions-and-offers` | Plain-language eligibility; offer vs assign |
| 18 | Caregiver web | `caregiver-web__01-my-schedule` | Mobile web schedule |
| 19 | Caregiver web | `caregiver-web__02-visit-clock` | Clock in/out; GPS/signature OFF defaults |
| 20 | Verification | `verification__01-exception-queue` | Short visit / missing clock-out |
| 21 | Verification | `verification__02-clock-correction` | Correction keeps original evidence |
| 22 | Timesheets | `timesheets__01-periods` | Period list |
| 23 | Timesheets | `timesheets__02-period-detail` | Actual vs payable distinct |
| 24 | Billing | `billing__01-agreements` | Agreement rules (no invented rates) |
| 25 | Billing | `billing__02-invoice-drafts` | Drafts only; no payment collection |
| 26 | Incidents | `incidents__01-incident-list` | Structured incident list (no SOS) |
| 27 | Incidents | `incidents__02-incident-detail` | Detail / actions / resolution |
| 28 | Reporting | `reporting__01-basic-reports` | Fixed reports + CSV export |
| 29 | Identity | `identity__01-staff-list` | Staff accounts |
| 30 | Identity | `identity__02-invite-staff` | Invite flow |
| 31 | Identity | `identity__03-grants` | Permission grants |
| 32 | Agency | `agency__01-settings` | Tenant settings |
| 33 | Admin | `admin__01-agency-directory` | Platform agency list |
| 34 | Admin | `admin__02-agency-detail` | Activate / suspend |
| 35 | Admin | `admin__03-support-session` | Time-limited audited support |

### Primary ops journey (review order)

Auth → Dashboard → Clients → Caregivers → Scheduling → Coverage → Caregiver web → Verification → Timesheets → Billing → Incidents/Reports → Identity/Agency → Admin

Domain rule: **Coverage proposes, Scheduling commits.**

---

## 5. Architecture & repos

### Two repositories

| Repo | Role |
| --- | --- |
| `parocare-backend` | Fastify API + Postgres + DDD modules |
| `parocare-web` | Next.js monorepo: `apps/web`, `apps/admin`, shared packages |

Sync through HTTP envelope + permission strings — not shared runtime packages.

### Backend layout

```text
route → controller → application service → repository port
                                       ↓
                        repository adapter → DAO → Drizzle table
```

Hard rules:

- `tenant_id` from JWT only (never request body)
- Soft delete + audit columns + optimistic `version`
- Permission **strings** checked in use cases
- Envelope: `{ success, data|error, meta }`

Current modules shipped in skeleton: `users`, `health`. Other Phase 1 domains are designed but largely not built yet.

### Frontend layout

```text
apps/web          agency + caregiver mobile web
apps/admin        platform admin only
packages/ui       tokens + components
packages/api      fetch + envelope types
packages/auth     Zustand session
packages/permissions  module.submodule.action catalog
design/phase1-screens SVG + Figma handoff sources
docs/             PRD markdown + PDF
```

`apps/web` must never import platform permissions. Admin is the only place for create/activate/suspend agency UX.

### Permission format

`module.submodule.action`  
Source: `packages/permissions/src/catalog.ts`  
Examples: `scheduling.assignments.assign`, `coverage.offers.create`, `platform.agencies.suspend`

---

## 6. Hours & money model (must stay distinct)

1. Preferred weekly target  
2. Scheduled weekly hours  
3. Actual worked hours  
4. Employee payable  
5. Contractor payable  
6. Client billable / invoice draft  

Never collapse these in UI, API, or exports.

---

## 7. Local install

See [../GETTING_STARTED.md](../GETTING_STARTED.md).

---

## 8. Repo file map (where things live)

| Artifact | Path |
| --- | --- |
| This handoff | `documentation/reference/Parocare-Phase-1-Complete-Handoff.md` |
| Full PRD (markdown) | `docs/PRD-Phase-1.md` |
| Full PRD (PDF) | `docs/Parocare-Phase-1-PRD.pdf` |
| UI teammate map | `design/phase1-screens/TEAM_HANDOFF.md` |
| Screen inventory | `design/phase1-screens/SCREEN_INVENTORY.md` |
| SVG sources | `design/phase1-screens/<module>/*.svg` |
| Local `.fig` archive | `design/phase1-screens/fig/Parocare-Phase1-UI-screens.fig` |
| Contributor rules | `AGENTS.md` |
| Permission catalog | `packages/permissions/src/catalog.ts` |

---

## 9. Acceptance scenarios (definition of done)

| ID | Scenario |
| --- | --- |
| A | Recurring series create + publish + caregiver notifications |
| B | Call-off → suggestions → employee assign or contractor offer → confirm |
| C | Concurrent schedulers cannot double-assign |
| D | Credential hard-block (or override with permission + reason) |
| E | Client hospitalized → future visits impacted; history preserved |
| F | Short/missing clock → exception → correction keeps original evidence |
| G | Cross-tenant isolation |
| H | Email failure → delivery state + phone follow-up flag |
| I | Replacement impact preview |
| J | Missed/expired offer → still uncovered + escalated |
| K | Billing draft from approved actuals + agreement (no payment) |
| L | Contractor clock with GPS OFF still records visit |

---

## 10. Open configs (do not invent)

Offer deadlines · pay/bill rates · geofence · timesheet/override approvers · pilot pricing · whether/when to enable DnD, GPS, or signatures.

---

## 11. Current build status (honest)

| Area | Status |
| --- | --- |
| Founder requirements / PRD | Documented |
| Design system + 35 UI screens | SVG + Figma Design files ready |
| FigJam flow maps | Ready |
| Frontend skeleton (apps + packages + permissions) | Ready |
| Backend skeleton (Users + Health + architecture) | Ready |
| Full product modules (scheduling, coverage, etc.) | **Mostly not implemented yet** — designs guide build |

---

*Pack generated for teammate distribution. Prefer Figma links in §1 for visuals; prefer `docs/PRD-Phase-1.md` for full narrative requirements.*
