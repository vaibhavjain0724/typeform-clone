# typeformCLONE frontend

Next.js App Router frontend for the form dashboard, editor, public respondent flow and results.

## Setup

```sh
cp .env.example .env.local
npm install
npm run dev
```

Set `NEXT_PUBLIC_API_BASE_URL` to the deployed FastAPI origin. For Vercel deployment, set the project root directory to `frontend` and configure `NEXT_PUBLIC_API_BASE_URL` plus the server-side `REVALIDATION_SECRET`. Configure the same secret on the backend. The FastAPI lifespan runs the outbox polling task; do not launch a second worker alongside the API. See the root README's Deployment section for Render and Vercel setup.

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
