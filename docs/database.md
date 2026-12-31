# Database

How DocBrief AI stores data, how to run the database locally, and how to fix
common problems.

Related SRS: section 2.1 and 4.1 (PostgreSQL via Prisma), FR-05 (save approved
analyses), NFR-01 (credentials stay on the server), NFR-04 (database access in
its own module).

## How the pieces fit together

```mermaid
flowchart LR
    subgraph Browser
        UI[DocBrief pages]
    end

    subgraph NextServer["Next.js server (npm run dev)"]
        Routes["API routes<br/>e.g. /api/health/db"]
        Client["getPrismaClient()<br/>src/lib/db/prisma.ts<br/>(server-only)"]
        Pool["PrismaPg adapter<br/>pg connection pool<br/>max 10, 5 s timeout"]
    end

    subgraph CLI["Prisma CLI (npm run db:*)"]
        Config["prisma.config.ts"]
        Schema["prisma/schema.prisma"]
        Migrations["prisma/migrations/"]
    end

    Env[".env.local<br/>DATABASE_URL"]

    subgraph Docker["Docker (npm run db:up)"]
        PG[("PostgreSQL 18<br/>docbrief_ai<br/>docbrief_ai_test")]
    end

    UI -- "HTTP (JSON)" --> Routes
    Routes --> Client --> Pool -- "TCP 127.0.0.1:5432" --> PG
    Env -. "read by Next.js" .-> Client
    Env -. "read via @next/env" .-> Config
    Config --> Schema
    Config --> Migrations -- "apply" --> PG
    Schema -. "prisma generate" .-> Client
```

- **The browser never talks to PostgreSQL.** It calls API routes, and only
  server code can reach the database. `src/lib/db/prisma.ts` imports
  `server-only`, so the build fails if browser code ever imports it
  (SRS NFR-01).
- **One shared client.** `getPrismaClient()` creates one Prisma client and one
  connection pool for the whole server process and reuses it, including across
  hot reloads in development.
- **Same settings everywhere.** Next.js and the Prisma CLI both read
  `DATABASE_URL` from `.env.local` (the CLI through `@next/env` in
  `prisma.config.ts`).
- **The schema is the source of truth.** Tables are described in
  `prisma/schema.prisma`; Prisma turns changes into SQL migration files
  (committed to git) and generates a typed client into `src/generated/prisma`
  (git-ignored, rebuilt by `npm install`).

## Versions

| Component | Version | Notes |
|---|---|---|
| PostgreSQL | 18 (`postgres:18-alpine`) | Newest major version officially supported by Prisma ORM 7 |
| Prisma ORM | 7.10.1, pinned exactly | Prisma 8 is now `latest` on npm and works differently (no `schema.prisma`, no `migrate dev`). Do not run `npm i prisma@latest`. |
| Driver | `@prisma/adapter-pg` (node-postgres) | Prisma 7 requires a driver adapter |

## First-time setup (Docker, recommended)

