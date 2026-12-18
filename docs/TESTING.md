# Testing

Every PR must keep CI green. CI is the source of truth for "the code isn't broken".

## What runs in CI

| Job            | What it checks                                                                                                                       | Gate                                                                        |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------- |
| **TypeScript** | Prettier, ESLint, `tsc` for every package, Vitest with coverage                                                                      | Coverage ≥ 90% lines/functions/statements, ≥ 85% branches (`data/pipeline`) |
| **Rust**       | `cargo fmt`, Clippy (warnings are errors; api checked for `wasm32`), tests with coverage via `cargo-llvm-cov`                        | Coverage ≥ 90% lines/functions (`getfit-core`)                              |
| **Worker**     | Builds the real Worker, checks bundle size, then runs HTTP tests against it in `wrangler dev` (workerd — same runtime as production) | Bundle < 3 MB compressed; all Worker tests pass                             |
| **CI passed**  | Summary of the above                                                                                                                 | **Required to merge into `main`**                                           |

## Run locally

```bash
pnpm check              # format, lint, typecheck, TS tests
pnpm test:coverage      # TS tests with coverage thresholds
cargo cov               # Rust tests with coverage thresholds (needs cargo-llvm-cov)
pnpm api:build && pnpm test:worker   # Worker HTTP tests
```

`cargo-llvm-cov`: `brew install cargo-llvm-cov` (or `cargo install cargo-llvm-cov`).

## Rules

1. **New logic ships with tests in the same PR.** Bug fixes add a test that fails without the fix.
2. **Pure logic goes in pure functions** (`crates/core`, pipeline helpers) so it is unit-testable without I/O.
3. **Every API route gets a Worker test** in `crates/api/test/` covering success and main error cases (auth, validation, not-found).
4. **Data pipeline outputs are tested**: schema validation + spot-checks of known foods/exercises.
5. **Don't lower coverage thresholds** to make CI pass. Exclusions (e.g. thin CLI entry points) must be listed in config with a reason.
6. **Web app** (from step 14): component/unit tests with Vitest + Testing Library; critical flows (log a set, log a meal, offline → sync) get Playwright end-to-end tests.

## Where tests live

| Code                     | Tests                                                           |
| ------------------------ | --------------------------------------------------------------- |
| `crates/core/src/*.rs`   | `#[cfg(test)] mod tests` in the same file                       |
| `crates/api`             | `crates/api/test/*.test.ts` (HTTP against the running Worker)   |
| `data/pipeline/src/*.ts` | `*.test.ts` next to the file                                    |
| `apps/web`               | `*.test.tsx` next to components; `apps/web/e2e/` for Playwright |
