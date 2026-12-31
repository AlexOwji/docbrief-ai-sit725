# DocBrief AI — Intelligent Document Summariser

SIT725 Applied Software Engineering — Group 1

## Overview

DocBrief AI is a web application intended to help students summarise and organise reading materials. Users can paste text or upload a text-based PDF, obtain an AI-generated summary, key points, keywords and a category, review and edit the output, and save approved analyses in a searchable library.

The focus is on **reviewable AI output**, not automatic acceptance of generated content. The original source should remain available for checking.

## Team

- Alex Owji
- Mohammad Zoubai
- Tom Borg
- Oliver Jenkins
- Tannaz Shirzadi
- Neo Bui

## Planned MVP

- Paste document text and submit it for analysis.
- Generate a summary, 3–5 key points, 3–8 keywords and a category.
- Review and edit the generated information before saving.
- Save approved analyses and search, view, edit or delete saved records.
- Support text-based PDF uploads as part of the agreed sprint scope.

Out of scope for the initial MVP: OCR of scanned PDFs, RAG/chatbot functionality, document sharing and multi-user collaboration. Enhancements are subject to the agreed SRS and sprint backlog.

## Technology

- **Frontend and backend:** Next.js with TypeScript (App Router and server-side API routes)
- **Database (planned):** PostgreSQL with Prisma
- **AI service (planned):** Groq Cloud API, called only from the server
- **Demo:** Local development environment; Docker Compose is optional

Refer to the group's SRS and Trello board for the authoritative requirements, task allocation and current scope.

## Getting started

You need [Git](https://git-scm.com/), [Node.js](https://nodejs.org/) 22.18 or later and [Docker Desktop](https://www.docker.com/products/docker-desktop/) (for the local PostgreSQL database).

```bash
git clone https://github.com/AlexOwji/docbrief-ai-sit725.git
cd docbrief-ai-sit725
npm install                    # also generates the Prisma database client
cp .env.example .env.local     # local settings; never committed
npm run db:up                  # start PostgreSQL in Docker and wait until it is ready
npm run dev
```

Open http://localhost:3000 to view the app. If port 3000 is already in use, Next.js picks another port and prints it in the terminal.

To check the database connection, open http://localhost:3000/api/health/db. It should show `{"status":"ok","database":"reachable",...}`.

| Command | Purpose |
|---|---|
| `npm run dev` | Run the app locally and reload when files change |
| `npm run lint` | Check the code for common problems |
| `npm run build` | Check types and create a production build |
| `npm start` | Run the production build |

### Environment variables

Copy `.env.example` to `.env.local` and fill in your own values. The starter page runs without them, but the AI features need a Groq API key. Never commit API keys, database passwords or real user documents.

The `DATABASE_URL` in `.env.example` already matches the local Docker database, so it works as is. Both Next.js and the Prisma command-line tool read it from `.env.local`.

### Database

DocBrief AI stores approved analyses in PostgreSQL 18, accessed only from the server through Prisma ORM 7. Locally, PostgreSQL runs in Docker (see `compose.yaml`).

| Command | Purpose |
|---|---|
| `npm run db:up` | Start the database and wait until it is ready |
| `npm run db:down` | Stop the database (data is kept) |
| `npm run db:status` | Show which migrations have been applied |
| `npm run db:migrate` | Create and apply a migration after changing `prisma/schema.prisma` |
| `npm run db:deploy` | Apply existing migrations without creating new ones (e.g. after pulling) |
| `npm run db:reset` | Delete all data and re-apply every migration (asks first) |
| `npm run db:generate` | Regenerate the Prisma client (also runs after `npm install`) |
| `npm run db:studio` | Browse the tables in Prisma Studio |
| `npm run test:db` | Run the database tests against the separate `docbrief_ai_test` database |

After pulling changes that include new migrations, run `npm run db:deploy`.

See [docs/database.md](docs/database.md) for how the pieces fit together, setup without Docker and troubleshooting.

## Project structure

Folders marked "planned" are added by the task that needs them.

| Location | Purpose |
|---|---|
| `src/app/` | Pages, shared layout and global styles |
| `src/app/api/` | API routes: receive requests and return responses |
| `src/app/library/` (planned) | Library and saved-analysis pages |
| `src/components/` | Reusable interface components |
| `src/services/` | Main application logic, called by the API routes |
| `src/lib/` | Integrations such as the AI client, database client and PDF extraction |
| `src/generated/` | Prisma client generated from the schema (git-ignored, created by `npm install`) |
| `prisma/` | Database schema and migrations |
| `prisma.config.ts` | Prisma command-line settings (schema location, `DATABASE_URL`) |
| `compose.yaml`, `docker/` | Local PostgreSQL database in Docker |
| `prompts/` | AI prompt templates |
| `scripts/` | Development and test scripts |
| `tests/` | Automated tests and sample documents |
| `docs/` | API contract, diagrams and test results |

Keep API routes small: a route checks the request, calls a service and returns the response. Services contain the main logic and use `src/lib/` to reach the AI service or database.

## Architecture

![DocBrief AI architecture diagram showing how the browser, Next.js server, Groq API and PostgreSQL work together](docs/architecture.png)

This is the planned design for the MVP:

- **Analyse:** the server checks the text, sends it to Groq and returns a checked result for the user to review. Errors are shown to the user and nothing is saved.
- **Save and library:** approved analyses are stored in PostgreSQL through Prisma.
- **Upload (Sprint 2):** text is extracted from a PDF, then follows the same analyse steps.

Only the server talks to Groq and the database, so API keys and passwords never reach the browser. To update the diagram, open `docs/architecture.drawio` in [draw.io](https://app.diagrams.net) and export it again as `docs/architecture.png`.

## Team GitHub workflow

1. Start each task branch from the latest `main` (for example, `feature/ai-prompt-template` or `feature/database-schema`).
2. Work and commit on your branch at a pace that suits your availability; push your branch to GitHub.
3. When a **manageable, working change** is ready, open a pull request into `main`.
4. Have another team member review the change and verify it as appropriate before merging.
5. Keep `main` working and reasonably up to date; remove merged feature branches when no longer needed.

No separate long-lived `develop` branch or mandatory 24–48-hour merge schedule is required. Agree on API/data interfaces early for features being developed in parallel. Coordinate potentially conflicting changes in Teams and record tasks in Trello.

## Project management

Tasks, owners and sprint progress are tracked in [DocBrief AI — SIT725 Group 1 Trello](https://trello.com/b/Cpx9gxMd/docbrief-ai-sit725-group-1).

## Academic contribution

Each team member should retain a clear record of their work (Trello cards, GitHub commits and pull requests) and be prepared to explain and demonstrate their own contributions during assessment.
