# DocBrief AI — Intelligent Document Summariser

SIT725 Applied Software Engineering — Group 1

## Overview

DocBrief AI is a web application intended to help students summarise and organise reading materials. Users can paste text or upload a text-based PDF, obtain an AI-generated summary, key points, keywords and a category, review and edit the output, and save approved analyses in a searchable library.

The focus is on **reviewable AI output**, not automatic acceptance of generated content. The original source should remain available for checking.

## Planned MVP

- Paste document text and submit it for analysis.
- Generate a summary, 3–5 key points, 3–8 keywords and a category.
- Review and edit the generated information before saving.
- Save approved analyses and search, view, edit or delete saved records.
- Support text-based PDF uploads as part of the agreed sprint scope.

Out of scope for the initial MVP: OCR of scanned PDFs, RAG/chatbot functionality, document sharing and multi-user collaboration. Enhancements are subject to the agreed SRS and sprint backlog.

## Proposed technology

- **Frontend and backend:** Next.js (JavaScript, including server-side API routes)
- **Database:** PostgreSQL; Prisma proposed for database access
- **AI service:** Ollama Cloud API (called from the server, not directly from the browser)
- **Demo:** Local development environment; Docker-based demonstration is proposed, subject to implementation and team agreement

Refer to the group's SRS and Trello board for the authoritative requirements, task allocation and current scope.

## Getting started

Clone the repository:

```bash
git clone https://github.com/AlexOwji/docbrief-ai-sit725.git
cd docbrief-ai-sit725
```

**Project status:** Repository setup only. The Next.js application has not been bootstrapped yet. Installation and run commands will be documented here after the application skeleton is added.

Do not commit API keys, database passwords or real user documents. Use environment variables for secrets. An `.env.example` file with names only (no real values) can be added when the service configuration is defined.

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
