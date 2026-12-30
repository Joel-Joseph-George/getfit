# ADR 0001 — Catalog schema and bundle format

- Status: accepted (2026-12-18, step 03 / #9)

## Context

Every device needs the same read-only reference data (exercises, muscles, foods, recipes) offline. v1 failed partly because its food data had no provenance and no validation. The catalog is built at build time by `data/pipeline` and consumed by the web app; it is published with the app, on the same address (#37).

## Decision

**Schema in Zod, in `packages/catalog`** — one TypeScript source of truth used by the pipeline and the web app. JSON Schema files are generated into `packages/catalog/schema/` for editors and non-TS tools; a test fails if they drift.

- Objects are **strict** (unknown keys rejected) so source-data typos fail loudly.
- Ids are namespaced slugs: `muscle:…`, `ex:…`, `food:<source>:…`, `recipe:…`.
- **Every exercise, food and recipe has a `source` ref** pointing to a registered source with its licence and attribution. No unsourced numbers.
- Nutrition is stored **per 100 g**; named **portions** (piece, ladle, cup…) give grams.
- Dish nutrition can be **derived from a recipe** (ingredient grams + cooked yield); food ↔ recipe links must point at each other.

**Validation** (`validateCatalog`) = schema parse + cross-reference rules: unique ids, known sources/muscles/foods/recipes, no recipe cycles, at most one default portion, macros can't exceed 100 g per 100 g. Soft problems (kcal far from macros, dish without portions, exercise without images) are **warnings**, not errors. It never throws; it returns every issue with a path.

**Bundle** = canonical JSON (collections sorted by id, keys sorted) + a small `manifest.json` with format, schema version, monotonic `version`, byte size and `sha256` checksum. The app polls the manifest, downloads `catalog-v<N>.json` only when `version` increases, and `readBundle` verifies size → checksum → JSON → validity before replacing the local copy. Transport compression (gzip/brotli) is left to HTTP.

## Alternatives considered

- **SQLite file as the bundle** — faster queries on device, but adds a WASM SQLite dependency to the web app before we know we need it. Revisit if the catalog grows past ~5–10 MB or search is slow; the manifest's `format`/`schemaVersion` allow switching.
- **JSON Schema as the source of truth** — weaker TypeScript ergonomics; Zod gives types + runtime checks from one definition.
- **Per-collection files** — more requests and partial-update states; one file is simpler while the catalog is small.

## Consequences

- Any data import must map to this schema and pass `pnpm catalog:validate` in CI.
- Schema changes that break old clients bump `CATALOG_SCHEMA_VERSION`; clients reject unsupported versions instead of mis-reading them.

## Update (2026-12-20, step 11 / #17): chunked bundle and search

- The shipped bundle is **chunked**: `catalog-v<N>-core.json` (eager) and `catalog-v<N>-world.json` (lazy, USDA). The `ChunkedManifest` lists each chunk's checksum and size, and `readChunk` verifies one chunk at a time. Every chunk is a complete, valid catalog: world ingredients used by core recipes live in core. The single-file `createBundle`/`readBundle` format stays for small catalogs and tests.
- **Why chunked:** USDA makes up about 70% of the bytes but is the least-used tier. The core chunk (about 280 KB gzip) makes the app usable offline after a small download.
- **Search:** MiniSearch (MIT, about 7 KB gzip, no dependencies) builds the index on the device. Indexing about 16k rows takes about 65 ms on a laptop. No prebuilt index is shipped because it would add MB to the download. Each document's BM25 score is boosted by tier (Kerala ×4, Indian ×2, world ×1).
