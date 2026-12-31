# Docker deployment review (Sprint 2 demo)

- **Status:** Recommendation for team discussion
- **Date:** 31 December 2026
- **Trello card:** Review simple Docker deployment option (https://trello.com/c/EOF4ADD1)
- **Feeds into:** Optional: Dockerise app and PostgreSQL with Docker Compose (Sprint 2)
- **Related SRS:** sections 2.4, 2.5 and 4.1, Appendix C, NFR-01

## Summary

**Recommendation: run the demo with Docker Compose on one team member's
laptop.** Compose starts three things in order: PostgreSQL, a one-off
migration job, and the production build of the Next.js app. Everything stays
on that computer (`127.0.0.1`); nothing is published to the internet.

```bash
docker compose --profile app up --build    # then open http://localhost:3000
```

- **Day-to-day development does not change.** `npm run db:up` still starts
  only the database, and we keep using `npm run dev`.
- **It fits the agreed architecture.** It is still one Next.js application
  plus PostgreSQL (SRS 4.1, Appendix C), with no new services or features.
- **It was tested end to end** on 31 December 2026 with a throwaway build (see
  [Evidence](#evidence-from-a-test-build)). The tested files are in
  [docker-starting-point.md](docker-starting-point.md).
- **The changes needed are small:** one line in `next.config.ts`, a
  `Dockerfile`, a `.dockerignore` and two extra services in `compose.yaml`.
  No application code changes.
- **It is optional.** It should only start once the required MVP features work
  on `main` (SRS 2.4: optional features must not delay the core MVP).

## Constraints

| Source | Constraint | Effect on the choice |
|---|---|---|
| SRS 2.5 | The single-user demo runs "locally or in a controlled environment, without public access". There are no accounts, so anyone who can reach the app can view or change every saved record. | No public hosting. Bind every port to `127.0.0.1`. |
| SRS 2.5 | "Docker Compose is an optional deployment method." | Compose is allowed but must stay optional. |
| SRS 4.1 / Appendix C | One Next.js app with server-side API routes, Groq Cloud and PostgreSQL through Prisma. | No separate AI or evaluation services. |
| SRS 2.4 | Time-limited; optional features must not delay the MVP. | Keep the work small and time-boxed. |
| NFR-01 | Credentials stay on the server. | Secrets are given to the running container, never built into the image. |
| Trello card | Concise recommendation and risks; no coding requirement. | This review plus tested snippets; the real implementation belongs to the Sprint 2 card. |

## Options compared

| | A. Laptop, no app container | **B. Docker Compose, full stack** | C. Public cloud hosting | D. One container with app and database |
|---|---|---|---|---|
| What it is | `npm run build && npm start` on a laptop, with the Docker database we already have | Database, migration job and app as Compose services on one laptop | For example Vercel plus a hosted PostgreSQL | A single image running Next.js and PostgreSQL together |
| Fits SRS 2.5 (no public access) | Yes | Yes | **No**: public URL, no accounts | Yes |
| Setup on the demo machine | Node.js, npm, Docker | **Docker only** | A browser, but accounts, secrets and a hosted database must be configured | Docker only |
| Same result on any machine | Depends on local Node.js version | **Yes**: Node 24 and PostgreSQL 18 are pinned in the images | Yes | Yes |
| Effort | None (works today) | Small (about 2 to 4 hours, tested) | Medium, plus ongoing accounts and costs | Medium; works against how containers are designed |
| Verdict | **Fallback** | **Recommended** | Rejected | Rejected |

Option A remains the fallback: if Docker misbehaves on demo day, the same app
runs with `npm run build && npm start`.

## Recommended design

```mermaid
flowchart LR
    Browser["Browser<br/>http://localhost:3000"]

    subgraph Laptop["Demo laptop (Docker Compose, profile: app)"]
        App["app<br/>Next.js standalone server<br/>node:24-alpine, user 'node'"]
        Migrate["migrate (one-off job)<br/>prisma migrate deploy"]
        DB[("db<br/>PostgreSQL 18<br/>volume: postgres-data")]
    end

    Env[".env.local<br/>GROQ_* settings"]
    Groq["Groq Cloud API"]

    Browser -- "127.0.0.1:3000 only" --> App
    App -- "db:5432" --> DB
    Migrate -- "db:5432" --> DB
    Env -. "read when the container starts" .-> App
    App -- "HTTPS (server-side only)" --> Groq
```

| Service | Image | Role |
|---|---|---|
| `db` | `postgres:18-alpine` (already in `compose.yaml`) | Stores saved analyses in the `postgres-data` volume, which survives restarts |
| `migrate` | Built from our `Dockerfile` (`migrate` stage) | Applies the committed migrations, then exits. Safe to run on every start: it prints `No pending migrations to apply` when there is nothing to do. |
| `app` | Built from our `Dockerfile` (`runner` stage) | The production build of DocBrief AI, run as the unprivileged `node` user |

The `migrate` and `app` services belong to a Compose **profile** called `app`,
so they only start when asked for with `--profile app`.

### Start-up order

```mermaid
sequenceDiagram
    participant Dev as Team member
    participant Compose as Docker Compose
    participant DB as db
    participant Mig as migrate
    participant App as app

    Dev->>Compose: docker compose --profile app up --build
    Compose->>DB: start PostgreSQL
    DB-->>Compose: healthy (pg_isready)
    Compose->>Mig: run prisma migrate deploy
    Mig->>DB: apply any new migrations
    Mig-->>Compose: exited successfully
    Compose->>App: start node server.js
    App->>DB: SELECT 1 (via /api/health/db)
    App-->>Compose: healthy
    Dev->>App: open http://localhost:3000
```

Compose waits for each step, so the app never starts against a database that
is down or missing tables.

## Evidence from a test build

Tested on 31 December 2026 on an Apple Silicon Mac (Docker 29.10, arm64), using
a temporary copy of the documents table branch (which includes both
migrations) and an isolated Compose project, so no real data was touched. The
test files were then deleted.

| Check | Result |
|---|---|
| Full start from nothing (build, database, migrations, app) | **52 s**; with images already built, **18 s** |
| Migrations | Both applied by `migrate`, which exited with code 0; a second start printed `No pending migrations to apply` |
| `GET /api/health/db` in the container | `200 {"status":"ok","database":"reachable"}` |
| Home page | `200` |
| Database rules | All 9 CHECK constraints present |
| App image size | **296 MB** (standalone output: 40 MB of `node_modules`) |
| Memory while idle | App **62 MiB**, database **32 MiB** |
| Runs as | `node` (not root) |
| Secrets in the image | **None** found (no `.env` files, no passwords, no keys) |
| `.env.local` settings | `GROQ_*` values read from `.env.local`; `DATABASE_URL` correctly replaced with the Docker address `db:5432` |
| Data after `docker compose down` and `up` | Kept |
| Stopping the app | Under 1 second (shuts down cleanly) |
| `npm run db:up` / `db:down` with the new services added | Still start only the database / remove everything, as before |

## Risks and mitigations

| # | Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|---|
| 1 | **The Groq key silently goes missing.** Seen in testing: listing `GROQ_API_KEY` under `environment:` in Compose, even with an empty value, overrides the key from `.env.local`. The AI then fails for no obvious reason. | Medium | High | Read `GROQ_*` only through `env_file: .env.local`; never list them under `environment:`. Comment in `compose.yaml` explains why. |
| 2 | **The app cannot reach the database.** Inside a container, `localhost` means the container itself, so the `DATABASE_URL` in `.env.local` fails. | High if missed | High | Compose sets `DATABASE_URL` to `db:5432` for `app` and `migrate`; `environment:` deliberately overrides `env_file` for this one value. |
| 3 | **Secrets end up in the image**, then in a shared image or registry. | Low | High | `.dockerignore` excludes `.env*` (except `.env.example`); the build needs no secrets. Verified: no secrets in the test image. |
| 4 | **Anyone can see and edit the saved records** (no accounts, SRS 2.5). | Low on `127.0.0.1` | High | Bind every port to `127.0.0.1`. Do not publish the app with tunnels, port forwarding or cloud hosting. |
| 5 | **No internet or Groq outage during the demo.** | Medium | High | FR-08 error messages already cover it. Have saved analyses in the Library beforehand so viewing, search and editing still work, and rehearse once on the demo network. |
| 6 | **Port already in use** (seen on the test machine: 3000 and 5433 were taken by other projects). | Medium | Low | Change `APP_PORT` or `POSTGRES_PORT` in a `.env` file next to `compose.yaml`. Do not run `npm run dev` and the app container on the same port. |
| 7 | **Old code in the container.** Without `--build`, Compose reuses the last image. | Medium | Medium | Always use `--build`; it is fast after the first time. |
| 8 | **Demo data deleted.** `docker compose down -v` deletes the database volume. | Low | Medium | Use plain `down` (keeps data). Re-create demo records from a short script or checklist. |
| 9 | **Disk space and first build time.** The first build downloads about 1.7 GB of dependencies (shared with the migration image). | Medium | Low | Build once before demo day on the demo network; clear old images with `docker image prune`. |
| 10 | **Different computers.** Only tested on an Apple Silicon Mac. | Low | Medium | Build on the demo machine itself instead of sharing images (images are tied to the CPU type). One teammate on Windows should test once. |
| 11 | **A build-time setting is wrong.** `NEXT_PUBLIC_` variables are fixed when the image is built. | Low (none used today) | Medium | Keep configuration server-side. If a `NEXT_PUBLIC_` variable is ever added, rebuild after changing it. |
| 12 | **Prisma upgraded by accident** to version 8 inside the image. | Low | High | `npm ci` installs exactly what `package-lock.json` says, and the versions are pinned (see ADR 0001). |
| 13 | **Scope creep** delays required features. | Medium | High | Start only when the required MVP features work on `main`; time-box to one sprint task; Option A stays the fallback. |

## Next steps

1. **Team decision (go or no-go):** do we want the Docker demo at all? It is
   optional; Option A already works.
2. If yes, the Sprint 2 Docker card applies the files in
   [docker-starting-point.md](docker-starting-point.md) in one small pull
   request, and someone on a different computer (ideally Windows) tests it.
3. Choose the demo laptop early and do one full rehearsal on the demo network,
   including a Groq request.

### Open questions for the team

- Whose laptop runs the demo, and is Docker Desktop installed on it?
- Should the demo start with an empty Library or with prepared examples?
- Is a mock AI response (allowed for development by SRS 2.5) wanted as an
  offline backup for the demo?

## Dependencies

This review uses the local database set-up from the PostgreSQL and Prisma
card (`compose.yaml`, `/api/health/db`) and the migrations from the documents
table card. Those links work once their pull requests are merged.
