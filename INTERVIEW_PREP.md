# typeformCLONE Interview Prep

Use this as a study guide, not a script. Explain the choices in your own words and be clear about the current limitations. The implementation is the source for behavior; the HLD, LLD, database design and API contract explain the intended architecture.

## 1. Thirty-second project introduction

> I built typeformCLONE, a full-stack form builder with a conversational, one-question-at-a-time respondent experience. The frontend is Next.js and TypeScript; the API is FastAPI with SQLAlchemy; persistent data lives in Turso, which is SQLite-compatible. Creators can manage forms, edit and reorder eight question types, publish immutable versions, share a public link, collect responses, and review analytics or export CSV. I also implemented partial-response tracking. Creator login is simplified to one seeded creator, as allowed by the assignment.

If asked about visual fidelity, say it is **Typeform-inspired**, not a pixel-perfect reproduction.

## 2. Architecture at a glance

```text
Creator / respondent browser
          │
          ├── Next.js App Router (Vercel)
          │      dashboard · builder · public player · results
          │
          └── FastAPI API (Render)
                 routers → services → repositories / SQLAlchemy
                           │
                           ├── Turso/libSQL (canonical persistent data)
                           ├── optional Redis cache / rate-limit storage
                           └── transactional outbox → in-process worker
```

- `frontend/src/app/` defines routes. `frontend/src/features/` separates dashboard, builder, runner and results.
- `frontend/src/lib/api/` contains typed request functions. TanStack Query handles server state; Zustand holds builder editing state; dnd-kit handles question ordering; Zod is used for frontend validation.
- `backend/app/routers/` parses HTTP requests and applies route dependencies. Services enforce workflows and transactions. Repositories contain reusable database queries; Pydantic schemas define the API boundary.
- `backend/migrations/` contains Alembic migrations. `backend/app/seed.py` creates two published demo forms and 30 completed sample responses.

### Decisions and tradeoffs to explain

- **Turso instead of a Render SQLite file:** Render's local filesystem is not durable across restarts. Turso preserves SQLite-compatible storage while keeping data hosted. Local development and tests can still use SQLite.
- **Optional Redis:** it speeds up public-form and summary reads and can back shared rate limits. It is not the source of truth; the database remains authoritative. Cache failures should degrade to misses/fallbacks.
- **One in-process outbox worker:** it avoids a separate paid worker service. The current worker is not lease-based, so the Render deployment should run one API instance.
- **Default creator instead of full auth:** explicitly simplified for the assignment. Every creator endpoint scopes forms to the configured seeded creator; this is not production authentication.

## 3. Data model

The database design has eight tables:

| Table | Purpose |
| --- | --- |
| `creators` | Creator identity; currently one seeded default creator |
| `forms` | Title, status, public slug, JSON settings, response count |
| `questions` | Ordered editable draft questions, configuration and soft-delete flag |
| `form_versions` | Immutable JSON snapshots created on publish |
| `responses` | Submission/session status, idempotency key, form/version references, timestamps |
| `answers` | JSON-encoded answer per response/question |
| `answer_counters` | Pre-aggregated counts for results summaries |
| `outbox` | Durable side-effect events for publish, unpublish and response submission |

Important relationships and integrity choices:

- Forms belong to creators; questions, versions and responses belong to forms.
- Every response points to a published version. A later edit cannot change how an old response is interpreted.
- Answers are unique per `(response_id, question_id)`. Foreign keys and cascading deletes keep children consistent.
- Question removal is soft-delete, so historical snapshots and answers remain meaningful.
- JSON is stored as text with SQLite JSON validity checks. Choice configuration lives in the question's JSON rather than a separate choices table.
- `answer_counters` and `forms.response_count` are derived values. Submission updates them in the same transaction as the response and answers.
- Response `started_at` and `completed_at` use ISO 8601 UTC (`Z`). An Alembic data migration normalizes historical values; API and CSV serialization also normalize older values defensively.

## 4. Important workflows

### Build and publish

