# Typeform Clone: Database Design

SQLite-compatible (Turso libSQL in production) · 8 tables · Version 1.0 · Derived from the requirements document

## 1. Design principles

- **Relational core, JSON at the leaves.** Ownership and response data are normalized tables with foreign keys. Small type-specific settings (choices, rating scale, number range) live in one JSON column. This keeps the schema simple, and adding a question type needs a code change, not a migration.
- **Draft and published are separate.** `questions` is the editable working copy. Publishing writes an immutable JSON snapshot into `form_versions`. Respondents are served the snapshot, and every response points at the version it was answered against, so editing a form never breaks old responses (FR-2.7, FR-4.4, NFR-4.3).
- **One transaction per submission.** The response, its answers, the summary counters and the outbox event commit together or not at all (NFR-4.1, NFR-4.5).
- **Derived data is rebuildable.** `answer_counters` and `forms.response_count` can be recomputed from `responses` and `answers` at any time.
- **Internal IDs are integers; public identifiers are random.** The public link uses `forms.slug`, never the integer ID (NFR-5.2).

## 2. Tables at a glance

| Table | Purpose | Design target |
| --- | --- | --- |
| `creators` | Owner of forms; one seeded default creator | 1 row |
| `forms` | Form header: title, status, public slug, settings, response count | up to 1,000 |
| `questions` | Editable draft questions, ordered, soft-deleted | up to 100 per form |
| `form_versions` | Immutable published snapshots | a few per form |
| `responses` | One fill session per respondent | up to 500,000 |
| `answers` | One row per answered question | millions |
| `answer_counters` | Pre-aggregated tallies for the Summary view | a few per question |
| `outbox` | Durable queue of async side effects | transient |

Relationships: a creator has many forms. A form has many questions, many versions and many responses. A version has many responses. A response has many answers. A question has many answers and many counters.

## 3. Schema (DDL)

Enable foreign keys on every connection with `PRAGMA foreign_keys = ON;`. Timestamps are UTC text in ISO 8601 form.

```sql
CREATE TABLE creators (
  id         INTEGER PRIMARY KEY,
  email      TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE forms (
  id             INTEGER PRIMARY KEY,
  creator_id     INTEGER NOT NULL REFERENCES creators(id) ON DELETE CASCADE,
  title          TEXT NOT NULL DEFAULT 'Untitled form',
  status         TEXT NOT NULL DEFAULT 'draft'
                 CHECK (status IN ('draft', 'published')),
  slug           TEXT UNIQUE,
  settings       TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(settings)),
  response_count INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at     TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (status = 'draft' OR slug IS NOT NULL)
);
CREATE INDEX idx_forms_creator_updated ON forms (creator_id, updated_at DESC);

CREATE TABLE questions (
  id          INTEGER PRIMARY KEY,
  form_id     INTEGER NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  type        TEXT NOT NULL CHECK (type IN (
                'short_text', 'long_text', 'multiple_choice', 'dropdown',
                'email', 'number', 'yes_no', 'rating')),
  title       TEXT NOT NULL DEFAULT '',
  description TEXT,
  required    INTEGER NOT NULL DEFAULT 0 CHECK (required IN (0, 1)),
  config      TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(config)),
  is_deleted  INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
  created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_questions_form_pos ON questions (form_id, position)
  WHERE is_deleted = 0;

CREATE TABLE form_versions (
  id             INTEGER PRIMARY KEY,
  form_id        INTEGER NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  version_number INTEGER NOT NULL,
  snapshot       TEXT NOT NULL CHECK (json_valid(snapshot)),
  published_at   TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (form_id, version_number)
);

CREATE TABLE responses (
  id              INTEGER PRIMARY KEY,
  form_id         INTEGER NOT NULL REFERENCES forms(id) ON DELETE CASCADE,
  version_id      INTEGER NOT NULL REFERENCES form_versions(id),
  idempotency_key TEXT NOT NULL UNIQUE,
  status          TEXT NOT NULL DEFAULT 'completed'
                  CHECK (status IN ('in_progress', 'completed')),
  started_at      TEXT NOT NULL DEFAULT (datetime('now')),
  completed_at    TEXT,
  CHECK (status = 'in_progress' OR completed_at IS NOT NULL)
);
CREATE INDEX idx_responses_form_status
  ON responses (form_id, status, completed_at DESC);

CREATE TABLE answers (
  id          INTEGER PRIMARY KEY,
  response_id INTEGER NOT NULL REFERENCES responses(id) ON DELETE CASCADE,
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  value       TEXT NOT NULL CHECK (json_valid(value)),
  UNIQUE (response_id, question_id)
);
CREATE INDEX idx_answers_question ON answers (question_id, id DESC);

CREATE TABLE answer_counters (
  question_id INTEGER NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  bucket      TEXT NOT NULL,
  count       INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (question_id, bucket)
) WITHOUT ROWID;

CREATE TABLE outbox (
  id           INTEGER PRIMARY KEY,
  type         TEXT NOT NULL,
  payload      TEXT NOT NULL CHECK (json_valid(payload)),
  status       TEXT NOT NULL DEFAULT 'pending'
               CHECK (status IN ('pending', 'done', 'failed')),
  attempts     INTEGER NOT NULL DEFAULT 0,
  created_at   TEXT NOT NULL DEFAULT (datetime('now')),
  processed_at TEXT
);
CREATE INDEX idx_outbox_pending ON outbox (id) WHERE status = 'pending';
```

