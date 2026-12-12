# typeformCLONE: API Design

Version 2.1 · Derived from the implemented FastAPI routes, Pydantic schemas, and integration tests.

This document records the implemented form/question CRUD, immutable publishing, public respondent, response-results, CSV export, partial-response tracking, summary, and system health APIs.

## 1. Conventions

- Base URL is the backend origin, for example `http://localhost:8000`.
- Requests and JSON responses use `application/json`. `DELETE` endpoints returning 204 have no response body.
- Creator routes use the seeded default creator. There is no auth header in this simplified assignment setup; every form lookup is scoped to that creator.
- Each response includes `X-Request-ID`. Clients may send `X-Request-ID` to correlate logs; otherwise the API generates one.
- Request bodies are limited to 256 KiB when `Content-Length` is supplied.
- The eight supported question types are `short_text`, `long_text`, `multiple_choice`, `dropdown`, `email`, `number`, `yes_no`, and `rating`.

## 2. Common response shapes

### Form summary

```json
{
  "id": 12,
  "title": "Customer survey",
  "status": "draft",
  "slug": null,
  "response_count": 0,
  "created_at": "2026-12-12 10:00:00",
  "updated_at": "2026-12-12T10:00:00Z"
}
```

`status` is `draft` or `published`. Newly created and duplicated forms are drafts. `slug` is null until first publishing.

### Question

```json
{
  "id": 31,
  "form_id": 12,
  "position": 0,
  "type": "multiple_choice",
  "title": "Choose one",
  "description": null,
  "required": false,
  "config": {
    "choices": [{"id": "c_abc", "label": "Option 1"}, {"id": "c_def", "label": "Option 2"}],
    "multiple": false,
    "allowOther": false
  }
}
```

Question `config` is type-specific:

| Type | Accepted config |
| --- | --- |
| `short_text` | `{}` or `{"maxLength": 1..500}` |
| `long_text` | `{}` or `{"maxLength": 1..5000}` |
| `email`, `yes_no` | `{}` |
| `number` | optional numeric `min` and/or `max`; if both exist, `min <= max` |
| `rating` | `{"scale": 3..10}`; omitted scale defaults to 5 |
| `multiple_choice` | `choices` (1–50 unique IDs, non-empty labels up to 200 chars), optional boolean `multiple` and `allowOther` (both default false) |
| `dropdown` | `choices` (1–50 unique IDs, non-empty labels up to 200 chars) |

Choice objects contain exactly `id` (1–64 characters) and `label`. Question titles are at most 200 characters; descriptions are nullable and at most 1,000 characters.

### Form detail

```json
{
  "id": 12,
  "title": "Customer survey",
  "status": "draft",
  "slug": null,
  "response_count": 0,
  "created_at": "2026-12-12 10:00:00",
  "updated_at": "2026-12-12T10:00:00Z",
  "settings": {},
  "questions": [],
  "has_unpublished_changes": false
}
```

Only active questions are included. `settings` is an arbitrary JSON object. `has_unpublished_changes` is false if the form has no published version; otherwise it compares form `updated_at` against the newest version's `published_at`.

## 3. Endpoints

### List forms

`GET /api/forms`

Query parameters:

| Name | Type | Default | Description |
| --- | --- | --- | --- |
| `q` | string | none | Case-insensitive title search |
| `sort` | `updated`, `created`, `responses` | `updated` | Sort descending by the selected field |
| `cursor` | string | none | URL-safe Base64 encoding of a non-negative numeric offset; opaque to clients |
| `limit` | integer, 1–100 | 50 | Maximum items in this page |

200 response:

```json
 {"items": [{"id": 12, "title": "Customer survey", "status": "draft", "slug": null,
            "response_count": 0, "created_at": "2026-12-12 10:00:00", "updated_at": "2026-12-12T10:00:00Z"}],
 "next_cursor": "NTA"}
```

`next_cursor` is null when there are no more results. Invalid sort or cursor returns 422.

### Create form

`POST /api/forms`

Request body (both properties optional):

```json
{"title": "Customer survey", "settings": {}}
```

`title` defaults to `Untitled form` and must contain 1–200 characters. `settings` defaults to `{}` and must be an object.

201 response: Form summary. New forms are drafts with null slug and response count zero.

### Get form for editing

`GET /api/forms/{form_id}`

200 response: Form detail, including active questions ordered by `position` then ID.

