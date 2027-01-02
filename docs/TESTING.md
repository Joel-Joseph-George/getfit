# Testing

Every PR must keep CI green. CI is the source of truth for "the code isn't broken".

## What runs in CI

| Job            | What it checks                                                                                                                          | Gate                                                                               |
| -------------- | --------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| **TypeScript** | Prettier, ESLint, `tsc` for every package, Vitest with coverage                                                                         | Coverage ≥ 90% lines/functions/statements, ≥ 85% branches (every TS package)       |
| **Rust**       | `cargo fmt`, Clippy (warnings are errors; api checked for `wasm32`), tests with coverage via `cargo-llvm-cov`                           | Coverage ≥ 90% lines/functions (`getfit-core`)                                     |
| **Worker**     | Builds the real Worker, checks bundle size, then runs HTTP tests against it in `wrangler dev` (workerd — same runtime as production)    | Bundle < 3 MB compressed; all Worker tests pass                                    |
| **Web e2e**    | Playwright on the e2e build: Chromium + WebKit at 390×844, 820×1180, 1440×900; axe; light/dark screenshots; installable + offline shell | All pass; no serious/critical a11y violations                                      |
| **Web perf**   | Production build has no test auth bypass; Lighthouse CI on the built shell                                                              | Perf ≥ 0.9, a11y ≥ 0.95, JS ≤ 180 kB, total ≤ 350 kB (`apps/web/lighthouserc.cjs`) |
| **Security**   | CodeQL, `pnpm audit`, `cargo-deny`, dependency review, gitleaks — see `SECURITY.md`                                                     | No findings / high advisories / secrets                                            |
| **CI passed**  | Summary of the above                                                                                                                    | **Required to merge into `main`**                                                  |

## Run locally

```bash
pnpm check              # format, lint, typecheck, TS tests
pnpm test:coverage      # TS tests with coverage thresholds
cargo cov               # Rust tests with coverage thresholds (needs cargo-llvm-cov)
pnpm api:build && pnpm test:worker   # Worker HTTP tests
pnpm --filter @getfit/web e2e        # web app in Chromium + WebKit (needs `playwright install`)
pnpm --filter @getfit/web build && pnpm --filter @getfit/web lhci   # Lighthouse budget (needs Chrome)
```

### Reference pictures

Web screenshot baselines (`apps/web/e2e/__screenshots__`) are Linux renders, so visual checks only run on Linux. If the UI changes on purpose, renew them before opening the pull request:

```bash
git push -u origin <branch>
scripts/pictures.sh     # starts the "Pictures" workflow, waits, and puts the new pictures in place
```

Look at every changed picture, then commit them with the change. The workflow fails only when a test fails for another reason. When CI does find a picture that differs, its `new-screenshots-1` to `-4` artifacts have the new ones.

CI splits these tests across 4 machines (`playwright test --shard=1/4`). Compare screenshots with `expect.soft`, so one run lists every changed picture instead of stopping at the first.

Lighthouse 12+ dropped its PWA category, so "installable" and "opens offline" are Playwright tests (`apps/web/e2e/shell.spec.ts › PWA`) using Chrome's own installability check.

`cargo-llvm-cov`: `brew install cargo-llvm-cov` (or `cargo install cargo-llvm-cov`).

## Rules

1. **New logic ships with tests in the same PR.** Bug fixes add a test that fails without the fix.
2. **Pure logic goes in pure functions** (`crates/core`, pipeline helpers) so it is unit-testable without I/O.
3. **Every API route gets a Worker test** in `crates/api/test/` covering success and main error cases (auth, validation, not-found).
4. **Data pipeline outputs are tested**: schema validation + spot-checks of known foods/exercises.
5. **Don't lower coverage thresholds** to make CI pass. Exclusions (e.g. thin CLI entry points) must be listed in config with a reason.
6. **Web app**: see "UI testing" below — every user-facing feature lands with its tests.
7. **Every PR goes through the same gates**, whoever opened it (Claude, the owner, Dependabot). The owner may merge without reading the code, so the tests are the review.

## UI testing

All of these are part of the required **CI passed** check:

| Layer                  | Tool                                                                  | What it proves                                                                                                 |
| ---------------------- | --------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------- |
| Component / hook tests | Vitest + Testing Library (jsdom)                                      | Forms, calculations, state, edge cases                                                                         |
| End-to-end flows       | Playwright (Chromium + WebKit) at **phone, tablet and desktop** sizes | Real user flows work: sign in, log a set, Gym mode, log a meal, add weight, **offline → back online → synced** |
| Accessibility          | `@axe-core/playwright` on every main screen                           | No serious/critical a11y violations; keyboard usable                                                           |
| Visual regression      | Playwright screenshot comparison in light, dark and Gym themes        | UI didn't change unexpectedly; intentional changes update baselines in the same PR                             |
| PWA                    | Playwright + Lighthouse CI                                            | Installable, service worker serves the app offline, performance budget                                         |

Rules for UI work:

- Each feature issue's "Done when" includes its Playwright flow.
- A new page goes in the `PAGES` list of `apps/web/e2e/pages.ts`. `steady.spec.ts` fails when something on a page moves after it's shown. Wait with `useSettled` for parts that come in late, and use `usePart` instead of `lazy` for parts on screen from the start.
- `apps/web/e2e/sizes.spec.ts` opens the same pages on 16 screens, from a 320 px phone to a monitor, upright and sideways. It fails when something is off screen, cut off, on top of something else, or moves.
- Tests use stable `data-testid`/role selectors, seeded test data, and never hit real Google sign-in (a test-only auth bypass is enabled **only** in local/CI builds).
- Flaky tests are fixed or quarantined with an issue, never silently retried forever.

## On a real phone

What only a real phone can show is in [PHONE-CHECKLIST.md](PHONE-CHECKLIST.md).

Not there yet (#42): a Cloudflare preview for every PR, to try a change on a phone before merging. Until then `pnpm test:site` checks the built site before and after it's published.

## Dependency updates

Dependabot opens grouped weekly PRs (GitHub Actions, npm, cargo). They run the full gate like any other PR, and `.github/workflows/dependabot-auto-merge.yml` queues them for **squash auto-merge**: GitHub merges only once **CI passed** is green. Major bumps get a `major-update` label so they're easy to spot in history. If a Dependabot PR fails CI it stays open for a fix.

## Where tests live

| Code                     | Tests                                                                       |
| ------------------------ | --------------------------------------------------------------------------- |
| `crates/core/src/*.rs`   | `#[cfg(test)] mod tests` in the same file                                   |
| `crates/api`             | `crates/api/test/*.test.ts` (HTTP against the running Worker)               |
| `packages/*/src/*.ts`    | `*.test.ts` next to the file; shared fixtures in `@getfit/catalog/fixtures` |
| `data/pipeline/src/*.ts` | `*.test.ts` next to the file                                                |
| `apps/web`               | `*.test.tsx` next to components; `apps/web/e2e/` for Playwright             |
