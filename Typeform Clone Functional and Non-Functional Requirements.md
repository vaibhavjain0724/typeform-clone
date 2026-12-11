# Typeform Clone: Functional and Non-Functional Requirements

SDE Fullstack assignment · Next.js (TypeScript) on Vercel · FastAPI on Render · SQLite-compatible database · Version 1.0

## 1. Purpose and scope

This document defines what the system must do (functional requirements, FR) and how well it must do it (non-functional requirements, NFR). It is the source for the HLD, LLD, API design, database design and test plan. Every architectural component in the HLD must trace back to at least one requirement here.

The product is a functional clone of Typeform: creators build forms in a drag-and-drop builder, publish them via a public link, and respondents fill them through the signature one-question-at-a-time, full-screen, animated experience. Creators then view responses and summary statistics.

Priority keys: **MUST** (core assignment), **SHOULD** (strongly expected for a polished result), **COULD** (bonus), **PLACEHOLDER** (a "Coming soon" UI is sufficient).

## 2. Actors

| Actor | Description | Authentication |
| --- | --- | --- |
| Creator | Builds and manages forms, views results | Simplified: a single seeded default creator is assumed to be logged in |
| Respondent | Fills a published form through a public link | None |
| System | Background processing: statistics, exports, cache invalidation | Internal |

## 3. Functional requirements

### 3.1 Form builder

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-1.1 | A creator can create a form with a title and an ordered list of questions. | MUST |
| FR-1.2 | A creator can add a question of any supported type: short text, long text, multiple choice, dropdown, email, number, yes/no, rating. | MUST |
| FR-1.3 | A creator can edit a question's title inline in the builder canvas. | MUST |
| FR-1.4 | A creator can reorder questions by drag and drop; the new order persists. | MUST |
| FR-1.5 | A creator can delete a question (with undo via toast, or confirmation modal). | MUST |
| FR-1.6 | Per-question settings: required toggle and description/help text. | MUST |
| FR-1.7 | Type-specific settings: choices for multiple choice and dropdown (add, remove, reorder options; optional multi-select and "Other"), scale size for rating, min/max for number. | MUST |
| FR-1.8 | The builder shows a live preview of the form that updates as the creator edits, with desktop and mobile preview modes. | MUST |
| FR-1.9 | The builder has a three-pane layout: question list (left), editing canvas (centre), question settings (right). | SHOULD |
| FR-1.10 | Changes autosave with a visible "Saving / Saved" indicator; the creator never has to press a save button. | SHOULD |
| FR-1.11 | Welcome screen and thank-you screen are editable (title, description, button label). | SHOULD |
| FR-1.12 | Duplicate a question. | SHOULD |

### 3.2 Form management

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-2.1 | A dashboard lists the creator's forms with title, status (draft or published), response count and last-updated time. | MUST |
| FR-2.2 | A creator can create, rename, duplicate and delete a form. Delete asks for confirmation. | MUST |
| FR-2.3 | A creator can publish and unpublish a form. | MUST |
| FR-2.4 | Publishing generates a shareable public link; the creator can copy it with one click and a toast confirms. | MUST |
| FR-2.5 | All form definitions persist across sessions and deployments. | MUST |
| FR-2.6 | Dashboard supports search by title and sorting (updated, created, responses). | COULD |
| FR-2.7 | Editing a published form must not corrupt or invalidate responses already collected. | MUST |

### 3.3 Respondent flow

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-3.1 | A published form opens at a public URL with no login. An unpublished or unknown form shows a friendly "not available" page. | MUST |
| FR-3.2 | The form shows one question at a time, full screen, with a smooth animated transition (slide and fade) between questions, forward and backward. | MUST |
| FR-3.3 | Keyboard navigation: Enter advances, arrow keys or Tab move between questions where allowed, letter keys (A, B, C) select choices, Y and N answer yes/no. | MUST |
| FR-3.4 | A progress indicator shows how far through the form the respondent is. | MUST |
| FR-3.5 | Previous and Next controls are always available on screen. | MUST |
| FR-3.6 | A welcome screen is shown before the first question when configured. | SHOULD |
| FR-3.7 | On the last question the primary button is "Submit"; after a successful submit the thank-you screen is shown. | MUST |
| FR-3.8 | If the respondent refreshes mid-form, their entered answers are restored on the same device. | SHOULD |
| FR-3.9 | The respondent flow is fully usable on mobile (touch, on-screen keyboard, responsive layout). | MUST |

