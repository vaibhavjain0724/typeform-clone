# Typeform Clone: Low-Level Design

FastAPI and SQLAlchemy on Render · Next.js on Vercel · Builds on the requirements and the 8-table database design · Version 1.0

## 1. Scope and stack

This LLD turns the requirements and the schema into modules, interfaces, algorithms and screens. It is deliberately small: a layered backend, a feature-folder frontend, and one question-type registry on each side so that adding a type means adding one module (NFR-8.2).

| Area | Choice |
| --- | --- |
| Backend | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2 (ORM), Alembic, slowapi, redis-py (optional), pytest |
| Database | SQLite locally; Turso (libSQL) in production through the same models and `DATABASE_URL` |
| Frontend | Next.js App Router, TypeScript strict, Tailwind CSS, TanStack Query, Zustand (builder store), dnd-kit (drag and drop), Framer Motion (transitions), Zod |
| Hosting | Vercel (frontend), Render free web service (backend), Upstash Redis (optional accelerator) |

## 2. Repository layout

```text
backend/
  app/
    main.py              app factory, lifespan (starts worker), middleware, routers
    core/                config, db, errors, ids, cache, ratelimit, logging, deps
    models/              SQLAlchemy models, one per table
    schemas/             Pydantic request and response models
    question_types/      base, registry, text, email, number, yes_no, rating, choice
    repositories/        forms, questions, versions, responses, counters, outbox
    services/            forms, questions, publishing, public, responses, stats, export
    routers/             forms, questions, responses, public, system
    worker/              outbox_worker, handlers
    seed.py              idempotent seed script
  migrations/            Alembic (first migration = the DDL)
  tests/

frontend/src/
  app/                   routes (section 5.1)
  features/
    dashboard/           form list, rename, delete, share modals
    builder/             shell, question list, canvas, settings panel, preview, store
    runner/              FormRunner, reducer, keyboard, storage
    results/             summary view, responses table, response drawer
  question-types/        registry plus one folder per type
  components/ui/         Button, Modal, Toast, Toggle, Skeleton, ComingSoon
  lib/                   api client, types, validate, nextIndex, snapshot
```

## 3. Backend

### 3.1 Layers and rules

| Layer | Responsibility | May call | Must not |
| --- | --- | --- | --- |
| Router | HTTP parsing, status codes, rate-limit decorators, response models | Services | Touch the database or hold business rules |
| Service | Business rules, transactions, cache and outbox use | Repositories, registry, cache | Know about HTTP objects |
| Repository | All SQL, grouped by table | SQLAlchemy session | Contain business rules or commit |
| Schemas | Pydantic models for every request and response | n/a | n/a |

One session per request is provided by a dependency. Services open the transaction (`with session.begin()`); repositories never commit (NFR-8.1).

### 3.2 Core pieces

- **config.py**: typed `Settings` read from environment variables (section 3.10).
- **deps.py**: `get_session`, `get_cache`, and `get_current_creator`, which loads the seeded creator by `DEFAULT_CREATOR_EMAIL` and caches it in process. Every creator query filters by `creator_id`, so a form that is not the creator's behaves as not found (NFR-5.1).
- **errors.py**: `AppError(code, status, message, fields=None)` and global handlers (section 3.6).
- **ids.py**: `new_slug()` uses `secrets.token_urlsafe(6)` and retries on a unique-constraint clash (NFR-5.2).
- **cache.py**: a `Cache` protocol with `get`, `set(ttl)`, `delete`, implemented by `RedisCache` and `NullCache`. Any Redis exception is logged and treated as a miss, so the app works without Redis (NFR-3.2).
- **ratelimit.py**: slowapi limiter with the Redis URL as storage, falling back to `memory://`.

### 3.3 Question-type registry

Each type is one class. Services never branch on type; they call the registry.

```python
class QuestionType(Protocol):
    key: str
    def default_config(self) -> dict: ...
    def check_config(self, config: dict) -> dict: ...        # builder-side, raises ValueError
    def check_answer(self, value, q) -> object: ...          # respondent-side, raises ValueError(message)
    def buckets(self, value, q) -> list[str]: ...            # counter keys for this answer

REGISTRY = {t.key: t for t in (ShortText(), LongText(), Email(), Number(),
                               YesNo(), Rating(), MultipleChoice(), Dropdown())}
```

