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

You need [Git](https://git-scm.com/) and [Node.js](https://nodejs.org/) 22.18 or later.

```bash
git clone https://github.com/AlexOwji/docbrief-ai-sit725.git
cd docbrief-ai-sit725
npm install
npm run dev
```

Open http://localhost:3000 to view the app.

| Command         | Purpose                                          |
| --------------- | ------------------------------------------------ |
| `npm run dev`   | Run the app locally and reload when files change |
| `npm run lint`  | Check the code for common problems               |
| `npm run build` | Check types and create a production build        |
| `npm start`     | Run the production build                         |

### Environment variables

Create a local environment configuration from the provided example:

```bash
cp -n .env.example .env.local
```

Open `.env.local` and configure the required values.

| Variable          | Description                                   | Example/default                        |
| ----------------- | --------------------------------------------- | -------------------------------------- |
| `GROQ_API_KEY`    | API key required for real Groq Cloud analysis | Your own API key                       |
| `GROQ_MODEL`      | AI model used for document summarisation      | `openai/gpt-oss-20b`                   |
| `GROQ_BASE_URL`   | Groq OpenAI-compatible API endpoint           | `https://api.groq.com/openai/v1`       |
| `GROQ_TIMEOUT_MS` | AI request timeout in milliseconds            | `120000`                               |
| `DATABASE_URL`    | PostgreSQL connection string (planned)        | Configured during database integration |

A Groq API key can be obtained from https://console.groq.com/keys.

The starter page can run without a Groq API key, but real AI document analysis requires valid credentials.

Restart the development server after changing environment settings:

```bash
npm run dev
```

#### Environment security

- Keep real credentials in `.env.local`.
- Never commit API keys, database passwords or sensitive documents.
- Do not prefix server-side credentials with `NEXT_PUBLIC_`.
- Commit only `.env.example` with empty or non-sensitive sample values.
- Use permitted, non-sensitive sample documents during development and testing.

PostgreSQL configuration will be enabled when the database integration is implemented.

## Project structure

Folders marked "planned" are added by the task that needs them.

| Location                     | Purpose                                                                |
| ---------------------------- | ---------------------------------------------------------------------- |
| `src/app/`                   | Pages, shared layout and global styles                                 |
| `src/app/api/` (planned)     | API routes: receive requests and return responses                      |
| `src/app/library/` (planned) | Library and saved-analysis pages                                       |
| `src/components/`            | Reusable interface components                                          |
| `src/services/`              | Main application logic, called by the API routes                       |
| `src/lib/`                   | Integrations such as the AI client, database client and PDF extraction |
| `prisma/` (planned)          | Database schema and migrations                                         |
| `prompts/`                   | AI prompt templates                                                    |
| `scripts/`                   | Development and test scripts                                           |
| `tests/`                     | Automated tests and sample documents                                   |
| `docs/`                      | API contract, diagrams and test results                                |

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
