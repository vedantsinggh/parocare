# Paro Care backend

This repository is the paro-care backend: a production TypeScript API on PostgreSQL. Fastify handles HTTP. Drizzle is the query builder. The identity module shows the full path from route to database.

## Layouts

A small service can stop at the repository:

```text
route -> controller -> service -> repository -> Drizzle table
```

The repository calls Drizzle directly. Add a DAO when the queries are reused or you want SQL kept out of the mapping code.

This repository is the larger layout:

```text
route -> controller -> application service -> repository port
                                                |
                                                repository adapter -> DAO -> Drizzle table
```

```text
src/
  app.ts                         Fastify app from injected dependencies
  composition-root.ts            wires the real adapters
  server.ts                      process entrypoint
  config/                        environment and limits
  database/                      pool, SQL migrations, postgres errors
  modules/identity/
    domain/                      entity and repository port
    application/                 use cases
    infrastructure/              table, DAO, mapper, repository adapter
    presentation/                Zod schemas, controller, routes
```

Dependency rule: presentation depends on application, application depends on domain, and infrastructure depends on domain. Domain does not import Fastify, Zod, or Drizzle.

## Libraries

| Library     | Role                                                    |
| ----------- | ------------------------------------------------------- |
| Fastify 5   | HTTP server, hooks, error handler                       |
| Zod 4       | Create, Update, and Read schemas at the controller edge |
| Drizzle     | typed table schema and queries                          |
| postgres.js | PostgreSQL pool                                         |
| jose        | access-token sign and verify                  |
| bcryptjs    | password hash behind `PasswordHasher`                   |
| Pino        | service logs, plus Fastify request logs                 |
| Vitest      | unit tests and in-process Postgres tests                |
| PGlite      | Postgres used by the DAO test, no Docker required       |

## Rules every module follows

- `tenant_id` comes from the signed-in account. Request bodies cannot set it.
- Tenant queries filter `tenant_id` and `deleted_at is null`.
- Audit columns: `created_at`, `updated_at`, `created_by`, `updated_by`, `deleted_at`, `deleted_by`, `version`.
- Updates put `version` in the `WHERE` clause and increment it.
- Sort fields are a fixed set. Page size max is 100. Search uses parameterized `ILIKE`.
- Permissions are `module.submodule.action` strings checked in use cases. A test keeps them identical to the web catalog.
- Domain timestamps come from an injected `Clock`.
- Success: `{ success, data, message, meta: { timestamp, requestId } }`
- Error: `{ success: false, error: { code, message }, meta }`
- Page: `data`, `message`, and `pagination: { page, pageSize, totalItems }`
- Routes require a token unless they set `config: { public: true }`.

## Sign-in and permissions

- An email address belongs to one agency.
- The access token lasts 15 minutes and names only the account. Status and permissions are read on every request, so deactivation and grant changes apply at once.
- The refresh token is an `httpOnly`, `SameSite=Strict` cookie, rotated on use and valid for 14 idle days. Reusing an old one ends every session from that sign-in. The web apps and API must therefore be served from the same site.
- Roles (`owner`, `admin`, `scheduler`, `caregiver`) are defined in `src/modules/identity/domain/roles.ts`. Accounts add individual permissions on top. Nobody grants what they lack, only an owner changes an owner, and one active owner always remains.
- Invitation (7 days) and password reset (1 hour) links are single use; only hashes are stored.
- Parocare operators are separate accounts that work only under `/api/platform/v1`.

## Run locally

```bash
cp .env.example .env
docker compose up -d      # port 5432 taken? set DB_PORT and DATABASE_URL in .env
npm install
npm run db:migrate
npm run dev
```

Create an agency and its owner. Without `OWNER_PASSWORD` the command prints an activation link:

```bash
OWNER_PASSWORD='choose-a-long-password' npm run provision -- agency \
  --name "Pacific Home Care" --email owner@example.com --owner "Alex Owner"
```

Create a Parocare operator:

```bash
OPERATOR_PASSWORD='choose-a-long-password' npm run provision -- operator --email ops@example.com --name "Sam"
```

Email goes over SMTP when `SMTP_USER` and `SMTP_PASSWORD` are set. Otherwise development prints it in the API log, or writes files when `MAIL_OUTBOX_DIR` is set; production then fails each delivery.

## Telling people things

Modules call `Notifier.notify` for in-app news (with optional email) or `EmailDispatch.requestEmail` for a message written at send time, inside the unit of work that caused it. The notifications module tracks each email: five attempts, then a phone follow-up flag.

`/health` is liveness. `/ready` runs `select 1`. The server does not apply migrations on startup. Run `npm run db:migrate` as a deploy step.

## Shared platform rules

- A use case that changes data runs in a `UnitOfWork`, and records its audit entry and outbox event inside it.
- `audit_log` is append-only; the database rejects updates and deletes. Entries hold identifiers, never secrets or personal data.
- The outbox worker delivers at least once. Handlers must be safe to repeat. Register them in `src/composition-root.ts`.
- Writes that clients may retry accept an `Idempotency-Key` header through `idempotent(...)` in the route. Do not use it where the response holds secrets, because responses are stored.
- Tenant tables use `auditColumns()` and filter with `activeInTenant()`.
- After changing routes, run `npm run openapi:export`, then `npm run api:types` in `parocare-web`.

`npm test` runs the database tests on PGlite. Set `TEST_DATABASE_URL` to also run them on PostgreSQL, including the concurrency cases.

## Add a module

1. Create `src/modules/<name>/domain` with an entity and a repository interface.
2. Put use cases in `application`. Depend on the repository port, `Clock`, and `Logger`.
3. Add a Drizzle table, a DAO, a mapper, and a repository adapter under `infrastructure`.
4. Add Zod Create, Update, and Read schemas, a controller, and routes under `presentation`.
5. Add the next SQL file in `src/database/migrations`. Keep its column names aligned with the Drizzle table.
6. Construct the controller in `src/composition-root.ts` and register the routes from `src/app.ts`.

## Scripts

- `npm run dev` starts the API with `tsx`
- `npm run build` compiles to `dist`
- `npm test` runs unit, HTTP, architecture, and PGlite tests
- `npm run lint` and `npm run typecheck`
- `npm run db:migrate` applies pending SQL files
- `npm run seed` fills an agency with sample data (see `documentation/SAMPLE_DATA.md`)
- `npm run provision` creates an agency owner or a platform operator
- `npm run openapi:export` rewrites `openapi.json`

## Next production pieces

Cleanup of expired sessions, tokens, idempotency keys and processed outbox events, and the next bounded contexts. The composition root is the place to add those adapters.