## 4. JSON shapes

The JSON columns have a fixed shape that the backend validates with Pydantic before writing.

**`questions.config` by type**

| Type | Config |
| --- | --- |
| short\_text, long\_text, email, yes\_no | `{}` |
| number | `{"min": 0, "max": 100}` (both optional) |
| rating | `{"scale": 5}` |
| multiple\_choice | `{"choices": [{"id": "c1", "label": "Red"}], "multiple": false, "allowOther": false}` |
| dropdown | `{"choices": [{"id": "c1", "label": "Red"}]}` |
| any type (bonus: logic jumps) | adds `"logic": [{"if_equals": "c1", "jump_to": 12}]` |

Choice IDs are short stable strings, so renaming a label never changes what past answers refer to.

**`forms.settings`**

```json
{
  "welcome":   {"enabled": true, "title": "", "description": "", "button": "Start"},
  "thank_you": {"title": "Thanks!", "description": ""},
  "theme":     {"mode": "light", "font": "Inter", "accent": "#0445AF"}
}
```

**`form_versions.snapshot`** is the whole public form, so the respondent flow needs one read and the server validates against exactly what the respondent saw.

```json
{
  "form_id": 1, "version": 3, "title": "Customer survey",
  "settings": {},
  "questions": [
    {"id": 10, "type": "email", "title": "Your email?",
     "description": null, "required": true, "config": {}}
  ]
}
```

**`answers.value`** is JSON-encoded: text as `"Hello"`, number as `42`, yes/no as `true`, rating as `4`, single choice as `"c1"`, multiple choice as `["c1", "c2"]`, and an "Other" answer as `{"other": "text"}`. A skipped optional question has no row.

**`answer_counters.bucket`**: `_answered` (how many responses answered this question), each choice ID for choice questions, `yes` or `no` for yes/no, and `1` to `N` for rating.

**`outbox.type`**: `response.submitted`, `form.published`, `form.unpublished`, `export.requested`. The webhook integration is a placeholder consumer of these events.

## 5. Key operations

**Public form read** (one indexed lookup, cacheable):

```sql
SELECT v.snapshot
FROM forms f
JOIN form_versions v ON v.form_id = f.id
WHERE f.slug = :slug AND f.status = 'published'
ORDER BY v.version_number DESC
LIMIT 1;
```

**Publish** (single transaction):

1. Reject if the form has no non-deleted question.
2. Build the snapshot from `forms` and non-deleted `questions` ordered by `position`.
3. `INSERT INTO form_versions` with `version_number = COALESCE(MAX(version_number), 0) + 1` for that form.
4. `UPDATE forms SET status = 'published', slug = COALESCE(slug, :new_random_slug), updated_at = datetime('now')`. The slug is created once, so republishing keeps the same public link.
5. `INSERT INTO outbox` with type `form.published`, which triggers cache purge and Next.js revalidation.

Unpublish only sets `status = 'draft'` and writes a `form.unpublished` event. The creator sees an "unpublished changes" badge when `forms.updated_at` is later than the latest version's `published_at`.

**Submit** (single transaction, begins with `BEGIN IMMEDIATE`):

1. Look up `responses` by `idempotency_key`. If it exists and is `completed`, return it without writing anything (idempotent retry).
2. Otherwise insert the response, or turn the existing `in_progress` row into `completed` and set `completed_at`.
3. Insert one `answers` row per answered question.
4. For each answer, upsert counters: `INSERT INTO answer_counters ... ON CONFLICT (question_id, bucket) DO UPDATE SET count = count + 1`, for `_answered` and for the answer's bucket(s).
5. `UPDATE forms SET response_count = response_count + 1`.
6. Insert an `outbox` row of type `response.submitted`.
7. Commit. Only now does the API return 201 (NFR-4.1).

The client generates the idempotency key once when the respondent opens the form. Partial-response tracking (bonus) is the same key: a start call inserts the row as `in_progress`, and the submit completes it.

**Dashboard list:**

```sql
SELECT id, title, status, response_count, updated_at
FROM forms WHERE creator_id = :creator
ORDER BY updated_at DESC LIMIT 50;
```

**Responses table** (keyset pagination, then one batched answers fetch):

```sql
SELECT id, completed_at FROM responses
WHERE form_id = :form AND status = 'completed' AND completed_at < :cursor
ORDER BY completed_at DESC LIMIT 25;

SELECT response_id, question_id, value FROM answers
WHERE response_id IN (:ids);
```

**Single response:** load the response, its answers, and the snapshot of `responses.version_id`. The snapshot supplies the question titles as they were when answered, including questions deleted since.

