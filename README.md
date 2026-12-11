# Typeform Clone

SDE Fullstack assignment. The repository's requirements and architecture documents are the source of truth; see [`architecture/`](architecture/) and [`frontend-specs/frontend-specs.md`](frontend-specs/frontend-specs.md).

## Current implementation phase

Phase 1 implements the FastAPI backend foundation, the SQLite-compatible database schema and migration, seed data, and creator form/question CRUD APIs. Frontend feature work and public publishing/respondent/results APIs are not part of this phase.

## Stack and architecture

- Backend: Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2, Alembic.
- Development database: SQLite. Production database configuration supports the documented Turso/libSQL SQLAlchemy URL.
- Backend layers: routers handle HTTP, services enforce business rules, repositories own database queries, and Pydantic schemas define request/response shapes.
- Creator identity is simplified to the seeded default creator. Every form query is scoped to that creator.

## Database schema

The initial migration creates the eight documented tables: `creators`, `forms`, `questions`, `form_versions`, `responses`, `answers`, `answer_counters`, and `outbox`. Foreign keys, JSON checks, uniqueness constraints and indexes follow [`Database-Design.md`](architecture/3.0-database-design/Database-Design.md). Questions are soft-deleted; forms can be duplicated into draft copies.

## Local setup

From the repository root:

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

The API runs at `http://localhost:8000`; interactive API docs are at `/docs`.

Run backend tests from `backend/` with `pytest`.

## Environment variables

| Variable | Purpose | Default |
| --- | --- | --- |
| `DATABASE_URL` | SQLAlchemy database URL | `sqlite:///./typeform.db` |
| `TURSO_AUTH_TOKEN` | Auth token for a remote `sqlite+libsql://...` database URL | unset for local SQLite |
| `DEFAULT_CREATOR_EMAIL` | Simplified creator identity | `creator@example.com` |
| `DEFAULT_CREATOR_NAME` | Seeded creator display name | `Default Creator` |
| `FRONTEND_ORIGIN` | Allowed browser origin for CORS | `http://localhost:3000` |

## API overview (Phase 1)

All creator endpoints use the seeded creator identity.

| Method | Path | Purpose |
| --- | --- | --- |
| GET, POST | `/api/forms` | List (search/sort/cursor) and create forms |
| GET, PATCH, DELETE | `/api/forms/{id}` | Read, rename/update settings, and delete a form |
| POST | `/api/forms/{id}/duplicate` | Duplicate a form and its active questions as a draft |
| POST | `/api/forms/{id}/questions` | Add a supported question type |
| PATCH, DELETE | `/api/forms/{id}/questions/{question_id}` | Edit or soft-delete a question |
| POST | `/api/forms/{id}/questions/{question_id}/restore` | Restore a soft-deleted question |
| POST | `/api/forms/{id}/questions/{question_id}/duplicate` | Duplicate a question |
| PUT | `/api/forms/{id}/questions/order` | Persist the complete active question order |
| GET | `/health`, `/ready` | Liveness and database readiness |

Question types: `short_text`, `long_text`, `multiple_choice`, `dropdown`, `email`, `number`, `yes_no`, `rating`. API payloads follow the LLD route descriptions and database fields; see OpenAPI at `/docs` for the concrete schemas.

## Seed data

`python -m app.seed` idempotently creates the default creator, two published sample forms with mixed question types, immutable version snapshots, 30 completed sample responses and summary counters. Running Alembic migrations before seeding is required.

## Deployment

The intended deployment is Next.js on Vercel, FastAPI on Render, and Turso/libSQL for durable SQLite-compatible production storage, as described by the HLD. Deployment configuration is not part of Phase 1.
