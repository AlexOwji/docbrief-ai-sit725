# Docker starting point (tested)

Ready-to-use files for the optional Sprint 2 card "Dockerise app and
PostgreSQL with Docker Compose". The reasons and risks behind them are in
[docker-review.md](docker-review.md).

Every file below was run exactly as shown on 31 December 2026 (Apple Silicon
Mac, Docker 29.10) against the documents table branch: database, migrations
and app all started and passed their health checks. They are **not yet part
of the app**: whoever takes the Sprint 2 card decides whether and how to adopt
them.

## 1. `next.config.ts`: add one line

`output: "standalone"` makes `next build` produce a small, self-contained
server in `.next/standalone`, so the image does not need all of
`node_modules`.

```ts
const nextConfig: NextConfig = {
  output: "standalone", // self-contained server for the Docker image
  cacheComponents: true,
  partialPrefetching: true,
};
```

`npm run dev`, `npm run build` and `npm start` keep working as before.

## 2. `.dockerignore` (new file, project root)

```gitignore
# Keep the Docker build small and free of secrets: these are never copied
# into the image.
.git
node_modules
.next
src/generated
.env
.env.*
!.env.example
.tmp
mocontext
*.log
```

## 3. `Dockerfile` (new file, project root)

Four stages: install dependencies, build, a one-off migration job, and the
small image that runs the app.

```dockerfile
# syntax=docker/dockerfile:1

# Stage 1: install every dependency exactly as locked. npm ci also runs
# "prisma generate" (postinstall), so it needs the schema and config first.
FROM node:24-alpine AS deps
WORKDIR /app
COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci

# Stage 2: build the app. No DATABASE_URL or Groq key is needed here: the
# database client is created on first request, and secrets are given to the
# running container instead, so they never end up inside the image.
FROM deps AS builder
COPY . .
RUN npx prisma generate && npm run build

# Stage 3 (one-off job): apply the committed migrations, then exit.
# It reuses the dependency layers above, so it costs little extra disk space.
FROM deps AS migrate
CMD ["npx", "prisma", "migrate", "deploy"]

# Stage 4: the small image that actually runs the app. It contains only the
# standalone server Next.js produced, plus static files, and runs as the
# unprivileged "node" user rather than root.
FROM node:24-alpine AS runner
WORKDIR /app
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0
COPY --from=builder --chown=node:node /app/.next/standalone ./
COPY --from=builder --chown=node:node /app/.next/static ./.next/static
USER node
EXPOSE 3000
CMD ["node", "server.js"]
```

The repository has no `public/` folder. If one is added later, also copy it:
`COPY --from=builder --chown=node:node /app/public ./public`.

## 4. `compose.yaml`: add two services

Paste these under `services:`, after the existing `db` service (before the
top-level `volumes:`). The `db` service does not change.

```yaml
  # One-off job that brings the database schema up to date, then exits.
  migrate:
    profiles: ["app"]   # only started with --profile app
    build: { context: ., target: migrate }
    environment:
      # Inside Docker the database's address is "db" (the service name), not
      # localhost, so this must not come from .env.local.
      DATABASE_URL: postgresql://${POSTGRES_USER:-docbrief}:${POSTGRES_PASSWORD:-docbrief_dev_only}@db:5432/${POSTGRES_DB:-docbrief_ai}
    depends_on:
      db: { condition: service_healthy }

  # The DocBrief AI app (production build).
  app:
    profiles: ["app"]
    build: { context: ., target: runner }
    restart: unless-stopped
    # GROQ_API_KEY, GROQ_MODEL, etc. come from your .env.local. Do NOT also
    # list them under "environment" below: an entry there, even an empty one,
    # replaces the value from .env.local.
    env_file:
      - path: .env.local
        required: false
    environment:
      DATABASE_URL: postgresql://${POSTGRES_USER:-docbrief}:${POSTGRES_PASSWORD:-docbrief_dev_only}@db:5432/${POSTGRES_DB:-docbrief_ai}
    ports:
      - "127.0.0.1:${APP_PORT:-3000}:3000"   # this computer only, never the network
    depends_on:
      db: { condition: service_healthy }
      migrate: { condition: service_completed_successfully }
    healthcheck:
      test: ["CMD", "wget", "-qO-", "http://127.0.0.1:3000/api/health/db"]
      interval: 10s
      timeout: 3s
      retries: 5
      start_period: 10s
```

Optional overrides go in a `.env` file next to `compose.yaml` (git-ignored),
for example `APP_PORT=3001` if port 3000 is busy.

## 5. Commands

| Task | Command |
|---|---|
| Build and start everything | `docker compose --profile app up --build -d --wait` |
| Check it works | Open http://localhost:3000/api/health/db, which should show `"status":"ok"` |
| See the app's logs | `docker compose logs -f app` |
| Stop everything (keeps saved data) | `docker compose --profile app down` (plain `npm run db:down` also works) |
| Everyday development (unchanged) | `npm run db:up`, then `npm run dev` |

Before the first start, make sure `.env.local` exists
(`cp .env.example .env.local`) and contains your `GROQ_API_KEY`.

## 6. Checks for the pull request

- `docker compose --profile app up --build -d --wait` finishes with `app`
  healthy and `migrate` exited (0).
- `/api/health/db` returns 200; the home page loads.
- `docker compose exec app id -un` prints `node`.
- `npm run db:up` still starts only `db`.
- Tested on at least one other computer, ideally Windows.
