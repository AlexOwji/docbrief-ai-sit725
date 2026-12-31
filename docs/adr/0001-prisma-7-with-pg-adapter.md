# ADR 0001: Use Prisma ORM 7 with the pg driver adapter and PostgreSQL 18

- **Status:** Accepted
- **Date:** 31 December 2026
- **Trello card:** Configure PostgreSQL and Prisma connection (https://trello.com/c/R0ISzDdK)
- **Related SRS:** sections 2.1 and 4.1 (Next.js + TypeScript, PostgreSQL, Prisma), NFR-01, NFR-04

An ADR (Architecture Decision Record) is a short note that records an
important technical decision, the options considered and why one was chosen,
so future teammates do not have to rediscover the reasoning.

## Context

The SRS specifies PostgreSQL for persistence, accessed through Prisma from
the Next.js server. While setting this up, three facts mattered:

1. **Prisma ORM 8 was released on 22 December 2026** and became the `latest`
   version on npm. It replaces `schema.prisma` with a "contract", has no
   `prisma generate`, `migrate dev` or `db push`, and uses a new migration
   workflow (`migration:plan`, refs). Its documentation and community answers
   are still thin, and some features are "not available yet" (for example the
   `P2002`-style error codes we plan to use for duplicate detection).
2. **Prisma ORM 7 is still supported** and documented at
   https://www.prisma.io/docs/orm/v7. It uses the familiar `schema.prisma` and
   `prisma migrate dev`, but **requires a driver adapter** for direct database
   connections.
3. **PostgreSQL 19 is available**, but Prisma ORM 7's supported database list
   stops at PostgreSQL 18.

## Options considered

| Option | Pros | Cons |
|---|---|---|
| **A. Prisma 7 + `@prisma/adapter-pg`** | Matches the SRS wording and teammates' existing knowledge; mature docs; `migrate dev` workflow; typed client | Must pin versions to avoid an accidental Prisma 8 install |
| B. Prisma 8 | Newest release | Very new (8.0.1); different concepts and commands; missing features we plan to use; higher risk for a time-limited student project |
| C. Plain `pg` with hand-written SQL | No ORM to learn; full control | No migrations or typed queries out of the box; more code to maintain; the SRS names Prisma |

## Decision

Use **option A**:

- `prisma`, `@prisma/client` and `@prisma/adapter-pg` pinned to exactly
  **7.10.1** (no `^`), so `npm install` can never switch to Prisma 8.
- **PostgreSQL 18** (`postgres:18-alpine`) in Docker Compose for local
  development: the newest major version Prisma 7 officially supports.
- One server-only shared client (`src/lib/db/prisma.ts`) with an explicit
  connection pool: 10 connections, a 5 second connection timeout (the driver
  default of "wait forever" would make pages hang when the database is down)
  and a 30 second idle timeout.
- `prisma.config.ts` loads environment variables with `@next/env`, so the
  Prisma CLI and Next.js both read `.env.local`.

### Supporting changes

- **`allowScripts`** in `package.json` approves the reviewed install scripts
  of `prisma` and `@prisma/engines` (they set up the CLI and download the
  migration engine). npm 11 currently only warns about unreviewed scripts but
  will block them in a future release.
- **`overrides`** in `package.json` replace two dependencies that only the
  Prisma CLI uses with their first patched versions, because `npm audit`
  reported high-severity advisories and its suggested fix was to upgrade to
  Prisma 8:
  - `effect` 3.22.6 for GHSA-7589-6fvf-x4pw (ReDoS)
  - `mysql2` 3.25.0 for GHSA-f763-mv98-7rv9 (SQL injection, MySQL only; we
    do not use MySQL)

  After the overrides, `npm audit` reports 0 vulnerabilities and the CLI was
  verified to load its config, generate the client and connect.

## Consequences

- Teammates must not run `npm i prisma@latest`, and should ignore Prisma's
  "update available" message. This is documented in `docs/database.md`.
- Upgrading Prisma means changing all three pinned versions together,
  re-approving install scripts (`npm approve-scripts prisma @prisma/engines`)
  and checking whether the `overrides` are still needed (they can be removed
  once a Prisma 7 release ships patched versions).
- Moving to Prisma 8 later is possible through Prisma's upgrade guide, but
  would be a deliberate team decision, not an accident.
- `npm install` runs `prisma generate` automatically (`postinstall`). An
  install that omits dev dependencies (for example a slim production Docker
  image) must generate the client during the build step instead; this is a
  note for the optional Sprint 2 Docker task.
