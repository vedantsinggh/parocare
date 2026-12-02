# Parocare

Monorepo for the Parocare platform.

Node 22 is required (`.nvmrc`). To check changes before each commit, run `git config core.hooksPath .githooks` once.

Project documentation, including the current handover, is in [`documentation/`](./documentation/README.md).

## Packages

- [`parocare-backend`](./parocare-backend/README.md) — TypeScript / Fastify / Drizzle API on PostgreSQL
- [`parocare-web`](./parocare-web/README.md) — Next.js agency web app (`@parocare/web`), admin portal (`@parocare/admin`), and shared UI/auth/permission packages
