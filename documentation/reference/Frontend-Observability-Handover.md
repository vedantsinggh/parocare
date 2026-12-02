> **Reference copy, added 2026-11-30.** A general frontend and observability guide. It mentions FastAPI, documents, leads and branches, which do not apply to Parocare; only its stack, testing, privacy and quality advice was used. Where it differs from the code or [../DECISIONS.md](../DECISIONS.md), those win.

# Frontend & Observability Handover

## 1. Project Overview

### Frontend Stack

The application uses:

- **React**
- **Next.js**
- **TypeScript**
- **Zustand** for client-side/global state
- **Tailwind CSS** for styling

The frontend should follow a modular, feature-oriented architecture rather than placing all logic into global stores or generic utility files.

---

# 2. State Management

The application should distinguish between three types of state.

### 2.1 Client / Global State — Zustand

Use Zustand for state that belongs to the client application.

Examples:

- Logged-in user
- Current tenant
- Current branch
- Sidebar state
- UI preferences
- Theme
- Temporary selections
- Other cross-component client state

Do **not** use Zustand as a replacement for server-state management.

Example:

```ts
interface AppStore {
  sidebarOpen: boolean;
  setSidebarOpen: (open: boolean) => void;
}
```

---

### 2.2 Server State — TanStack Query

Use **TanStack Query** for data retrieved from APIs.

Examples:

- Documents
- Customers
- Leads
- Users
- Branches
- Permissions
- Dashboard statistics
- Application metadata

Responsibilities include:

- API caching
- Refetching
- Mutations
- Loading/error states
- Pagination
- Query invalidation
- Optimistic updates where appropriate

This prevents API data from unnecessarily being duplicated inside Zustand.

---

### 2.3 Form State — React Hook Form

Use **React Hook Form** for forms.

Combine it with **Zod** for validation.

Recommended pattern:

```text
React Hook Form
       │
       ▼
     Zod
       │
       ▼
Validation
       │
       ▼
API mutation
       │
       ▼
TanStack Query
```

---

# 3. Recommended Libraries

## Core

| Library | Purpose |
|---|---|
| Next.js | Application framework |
| React | UI |
| TypeScript | Type safety |
| Zustand | Client state |
| TanStack Query | Server state |
| Tailwind CSS | Styling |

## UI

| Library | Purpose |
|---|---|
| shadcn/ui | Reusable UI components |
| Radix UI | Accessible UI primitives |
| Lucide React | Icons |

## Forms

| Library | Purpose |
|---|---|
| React Hook Form | Form management |
| Zod | Validation/schema definitions |

## Data

| Library | Purpose |
|---|---|
| TanStack Table | Complex data tables |
| Recharts | Charts/dashboard visualization |
| date-fns | Date manipulation |

## Testing

| Library | Purpose |
|---|---|
| Vitest | Unit testing |
| React Testing Library | Component testing |
| Playwright | End-to-end testing |

---

# 4. Document Management

Since this is a document-heavy application, document handling should be treated as a dedicated feature.

Recommended components:

- File upload
- Upload progress
- Drag-and-drop
- File validation
- Document preview
- PDF preview
- Document metadata
- Document status
- Bulk document operations

Potential libraries:

- **Uppy** — advanced file uploads
- **React-PDF** — PDF viewing
- **pdf-lib** — PDF manipulation
- **dnd-kit** — drag-and-drop

For large files, prefer direct uploads to object storage using backend-generated **presigned URLs**, rather than routing the entire file through the Next.js server.

---

# 5. Frontend Architecture

Recommended structure:

```text
src/
├── app/
│   ├── (auth)/
│   ├── (dashboard)/
│   ├── layout.tsx
│   └── ...
│
├── components/
│   ├── ui/
│   ├── shared/
│   └── layouts/
│
├── features/
│   ├── auth/
│   │   ├── components/
│   │   ├── hooks/
│   │   ├── services/
│   │   ├── schemas/
│   │   └── types/
│   │
│   ├── documents/
│   ├── customers/
│   ├── leads/
│   ├── users/
│   ├── tenants/
│   └── branches/
│
├── hooks/
├── lib/
│   ├── api-client.ts
│   ├── query-client.ts
│   ├── permissions.ts
│   └── utils.ts
│
├── stores/
├── providers/
└── types/
```