1. The builder loads the backend form and questions through the typed API client.
2. Edits update the Zustand builder state and are saved through API mutations.
3. Question ordering is persisted as a complete list of active question IDs.
4. Publish creates the next immutable snapshot, sets the form to published, and inserts a `form.published` outbox event in one transaction.
5. The public link uses a random slug rather than an integer database ID.
6. The worker invalidates the public-form cache and calls the Next.js revalidation endpoint.

### Public form and adapter

The backend model is canonical: `questions` plus `settings`. `frontend/src/lib/form-adapter.ts` converts that model into player fields, welcome and thank-you screens, and theme settings. The same adapter is used for public rendering and preview, so the frontend does not store a competing form definition.

### Respondent state machine

The runner states are `welcome`, `question`, `submitting` and `ending`. The reducer handles actions such as `START`, `ANSWER`, `COMMIT`, `GO`, `SET_ERRORS`, `RESTORE` and submission completion/failure. The screen transitions use CSS, while the keyboard hook manages Enter and navigation keys. Validation occurs client-side for feedback and again on the server against the exact immutable version served to the respondent.

### Partial response and submit

- The client reuses one idempotency key for the form session.
- When the respondent first answers, the API creates an `in_progress` response with `started_at`.
- Progress saves upsert non-empty answers and remove cleared answers, without counting a completion.
- Final submit validates required questions and all supplied answer types, then completes the existing row or creates a completed response.
- The transaction writes final answers, increments counters and response count, and adds an outbox event. A repeated submit with the same key returns the existing completion instead of counting it twice.
- The summary derives starts, completions, drop-offs and completion rate from response statuses.

### Results and CSV

Results include a summary, paginated completed-response list, and individual response view rendered against the response's snapshot. CSV export streams response rows in batches, includes IDs, start/completion timestamps, status and answer columns, handles standard CSV quoting, and prefixes formula-like cells to reduce spreadsheet injection risk. It includes in-progress rows as well as completed rows.

## 5. Common interview questions and answer outlines

### “Why immutable snapshots?”

> A published form is a contract with respondents. If its questions change while someone is answering, validation and historical results can become ambiguous. Publishing stores a versioned snapshot; public reads and submissions use that version, and every response keeps a foreign key to it.

### “How do you avoid duplicate responses?”

> The browser generates one idempotency key for the respondent session. The database has a unique constraint on it. The submit service checks for an existing response and reuses a completed one; the write path updates the response, answers, counters and outbox atomically. This makes retries safe after a timeout. I should still discuss concurrent duplicate requests and the unique-constraint recovery path in the service.

### “Why keep answer counters?”

> Recomputing every summary by scanning all answers gets slower as responses grow. Counters let the summary read pre-aggregated buckets. They are updated in the same transaction as each submission, so a successful submit and its counts commit together. The tradeoff is that counter updates must be correct and can be rebuilt from source answers if needed.

### “What does the outbox solve?”

> Publishing must commit even if cache invalidation or frontend revalidation is temporarily down. The database transaction writes an outbox event beside the publish change. A worker retries the side effect and leaves failures visible for retry. I use the outbox for effects that happen after durable data changes, rather than treating a network call as part of the database transaction.

### “What happens when Redis is down?”

> Redis is an accelerator, not storage. Cache reads behave as misses and data still comes from Turso. Rate limits can fall back to in-memory storage, which is less consistent across instances. That is another reason the current low-cost deployment is configured as one API instance.

### “How does validation work?”

> The frontend validates as the respondent interacts, so errors are immediate. The API independently validates every answer against the published snapshot: required values, text length, email shape, numeric range, boolean, rating scale and configured choice IDs. The server is authoritative because clients can be modified.

### “Why an adapter between backend questions and player fields?”

> The backend schema owns persisted data and publishing. The player has different display concepts such as fields and welcome/thank-you screens. A typed adapter maps one into the other explicitly. This prevents changing the database to fit a UI representation and avoids maintaining two sources of truth.

### “How do you handle an abandoned form?”

> A start is recorded after the respondent gives a meaningful first answer, and progress is saved with the same key. An unfinished row remains `in_progress`; the summary counts it as a start and drop-off. Final submit changes it to completed.

