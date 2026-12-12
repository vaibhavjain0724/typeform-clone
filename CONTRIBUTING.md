# Contributing

Thanks for considering a contribution to typeformCLONE.

## Before you start

- For a bug or feature, check existing issues and open a focused issue before large changes.
- Keep backend API contracts and database relationships consistent with `architecture/` documents. Update `API-Design.md` when an implemented API contract changes.
- Keep the backend form/questions/settings model canonical. Adapt it for UI-specific representations rather than duplicating persisted data.
- Do not commit credentials, local `.env` files, database files, build output or personal respondent data.

## Local checks

Backend (Python 3.12+):

```sh
cd backend
python -m pip install -e '.[dev]'
pytest tests/ rtests/ -v
```

Frontend (Node.js 20+):

```sh
cd frontend
npm ci
npm run typecheck
npm run lint
npm run build
```

Include tests for behavior changes. For UI changes, include screenshots in the pull request and check narrow and wide viewports. For database changes, add an Alembic migration and verify it against a disposable database.

## Pull requests

- Keep a pull request focused and explain the user-visible change and implementation approach.
- Link related issues and note any migration, environment variable or deployment requirements.
- Report the exact checks run and any known gaps.
- Never include API tokens, secrets or real respondent data in code, screenshots or logs.
