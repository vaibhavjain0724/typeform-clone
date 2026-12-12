# typeformCLONE frontend

Next.js App Router frontend for the form dashboard, editor, public respondent flow and results.

## Setup

```sh
cp .env.example .env.local
npm install
npm run dev
```

Set `NEXT_PUBLIC_API_BASE_URL` to the FastAPI origin. Run the backend and migrations using the repository root README. To enable immutable public snapshot cache invalidation, configure the same `REVALIDATION_SECRET` in the frontend and backend, and run `python -m app.worker.outbox` from `backend/`.

## Routes

- `/` redirects to `/forms`.
- `/forms` is the dashboard.
- `/forms/[id]/edit` is the question builder and preview.
- `/forms/[id]/results` shows response summaries and response details.
- `/f/[slug]` is the public conversational form.
- `/integrations`, `/team` and `/payments` are assignment-scope placeholders.

## Checks

```sh
npm run typecheck
npm run lint
npm run build
```