Each major feature should ideally contain its own:

- Components
- Hooks
- API/service functions
- Validation schemas
- Types

This keeps features independent and prevents the codebase from becoming a collection of globally shared files.

---

# 6. API Layer

Create a centralized API client rather than calling APIs directly from arbitrary components.

Example architecture:

```text
Component
    │
    ▼
TanStack Query hook
    │
    ▼
Feature service
    │
    ▼
API client
    │
    ▼
FastAPI backend
```

For example:

```text
features/documents/
├── hooks/
│   └── useDocuments.ts
├── services/
│   └── documents.service.ts
├── schemas/
│   └── document.schema.ts
└── types/
    └── document.types.ts
```

---

# 7. Backend Type Safety

The FastAPI backend exposes an OpenAPI specification.

Use this to generate TypeScript types and, where appropriate, API clients.

Recommended flow:

```text
FastAPI
   │
   ▼
OpenAPI
   │
   ▼
Type generation
   │
   ▼
TypeScript frontend
```

Potential tooling:

- `openapi-typescript`
- `Orval`

This avoids maintaining duplicate request/response interfaces manually.

---

# 8. Authentication & Authorization

Authentication and authorization should be handled separately.

### Authentication

Determines:

> Who is the user?

### Authorization

Determines:

> What is the user allowed to do?

Frontend permission handling can use a centralized permission system such as **CASL** if the application's RBAC/permission model becomes sufficiently complex.

Example:

```ts
can("read", "Document");
can("upload", "Document");
can("approve", "Document");
can("delete", "Document");
```

However, frontend permissions are only for UI/UX.

**The FastAPI backend must independently enforce every authorization rule.**

Never rely on:

```ts
if (user.isAdmin) {
   // allow delete
}
```

as the actual security boundary.

---

# 9. Next.js Server vs Client Components

Do not make the entire application a Client Component merely because Zustand is being used.

Prefer:

```text
Server Component
      │
      ├── Fetch/render server-side data where appropriate
      │
      └── Client Component
              │
              ├── Zustand
              ├── React Hook Form
              └── Interactive UI
```

Use `"use client"` only where client-side functionality is required.

Examples:

### Usually Client Components

- Forms
- Interactive tables
- Zustand consumers
- Drag-and-drop
- Modals with client interaction
- File upload interfaces

### Can remain Server Components

- Static layouts
- Static content
- Server-renderable pages
- Components that don't require browser APIs or client state

---

# 10. Error Monitoring

Instead of immediately committing to a paid Sentry setup, the project can use a free/open-source observability solution.

## Recommended starting point: GlitchTip

GlitchTip is compatible with the Sentry SDK ecosystem and can be self-hosted.

It can be used for:

- Frontend exceptions
- Backend exceptions
- Error aggregation
- Stack traces
- Basic performance/error monitoring

Architecture:

```text
Next.js ─────────┐
                 │
FastAPI ─────────┼──► GlitchTip
                 │
Other services ──┘
```

The major advantage is that the application can use Sentry-compatible instrumentation while keeping the monitoring infrastructure under project control.

---

# 11. Alternative Observability Stack

If broader observability is required:

```text
                    ┌──► GlitchTip
                    │      Errors
                    │
Application ────────┼──► SigNoz
                    │      Logs / traces
                    │
                    ├──► Prometheus
                    │      Metrics
                    │
                    └──► Grafana
                           Dashboards
```

### GlitchTip

Use for:

- Exceptions
- Stack traces
- Application errors

### SigNoz

Use for:

- Logs
- Metrics
- Distributed tracing
- OpenTelemetry

### Prometheus

Use for:

- Infrastructure metrics
- Service metrics
- Resource utilization

### Grafana

Use for:

- Monitoring dashboards
- Infrastructure visualization
- Alerts

