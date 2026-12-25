# GetFit API

A Cloudflare Worker in Rust (`workers-rs`) with a D1 (SQLite) database.

## Run it locally

No Cloudflare account needed: Wrangler runs the Worker and the database on your machine.

```bash
pnpm api:migrate   # create or update the local database
pnpm api:dev       # http://localhost:8787/health
```

## How a request flows

`src/lib.rs` → `route()` picks the handler → the handler returns a response or an `ApiError`
(`src/error.rs`) → `fetch()` adds the common headers and writes one JSON log line.

- **New route:** add a line to `route()` and its path to the "wrong method" line, put the handler
  in its own file, and test it in `test/` (success and the main errors).
- **Errors** are always `{"error":{"code","message"}}`. Clients act on `code`. The cause of a 500 or
  503 goes to the log, never to the client.
- **Logs** have the method, path, status and time. Never log queries, headers or bodies: they can
  hold personal data.

## Database changes

Each change is a new SQL file in `migrations/`, applied in order and never edited after it's merged.

```bash
pnpm --filter @getfit/api db:new add_something   # makes migrations/000N_add_something.sql
pnpm api:migrate
```

The Worker tests apply every migration to a new, empty database on each run, so CI catches a broken
one. `/health` reports the latest applied migration as `schema`, and answers 503 without a database.
Applying migrations to the live database comes with deployment (#42).

## User data

`crates/core/src/store.rs` holds every query on user data. Each function takes a `UserId`, and each
query is limited to that user. Make a `UserId` only from a verified sign-in (#35), and write no other
SQL for these tables. No route uses it yet: that comes with sign-in and sync (#38).

The app's side is `apps/web/src/data/sync.ts` (what) and `sync-runner.ts` (when); both sides test the
same example, `crates/core/fixtures/sync.json`.

`crates/core/src/sync.rs` has the rules of `/sync` (#38): what to save, who wins, and what to send
back. The route itself will do four things: get the `UserId`, call `plan()`, run its statements as one
D1 batch, and pass the last results to `answer()`. A sync takes at most 23 statements, because D1's
free plan has a limit for each request.

To add a field: the app's `db.ts`, a new migration, the table in `store.rs`, and the sample row in
`crates/core/fixtures/rows.json`. Tests fail until all four agree.

## Free-plan limits

Measured on 25 December 2026 (Apple silicon, `wrangler dev`, 2,000 requests each):

| Limit                     | Allowed | Now                                                   |
| ------------------------- | ------- | ----------------------------------------------------- |
| Compressed size           | 3 MB    | 68 KiB (CI fails above 3 MB)                          |
| CPU time for each request | ~10 ms  | about 2 ms for `/health`, with the dev server counted |

CPU time on Cloudflare's machines will differ, so check it there after the first deploy.