### 3.4 Validation

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-4.1 | Required questions cannot be skipped; an inline error message explains why. | MUST |
| FR-4.2 | Email questions validate email format; number questions validate numeric input and min/max; choice answers must be one of the configured options; rating must be within the scale. | MUST |
| FR-4.3 | All validation runs on the client for immediate feedback and again on the server, which is the source of truth. The server rejects invalid submissions with field-level errors. | MUST |
| FR-4.4 | Validation is based on the form version the respondent was served, not on a later edited version. | MUST |

### 3.5 Responses and results

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-5.1 | Submitting stores a response with all answers and a completion timestamp. | MUST |
| FR-5.2 | A per-form Responses view lists submissions as a table (one row per response, one column per question), with pagination. | MUST |
| FR-5.3 | A creator can open a single response to view it in full. | MUST |
| FR-5.4 | A Summary view shows per-question statistics: counts and percentages for choice, yes/no and rating questions; average for rating and number; counts and recent answers for text questions. | MUST |
| FR-5.5 | All responses persist. | MUST |
| FR-5.6 | A creator can delete a response. | COULD |
| FR-5.7 | Export responses as CSV. | COULD |
| FR-5.8 | Partial-response tracking: record that a respondent started but did not finish; show completion rate. | COULD |

### 3.6 Typeform experience

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-6.1 | The UI closely matches Typeform's look and feel: typography, spacing, colours, button styles, answer-chip styling, animations. | MUST |
| FR-6.2 | Toasts for save, publish, copy-link, delete and error events. | MUST |
| FR-6.3 | Modals for destructive actions, rename, and share. | MUST |
| FR-6.4 | Inline editing wherever Typeform uses it (form title, question title, choices). | MUST |
| FR-6.5 | Settings placeholders: theme and thank-you screen. | MUST |
| FR-6.6 | Empty, loading and error states for every list and page. | SHOULD |

### 3.7 Seed data

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-7.1 | The database is seeded with a default creator, at least two published forms containing mixed question types, and realistic existing responses, so the app is useful immediately after setup. | MUST |
| FR-7.2 | Seeding is idempotent and runnable with a single command. | SHOULD |

### 3.8 Bonus and placeholders

| ID | Requirement | Priority |
| --- | --- | --- |
| FR-8.1 | Logic jumps and conditional branching (at minimum "if answer equals X, jump to question Y"). | COULD |
| FR-8.2 | Custom themes: colours, font, background. | COULD |
| FR-8.3 | Dark mode. | COULD |
| FR-8.4 | File-upload question type. | COULD |
| FR-8.5 | Integrations and webhooks, team collaboration, payments: shown as "Coming soon". | PLACEHOLDER |
| FR-8.6 | Advanced logic beyond basic branching: "Coming soon". | PLACEHOLDER |

## 4. Non-functional requirements

### 4.1 Performance

| ID | Requirement | Target |
| --- | --- | --- |
| NFR-1.1 | Respondent first question visible after page load (warm backend, typical 4G) | Largest Contentful Paint under 2.5 s |
| NFR-1.2 | Transition between questions | 60 fps, animation 300 to 500 ms, no layout jank |
| NFR-1.3 | API latency for reads and writes (warm instance) | p95 under 300 ms |
| NFR-1.4 | Public form fetch served from cache | p95 under 100 ms |
| NFR-1.5 | Cold start of the free-tier backend | The UI shows a loading state, retries automatically, and recovers without user action; keep-alive pings keep cold starts rare |
| NFR-1.6 | Builder interactions (typing, reorder) | Never block on network; saves are debounced and asynchronous |

### 4.2 Scalability and capacity assumptions

The system targets free-tier infrastructure and an evaluation workload, but must be designed so that scaling up is a configuration change rather than a rewrite.

| Assumption | Value |
| --- | --- |
| Creators | 1 seeded (multi-tenant ready via creator ID on every form) |
| Forms | up to 1,000 |
| Questions per form | up to 100 (typical 5 to 20) |
| Responses per form | up to 50,000 (total up to 500,000) |
| Burst on one public form | 50 submissions per second |
| Public form reads | around 10 times the write volume, cacheable |

