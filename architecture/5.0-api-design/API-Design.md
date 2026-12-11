# Typeform Clone: API Design

Version 1.0 · Phase 1 contract · Derived from the implemented FastAPI routes and Pydantic schemas.

This document records the current Phase 1 API. It is intentionally limited to form/question CRUD and system health. Publishing, public respondent, response-results, summary, and export APIs are not implemented in Phase 1.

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

`status` is `draft` or `published`. In Phase 1, newly created and duplicated forms are drafts. `slug` is null until publishing is implemented.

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

## 5. Verification notes and known contract limits

The endpoint list, body schemas, response models, and status codes above were checked against `backend/app/routers/forms.py`, `backend/app/routers/system.py`, `backend/app/schemas/forms.py`, `backend/app/services/forms.py`, `backend/app/services/questions.py`, and `backend/app/main.py`.

- This is the API implemented in Phase 1, not the full product API summarized in the LLD. Publishing/unpublishing, public form fetch/submission, response listing, single response, summary, deletion/export and metrics are still future work.
- Pagination cursor is an offset encoding, not keyset pagination. The LLD names cursor pagination but does not define its encoding; the current contract documents the actual implementation.
- Timestamp strings currently use mixed formats: SQLite-generated `created_at`/`published_at` values are `YYYY-MM-DD HH:MM:SS`, while application-updated `updated_at` values are UTC ISO strings ending in `Z`. Clients should treat them as strings until timestamp normalization is specified.
- The simplified creator identity is implicit and does not establish production authentication.
- Full request/response schemas were absent from the original documentation; this contract records the Phase 1 shapes inferred from the LLD route list and database model, with approval to do so.
