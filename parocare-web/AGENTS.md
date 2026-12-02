# Parocare web — agent and contributor guide

This repository is the Parocare frontend workspace. It is separate from `parocare-backend`. Keep product screens and API contracts in sync through the HTTP envelope and permission strings, not through shared runtime code.

## Workspace layout

```text
apps/web          agency product (owners, schedulers, caregivers)
apps/admin        Parocare admin portal (create / suspend / activate agencies)
packages/ui       tokens, globals.css, cn helper; shadcn components land here
packages/api      API envelope types and authenticated fetch client
packages/auth     Zustand session store
packages/permissions  module.submodule.action catalog, useCan, Can
```

## Where code lives

- Routes under `app/` compose features. They do not own business logic.
- Feature logic lives in `src/features/<module>/<submodule>/`.
- Actions are constants in `packages/permissions`. They are not folders.
- A new submodule starts as `permissions.ts` that re-exports its catalog slice. Do not add a product screen until that screen is requested.
- Shared UI primitives go in `packages/ui`. Apps import them; they do not re-implement buttons and inputs.

## Permissions

- Format: `module.submodule.action` (example: `scheduling.assignments.assign`).
- Add or rename strings only in `packages/permissions/src/catalog.ts`.
- Screens import catalog constants. They never invent string literals.
- `<Can need={...}>` and `useCan` hide UI. The API still enforces the same string on every command.
- `apps/web` imports `@parocare/permissions` only. It must never import `@parocare/permissions/platform`.
- `apps/admin` may import `@parocare/permissions/platform` for agency directory actions.

## State

- Zustand (`packages/auth`) holds the session: status, access token, user and permissions, plus draft UI state when needed.
- The access token stays in memory. Never write it to browser storage. `createAuthClient` renews it from the API's `httpOnly` refresh cookie.
- Each app creates its store in `src/lib/session.ts` and passes it to `SessionProvider`. Packages read the session through that provider, never through a shared singleton.
- TanStack Query holds server data (lists, visit cache, mutations). Query hooks live in the submodule `api/` folder. Include the tenant in query keys.
- Request and response types come from `packages/api/src/generated`, created by `npm run api:types` from `parocare-backend/openapi.json`. Do not edit or duplicate them.
- Do not put users, visits, or invoices in Zustand.

## Dates and times

- The API sends agency dates and minutes after midnight, or ready-made text. Show them with `features/records/clock-text.ts`. Never convert them with the browser's timezone.

## Styling

- Do not use React `style={{}}` attributes.
- Tailwind utility classes live on components in `packages/ui` or in feature components.
- Variants use `class-variance-authority` when a component has more than one visual state.
- Theme values (color, radius, type) live in `packages/ui/src/styles/globals.css`. Use token names, never raw colors.
- Reuse the shared components for pages: `AppShell`, `PageHeader`, `DataTable`, `Dialog`, `Drawer`, `StatusBadge`, and the loading, empty, error and no-access states.
- Prefer named components over long utility strings in page JSX.

## Dependency direction

- Apps depend on packages.
- Packages do not import apps.
- `packages/permissions` may depend on `packages/auth`.
- `packages/api` has no dependency on auth or UI; callers pass a token provider.

## Apps stay separate

- `apps/web` never mounts admin routes or platform permissions.
- `apps/admin` is the only place for agency create / activate / suspend screens.
- Both apps share `@parocare/ui`, `@parocare/api`, and the permission helpers.

## Stack defaults

| Concern | Choice |
| --- | --- |
| Framework | Next.js App Router, React 19, TypeScript |
| Styling | Tailwind CSS v4, theme in globals.css |
| Icons | lucide-react (when UI components are added) |
| Micro-motion | tw-animate-css |
| Forms | React Hook Form + Zod 4 (when screens are added) |
| Toasts | sonner (when screens are added) |
| Components | shadcn/ui in `packages/ui` |

## Checks before finishing work

```bash
npm install
npm run typecheck
npm run lint
npm test
npm run build
npm run test:e2e   # needs the backend database running
```

Leave both apps' `dev` servers stopped after a build unless the task asks you to demo UI.

## Backend contract reminders

- Success: `{ success: true, data, message, meta: { timestamp, requestId } }`
- Error: `{ success: false, error: { code, message }, meta }`
- Page: includes `pagination: { page, pageSize, totalItems }`
- `tenantId` comes from the signed-in account. Request bodies never set it.
- Optimistic updates use the integer `version` field from the API.