For the initial deployment, this entire stack may be unnecessary. Start with GlitchTip and add the others when operational requirements justify them.

---

# 12. Security & PII

This application handles potentially sensitive documents and personal information.

Telemetry must not accidentally capture sensitive data.

Do not send:

- Aadhaar numbers
- PAN numbers
- Bank account information
- Document contents
- Authentication tokens
- Passwords
- Session cookies
- Sensitive API request bodies
- Sensitive API response bodies

Configure error monitoring to scrub sensitive fields before transmission.

For session replay tools, carefully configure masking/redaction.

---

# 13. Testing Strategy

Testing should be divided into three levels.

### Unit Tests

Use:

**Vitest**

Test:

- Utility functions
- Validation
- Business logic
- State logic

---

### Component Tests

Use:

**React Testing Library**

Test:

- Forms
- Components
- User interactions
- Validation behaviour

---

### End-to-End Tests

Use:

**Playwright**

Test complete workflows.

Examples:

```text
Login
  ↓
Dashboard
  ↓
Create customer
  ↓
Upload document
  ↓
Submit application
  ↓
Verify status
```

Critical workflows should have E2E coverage.

---

# 14. Code Quality

Recommended tooling:

```text
TypeScript
    +
ESLint
    +
Prettier
    +
Husky
    +
lint-staged
```

Pre-commit checks should ideally run:

```text
ESLint
TypeScript checks
Formatting
Relevant tests
```

CI should additionally run the full test suite and build.

---

# 15. Suggested CI/CD Pipeline

Recommended pipeline:

```text
Git Push
   │
   ▼
Lint
   │
   ▼
Type Check
   │
   ▼
Unit Tests
   │
   ▼
Build
   │
   ▼
E2E Tests
   │
   ▼
Docker Build
   │
   ▼
Deployment
```

Production deployment should only occur after successful CI checks.

---

# 16. Recommended Initial Implementation Order

Do not install every library at once.

Implement in this order:

### Phase 1 — Foundation

- TypeScript
- Tailwind
- shadcn/ui
- ESLint
- Prettier
- Basic project structure

### Phase 2 — Data Architecture

- TanStack Query
- Centralized API client
- OpenAPI type generation

### Phase 3 — Forms

- React Hook Form
- Zod
- Shared validation schemas

### Phase 4 — Complex UI

- TanStack Table
- Document upload
- PDF preview
- Charts

### Phase 5 — Security

- Authentication
- RBAC/permissions
- API authorization
- PII handling

### Phase 6 — Testing

- Vitest
- React Testing Library
- Playwright

### Phase 7 — Observability

- GlitchTip
- Logging
- Metrics
- Optional SigNoz/Prometheus/Grafana

---

# 17. Final Recommended Stack

```text
Frontend
├── Next.js
├── React
├── TypeScript
└── Tailwind CSS

State
├── Zustand
└── TanStack Query

Forms
├── React Hook Form
└── Zod

UI
├── shadcn/ui
├── Radix UI
└── Lucide React

Data
├── TanStack Table
├── Recharts
└── date-fns

Documents
├── Uppy
├── React-PDF
└── pdf-lib

API
├── Central API client
└── OpenAPI / Orval

Authorization
└── CASL (if required)

Testing
├── Vitest
├── React Testing Library
└── Playwright

Observability
├── GlitchTip
├── Prometheus
├── Grafana
└── SigNoz (if required)

Quality
├── ESLint
├── Prettier
├── Husky
└── lint-staged
```

## Key Architectural Rules

1. **Zustand is for client state, not all application data.**
2. **TanStack Query is the default for server state.**
3. **React Hook Form + Zod is the default for forms.**
4. **Backend authorization remains the actual security boundary.**
5. **Do not expose sensitive document/PII data through telemetry.**
6. **Keep Next.js Server Components where possible.**
7. **Use feature-based modules for domain functionality.**
8. **Generate frontend API types from the FastAPI OpenAPI specification.**
9. **Add libraries only when they solve an actual requirement.**
10. **Start with GlitchTip for error monitoring; expand to full observability only when needed.**
