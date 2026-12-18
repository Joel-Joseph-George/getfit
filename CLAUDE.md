# GetFit — notes for Claude

- Plan and architecture: `docs/SCOPE.md`. Build order: pinned roadmap issue #52. One issue → one branch (`<issue>-slug`) → one PR starting with `Closes #N`.
- **Testing is mandatory** — follow `docs/TESTING.md`. Every PR adds/updates tests for the logic it touches; never lower coverage thresholds to pass CI.
- Before pushing, run: `pnpm check`, `pnpm test:coverage`, `cargo cov`, and if `crates/api` changed `pnpm api:build && pnpm test:worker`.
- Security gates (CodeQL, audits, cargo-deny, gitleaks) are part of CI — see `SECURITY.md`. Pin new actions by SHA; keep `permissions` minimal.
- `main` is protected: the "CI passed" check must be green to merge.
- TypeScript is pinned to ~6.0 (typescript-eslint doesn't support TS 7 yet).
- Rust Worker runs on Cloudflare's free plan: keep the bundle small (< 3 MB compressed), ~10 ms CPU per request, crates must compile to `wasm32-unknown-unknown`.
- The owner knows TypeScript/Python, not Rust: keep Rust simple and commented where non-obvious.
- Food data: never invent nutrition numbers. Every catalog food row needs `source` + `source_id`. `data/reference/` is legacy and untrusted.