404 response: form missing or not owned by the default creator.

### Update form

`PATCH /api/forms/{form_id}`

Request body (properties are optional):

```json
{"title": "Updated title", "settings": {"welcome": {"enabled": true}}}
```

An omitted property is unchanged. `title` has a 200-character maximum; explicit `title: null` is accepted as a no-op by the current implementation. `settings` must be an object; explicit `settings: null` returns 422. An empty object is accepted and returns the current form detail.

200 response: Form detail.

### Delete form

`DELETE /api/forms/{form_id}`

204 response: empty body. Form deletion cascades to its questions, versions, responses and dependent rows according to the schema. Missing or unowned form returns 404.

### Duplicate form

`POST /api/forms/{form_id}/duplicate`

No request body.

201 response: Form detail for a new draft named `{source title} (copy)`, with copied settings and active questions, null slug, and zero response count. The copy has new question IDs. Missing or unowned source returns 404.

### Add question

`POST /api/forms/{form_id}/questions`

Request body:

```json
{"type": "rating"}
```

`type` must be one of the eight supported values. The server assigns the title, position, and type defaults. Multiple-choice and dropdown questions start with two options; rating starts with scale 5.

201 response: Question. A form may have at most 100 active questions. Missing/unowned form returns 404; limit or invalid body returns 422.

### Update question

`PATCH /api/forms/{form_id}/questions/{question_id}`

Request body (properties are optional):

```json
{"title": "How would you rate it?", "description": "Optional help", "required": true,
 "config": {"scale": 10}}
```

`title` is at most 200 characters; explicit null is a no-op. `description` may be null to clear it and is at most 1,000 characters. `required` must be a boolean; explicit null returns 422. `config` replaces the complete type config and must match the question's existing type; explicit null returns 422.

200 response: Question. Missing form/question or a soft-deleted question returns 404; invalid config/body returns 422.

### Soft-delete question

`DELETE /api/forms/{form_id}/questions/{question_id}`

204 response: empty body. This sets `is_deleted`; it does not physically remove the row. Missing form/question or already-deleted question returns 404.

### Restore question

`POST /api/forms/{form_id}/questions/{question_id}/restore`

No request body.

200 response: restored Question; it is appended after the current active questions. Missing form/question returns 404, already-active question returns 409, and the 100-active-question limit returns 422.

### Duplicate question

`POST /api/forms/{form_id}/questions/{question_id}/duplicate`

No request body.

201 response: Question copy titled `{source title} (copy)`, with copied description, required flag and config. It is inserted after its source and later active positions shift down. Missing form/question returns 404; question limit returns 422.

### Reorder questions

`PUT /api/forms/{form_id}/questions/order`

Request body:

```json
{"question_ids": [32, 31]}
```

The list has at most 100 unique integer IDs and must contain every active question exactly once. An empty list is valid only when there are no active questions.

200 response: array of Question objects in the requested order. Incomplete, extra, or unknown IDs return 422; missing/unowned form returns 404.

### Health and readiness

| Method/path | Success response | Status |
| --- | --- | --- |
| `GET /health` | `{"status":"ok"}` | 200 |
| `GET /ready` | `{"status":"ready"}` after `SELECT 1` | 200 |

Readiness database failures are surfaced as 500 `internal_error` by the global database error handler.

## 4. Error format and status codes

All handled errors use this shape:

```json
{"error": {"code": "validation_failed", "message": "Invalid request body",
            "request_id": "a1b2c3", "fields": {"body.title": "String should have at least 1 character"}}}
```

`fields` is omitted when there are no field errors. Request validation keys use dot-separated locations. Application errors include `fields` only when provided. The server also returns the request ID in the `X-Request-ID` response header.

| Status | Code | Typical cases |
| --- | --- | --- |
| 404 | `not_found` | Missing or unowned form/question |
| 409 | `conflict` | Restoring a question that is already active |
| 413 | `payload_too_large` | Declared request body exceeds 256 KiB |
| 422 | `validation_failed` | Pydantic body/path/query validation, unsupported sort/cursor, invalid question config/order |
| 500 | `internal_error` | SQLAlchemy/database failure; details are logged, not returned |
| 503 | `creator_not_seeded` | Default creator row is not present |

Undeclared HTTP methods receive FastAPI's 405 response. Unknown routes receive FastAPI's standard 404 response. The 256 KiB middleware limit checks `Content-Length`; it does not currently enforce the limit for chunked requests without that header.