| Type | Answer rule | Config rule | Buckets |
| --- | --- | --- | --- |
| short\_text | string, trimmed, up to 500 characters | optional `maxLength` | none |
| long\_text | string, up to 5,000 characters | optional `maxLength` | none |
| email | string, up to 254 characters, one @, non-empty parts, a dot in the domain | none | none |
| number | int or float (never bool), within `min` and `max` if set | `min` not above `max` | none |
| yes\_no | boolean | none | `yes` or `no` |
| rating | int from 1 to `scale` | `scale` from 3 to 10, default 5 | the number as text |
| multiple\_choice | single: a choice ID, or `{"other": text}` if `allowOther`; multiple: unique list of choice IDs | 1 to 50 choices with unique IDs and non-empty labels | each choice ID, or `other` |
| dropdown | a choice ID | 1 to 50 choices | the choice ID |

A required question with a missing, empty string or empty list answer fails with `This field is required`. The service adds the `_answered` bucket for every answered question, so buckets only list type-specific keys.

### 3.4 Services

| Service | Methods |
| --- | --- |
| FormService | `list(q, sort, cursor)`, `create`, `get_for_edit`, `update(title, settings)`, `delete`, `duplicate` |
| QuestionService | `add(type)`, `update(patch)`, `reorder(ids)`, `soft_delete`, `restore`, `duplicate` |
| PublishingService | `publish`, `unpublish`, `build_snapshot` |
| PublicFormService | `get_by_slug` (cache, then database) |
| ResponseService | `start`, `submit`, `list`, `get`, `delete` |
| StatsService | `summary(form)`, `completion(form)` |
| ExportService | `stream_csv(form)` |

All update methods bump `forms.updated_at`. New questions get `position = max(position) + 1` and are limited to 100 live questions per form.

### 3.5 Key algorithms

**Publish** (one transaction):

```python
def publish(form_id, creator):
    form = forms.get_owned(form_id, creator)
    qs = questions.live(form_id)                       # ordered by position
    if not qs: raise AppError('empty_form', 422, 'Add at least one question')
    snap = build_snapshot(form, qs)                    # title, settings, questions
    n = versions.next_number(form_id)                  # max + 1
    versions.insert(form_id, n, snap)
    forms.mark_published(form_id, slug=form.slug or new_slug())
    outbox.add('form.published', {'form_id': form_id, 'slug': slug})
```

`build_snapshot` writes the version number into the snapshot, so the public endpoint can return it and the client can echo it back on submit. Unpublish sets `status = 'draft'` and adds `form.unpublished`.

**Public read:** check cache key `form:{slug}`; on a miss run the single query from the database design, store the snapshot with a 1-hour TTL, and return it. A missing or unpublished form raises `form_unavailable` (404). The cache entry is deleted by the worker on publish and unpublish.

**Submit** (the heart of the write path):

```python
def submit(slug, body):
    form = forms.get_published_by_slug(slug)                 # 404 form_unavailable
    if body.website: return Accepted()                       # honeypot, store nothing
    version = versions.get(form.id, body.version)            # 404 if unknown
    qmap = {q['id']: q for q in version.snapshot['questions']}
    if set(body.answers) - {str(i) for i in qmap}:
        raise AppError('unknown_question', 422, 'Unknown question in answers')
    clean, errors = {}, {}
    for qid, q in qmap.items():
        raw = body.answers.get(str(qid))
        if is_empty(raw):
            if q['required']: errors[qid] = 'This field is required'
            continue
        try: clean[qid] = REGISTRY[q['type']].check_answer(raw, q)
        except ValueError as e: errors[qid] = str(e)
    if errors: raise ValidationFailed(errors)
    with begin_immediate(session):
        existing = responses.by_key(body.idempotency_key)
        if existing and existing.form_id != form.id: raise AppError('conflict', 409, 'Key in use')
        if existing and existing.status == 'completed': return existing.id
        resp = responses.complete_or_create(form.id, version.id, body.idempotency_key)
        responses.add_answers(resp.id, clean)
        counters.increment(resp.id, clean, qmap)           # _answered plus buckets
        forms.increment_response_count(form.id)
        outbox.add('response.submitted', {'form_id': form.id})
    return resp.id
```

