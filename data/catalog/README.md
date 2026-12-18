# Catalog data (generated)

Files in `parts/` are **generated** by `data/pipeline` from pinned, checksum-verified upstream sources. Don't edit them by hand; change the importer and re-run it.

| Part                   | Command                         | Source                                                                                                                                                                          |
| ---------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parts/exercises.json` | `pnpm catalog:import:exercises` | [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense), pinned commit in `data/pipeline/src/sources/free-exercise-db/upstream.ts`                          |
| `parts/ifct.json`      | `pnpm catalog:import:ifct`      | Indian Food Composition Tables 2017 (ICMR–NIN) via `@ifct2017/compositions@2.0.9` — the **last MIT-licensed release** (the repo moved to AGPL in 2025). Tarball SHA-256 pinned. |

CI validates every part and re-runs each import; the build fails if the committed file differs from a fresh import.

Exercise images are currently served from the pinned upstream commit (`assetBaseUrl` on the source). They move to our own R2 bucket in #37.

## Corrections to source data

Importers never silently change upstream values. When a value is clearly wrong, the fix lives in code with its reason (e.g. `data/pipeline/src/sources/ifct/corrections.ts`), and the corrected food gets a `notes` field explaining it. Current IFCT corrections:

- **Edible oils, ghee, vanaspati (T001–T014):** source lists 0 kJ; energy computed from macronutrients (100 g fat → 900 kcal).
- **Chicken leg, skinless (N001):** source energy is ~2× its own protein + fat; every other poultry cut matches within 1%. Energy computed from macronutrients.

Remaining `kcal differs >15% from macros` warnings (9 foods) are left as published. They are low-energy vegetables, fruit juices and fibre-rich spices, where fibre and organic acids explain the gap.