## 5. Implementation notes and known contract limits

The Phase 1 endpoint list, body schemas, response models, and status codes were checked against the backend routers, schemas, services, and integration tests. Phase 2 endpoints are listed in section 6 and were checked against the publishing/public routers, response schemas, services, and tests.

- The API includes publishing, public respondent, partial-response, results, and CSV export routes; section 6 documents their implemented contracts.
- Pagination cursor is an offset encoding, not keyset pagination. The LLD names cursor pagination but does not define its encoding; the current contract documents the actual implementation.
- Response `started_at` and `completed_at` values are ISO 8601 UTC strings ending in `Z`. The timestamp migration normalizes historical response rows, and API/CSV serialization normalizes older values as a fallback. Other database timestamps such as SQLite-defaulted `created_at` and `published_at` may still use `YYYY-MM-DD HH:MM:SS`; application-updated timestamps such as `updated_at` use UTC ISO strings ending in `Z`.
- The simplified creator identity is implicit and does not establish production authentication.
- Phase 1 request/response details were inferred from the implemented route descriptions and backend fields, then verified against actual backend behavior. Phase 2 schemas were checked directly against implementation.

## 6. Phase 2 contracts: publishing, public responses, and results

These routes extend the Phase 1 contract above. They use the same default creator scope, JSON encoding, request ID header, and error envelope. The published version snapshot is immutable: each successful publish creates the next version number. Public reads and submissions refer to a specific published snapshot version.

### Publish a form

`POST /api/forms/{form_id}/publish`

No request body.

- `200`: `{"form_id":12,"status":"published","slug":"opaque-token","public_url":"http://localhost:3000/f/opaque-token","version":1}`. The `slug` is created on first publish and retained on later publishes. Each publish creates a new immutable version snapshot. Empty forms return `422` with code `empty_form`.
- Missing/unowned form: `404`.

### Unpublish a form

`POST /api/forms/{form_id}/unpublish`

No request body.

- `204`: empty body. The slug and historical snapshots remain stored. Public reads and submissions are no longer accepted while status is draft.
- Missing/unowned form: `404`; already-unpublished form: `409` with code `conflict`.

### Read a published form

`GET /api/public/forms/{slug}`

No request body or authentication required.

- `200`: `{"version":1,"snapshot":{"form_id":12,"version":1,"title":"Customer survey","settings":{},"questions":[{"id":31,"type":"short_text","title":"Your name?","description":null,"required":true,"config":{}}]}}`.
- `404`: unpublished, unknown slug, or missing version; code `form_unavailable`.

Question snapshots contain `id`, `type`, `title`, `description`, `required`, and `config`. They intentionally omit mutable question position and `form_id`; list ordering is the question order captured at publish time. `settings` and `config` use the backend canonical shapes defined earlier.

### Submit a response

`POST /api/public/forms/{slug}/responses`

Request:

```json
{"idempotency_key":"client-generated-unique-key","version":1,"answers":{"31":"Ada"},"website":""}
```

`idempotency_key` is required and 8–200 characters. `version` is a positive integer and must exist for the form. `answers` maps question ID strings from that snapshot to answers. `website` is an optional honeypot; when non-empty the request is accepted without storing a response.

- `201`: `{"response_id":101,"completed_at":"2026-12-12T10:20:00Z"}`. Repeating a completed submission with the same key for the same form returns the same response ID and timestamp.
- `202`: `{"accepted":true}` for a non-empty honeypot; no response is stored.
- `404`: unavailable form or unavailable version (`form_unavailable`).
- `409`: key belongs to another form (`conflict`).
- `422`: invalid body, unknown question (`unknown_question`), or answer validation failure (`validation_failed`). For answer validation failures, `error.fields` maps question ID strings to error messages.

The server validates required answers, text lengths, email syntax, numeric finite/range constraints, boolean yes/no, rating scale, and choice IDs / allowed other text. If an `in_progress` response exists for the same key, submit completes that row and updates its answers; otherwise it creates a completed response. It records the response, final answers, counter increments, and a `response.submitted` outbox event transactionally.

### Start a response

`POST /api/public/forms/{slug}/responses/start`

Request:

```json
{"idempotency_key":"client-generated-unique-key","version":1}
```

The client calls this once when the respondent provides their first answer. The same idempotency key and version are reused for progress saves and final submit.