Validation uses the snapshot of the version the respondent was served, never the current draft (FR-4.4). `begin_immediate` takes the write lock up front with a 5-second busy timeout and one retry, where the database supports it.

**Start** (partial tracking, bonus): inserts an `in_progress` response for the idempotency key if none exists. The client calls it once, when the first answer is given, not on page load.

**Reorder:** `PUT .../questions/order` receives the full list of live question IDs. The service rejects it unless it equals the current set, then writes `position = index` for each in one transaction. Soft-deleted rows keep their old position, and ties are broken by ID.

**Delete and restore question:** set `is_deleted` to 1 or 0. Restore is what the undo toast calls.

**Summary:** for each live question return `{question_id, type, title, answered, buckets: [{key, label, count, pct}], average, recent}`. Counts and `answered` come from `answer_counters` (`pct = count / answered`). Rating average is computed from the buckets. Number average runs `AVG(CAST(value AS REAL))` over `answers`. Text questions return the 10 most recent answers. Labels come from the current choice config, and a removed choice shows as `(removed option)`. The whole result is cached under `stats:{form_id}` for 30 seconds.

**Responses list:** keyset pagination on `(completed_at, id)` with an opaque cursor, 25 per page, then one batched answers query for those response IDs. **Single response** returns the response, its answers, and the snapshot questions of its own version.

**CSV export:** a streaming response that reads responses in batches of 500 by keyset. Columns are response ID, submitted time, then one column per live question. List answers are joined with semicolons. Any cell starting with `=`, `+`, `-` or `@` is prefixed with an apostrophe to prevent spreadsheet formula injection.

**Duplicate form:** copy the form row (draft, no slug, count 0, title plus `  (copy) `) and its live questions in one transaction.

### 3.6 Error model

Every error has the same JSON shape, and `fields` is present only for validation failures, keyed by question ID.

```json
{"error": {"code": "validation_failed", "message": "Some answers are invalid",
           "fields": {"12": "Enter a valid email address"}, "request_id": "a1b2c3"}}
```

| Code | Status | When |
| --- | --- | --- |
| `validation_failed` | 422 | Invalid answers or invalid request body |
| `unknown_question` | 422 | Answers refer to a question not in the version |
| `empty_form` | 422 | Publishing a form with no questions |
| `not_found` | 404 | Creator resource missing or not owned |
| `form_unavailable` | 404 | Public slug unknown or unpublished |
| `conflict` | 409 | Idempotency key used on another form |
| `payload_too_large` | 413 | Body over 256 KB |
| `rate_limited` | 429 | Limit exceeded; includes `Retry-After` |
| `internal_error` | 500 | Unexpected; logged with the request ID |

### 3.7 Outbox worker

Started as an asyncio task in the FastAPI lifespan (the free Render tier has no separate worker).

1. Poll for the oldest 20 rows with `status = 'pending'`. Sleep 2 seconds when busy and back off to 10 seconds when the queue is empty, which keeps free-tier Redis and database usage low.
2. Dispatch each row by `type` to a handler, then mark it `done` with `processed_at`. On an exception, increment `attempts`, and after 5 attempts mark it `failed`.
3. Handlers must be idempotent.

| Event | Handler |
| --- | --- |
| `form.published`, `form.unpublished` | Delete `form:{slug}`; call the Next.js revalidate endpoint with the secret |
| `response.submitted` | Delete `stats:{form_id}` |
| `export.requested` | Placeholder |

A daily cleanup deletes `done` rows older than 7 days. If Redis or Next.js is unreachable the handler fails and retries, and the response itself is already safely stored.

### 3.8 Limits and security

- **Size limits:** title 200 characters, description 1,000, choice label 200, request body 256 KB, 100 live questions per form, 50 choices per question.
- **Rate limits per IP:** public form read 120 per minute, submit 10 per minute, start 20 per minute, creator API 300 per minute.
- **Honeypot:** the submit body has a `website` field that real users never fill in.
- **CORS:** only `FRONTEND_ORIGIN`.
- **XSS:** the API returns raw text and React escapes on render. Nothing is ever injected as HTML.
- **SQL:** SQLAlchemy parameters only.
- **Secrets:** environment variables only.

### 3.9 Observability

