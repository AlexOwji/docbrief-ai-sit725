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

## Data model

The MVP stores one kind of record, a **saved analysis**: a document's text plus
the AI output after the student has reviewed and approved it (SRS FR-05,
section 4.3). So there is a single table, `documents`, and no relationships.
Unreviewed or failed AI results are never stored (SRS FR-08), and uploaded PDF
files are never stored, only their extracted text and file name (NFR-05).

### Entity relationship diagram

```mermaid
erDiagram
    documents {
        uuid id PK "default uuidv7()"
        text title UK "not blank, max 200 characters"
        text source_type "text or pdf"
        text original_filename "PDF only, otherwise NULL"
        text original_text "not blank, max 20,000 characters"
        char(64) source_hash UK "SHA-256 of original_text"
        text summary "not blank"
        text[] key_points "3 to 5 items"
        text[] keywords "3 to 8 items"
        text category "one of 5 categories"
        timestamptz created_at "default now()"
        timestamptz updated_at "set by Prisma on every change"
    }
```

`UK` marks the two columns of the unique pair (`source_hash`, `title`): the
same text cannot be saved twice under the same title.

### Data dictionary

Prisma field names (used in TypeScript) are camelCase; the database columns
use the snake_case names from SRS section 4.3.

| Column (Prisma field) | Type | Required | Default | Rule enforced by the database | SRS |
|---|---|---|---|---|---|
| `id` (`id`) | `uuid` | Yes | `uuidv7()` | Primary key | 4.3 |
| `title` (`title`) | `text` | Yes | | Not blank; at most 200 characters | FR-04 |
| `source_type` (`sourceType`) | `text` | Yes | | `text` (pasted) or `pdf` (uploaded) | FR-01, FR-02 |
| `original_filename` (`originalFilename`) | `text` | Only for PDFs | `NULL` | Required for `pdf`, must be `NULL` for `text`; not blank; at most 255 characters | FR-05, NFR-05 |
| `original_text` (`originalText`) | `text` | Yes | | Not blank; at most 20,000 characters (same limit as `MAX_DOCUMENT_CHARACTERS`) | FR-01, FR-02 |
| `source_hash` (`sourceHash`) | `char(64)` | Yes | | Must equal `docbrief_sha256_hex(original_text)` | Duplicate rule |
| `summary` (`summary`) | `text` | Yes | | Not blank | FR-03, FR-04 |
| `key_points` (`keyPoints`) | `text[]` | Yes | | Not `NULL`; one-dimensional; 3 to 5 items; no `NULL` or empty items | FR-03, FR-04 |
| `keywords` (`keywords`) | `text[]` | Yes | | Not `NULL`; one-dimensional; 3 to 8 items; no `NULL` or empty items | FR-03, FR-06 |
| `category` (`category`) | `text` | Yes | | One of `Lecture notes`, `Journal article`, `Assignment brief`, `Textbook chapter`, `Other` (same as `DOCUMENT_CATEGORIES`) | FR-03 |
| `created_at` (`createdAt`) | `timestamptz(3)` | Yes | `CURRENT_TIMESTAMP` | | 4.3 |
| `updated_at` (`updatedAt`) | `timestamptz(3)` | Yes | Set by Prisma | | 4.3 |

Notes:

- **Characters are Unicode characters.** An emoji counts as 1, as in
  PostgreSQL's `char_length()` and our validation (`Array.from`). JavaScript's
  `.length` would count it as 2.
- **"Not blank"** means the value contains at least one non-whitespace
  character.
- **Timestamps** include the time zone (`timestamptz`) and are stored to the
  millisecond, so they display correctly in any time zone (e.g. Melbourne).
- **`id` uses UUIDv7**, which starts with a timestamp. New rows are added in
  roughly time order, which keeps the primary key index compact, and IDs
  cannot be guessed from each other the way 1, 2, 3 could.
- **`source_hash`** is calculated by the app in Node:
  `createHash("sha256").update(text, "utf8").digest("hex")`. The database
  checks that it matches, so the duplicate rule cannot be fooled by a wrong
  hash.

### Indexes

| Name | Columns | Purpose |
|---|---|---|
| `documents_pkey` | `id` | Primary key: find one saved analysis (open, edit, delete) |
| `documents_source_hash_title_key` | `source_hash`, `title` (unique) | Duplicate rule; also fast "is this already saved?" checks |
| `documents_created_at_id_idx` | `created_at DESC`, `id DESC` | Library list: newest first, loaded page by page (`id` breaks ties between rows saved in the same millisecond) |

### Where the rules live

| Rule | Defined in |
|---|---|
| Columns, types, defaults, indexes | `prisma/schema.prisma` → migration `…_create_documents_table` |
| CHECK constraints and `docbrief_sha256_hex()` | Migration `…_add_documents_check_constraints` (hand-written SQL; Prisma cannot describe them) |
| Friendly error messages for users | App validation (e.g. `src/lib/validation/`), which runs **before** saving |

