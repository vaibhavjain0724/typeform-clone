# Typeform Clone: High-Level Design

Next.js on Vercel · FastAPI on Render · Turso (SQLite-compatible) · Optional Upstash Redis · Version 1.0 · Consistent with the requirements, database design and LLD

## 1. Goals and architectural drivers

The system lets creators build and publish forms and lets anonymous respondents fill them through a fast, animated, one-question-at-a-time experience. Everything must run on free tiers. These requirements shape the architecture the most:

| Driver | Source | Consequence |
| --- | --- | --- |
| Published forms must not break when edited | FR-2.7, FR-4.4, NFR-4.3 | Immutable versioned snapshots; responses reference a version |
| A response is never lost once acknowledged | NFR-4.1, NFR-4.2, NFR-4.5 | One database transaction per submit, plus an idempotency key |
| The public form must load fast and survive a sleeping backend | NFR-1.4, NFR-1.5, NFR-2.2 | Read path served from CDN and cache, separate from the write path |
| Stats must not scan every response | NFR-2.4 | Pre-aggregated counters |
| Optional services may fail without breaking the app | NFR-3.2 | Redis is an accelerator only; the database is the source of truth |
| Data must survive restarts on free hosting | NFR-4.7 | Hosted SQLite-compatible database, not a file on Render |
| Zero cost | NFR-10.2 | Free tiers only; background work runs inside the web process |

## 2. Architecture overview

```text
 Creator browser                         Respondent browser
        |                                        |
        v                                        v
+------------------------------- Vercel --------------------------------+
|  Builder app (Next.js)  |  Public form page (ISR + CDN)  | /api/revalidate |
+-----------------------------------------------------------------------+
        | /api/forms/*                | /api/public/*              ^
        v                             v                            | purge
+------------------- Render: FastAPI (one stateless service) ----------+
|  Creator API  |  Public API  |  Outbox worker (in-process task)       |
+-----------------------------------------------------------------------+
        |                    |                         ^
        v                    v                         |
  Turso (libSQL)       Upstash Redis            UptimeRobot pings /health
  system of record     optional cache/limits    every 5 minutes
```

| Component | Technology | Responsibility | Hosting |
| --- | --- | --- | --- |
| Frontend | Next.js (TypeScript) | Builder, dashboard, results, and the public respondent flow; caches public pages | Vercel Hobby |
| Backend API | FastAPI, SQLAlchemy | Creator and public REST endpoints, validation, transactions | Render free web service |
| Outbox worker | asyncio task inside the API process | Cache purge, Next.js revalidation, placeholders for export and webhooks | Same Render service |
| Database | Turso (libSQL, SQLite-compatible) | Forms, versions, responses, answers, counters, outbox | Turso free tier |
| Cache and limits | Upstash Redis (optional) | Public form cache, stats cache, rate-limit counters | Upstash free tier |
| Keep-alive | UptimeRobot | Pings `/health` so the free backend rarely sleeps | Free plan |
| CI and CD | GitHub | Push-to-deploy on both platforms | Built in |

## 3. Key design decisions