**Summary stats:** counts and percentages come from `answer_counters` (bucket count divided by `_answered`). The rating average is computed from the buckets. The number average uses `AVG(CAST(value AS REAL))` over `answers` for that question, which is an indexed range scan. Recent text answers use `SELECT value FROM answers WHERE question_id = :q ORDER BY id DESC LIMIT 10`.

**Completion rate:** `SELECT status, COUNT(*) FROM responses WHERE form_id = :form GROUP BY status`, served by the form and status index.

**Delete question:** set `is_deleted = 1`. It is never a hard delete, so answers and counters keep a valid foreign key. Undo is `is_deleted = 0`.

**Reorder:** update `position` for the affected rows in one transaction. There is deliberately no unique constraint on `(form_id, position)`, which avoids transient conflicts while swapping.

**Duplicate form:** copy the `forms` row (status `draft`, slug `NULL`, `response_count` 0) and its non-deleted questions in one transaction.

**Delete response (bonus):** in one transaction, decrement the counters for its answers and `forms.response_count`, then delete the row. Answers go with it by cascade.

## 6. Indexes and why

| Index | Serves |
| --- | --- |
| `forms.slug` (unique) | Public form lookup; guarantees unguessable-slug uniqueness |
| `forms (creator_id, updated_at DESC)` | Dashboard list and sort |
| `questions (form_id, position)` partial on live rows | Builder load and snapshot build |
| `form_versions (form_id, version_number)` unique | Latest-version lookup; prevents duplicate version numbers |
| `responses.idempotency_key` (unique) | Idempotent submit |
| `responses (form_id, status, completed_at DESC)` | Responses table, pagination, completion rate |
| `answers (response_id, question_id)` unique | Fetch a response's answers; one answer per question |
| `answers (question_id, id DESC)` | Recent text answers, number averages |
| `answer_counters` primary key | Summary lookups by question |
| `outbox (id)` partial on pending | Worker polling stays cheap as history grows |

## 7. Requirement traceability

| Requirement | Schema element |
| --- | --- |
| FR-1.1 to FR-1.7, FR-1.12 | `forms`, `questions` (type, position, required, description, config) |
| FR-1.4 reorder | `questions.position` |
| FR-1.5 delete with undo | `questions.is_deleted` |
| FR-1.11, FR-6.5, FR-8.2, FR-8.3 | `forms.settings` (welcome, thank-you, theme) |
| FR-2.1 dashboard and response count | `forms.status`, `forms.response_count`, `updated_at` |
| FR-2.3, FR-2.4 publish and link | `forms.status`, `forms.slug` |
| FR-2.7, FR-4.4, NFR-4.3 versioning | `form_versions.snapshot`, `responses.version_id` |
| FR-5.1 to FR-5.3 | `responses`, `answers` |
| FR-5.4 summary | `answer_counters` |
| FR-5.8 partial tracking | `responses.status` |
| FR-8.1 logic jumps | `questions.config.logic` |
| NFR-4.2 idempotency | `responses.idempotency_key` unique |
| NFR-4.4 integrity | Foreign keys, CHECK and UNIQUE constraints, cascades |
| NFR-4.5 atomic submit | Single transaction across responses, answers, counters, forms, outbox |
| NFR-5.2 unguessable links | `forms.slug` separate from `forms.id` |
| NFR-2.4 cheap stats | `answer_counters` |
| NFR-8.5 migrations | Alembic; this DDL is the first migration |

## 8. Deliberate simplifications

- **Counters update inside the submit transaction, not in the worker.** This refines the HLD: summary stats are now strongly consistent, which is better than the 30-second freshness in NFR-4.6, and correctness no longer depends on the worker or Redis. The outbox remains for cache purge, export and the webhook placeholder. If a simpler build is wanted, the outbox table and worker can be dropped without touching the rest of the schema.
- **No `choices` table.** Choices live in `questions.config`. A normalized table would add joins and a migration for little gain at this size.
- **No auth tables.** `creators` carries one seeded row, and every form has `creator_id`, so adding real authentication later needs no data migration.
- **Soft delete only on questions.** Forms and responses are deleted for real, and cascades clean up their children.
- **Version history is kept as full snapshots.** Storage cost is small at this scale, and it avoids any diff or merge logic.
- **Moving to Postgres later:** change `TEXT` JSON columns to `JSONB`, `INTEGER PRIMARY KEY` to identity columns, and `datetime('now')` to `now()`. The shape stays identical.

## 9. Seed data plan

- One creator with a fixed email, inserted with `INSERT OR IGNORE`.
- Two or three forms with mixed question types (for example a customer survey and an event registration), created and published through the same publish function the API uses, so versions, slugs and snapshots are real.
- Thirty to eighty generated responses per published form, written through the same submit function, so counters and `response_count` stay consistent. Include a few `in_progress` responses to demonstrate completion rate.
- Idempotent: fixed slugs and idempotency keys mean running the seed twice changes nothing.