1. Install and start [Docker Desktop](https://www.docker.com/products/docker-desktop/).
2. In the project folder:

   ```bash
   npm install                  # installs packages and generates the Prisma client
   cp .env.example .env.local   # contains a DATABASE_URL that matches Docker
   npm run db:up                # starts PostgreSQL and waits until it is healthy
   npm run db:deploy            # creates the tables from prisma/migrations
   npm run dev
   ```

3. Open http://localhost:3000/api/health/db. Expected result:
   `{"status":"ok","database":"reachable","latencyMs":...}`

The first `db:up` creates two databases:

| Database | Used for |
|---|---|
| `docbrief_ai` | Development: what `npm run dev` uses |
| `docbrief_ai_test` | Automated tests, which may wipe it freely |

The default connection string is:

```
postgresql://docbrief:docbrief_dev_only@localhost:5432/docbrief_ai
           └─user─┘ └───password────┘ └─host──┘└port┘└database─┘
```

The password is a development-only default. The database only listens on
`127.0.0.1`, so other devices on your network cannot reach it. Never reuse
this password anywhere else.

## Everyday use

| Task | Command |
|---|---|
| Start the database | `npm run db:up` |
| Stop it (keeps data) | `npm run db:down` |
| See applied migrations | `npm run db:status` |
| Apply migrations after `git pull` | `npm run db:deploy` |
| Look at the data | `npm run db:studio` (opens in the browser) |
| Open a SQL prompt | `docker compose exec db psql -U docbrief -d docbrief_ai` |
| Start again with an empty database | `npm run db:reset` (asks first) |
| Delete the Docker volume completely | `docker compose down -v`, then `npm run db:up` |

## Changing the schema

1. Edit `prisma/schema.prisma`.
2. Run `npm run db:migrate -- --name short_description`, for example
   `npm run db:migrate -- --name create_documents_table`. This writes a new
   folder in `prisma/migrations/`, applies it to your database and
   regenerates the client.
3. Commit the schema change **and** the new migration folder in the same pull
   request (separate commits are fine, as long as both are pushed).
4. Teammates run `npm run db:deploy` after pulling.

Never edit a migration that has already been pushed. Add a new migration that
makes the change instead, so everyone's databases stay in step.

## Without Docker (alternative)

You need a local **PostgreSQL 18**, for example
[Postgres.app](https://postgresapp.com/) or Homebrew
(`brew install postgresql@18`, then `brew services start postgresql@18`).
Older versions do not work: the documents table uses `uuidv7()`, which was
added in PostgreSQL 18. On an older server the migrations fail with
`function uuidv7() does not exist`.

1. Create the databases: `createdb docbrief_ai` and `createdb docbrief_ai_test`.
2. Set `DATABASE_URL` in `.env.local` to match your installation. Postgres.app
   and Homebrew usually use your macOS username with no password:
   `postgresql://YOUR_MAC_USERNAME@localhost:5432/docbrief_ai`
3. `npm run db:migrate` needs permission to create a temporary "shadow"
   database. If it fails with error P3014, run
   `psql -d postgres -c 'ALTER USER "YOUR_MAC_USERNAME" CREATEDB;'`.

Do not run Docker's database and a local one at the same time on port 5432
(see Troubleshooting).

## Troubleshooting

| Symptom | Likely cause | Fix |
|---|---|---|
| `/api/health/db` returns `503 unreachable` | The database is not running | `npm run db:up`. Check that Docker Desktop is running. The terminal running `npm run dev` shows the real error (e.g. `ECONNREFUSED`). |
| `Error: Connection url is empty` (Prisma CLI) | No `.env.local`, or it has no `DATABASE_URL` | `cp .env.example .env.local` |
| `DATABASE_URL is not set` in the server log | Same as above, for the running app | Create `.env.local`, then restart `npm run dev` |
| `npm run db:up` fails: port 5432 is already allocated | Another PostgreSQL (Homebrew, Postgres.app) is using the port | Stop it (`brew services stop postgresql@14`, or quit Postgres.app), **or** add `POSTGRES_PORT=5433` to a `.env` file next to `compose.yaml` and change the port in `DATABASE_URL` to `5433` |
| `P1000: Authentication failed` | The Docker volume was created with different credentials | `docker compose down -v` then `npm run db:up` (deletes local data) |
| `function uuidv7() does not exist` when applying migrations | Your PostgreSQL is older than 18 | Use the Docker database (`npm run db:up`) or install PostgreSQL 18 |
| `docbrief_ai_test` does not exist | Your Docker volume was created before the init script existed | `docker compose down -v` then `npm run db:up` (deletes local data) |
| `Cannot find module '../../generated/prisma/client.ts'` | The Prisma client has not been generated | `npm run db:generate` |
| Prisma prints "Update available … `npm i prisma@latest`" | Prisma 8 is the newest release | Ignore it. We deliberately stay on Prisma 7 (see `docs/adr/0001-prisma-7-with-pg-adapter.md`). |
| `npm warn allow-scripts …` after upgrading Prisma | npm wants install scripts reviewed | Check the new version's release notes, then `npm approve-scripts prisma @prisma/engines` |
| `npm warn ERESOLVE overriding peer dependency … eslint` | `eslint-config-next` plugins have not declared ESLint 10 support yet | Harmless; linting still works. Not related to the database. |
| Port 3000 in use when running `npm run dev` | Another app is using it | Next.js picks the next free port and prints it; use that URL |