| ID | Requirement |
| --- | --- |
| NFR-2.1 | The API is stateless so that more instances can be added behind a load balancer without code changes. |
| NFR-2.2 | The read path (serving forms) and write path (ingesting responses) are separable, because reads are cacheable and writes are not. |
| NFR-2.3 | List endpoints are paginated; no unbounded queries. |
| NFR-2.4 | Summary statistics must not require scanning every response on each page view. |

### 4.3 Availability and reliability

| ID | Requirement |
| --- | --- |
| NFR-3.1 | Target availability for the respondent flow of 99% on free infrastructure, excluding cold starts. |
| NFR-3.2 | Graceful degradation: if the cache or queue is unavailable, forms still load and submit (slower, not broken). |
| NFR-3.3 | Health and readiness endpoints for monitoring and keep-alive. |
| NFR-3.4 | Client retries with backoff for transient failures; the user never silently loses typed answers. |

### 4.4 Durability, consistency and data integrity

| ID | Requirement |
| --- | --- |
| NFR-4.1 | **Zero lost acknowledged responses.** A submission is acknowledged to the respondent only after it is durably stored in the database. |
| NFR-4.2 | Submissions are idempotent: a retry or double-click with the same idempotency key creates exactly one response. |
| NFR-4.3 | Form definitions are versioned. Publishing creates an immutable snapshot; each response references the version it was answered against. |
| NFR-4.4 | Referential integrity enforced in the database (foreign keys, unique and check constraints, cascading deletes where appropriate). |
| NFR-4.5 | Related writes (response and its answers) are atomic in a single transaction. |
| NFR-4.6 | Eventual consistency is acceptable only for derived data (statistics, caches), with freshness within 30 seconds. Derived data can always be rebuilt from source tables. |
| NFR-4.7 | Data survives backend restarts and redeployments; persistence must not depend on an ephemeral filesystem. |

### 4.5 Security and privacy

| ID | Requirement |
| --- | --- |
| NFR-5.1 | Public endpoints and creator endpoints are separate; creator endpoints require the (simplified) creator identity, and ownership is checked on every form access. |
| NFR-5.2 | Public form identifiers are unguessable (random slug), distinct from internal IDs. |
| NFR-5.3 | Input validation and size limits on every endpoint (maximum answer length, maximum questions, maximum payload size). |
| NFR-5.4 | Output encoding prevents stored XSS from form titles, descriptions and answers. |
| NFR-5.5 | Parameterised queries only (via ORM); no string-built SQL. |
| NFR-5.6 | CORS restricted to the deployed frontend origin. |
| NFR-5.7 | Rate limiting on public submit and fetch endpoints; honeypot field against basic bots. |
| NFR-5.8 | Secrets live in environment variables, never in the repository. |
| NFR-5.9 | Respondents are anonymous by default; no personal data is collected beyond what the form asks. Response data is visible only to the owning creator. |

### 4.6 Usability and accessibility

| ID | Requirement |
| --- | --- |
| NFR-6.1 | Fully keyboard operable, with visible focus states. |
| NFR-6.2 | Semantic HTML and ARIA labels; screen-reader friendly question changes (live region). |
| NFR-6.3 | Colour contrast meets WCAG AA; respect the reduced-motion preference by shortening or disabling transitions. |
| NFR-6.4 | Responsive from 360 px phones to wide desktops. |
| NFR-6.5 | Every action gives immediate feedback (optimistic UI, toast, or inline state). |

### 4.7 Compatibility

| ID | Requirement |
| --- | --- |
| NFR-7.1 | Latest two versions of Chrome, Edge, Firefox and Safari; iOS Safari and Android Chrome. |

### 4.8 Maintainability and code quality

| ID | Requirement |
| --- | --- |
| NFR-8.1 | Clear separation of concerns: routers, services, repositories and schemas on the backend; pages, feature modules, reusable components and API client on the frontend. |
| NFR-8.2 | Question types are implemented through a registry or strategy pattern, so adding a type means adding one module, not editing many files. |
| NFR-8.3 | Strict TypeScript; Pydantic schemas; linting and formatting enforced. |
| NFR-8.4 | Automated tests for validation logic, the submit endpoint and key builder behaviours. |
| NFR-8.5 | Database migrations are versioned (for example Alembic); no manual schema edits. |
| NFR-8.6 | The README documents setup, architecture, schema, API and assumptions. |

