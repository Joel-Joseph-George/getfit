# Security

## Reporting a vulnerability

Please **don't open a public issue**. Use GitHub's private reporting: **Security → Report a vulnerability** on this repository. You'll get a reply within a few days.

## What is checked automatically

Every pull request (including Dependabot's) must pass the required **CI passed** check, which includes:

| Check                    | Tool                                                                 | Fails on                                                              |
| ------------------------ | -------------------------------------------------------------------- | --------------------------------------------------------------------- |
| Code scanning            | CodeQL (`security-extended`) for TypeScript, Rust and GitHub Actions | Any error/warning finding                                             |
| npm dependencies         | `pnpm audit`                                                         | High or critical advisories                                           |
| Rust dependencies        | `cargo-deny` (RustSec, licences, sources, bans) — see `deny.toml`    | Vulnerable/yanked crates, non-permissive licences, unknown registries |
| New dependencies in a PR | GitHub dependency review                                             | High-severity advisories or GPL/AGPL licences                         |
| Secrets                  | gitleaks over full git history                                       | Any detected secret                                                   |

Repository settings: secret scanning with push protection, Dependabot alerts and security-update PRs, protected `main` (no force-push/deletion). CI re-runs weekly on `main` so new advisories are caught without code changes.

## Workflow hardening

- Workflows default to `permissions: contents: read`; jobs opt in to more.
- All third-party actions are pinned to commit SHAs (Dependabot keeps them current).
- `actions/checkout` uses `persist-credentials: false`.

## Application security principles

- Personal data is only ever read/written for the authenticated user; the user id comes from the verified token, never from the request.
- Sign-in is Google's ID token, bound to the browser by a nonce, with an email allow-list; short-lived access tokens + rotating refresh tokens in httpOnly cookies.
- All input is validated at the boundary (schemas); errors never leak internals.
- Secrets live in Cloudflare/GitHub secret stores, never in the repo.
