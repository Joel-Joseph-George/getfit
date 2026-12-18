# Catalog data (generated)

Files in `parts/` are **generated** by `data/pipeline` from pinned, checksum-verified upstream sources. Don't edit them by hand; change the importer and re-run it.

| Part                   | Command                         | Source                                                                                                                                                 |
| ---------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `parts/exercises.json` | `pnpm catalog:import:exercises` | [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense), pinned commit in `data/pipeline/src/sources/free-exercise-db/upstream.ts` |

CI validates every part and re-runs each import; the build fails if the committed file differs from a fresh import.

Exercise images are currently served from the pinned upstream commit (`assetBaseUrl` on the source). They move to our own R2 bucket in #37.
