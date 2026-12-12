# typeformCLONE

A full-stack Typeform-style form builder and one-question-at-a-time respondent experience for the SDE Fullstack assignment.

## Implemented functionality

- Creator dashboard with search, sorting, form creation, rename, duplicate, delete, publish and share actions.
- Three-pane builder with autosaved title/settings/questions, eight question types, type-aware validation, choice editing, drag-and-drop ordering, duplicate/delete/undo, and desktop/mobile preview.
- Immutable publish snapshots and public no-auth `/f/{slug}` links.
- Conversational respondent player with welcome/ending screens, 450 ms CSS transitions, keyboard and mobile controls, progress, validation, draft restoration, idempotent submissions and transient retry handling.
- Results summary, paginated response table and individual response drawer rendered against its immutable submitted version.
- Turso-hosted SQLite-compatible schema, migration and seeded forms/responses; a durable outbox worker invalidates Next.js tagged public form data after publish/unpublish.

## Technology

- Frontend: Next.js App Router, React, strict TypeScript, CSS Modules/custom properties, TanStack Query, Zustand, dnd-kit and Zod.
- Backend: Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2 and Alembic.
- Database: Turso/libSQL using the SQLite-compatible `sqlalchemy-libsql` driver.

## Architecture and data ownership

HLD/LLD and the database design define system responsibilities and the canonical backend model. `forms.settings` and ordered `questions` remain the persisted form definition. The typed adapter in `frontend/src/lib/form-adapter.ts` maps this into the conversational player's fields, screens and theme. The same adapter powers public forms and builder preview.

The backend uses routers → services → repositories/schemas, with immutable form versions, response/answer rows, counters, and a durable outbox. Creator operations use the seeded default creator for this assignment; public fill requires no login. The schema and relationships are documented in [`Database-Design.md`](architecture/3.0-database-design/Database-Design.md), and the request/response contract is [`API-Design.md`](architecture/5.0-api-design/API-Design.md).

## Local setup

### 1. Backend and database

```sh
cd backend
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -e '.[dev]'
cp .env.example .env
alembic upgrade head
python -m app.seed
uvicorn app.main:app --reload
```

The API runs at `http://localhost:8000`; interactive docs are at `http://localhost:8000/docs`.
The checked-in example points at the project Turso database. Set `TURSO_AUTH_TOKEN` in `backend/.env` before running migrations or starting the API; keep this token out of source control.

### 2. Frontend

In another terminal:

```sh
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Open `http://localhost:3000`. The dashboard is `/forms`; seeded public forms are available at `/f/seed-customer-survey-7mQ2pL` and `/f/seed-event-registration-4xN8bC`.

### 3. Cache revalidation worker

Set the same non-empty `REVALIDATION_SECRET` in `backend/.env` and `frontend/.env.local`. Then run a third process:

```sh
cd backend
source .venv/bin/activate
python -m app.worker.outbox
```

The worker processes publish/unpublish outbox events and calls the Next.js `/api/revalidate` route. It retries transient failures with exponential backoff, then marks an event failed after five attempts. The public route also revalidates its tagged backend fetch hourly.

## Environment variables

| Variable | Component | Purpose | Default |
| --- | --- | --- | --- |
| `DATABASE_URL` | Backend | SQLAlchemy/libSQL database URL | Turso URL in `backend/.env.example` |
| `TURSO_AUTH_TOKEN` | Backend | Auth token for remote libSQL | unset |
| `DEFAULT_CREATOR_EMAIL` | Backend | Simplified creator identity | `creator@example.com` |
| `DEFAULT_CREATOR_NAME` | Backend | Seeded creator name | `Default Creator` |
| `FRONTEND_ORIGIN` | Backend | CORS allowed origin | `http://localhost:3000` |
| `PUBLIC_BASE_URL` | Backend | Origin used for generated public links | `http://localhost:3000` |
| `FRONTEND_REVALIDATE_URL` | Backend worker | Next.js revalidation endpoint | `http://localhost:3000/api/revalidate` |
| `REVALIDATION_SECRET` | Both | Shared bearer secret for the worker route | unset; required for worker events |
| `NEXT_PUBLIC_API_BASE_URL` | Frontend | Backend origin | `http://localhost:8000` |

## API overview

Creator endpoints use the seeded creator. The public form fetch and submission endpoints do not require authentication.

| Method | Path | Purpose |
| --- | --- | --- |
| GET, POST | `/api/forms` | Search/sort/page forms; create form |
| GET, PATCH, DELETE | `/api/forms/{id}` | Read, update title/settings, delete form |
| POST | `/api/forms/{id}/duplicate` | Duplicate as a draft |
| POST | `/api/forms/{id}/questions` | Add a supported question type |
| PATCH, DELETE | `/api/forms/{id}/questions/{question_id}` | Update or soft-delete a question |
| POST | `/api/forms/{id}/questions/{question_id}/restore` | Restore a soft-deleted question |
| POST | `/api/forms/{id}/questions/{question_id}/duplicate` | Duplicate a question |
| PUT | `/api/forms/{id}/questions/order` | Persist complete question ordering |
| POST | `/api/forms/{id}/publish`, `/unpublish` | Publish an immutable snapshot or unpublish |
| GET | `/api/public/forms/{slug}` | Fetch current published snapshot |
| POST | `/api/public/forms/{slug}/responses` | Validate and submit a response idempotently |
| GET | `/api/forms/{id}/responses` | Cursor-page completed responses |
| GET | `/api/forms/{id}/responses/{response_id}` | Read a response with its source snapshot |
| GET | `/api/forms/{id}/summary` | Read question counters and averages |
| GET | `/health`, `/ready` | Liveness and database readiness |

The full API schemas/status codes/error envelope are in [`API-Design.md`](architecture/5.0-api-design/API-Design.md).

## Database and seed data

The initial migration creates the documented tables: `creators`, `forms`, `questions`, `form_versions`, `responses`, `answers`, `answer_counters` and `outbox`. Foreign keys, JSON checks, unique constraints and indexes are documented in [`Database-Design.md`](architecture/3.0-database-design/Database-Design.md). `python -m app.seed` idempotently creates two published forms with mixed question types and 30 completed responses.

## Checks

```sh
# Frontend
cd frontend
npm run typecheck
npm run lint
npm run build

# Backend
cd ../backend
pytest
```

## Known scope limits

- Creator authentication is intentionally simplified to one seeded creator as permitted by the assignment.
- Partial-response tracking, export CSV, branching logic, integrations and collaboration remain outside the core assignment scope.
- The outbox worker is a separate process and must be run/deployed alongside the API and Next.js app for publish cache invalidation.
- No hosted demo or repository deployment is configured from this workspace.