### “How is CSV safe and correct?”

> Python's CSV writer handles delimiters, quotes and line breaks. The export uses question labels from snapshots, so renamed or deleted questions still make sense for historical submissions. It prefixes cells beginning with spreadsheet formula characters after whitespace and includes timestamps/status so partial responses can be distinguished.

### “What is not implemented?”

> Creator authentication is simplified to a default account. Advanced branching, integrations/webhooks, team collaboration, payment and file-upload question types are placeholders or outside the assignment scope. There are backend integration tests, but no browser end-to-end suite in the repo yet. The UI aims for Typeform's interaction model and aesthetic; it is not a pixel-perfect copy.

### “What would you improve next?”

> First, add real creator authentication and authorization. Then add automated browser tests for create/edit/publish/fill/results, and verify responsive states in CI. For multi-instance deployment, make outbox claims lease-based and use shared Redis rate limiting. I would also monitor query latency and add indexes or pagination improvements based on real workload; the current cursor is an encoded offset, not true keyset pagination.

## 6. Testing and deployment facts

- Backend tests are split between `backend/tests/` and the separate `backend/rtests/` integration suite. CI explicitly runs both directories because pytest's configured `testpaths` points only at `tests`.
- The supplemental suite has exactly 10 end-to-end API tests; the existing suite has 13 tests. Together they cover lifecycle, question types, snapshots, public access, validation, partial responses/timestamps, results, CSV and error/scope behavior.
- Frontend checks are `npm run typecheck`, `npm run lint` and `npm run build`. These do not replace browser tests.
- The frontend is deployed on Vercel; the API is deployed on Render; Turso stores production data. Environment secrets belong in platform settings, not in the repository or `NEXT_PUBLIC_*` variables.
- A shared `REVALIDATION_SECRET` authorizes the backend worker to trigger the frontend's revalidation endpoint. It is separate from Turso and Redis credentials.
- The Render keepalive GitHub Actions workflow pings `/health` on a ten-minute schedule. GitHub can delay scheduled runs, so it is best-effort. The workflow URL must be pushed to GitHub before the remote scheduled job uses a local change.

## 7. Be ready to explain these files

| Topic | Files to open |
| --- | --- |
| Schema and constraints | `backend/app/models/entities.py`, `backend/migrations/versions/` |
| Form and question rules | `backend/app/services/forms.py`, `backend/app/services/questions.py` |
| Publish snapshots | `backend/app/services/publishing.py` |
| Public validation, progress, submit and stats | `backend/app/services/public.py` |
| CSV export | `backend/app/services/exports.py` |
| Worker and retries | `backend/app/worker/outbox.py` |
| Frontend/backend mapping | `frontend/src/lib/form-adapter.ts` |
| Runner state and validation | `frontend/src/features/runner/state/reducer.ts`, `frontend/src/features/runner/FormPlayer.tsx`, `frontend/src/features/runner/validate.ts` |
| Builder UI and persistence | `frontend/src/features/builder/BuilderExperience.tsx`, `frontend/src/features/builder/QuestionList.tsx`, `frontend/src/features/builder/QuestionEditor.tsx` |
| API client and cache hooks | `frontend/src/lib/api/client.ts`, `frontend/src/lib/api/forms.ts` |

## 8. Document/code differences to know

- The LLD's stack table mentions Tailwind and Framer Motion. The later approved project decision and current frontend use CSS Modules/custom properties and CSS transitions instead.
- The LLD proposes a backend question-type registry. Current backend validation is implemented in `QuestionService` and `validate_answer`; explain that plainly rather than claiming the registry exists.
- The HLD names UptimeRobot as keepalive. The repository currently has a GitHub Actions scheduled workflow that calls Render `/health` every ten minutes.
- The database design lists timestamps as UTC text; database server defaults may produce naive text for general created/published timestamps. Response start/completion timestamps have a dedicated normalization migration and serializer fallback.
- The API pagination cursor is an offset encoding rather than keyset pagination.

These are tradeoffs/deviations to own in an interview. Don't describe proposed or future behavior as implemented.
