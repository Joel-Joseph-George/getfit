# GetFit API

A Cloudflare Worker in Rust (`workers-rs`) with a D1 (SQLite) database.

## Run it locally

No Cloudflare account needed: Wrangler runs the Worker and the database on your machine.

```bash
pnpm api:migrate   # create or update the local database
pnpm api:dev       # http://localhost:8787/health
```

To sign in locally, copy `.dev.vars.example` to `.dev.vars`, fill in the values, then run
`pnpm api:dev` and `pnpm --filter @getfit/web dev` and open <http://localhost:5173/account>. The app's
dev server passes `/api` on to the Worker, so both share one address and the cookies work.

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
For the live database, see "Publishing".

## Sign-in

`src/auth.rs` has the routes; the rules are in `crates/core/src/google.rs` and `session.rs`.

1. `POST /api/auth/nonce` puts a secret in a cookie and returns a nonce made from it, for Google's button.
2. `POST /api/auth/google` takes Google's token. It checks the signature, that the token was made for
   this app and this browser, and that the person is invited (below). The answer has an access token (15 minutes, for the
   `Authorization: Bearer` header); a refresh token goes in a cookie that scripts can't read.
3. `POST /api/auth/refresh` gives the next access token and replaces the cookie. An old cookie turning
   up means someone copied it, and ends that session. Someone whose invite is gone is signed out at
   their next refresh, so within 15 minutes.
4. `POST /api/auth/sign-out` ends this browser's session.

`DELETE /api/me` deletes the account: the `user` row, and with it every row and session of that person
(`ON DELETE CASCADE`). A new table of personal data must have the same link to `user`; a test in
`session.rs` checks every table in `store.rs`. There's no separate export route: `POST /api/sync` with
`cursor` 0 returns all the server has, and the app's own export makes a file of it.

A route for signed-in people starts with `auth::signed_in_user(req, env)?`, which gives the `UserId`.
`GET /api/me` is the smallest example.

**Who is invited (#43).** `ALLOWED_EMAILS` has the people who run Gritleaf. They can make an invite link in
the app (You → Invite friends), and whoever signs in with it is in from then on (`user.invited_at`).
`src/invites.rs` has the routes; the rules are in `crates/core/src/invite.rs`.

- Each of them has one link at a time. It works for a week, for 10 people; the database has only its hash.
- The code is after the `#` in the link, so it isn't in the address that a browser asks a server for.
- Removing a friend signs them out everywhere and stops every link, or they could come straight back.
  Their data stays until they delete the account.
- Friends don't have to be added at Google: its test user list isn't used for apps that only ask who
  someone is ([Manage app audience](https://support.google.com/cloud/answer/15549945)).

- **Settings:** `GOOGLE_CLIENT_ID` is public and in `wrangler.toml`. `SESSION_SECRET` and
  `ALLOWED_EMAILS` are secrets. There is no Google client secret: this kind of sign-in doesn't use one.
- **Emails:** only Gmail and Google Workspace addresses, because Google can't promise that any other
  address still belongs to the same person.
- The app and `/api` share one address, which has to be in the client's JavaScript origins at Google.

## Publishing

One Worker serves everything: the API, the app and the food library. `pnpm site:build` puts the app
(always the production build) and the library in `site/`. Cloudflare serves those files itself, with the
headers in `apps/web/public/_headers`; `src/app_page.rs` answers the app's page addresses.

Publishing is done by hand for now, from an up-to-date `main` with green CI (from CI: #42).

```bash
pnpm site:build
pnpm test:site                  # the whole site on this machine, with the real Worker
pnpm --filter @getfit/api db:migrate:live
pnpm --filter @getfit/api deploy:live
LIVE_URL=https://… pnpm test:site   # the same checks on the live site
```

Migrations go first, so a migration must also work with the version that's still live. The secrets
are set once: `wrangler secret put SESSION_SECRET`, `ALLOWED_EMAILS` and `PUSH_KEY` (from
`scripts/push-key.mjs`).

## Reminders

`src/push.rs` has the routes and the timer; the rules are in `crates/core/src/push.rs` (#48).

1. The app gets our public key (`GET /api/push`), asks the browser for an address at its maker's push
   service, and saves it with the times: `PUT /api/push`, as minutes of the week in UTC. `DELETE` stops it.
2. Every 5 minutes the timer (`crons` in `wrangler.toml`) takes the devices that are due, moves each to
   its next time, then sends it an **empty** message. A device whose address is gone is deleted.
3. The service worker (`apps/web/src/push/`) writes the text from the device's own data. The server and
   the push services never see it.

- One run nudges 40 devices at most (the free plan allows 50 requests to other servers); the rest wait
  5 minutes.
- Messages go only to the services in `PUSH_SERVICES`, so nobody can make the server call another address.
- A new `PUSH_KEY` works by itself, but a device gets nothing until its app is opened again.

## User data

`crates/core/src/store.rs` holds every query on user data. Each function takes a `UserId`, and each
query is limited to that user. Make a `UserId` only from a verified sign-in, and write no other SQL for these
tables. Its one user is `/api/sync`.

The app's side is in `apps/web/src/data/`: `sync.ts` (what), `sync-runner.ts` (when) and `sync-engine.ts`
(connects them). Both sides test the same example, `crates/core/fixtures/sync.json`.

`crates/core/src/sync.rs` has the rules of `POST /api/sync` (#38): what to save, who wins, and what to
send back. The route (`src/sync.rs`) gets the `UserId`, calls `plan()`, runs its statements as one D1
batch, and passes the last results to `answer()`. A sync takes at most 25 statements, because D1's
free plan has a limit for each request.

To add a field: the app's `db.ts`, a new migration, the table in `store.rs`, and the sample row in
`crates/core/fixtures/rows.json`. Tests fail until all four agree.

## Feedback

You → Send feedback saves a note (`POST /api/feedback`) with the app's version and the kind of page, like
`/gym/workouts/$sessionId` (#164). The people in `ALLOWED_EMAILS` read and remove notes on the same page of
the app. `src/feedback.rs` has the routes; the rules are in `crates/core/src/feedback.rs`.

- The app makes the note's id, so one that's sent again after a lost answer is saved once.
- One person can send 10 an hour. Notes go with the account.

## Free-plan limits

Measured on 25 December 2026 (Apple silicon, `wrangler dev`, 100 to 1,000 requests each):

| Limit                     | Allowed | Now                                                                                                      |
| ------------------------- | ------- | -------------------------------------------------------------------------------------------------------- |
| Compressed size           | 3 MB    | 236 KiB (CI fails above 3 MB)                                                                            |
| CPU time for each request | ~10 ms  | about 2 ms for `/health`; 6 ms for the largest sync (200 rows each way). Dev server and database counted |

CPU time on Cloudflare's machines will differ, so check it there after the first deploy.