The app validates first so users get clear messages. The database rules are a
second line of defence: they catch bugs, manual SQL and future scripts.

### Database errors the app should expect

| Prisma error | PostgreSQL code | Meaning | Suggested response |
|---|---|---|---|
| `P2002`, constraint `documents_source_hash_title_key` | `23505` | This text is already saved under this title | `409 Conflict` ("already saved") |
| `P2039` (CHECK violation; the constraint name is in `error.meta`) | `23514` | A value broke a database rule that the app should have caught | `500` and fix the validation bug; log the constraint name |
| `P2025` | | Record not found (e.g. editing a deleted analysis) | `404 Not Found` |
| `ECONNREFUSED` / `P1001` | | Database unreachable | `503 Service Unavailable` |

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

**Rules Prisma cannot describe** (CHECK constraints, SQL functions): run
`npx prisma migrate dev --create-only --name short_description` to create an
empty migration, write the SQL in it, then `npm run db:migrate` to apply it.
Prisma does not track these rules, so they never show up as schema drift. To
change one later, add a migration that drops and re-creates the constraint.

## Testing the database

```bash
npm run db:up      # the tests need the Docker database running
npm run test:db    # applies the migrations to docbrief_ai_test, then runs the tests
```

`tests/db/documents-table.db-test.mjs` runs 28 `node:test` cases against the
real `documents` table:

| Group | What is checked |
|---|---|
| Valid rows | Pasted text and PDF rows are accepted, including every upper limit and all five categories; `id` is a UUIDv7; timestamps are filled in; Node and PostgreSQL compute the same SHA-256 |
| CHECK constraints | One test per rule, each confirming **which constraint** rejected the row |
| Bypassing the app | A `NULL` list, a `NULL` item and a two-dimensional list, sent with plain SQL because the Prisma client would refuse to send them |
| Edits | The rules apply to updates as well as inserts |
| Duplicate rule | Same text and title is rejected with `P2002`; same text with another title, or same title with other text, is allowed |

How the tests are kept safe and separate:

- They only run against a database whose name ends in `_test`, and refuse
  otherwise, because they empty the table before each test. Set
  `TEST_DATABASE_URL` in `.env.local` only if your test database is not the
  Docker one.
- They apply the **committed migrations** with `prisma migrate deploy` first,
  so they test exactly what teammates and the demo will run.
- Their file names end in `.db-test.mjs`, so the fast unit tests (`npm test`)
  never need a database.

### Migration verification checklist

Used for every migration in this project; run it before opening a pull request.

| # | Step | Command | Expected |
|---|---|---|---|
| 1 | Create the migration without applying it, then read the SQL | `npx prisma migrate dev --create-only --name …` | SQL matches the intended change |
| 2 | Apply it to the test database as teammates will | `npm run test:db` (runs `migrate deploy`) | `All migrations have been successfully applied` |
| 3 | Apply it to the development database | `npm run db:migrate` | `Your database is now in sync with your schema.` |
| 4 | Check the migration history | `npm run db:status` | `Database schema is up to date!` |
| 5 | Check for drift between the database and the schema | `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | Exit code 0 |
| 6 | Run the database tests | `npm run test:db` | All tests pass |
| 7 | Check that the tests can fail | Temporarily drop one constraint on the **test** database and run `npm run test:db` | Only that constraint's tests fail; then rebuild the test database |

Results for the documents table migrations (31 December 2026): steps 1 to 7
passed. Dropping `documents_category_check` made exactly its 2 tests fail.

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
| `Refusing to run database tests against "…"` | `TEST_DATABASE_URL` points at a database whose name does not end in `_test` | Point it at a test database, or remove it to use the Docker default |
| `docbrief_ai_test` does not exist | Your Docker volume was created before the init script existed | `docker compose down -v` then `npm run db:up` (deletes local data) |
| `Cannot find module '../../generated/prisma/client.ts'` | The Prisma client has not been generated | `npm run db:generate` |
| Prisma prints "Update available … `npm i prisma@latest`" | Prisma 8 is the newest release | Ignore it. We deliberately stay on Prisma 7 (see `docs/adr/0001-prisma-7-with-pg-adapter.md`). |
| `npm warn allow-scripts …` after upgrading Prisma | npm wants install scripts reviewed | Check the new version's release notes, then `npm approve-scripts prisma @prisma/engines` |
| `npm warn ERESOLVE overriding peer dependency … eslint` | `eslint-config-next` plugins have not declared ESLint 10 support yet | Harmless; linting still works. Not related to the database. |
| Port 3000 in use when running `npm run dev` | Another app is using it | Next.js picks the next free port and prints it; use that URL |