| Decision | Why | Alternative rejected |
| --- | --- | --- |
| Hosted SQLite-compatible database (Turso) | The free Render disk is wiped on every restart, so a SQLite file would lose all data. Turso keeps the SQLite requirement and persists. | SQLite file on Render (data loss); Postgres (outside the assignment's stack) |
| Draft rows plus immutable published snapshots | Editing never touches what respondents see or what old responses mean | Editing the live form in place (breaks old responses) |
| Separate read and write paths | Reads are cacheable and hit the CDN; writes need validation and durability | One path for everything (every view hits the sleeping backend) |
| One transaction per submit, with an idempotency key | Zero lost acknowledged responses and safe retries | Write then enqueue (can lose work between the two steps) |
| Counters updated inside the submit transaction | Strongly consistent stats with no dependency on the worker | Worker-updated counters (stale stats, extra failure mode) |
| Transactional outbox for side effects | A cache purge or webhook can never be lost, and it needs no external broker | Fire-and-forget background tasks |
| Redis as an optional accelerator | Shared cache and rate limits across restarts, but the app works without it | Redis as a required dependency |
| Worker inside the API process | The free Render tier cannot run a separate worker | Separate worker service (paid) |
| No separate load balancer | Vercel and Render already route and terminate TLS, and one free instance gains nothing from another hop | Dedicated load balancer |
| Stateless API | Adding instances later is a configuration change | Sticky sessions or in-process state |

## 4. Main data flows

**Publish.** The creator clicks Publish. The API builds a snapshot from the draft questions, inserts a new `form_versions` row, marks the form published and writes a `form.published` outbox row, all in one transaction. The worker then deletes the cached form and calls the Next.js revalidate endpoint, so new respondents see the new version immediately.

**Read.** A respondent opens `/f/{slug}`. Vercel serves a cached page rendered from the snapshot. On a cache miss, Next.js fetches `/api/public/forms/{slug}`, which checks Redis and then reads the latest snapshot from Turso.

**Submit.**

1. The browser sends one POST with the idempotency key, the version it was served, and the answers.
2. The API applies rate limits and the honeypot check.
3. It validates every answer against that version's snapshot, so a later edit cannot reject or reinterpret it.
4. In one transaction it stores the response and answers, increments the summary counters and the form's response count, and writes a `response.submitted` outbox row.
5. It returns 201 only after the commit. A retry with the same key returns the existing response and writes nothing.
6. Afterwards the worker clears the cached stats.

**Results.** The Summary reads the pre-aggregated counters through a 30-second cache. The Responses table uses keyset pagination, and a single response is shown against the snapshot of the version it was answered on.

## 5. Caching strategy

| Layer | What | Invalidation |
| --- | --- | --- |
| Vercel CDN and ISR | Public form page, tagged `form-{slug}` | Revalidated on publish and unpublish by the worker |
| Redis | `form:{slug}` snapshot (1 hour), `stats:{form_id}` (30 seconds) | Deleted by the worker on publish, unpublish and submit |
| Browser | Respondent's in-progress answers in `localStorage` | Cleared after a successful submit |

If Redis is down, the cache behaves as always missing, and the app still works from the database.

## 6. Failure modes

| If this fails | What the user sees | Why it is safe |
| --- | --- | --- |
| Render backend asleep | A loading state that retries; cached public pages still render | Keep-alive pings; retry with the same idempotency key |
| Redis unavailable | Nothing; slightly slower reads | Cache treated as a miss; rate limits fall back to memory |
| Worker or revalidate call fails | A published change may take longer to appear | Outbox rows stay pending and retry up to 5 times |
| Turso slow or unreachable | Submit shows an error and retries | Nothing is acknowledged until committed; typed answers stay in the browser |
| Duplicate submit (double click, retry) | One response | Unique idempotency key |
| Form edited after publish | Nothing changes for respondents until republish | Respondents validate against the snapshot they were served |
| Vercel unavailable | Whole product is down | Accepted single point of failure on a free tier |

## 7. Security overview

- **Separate surfaces.** Creator routes live under `/api/forms` and are scoped to the (simplified) default creator. Public routes live under `/api/public`.
- **Unguessable links.** Public forms use a random slug, never the integer ID.
- **Abuse controls.** Per-IP rate limits, a honeypot field, size limits on every payload, and a CSV export guard against formula injection.
- **Browser safety.** CORS is restricted to the frontend origin, and React escapes all user text.
- **Secrets.** Only in environment variables.
- **Privacy.** Respondents are anonymous, and response data is visible only to the owning creator.

## 8. Scalability and upgrade path

The free setup is sized for the evaluation workload (up to 1,000 forms, 500,000 responses, bursts of 50 submissions per second on one form). It is built so that growth is configuration, not a rewrite:

- **More API instances.** The API is stateless. Add instances behind the platform's load balancer; Redis already holds the shared cache and rate limits.
- **More worker throughput.** Move the outbox consumer to its own process, since it already reads from a table.
- **Heavier analytics.** Counters are derived data. Add more buckets or move to a replica without changing the write path.
- **Postgres later.** Switch JSON text columns to `JSONB` and integer keys to identity columns. The data model stays the same.

## 9. Free-tier constraints and risks

| Risk | Mitigation |
| --- | --- |
| Render free instance sleeps and has a slow first request | UptimeRobot pings, ISR-cached public pages, client retry and skeletons |
| Remote database latency limits write throughput | Keep each submit to one short, batched transaction; rate-limit per IP; validate the 50-per-second target with a load test before relying on it |
| Free-tier quotas on Turso and Upstash | Outbox poll interval backs off when idle; cache and counters reduce reads; check current limits on the providers' pricing pages before deploying |
| Running the worker inside the web process | Handlers are small and idempotent; the worker backs off when idle |
| Free-tier terms change | Everything sits behind environment variables, so providers can be swapped |

## 10. Requirement traceability

| Requirement | Mechanism in this HLD |
| --- | --- |
| NFR-1.4, NFR-2.2 | Snapshot served from CDN and cache on a separate read path |
| NFR-4.1, NFR-4.2, NFR-4.5 | Single submit transaction with idempotency key |
| NFR-4.3, FR-2.7, FR-4.4 | Versioned snapshots; responses reference a version |
| NFR-2.4 | Counters updated in the submit transaction |
| NFR-3.2 | Redis and the worker are optional accelerators; the database is the source of truth |
| NFR-4.7 | Turso instead of the ephemeral disk |
| NFR-1.5 | Keep-alive pings, ISR pages, client retry and skeletons |
| NFR-5.7 | Rate limiting and honeypot on the public endpoints |
| NFR-10.x | Free tiers, GitHub-based deploys, environment-variable configuration |

## 11. Document map

- **Requirements:** what the system must do and how well.
- **HLD (this document):** the architecture and the reasons for it.
- **Database design:** tables, indexes, queries.
- **LLD:** modules, algorithms, frontend structure, build order.
- **Still to write:** API design with full request and response shapes, and UI instructions for matching Typeform's look and feel.
