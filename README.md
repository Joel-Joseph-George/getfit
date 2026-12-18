# GetFit

Kerala-first fitness and nutrition tracker for a small friend group. Installable PWA, works offline, syncs when online.

**Status:** rebuilding from scratch (v2). Nothing runnable yet.

- Scope, architecture and build order: [docs/SCOPE.md](docs/SCOPE.md)
- v1 (FastAPI + React) lives in git history before the `rebuild/v2` reset.

## Planned stack
- **Web:** React + TypeScript + Vite PWA, Tailwind, shadcn/ui, Dexie (IndexedDB) for offline data
- **API:** Rust on Cloudflare Workers (`workers-rs`) + D1
- **Hosting:** Cloudflare free tier

## Layout
```
apps/web/        PWA (planned)
crates/          Rust API + shared domain logic (planned)
data/reference/  v1 legacy data, kept for reference only — not trusted nutrition values
docs/            Scope and decisions
```
