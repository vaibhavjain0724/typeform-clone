# typeformCLONE

A full-stack Typeform-style form builder and one-question-at-a-time respondent experience for the SDE Fullstack assignment.

## Demo and source

- **Live app:** [typeformCLONE](https://typeform-clone-ten-mu.vercel.app/forms)
- **API health:** [Render API](https://typeform-clone-ydui.onrender.com/health)
- **API documentation:** [FastAPI docs](https://typeform-clone-ydui.onrender.com/docs)
- **Repository:** [github.com/vaibhavjain0724/typeform-clone](https://github.com/vaibhavjain0724/typeform-clone)

The following screenshots were captured from the locally seeded application. The included sample forms and responses make the main screens visible without creating test data first.

### Dashboard

![typeformCLONE dashboard](docs/screenshots/dashboard.png)

### Form builder

![Form builder with question list, canvas and settings](docs/screenshots/builder.png)

### Respondent experience

![One-question-at-a-time respondent flow with multiple-choice answers](docs/screenshots/respondent-question.png)

![Conversational form welcome screen](docs/screenshots/respondent.png)

### Results

![Form results with completion metrics, response table and CSV export](docs/screenshots/results.png)

## Implemented functionality

- Creator dashboard with search, sorting, form creation, rename, duplicate, delete, publish and share actions.
- Three-pane builder with autosaved title/settings/questions, eight question types, type-aware validation, choice editing, drag-and-drop ordering, duplicate/delete/undo, and desktop/mobile preview.
- Immutable publish snapshots and public no-auth `/f/{slug}` links.
- Conversational respondent player with welcome/ending screens, 450 ms CSS transitions, keyboard and mobile controls, progress, validation, draft restoration, idempotent submissions and transient retry handling.
- Results summary, paginated response table and individual response drawer rendered against its immutable submitted version.
- CSV export for completed and in-progress responses, including safe spreadsheet values and correct quoting for commas, quotes and multiline answers.
- Partial-response start/progress tracking with starts, completions, drop-offs and completion rate.
- Dark mode and configurable form themes.
- Turso-hosted SQLite-compatible schema, migration and seeded forms/responses; a durable outbox worker invalidates Next.js tagged public form data after publish/unpublish.

## Technology

- Frontend: Next.js App Router, React, strict TypeScript, CSS Modules/custom properties, TanStack Query, Zustand, dnd-kit and Zod.
- Backend: Python 3.12+, FastAPI, Pydantic v2, SQLAlchemy 2 and Alembic.
- Database: Turso/libSQL using the SQLite-compatible `sqlalchemy-libsql` driver.
- Optional infrastructure: Redis-compatible cache and rate-limit storage; the app has database and in-memory fallbacks.

## Architecture and data ownership

HLD/LLD and the database design define system responsibilities and the canonical backend model. `forms.settings` and ordered `questions` remain the persisted form definition. The typed adapter in `frontend/src/lib/form-adapter.ts` maps this into the conversational player's fields, screens and theme. The same adapter powers public forms and builder preview.

The backend uses routers → services → repositories/schemas, with immutable form versions, response/answer rows, counters, and a durable outbox. Creator operations use the seeded default creator for this assignment; public fill requires no login. The schema and relationships are documented in [`Database-Design.md`](architecture/3.0-database-design/Database-Design.md), and the request/response contract is [`API-Design.md`](architecture/5.0-api-design/API-Design.md).

## Project structure

```text
frontend/src/app/                 Next.js routes
frontend/src/features/            dashboard, builder, runner and results
frontend/src/lib/                 API client, types and player adapter
backend/app/routers/              HTTP endpoints
backend/app/services/             business workflows and validation
backend/app/repositories/         database access
backend/app/models/               SQLAlchemy schema
backend/migrations/               Alembic migrations
backend/tests/                    existing backend tests
backend/rtests/                   supplemental integration tests
architecture/                     requirements and design documents
```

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

### 3. Outbox processing

The API starts the outbox polling task inside its FastAPI lifespan. Set the same non-empty `REVALIDATION_SECRET` in `backend/.env` and `frontend/.env.local`. Do not start `python -m app.worker.outbox` alongside the API; that standalone command is for isolated/manual operation and would create a second consumer.

The worker processes publish/unpublish events and calls the Next.js `/api/revalidate` route. It retries reported transient failures up to five attempts. Public form data also has a one-hour revalidation interval.

## Deployment

The live deployment uses [Vercel](https://typeform-clone-ten-mu.vercel.app/forms) for the frontend and [Render](https://typeform-clone-ydui.onrender.com) for the backend. The repository also includes a Render Blueprint at [`render.yaml`](render.yaml) for reproducing the deployment. It installs the backend package, runs `alembic upgrade head` before starting Uvicorn, listens on Render's `$PORT`, and uses `/ready` as its health check. The API and its outbox task run in the same web service; keep the service at one instance because the current worker does not claim events with a multi-instance lease.

Set these values in Render before serving traffic:

| Render variable | Value |
| --- | --- |
| `DATABASE_URL` | Your Turso `sqlite+libsql://...?...secure=true` URL |
| `TURSO_AUTH_TOKEN` | Turso database auth token |
| `FRONTEND_ORIGIN` | Exact Vercel production origin, such as `https://your-app.vercel.app` (no trailing slash) |
| `FRONTEND_ORIGINS` | Comma-separated additional allowed frontend origins; the deployed Vercel domain is included by default |
| `PUBLIC_BASE_URL` | Same public Vercel origin, used to create respondent links |
| `FRONTEND_REVALIDATE_URL` | `https://your-app.vercel.app/api/revalidate` |
| `REVALIDATION_SECRET` | Keep the generated Render value; copy the same value into Vercel as a server-side variable |
| `REDIS_URL` | Optional Redis-compatible TLS URL; leave unset to use the in-memory rate limiter and no-cache fallback |

In Vercel, import the same repository and set **Root Directory** to `frontend`. Set `NEXT_PUBLIC_API_BASE_URL` to the deployed Render API origin (for example, `https://your-api.onrender.com`) and set `REVALIDATION_SECRET` to the same value configured on Render. These variables must be available to the production build/deployment. Configure Vercel's production domain first, then use that exact origin for Render's `FRONTEND_ORIGIN`, `PUBLIC_BASE_URL` and `FRONTEND_REVALIDATE_URL`.

The deployment workflow is:

1. Create/verify the Turso database and store its URL and token as Render environment variables.
2. Create the Render service from `render.yaml`; wait for the migration and `/ready` health check to pass. If the Vercel production domain is not known yet, temporarily set the three frontend URL variables to `http://localhost:3000` and replace them in step 4.
3. Import the repository into Vercel with `frontend` as its root directory. Set the Render API URL and shared revalidation secret, then deploy.
4. Update Render's three frontend URL variables to the final Vercel origin and redeploy the backend.
5. Verify `/health`, `/ready`, the dashboard, a public published form, submission, results, and publish/unpublish cache revalidation on the deployed domains.

The API returns `503 creator_not_seeded` on an empty database. If this is a new Turso database, run `python -m app.seed` once from the backend environment configured with that same Turso URL/token; it creates two demo forms and 30 sample responses. Do not run the seed automatically at service startup. Keep database and Redis credentials in platform secret settings; never put them in `NEXT_PUBLIC_*` variables or commit them.

GitHub Actions runs backend tests and frontend lint, type checking and production build on pull requests and pushes to `main` ([workflow](.github/workflows/ci.yml)). Render and Vercel Git integrations should be configured to deploy from the intended branch after CI passes.

The [`render-keepalive` workflow](.github/workflows/render-keepalive.yml) requests `/health` every 10 minutes to reduce Render free-service idle spin-down. GitHub may delay scheduled runs during high load, so this is best-effort. A continuously warm Render free service uses about 720–744 of the workspace's 750 monthly free instance hours.

## Environment variables

| Variable | Component | Purpose | Default |
| --- | --- | --- | --- |
| `DATABASE_URL` | Backend | SQLAlchemy/libSQL database URL | Turso URL in `backend/.env.example` |
| `TURSO_AUTH_TOKEN` | Backend | Auth token for remote libSQL | unset |
| `DEFAULT_CREATOR_EMAIL` | Backend | Simplified creator identity | `creator@example.com` |
| `DEFAULT_CREATOR_NAME` | Backend | Seeded creator name | `Default Creator` |
| `FRONTEND_ORIGIN` | Backend | Exact CORS allowed frontend origin | `http://localhost:3000` |
| `FRONTEND_ORIGINS` | Backend | Comma-separated additional CORS origins | deployed Vercel origin |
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
| POST | `/api/public/forms/{slug}/responses/start` | Start an in-progress response |
| PUT | `/api/public/forms/{slug}/responses/progress` | Save partial answers |
| POST | `/api/public/forms/{slug}/responses` | Validate and submit a response idempotently |
| GET | `/api/forms/{id}/responses` | Cursor-page completed responses |
| GET | `/api/forms/{id}/responses/{response_id}` | Read a response with its source snapshot |
| GET | `/api/forms/{id}/summary` | Read question counters and averages |
| GET | `/api/forms/{id}/export.csv` | Download all responses as CSV |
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
pytest tests/ rtests/ -v
```

## Known scope limits

- Creator authentication is intentionally simplified to one seeded creator as permitted by the assignment; it is not production authentication.
- Advanced branching, integrations/webhooks, team collaboration, payments and file uploads are placeholders or not implemented.
- The product is Typeform-inspired; it is not a pixel-perfect copy of Typeform.
- The deployed URLs are documented above. Verify their availability and current configuration before submitting; deployments and provider settings are managed outside this repository.

## License

This project is provided under the [MIT License](LICENSE). Check that you have permission to license every included asset before publishing the repository.