- `201`: `{"response_id":101,"started_at":"2026-12-12T10:20:00Z"}` for a new in-progress response.
- `200`: the same response shape for an idempotent repeat; no additional start is counted.
- `404`: unavailable form or version (`form_unavailable`).
- `409`: key is already assigned to another form/version (`conflict`).
- `422`: invalid request body.

### Save partial progress

`PUT /api/public/forms/{slug}/responses/progress`

Request:

```json
{"idempotency_key":"client-generated-unique-key","version":1,"answers":{"31":"Ada"}}
```

`answers` is the respondent's current answer map, using question IDs from the immutable version snapshot. It is validated without requiring unanswered required questions. The write upserts non-empty answers and removes answers cleared by the respondent; it does not increment completion counters.

- `200`: `{"response_id":101,"saved_answers":1}`.
- `404`: unavailable form or version (`form_unavailable`).
- `409`: no matching in-progress start, key/version conflict, or the response is already completed.
- `422`: unknown question or invalid supplied answer. `error.fields` maps question IDs to messages.

### List responses

`GET /api/forms/{form_id}/responses?cursor={cursor}&limit=25`

`cursor` is optional and opaque URL-safe Base64 encoding of a numeric offset; `limit` defaults to 25 and must be 1–100.

- `200`: `{"items":[{"id":101,"completed_at":"2026-12-12T10:20:00Z","answers":{"31":"Ada"}}],"next_cursor":"MjU"}`. `next_cursor` is null on the last page. Only completed responses are listed, newest first. `answers` maps question ID strings to JSON values.
- `404`: missing/unowned form. Invalid cursor/limit: `422`.

### Read one response

`GET /api/forms/{form_id}/responses/{response_id}`

- `200`: `{"id":101,"version":1,"completed_at":"2026-12-12T10:20:00Z","snapshot":{"form_id":12,"version":1,"title":"Customer survey","settings":{},"questions":[]},"answers":{"31":"Ada"}}`. The snapshot is the immutable version used when the respondent submitted, so historical answers retain their original question text/order/configuration.
- `404`: missing/unowned form or response.

### Read response summary

`GET /api/forms/{form_id}/summary`

- `200`: `{"form_id":12,"response_count":1,"starts":2,"completions":1,"dropoffs":1,"completion_rate":50.0,"questions":[{"question_id":31,"type":"multiple_choice","title":"Choose one","answered":1,"buckets":[{"key":"c_abc","label":"Option 1","count":1,"pct":100.0}],"average":null,"recent":[]}]}`. `response_count` equals completions; `starts` counts all response rows; `dropoffs = starts - completions`; `completion_rate = completions / starts * 100`, or `0.0` when there are no starts.
- Choice, dropdown, yes/no, and rating questions return `buckets`. Rating returns an average. Numeric questions return their mean in `average`. Short text, long text, and email return up to 10 recent values in `recent`. Other question types use an empty buckets/recent list and null average. Percentage is relative to the number of answered responses for that question and is zero when none answered.
- `404`: missing/unowned form.

### Export responses as CSV

`GET /api/forms/{form_id}/export.csv`

No request body. This creator-scoped endpoint streams every response for the form, including in-progress responses. It returns `200` with `Content-Type: text/csv; charset=utf-8` and an attachment filename based on the form title. The UTF-8 CSV includes `submission_id`, `started_at`, `completed_at`, `status`, and one `Q{id}: {title}` answer column per question found in the current or historical published snapshots. Choice IDs are rendered as labels; multi-select values are joined with semicolons. RFC-compatible CSV quoting preserves commas, quotes, and multiline answers. Cells beginning with `=`, `+`, `-`, or `@` after whitespace are apostrophe-prefixed to prevent spreadsheet formula execution.

- `404`: missing/unowned form.

## 7. Error format and status codes

All handled application and validation errors use:

```json
{"error":{"code":"validation_failed","message":"Some answers are invalid","request_id":"req_abc","fields":{"31":"This field is required"}}}
```

`fields` is omitted when there are no field-level details. Request validation failures use HTTP `422`; resource-not-found failures use `404`; conflicts use `409`; unexpected errors use `500` with code `internal_error`. `request_id` is echoed in the `X-Request-ID` response header. Handled request body validation is normalized to this envelope. Unknown routes and unsupported HTTP methods use FastAPI standard error responses.