### 4.9 Observability

| ID | Requirement |
| --- | --- |
| NFR-9.1 | Structured logs with a request ID on every request. |
| NFR-9.2 | Errors surface to a free error tracker (for example Sentry free tier) or at minimum to structured logs. |
| NFR-9.3 | Basic counters: submissions, validation failures, cache hit ratio, queue depth. |

### 4.10 Deployability and cost

| ID | Requirement |
| --- | --- |
| NFR-10.1 | Frontend on Vercel and backend on Render, both deployed from GitHub on push. |
| NFR-10.2 | Total infrastructure cost of zero: only free tiers of the chosen services. |
| NFR-10.3 | The app runs locally with one command per service and no paid accounts. |
| NFR-10.4 | Configuration through environment variables; the same code runs locally and in production. |

## 5. Constraints and assumptions

- Technology is fixed by the assignment: Next.js with TypeScript, Python with FastAPI or Django, SQLite as the database engine (a hosted SQLite-compatible service is used in production because the free Render filesystem is ephemeral).
- Free tiers impose limits: the Render free web service sleeps when idle and cannot run separate background workers; managed cache and database services have usage quotas. Any background work therefore runs inside the web process.
- Creator authentication is simplified to a default creator; the data model still carries a creator ID so real authentication can be added later.
- Delivery effort is about 24 hours; priorities follow MUST, then SHOULD, then COULD.
- Original work: no code is copied from existing repositories.

## 6. Out of scope

Real authentication and billing, team collaboration, payment and file-upload processing (unless taken as a bonus), integrations and webhooks (placeholder only), email notifications, internationalisation.

## 7. Key acceptance scenarios

**Builder.** Given a creator on a new form, when they add a multiple-choice question, type its title inline, add three options and toggle Required, then the live preview shows the question with three lettered options and a required marker, and "Saved" appears within one second of the last edit.

**Reorder.** Given a form with five questions, when the creator drags question 4 above question 2 and reloads, then the new order persists and the preview matches.

**Publish.** Given a draft form with at least one question, when the creator clicks Publish, then the form status becomes Published, a public link is shown, and clicking Copy shows a toast.

**Respondent happy path.** Given a published form, when a respondent opens its link without logging in, answers each question using only the keyboard, and presses Enter on the last one, then each question transitions smoothly, progress advances, the response is stored, and the thank-you screen appears.

**Validation.** Given a required email question, when a respondent enters "abc" and presses Enter, then an inline error appears and the form does not advance. When a client bypasses the UI and posts the invalid value directly, the server rejects it with a field-level error.

**Idempotent submit.** Given a successful submission, when the same request is sent again with the same idempotency key, then no second response is created.

**Edit after publish.** Given a published form with 20 responses, when the creator edits a question and republishes, then the 20 existing responses remain intact and viewable against the version they were answered on, and new respondents see the new version.

**Results.** Given a form with responses, when the creator opens Responses, then a paginated table shows each submission; opening one shows every answer in full; and the Summary tab shows counts per option within 30 seconds of a new submission.

**Degradation.** Given the cache is unavailable, when a respondent opens a published form, then it still loads from the database and submits successfully.

## 8. Requirement-to-architecture traceability

This table is the bridge to the HLD: each non-functional driver must map to a concrete mechanism.

| Driver | Mechanism (to be detailed in the HLD) |
| --- | --- |
| NFR-1.4, NFR-2.2 | Immutable published snapshot served from CDN and cache on the read path |
| NFR-4.1, NFR-4.2, NFR-4.5 | Synchronous transactional write plus idempotency key |
| NFR-4.3, FR-2.7, FR-4.4 | Form versions and snapshots; responses reference a version |
| NFR-2.4, NFR-4.6 | Asynchronous incremental aggregation from a durable outbox |
| NFR-3.2 | Cache and queue treated as optional accelerators, never as sources of truth |
| NFR-4.7 | Hosted SQLite-compatible database instead of the ephemeral disk |
| NFR-1.5 | Keep-alive pings, client retry, and loading skeletons |
| NFR-5.7 | Rate limiting and honeypot at the public ingestion edge |
| NFR-8.2 | Question-type registry shared in shape between frontend and backend |