Middleware assigns a request ID (or accepts an incoming one), logs one JSON line per request (method, path, status, duration, request ID), and returns the ID in a response header. `GET /health` is liveness (also the UptimeRobot target). `GET /ready` runs `SELECT 1`. `GET /metrics` returns in-process counters: submissions, validation failures, cache hits and misses, and pending outbox count. Sentry is enabled when `SENTRY_DSN` is set.

### 3.10 Configuration

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL`, `TURSO_AUTH_TOKEN` | Database (a local file in development, Turso in production) |
| `REDIS_URL` | Optional; empty means in-memory rate limiting and no cache |
| `FRONTEND_ORIGIN` | CORS origin |
| `REVALIDATE_URL`, `REVALIDATE_SECRET` | Next.js cache purge |
| `DEFAULT_CREATOR_EMAIL` | Simplified creator identity |
| `PUBLIC_BASE_URL` | Frontend origin used to build share links |
| `SENTRY_DSN`, `ENV` | Optional monitoring, environment name |

## 4. API summary

Full request and response schemas are defined in the API design. All creator routes are scoped to the default creator.

| Method and path | Handler | Notes |
| --- | --- | --- |
| GET `/api/forms` | FormService.list | `q`, `sort`, `cursor`, `limit` |
| POST `/api/forms` | FormService.create | Returns the new form |
| GET `/api/forms/{id}` | FormService.get\_for\_edit | Form, live questions, `has_unpublished_changes` |
| PATCH `/api/forms/{id}` | FormService.update | Title and settings |
| DELETE `/api/forms/{id}` | FormService.delete | Cascades |
| POST `/api/forms/{id}/duplicate` | FormService.duplicate |  |
| POST `/api/forms/{id}/publish` | PublishingService.publish | Returns the public URL |
| POST `/api/forms/{id}/unpublish` | PublishingService.unpublish |  |
| POST `/api/forms/{id}/questions` | QuestionService.add | Body: type |
| PATCH `/api/forms/{id}/questions/{qid}` | QuestionService.update | Partial fields |
| DELETE `/api/forms/{id}/questions/{qid}` | QuestionService.soft\_delete | Soft delete |
| POST `/api/forms/{id}/questions/{qid}/restore` | QuestionService.restore | Undo |
| POST `/api/forms/{id}/questions/{qid}/duplicate` | QuestionService.duplicate |  |
| PUT `/api/forms/{id}/questions/order` | QuestionService.reorder | Body: ordered IDs |
| GET `/api/forms/{id}/responses` | ResponseService.list | Cursor pagination |
| GET `/api/forms/{id}/responses/{rid}` | ResponseService.get | With its version snapshot |
| DELETE `/api/forms/{id}/responses/{rid}` | ResponseService.delete | Bonus |
| GET `/api/forms/{id}/summary` | StatsService.summary | Cached 30 seconds |
| GET `/api/forms/{id}/export.csv` | ExportService.stream\_csv | Bonus |
| GET `/api/public/forms/{slug}` | PublicFormService.get\_by\_slug | Snapshot plus version |
| POST `/api/public/forms/{slug}/responses/start` | ResponseService.start | Bonus, partial tracking |
| POST `/api/public/forms/{slug}/responses` | ResponseService.submit | Body: idempotency key, version, answers, honeypot |
| GET `/health`, `/ready`, `/metrics` | system router | Monitoring |

## 5. Frontend

### 5.1 Routes

| Route | Purpose |
| --- | --- |
| `/` | Redirects to `/forms` |
| `/forms` | Dashboard: list, search, sort, create, rename, duplicate, delete, share |
| `/forms/[id]/edit` | Builder |
| `/forms/[id]/results` | Summary and Responses tabs |
| `/f/[slug]` | Public respondent flow (server component, then `FormRunner`) |
| `/integrations`, `/team`, `/payments` | `ComingSoon` placeholders |
| `/api/revalidate` | Route handler that checks the secret and calls `revalidateTag('form-' + slug)` |

The public page fetches the snapshot on the server with `next: { tags: ['form-' + slug], revalidate: 3600 }`. A cached page never wakes the backend, and the revalidate hook makes edits visible immediately after publish. Unknown or unpublished slugs render a friendly not-available page.

### 5.2 Data and state

- **Server state:** TanStack Query with typed hooks (`useForms`, `useForm`, `useSummary`, `useResponses`). The API client wraps `fetch`, maps the error JSON to a typed `ApiError`, and shows a toast for unexpected failures.
- **Builder state:** a Zustand store holds the draft form, selected question and save status. It is hydrated from `GET /api/forms/{id}`.
- **Autosave:** edits are queued by entity (`form`, `question:{id}`), debounced 800 ms and merged into one PATCH per entity. The status shows Saving, Saved or Error. Failures retry after 1, 2 and 4 seconds, then show a toast with a Retry button. A `beforeunload` guard warns while edits are pending (FR-1.10, NFR-1.6).
- **Optimistic actions:** adding a question inserts a card with a temporary ID that is replaced when the API returns. Reorder updates the UI at once and sends `PUT .../order`. Delete calls the soft delete and shows an Undo toast that calls restore.

### 5.3 Builder components

| Component | Role |
| --- | --- |
| BuilderShell | Three panes (FR-1.9) with a header: form title (inline editable), Saving indicator, Preview toggle, Publish |
| QuestionList | Left pane; dnd-kit sortable list, add button opens TypePicker modal |
| QuestionCanvas | Centre; inline editable title and description, type-specific editor (add, remove and reorder choices inline) |
| SettingsPanel | Right; Required toggle, type-specific `Settings` component, duplicate and delete; tabs for Design (placeholder) and Thank-you |
| LivePreview | Renders `FormRunner` in preview mode from `toSnapshot(draft)`, with desktop and mobile frame toggle; follows the selected question |
| PublishDialog | Shows the public link with a copy button and toast, and an Update button when there are unpublished changes |

### 5.4 Question-type registry (frontend)

```ts
export interface QuestionTypeDef<C = unknown, V = unknown> {
  key: QuestionKind;
  label: string;
  icon: LucideIcon;
  defaultConfig: () => C;
  Respond: React.FC<RespondProps<C, V>>;      // respondent input
  Settings: React.FC<SettingsProps<C>>;       // builder settings editor
  validate: (value: V | undefined, q: Question<C>) => string | null;
}
```

`validate` implements the same rules as the backend table in section 3.3, with the same messages. Both sides are tested against one shared JSON fixture file of valid and invalid answers, so they cannot drift apart (FR-4.3).

### 5.5 FormRunner

A reducer drives the whole experience, and it has no network code of its own. It is used by the public page (live mode) and by the builder (preview mode, which makes no network or storage calls).

```ts
type Phase = 'welcome' | 'asking' | 'submitting' | 'done' | 'error';
interface RunnerState {
  phase: Phase; index: number; direction: 1 | -1;
  answers: Record<number, unknown>;
  errors: Record<number, string>;
  history: number[];                       // supports Previous after logic jumps
}
// actions: START, SET_ANSWER, NEXT, PREV, GO_TO, SUBMIT_OK, SUBMIT_FAIL
```

- **NEXT:** run `validate`; if it fails, set the inline error and shake the input. Otherwise push the index onto `history` and move to `nextIndex(current, answer, questions)`, which follows `config.logic` when present (bonus) and otherwise returns the next index. On the last question it moves to submitting.
- **Progress:** `answered questions / total questions` as a thin bar at the top, plus the question number.
- **Keyboard:** Enter advances (Shift+Enter inserts a newline in long text). Up and Down arrows move between questions where validation allows. Letter keys select lettered choices, and Y and N answer yes/no. Focus moves to the new question's input after each transition.
- **Transitions:** Framer Motion `AnimatePresence` with a vertical slide and fade of about 350 ms, with direction taken from `state.direction`. Under `prefers-reduced-motion` the slide is removed and only a short fade remains (NFR-6.3).
- **Persistence:** answers, index and the idempotency key are stored in `localStorage` under `tf:{slug}:{version}`, so a refresh restores them (FR-3.8). The key is created once per fill session and cleared after a successful submit.
- **Submit:** `POST .../responses` with the key, version and answers. Network failures retry with backoff (1, 2, 4 seconds) using the same key, so retries cannot duplicate. A 422 maps `fields` back to the question's inline error and jumps to the first failing question.
- **Cold start:** if the live fetch takes over 3 seconds, show a skeleton with the text Waking up the server and retry automatically (NFR-1.5).
- **Accessibility:** an `aria-live` region announces Question 3 of 8, and each question is a labelled group.

### 5.6 Dashboard and results

- **Dashboard:** a card grid or list with title, status badge, response count and updated time; search and sort go in the URL query; modals for Rename, Delete (confirm) and Share; a New form button; empty and loading states.
- **Summary tab:** one card per question: bars for choice, yes/no and rating (count and percent), averages for rating and number, and a recent-answers list for text.
- **Responses tab:** a table with one column per live question, horizontal scroll, a Load more button using the cursor, and a completion-rate figure. Clicking a row opens a side drawer with the full response rendered against its own version snapshot. Export CSV is a plain download link.

## 6. Key sequences

**Builder autosave:** the creator edits a title, the store marks it dirty, 800 ms later one PATCH is sent, and the status flips from Saving to Saved. The server updates the draft row and `updated_at`. Nothing public changes.

**Publish:** click Publish, `POST /publish` runs one transaction (snapshot, version, status, outbox row) and returns the URL. The dialog shows the link. The worker then clears the cache and calls `/api/revalidate`, and new respondents see the new version.

**Fill and submit:** the browser loads the cached `/f/{slug}`, the runner steps through questions, and on the last Enter it sends one submit. The server validates against the served version, commits everything in one transaction, and returns 201. The runner shows the thank-you screen and clears local storage.

**View results:** the Summary reads `answer_counters` through the 30-second cache. The Responses tab pages by cursor, and opening a row fetches that response with its snapshot.

## 7. Testing plan

| Level | What is tested |
| --- | --- |
| Backend unit | Every question type: valid, invalid, boundary and required cases; snapshot builder; cursor encoding |
| Backend integration (pytest, in-memory SQLite) | Submit idempotency; edit-after-publish keeps old responses valid; counters equal a recount from `answers` after submits and deletes; unpublished form returns 404; honeypot stores nothing; reorder rejects a wrong ID set |
| Frontend unit (Vitest) | Shared validation fixtures; `nextIndex` with and without logic; runner reducer transitions |
| End to end (Playwright, optional) | Keyboard-only fill of a seeded form; create, publish and fill a new form |

## 8. Requirement traceability

| Requirement | Where it lives |
| --- | --- |
| FR-1.x builder | Builder components (5.3), QuestionService, registry (3.3, 5.4) |
| FR-1.10 autosave | Autosave queue (5.2) |
| FR-2.x management | Dashboard (5.6), FormService, PublishingService |
| FR-2.7, FR-4.4 versioning | Snapshot publish and submit validation (3.5) |
| FR-3.x respondent flow | FormRunner (5.5), public route (5.1) |
| FR-4.x validation | Registry on both sides plus shared fixtures |
| FR-5.x results | StatsService, ResponseService, ExportService, results views (5.6) |
| FR-7.x seed | `seed.py` using the publish and submit services |
| FR-8.1 logic | `config.logic` and `nextIndex` |
| NFR-1.x performance | ISR plus cache (5.1, 3.5), debounced autosave (5.2) |
| NFR-3.2 degradation | `NullCache`, memory rate limiter, outbox retry |
| NFR-4.x integrity | Transactional submit and publish, idempotency key |
| NFR-5.x security | Limits, rate limits, honeypot, CORS, CSV guard (3.8) |
| NFR-8.x quality | Layers, registries, Alembic, tests |
| NFR-9.x observability | Middleware, health, metrics (3.9) |

## 9. Suggested build order (about 24 hours)

| Step | Work | Hours |
| --- | --- | --- |
| 1 | Backend foundation: models, Alembic, config, errors, health | 2 |
| 2 | Question-type registry, form and question endpoints | 3 |
| 3 | Publish, public read, submit with counters, outbox and worker | 3 |
| 4 | Responses, summary, CSV, seed script, backend tests | 2 |
| 5 | Frontend shell, API client, dashboard | 3 |
| 6 | Builder: store, autosave, drag and drop, settings, preview | 5 |
| 7 | FormRunner: reducer, keyboard, transitions, persistence | 4 |
| 8 | Results views, polish, deploy to Render and Vercel, README | 2 |

Do the MUST items in each step first, and take bonus items (logic jumps, themes, dark mode, CSV, partial tracking) only if time remains.
