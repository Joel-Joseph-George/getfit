# GetFit

Kerala-first fitness and nutrition tracker for a small friend group. Installable PWA, works offline, syncs when online.

**Status:** rebuilding from scratch (v2). Nothing runnable yet.

- Scope, architecture and build order: [docs/SCOPE.md](docs/SCOPE.md)
- How we test and what CI enforces: [docs/TESTING.md](docs/TESTING.md)
- v1 (FastAPI + React) lives in git history before the `rebuild/v2` reset.

## Planned stack

- **Web:** React + TypeScript + Vite PWA, Tailwind, shadcn/ui, Dexie (IndexedDB) for offline data
- **API:** Rust on Cloudflare Workers (`workers-rs`) + D1
- **Hosting:** Cloudflare free tier

## Development

Requirements: Node 22+, pnpm 10, Rust stable via rustup (`rust-toolchain.toml` adds the wasm target).

```bash
pnpm install
pnpm check            # format, lint, typecheck, TS tests
cargo test -p getfit-core
pnpm api:dev          # run the Worker locally (http://localhost:8787/health)
pnpm api:build        # build the Worker without deploying
```

## Layout

```
apps/web/        PWA (planned)
crates/          Rust Worker API (crates/api) + shared domain logic (crates/core)
packages/catalog Catalog schema, validation, bundle format (shared by pipeline and web)
data/pipeline/   Build-time data import + `pnpm catalog:validate`
data/reference/  v1 legacy data, kept for reference only — not trusted nutrition values
docs/            Scope and decisions
```
