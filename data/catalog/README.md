# Catalog data (generated)

Files in `parts/` are **generated** by `data/pipeline` from pinned, checksum-verified upstream sources. Don't edit them by hand; change the importer and re-run it.

| Part                   | Command                         | Source                                                                                                                                                                                                                                                                         |
| ---------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `parts/exercises.json` | `pnpm catalog:import:exercises` | [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense), pinned commit in `data/pipeline/src/sources/free-exercise-db/upstream.ts`                                                                                                                         |
| `parts/ifct.json`      | `pnpm catalog:import:ifct`      | Indian Food Composition Tables 2017 (ICMR–NIN) via `@ifct2017/compositions@2.0.9` — the **last MIT-licensed release** (the repo moved to AGPL in 2025). Tarball SHA-256 pinned.                                                                                                |
| `parts/indb.json`      | `pnpm catalog:import:indb`      | [Indian Nutrient Databank](https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-) (Vijayakumar et al., 2024): 1,014 recipes, pinned commit + file SHA-256. **No licence is stated**; the project owner approved use (2026-12-19). Revisit before any public release. |

CI validates every part and re-runs each import; the build fails if the committed file differs from a fresh import.

Exercise images are currently served from the pinned upstream commit (`assetBaseUrl` on the source). They move to our own R2 bucket in #37.

## Corrections to source data

Importers never silently change upstream values. When a value is clearly wrong, the fix lives in code with its reason (e.g. `data/pipeline/src/sources/ifct/corrections.ts`), and the corrected food gets a `notes` field explaining it. Current IFCT corrections:

- **Edible oils, ghee, vanaspati (T001–T014):** source lists 0 kJ; energy computed from macronutrients (100 g fat → 900 kcal).
- **Chicken leg, skinless (N001):** source energy is ~2× its own protein + fat; every other poultry cut matches within 1%. Energy computed from macronutrients.

Remaining `kcal differs >15% from macros` warnings (9 foods) are left as published. They are low-energy vegetables, fruit juices and fibre-rich spices, where fibre and organic acids explain the gap.

## INDB exclusions

27 INDB recipes (mostly soups and consommés) are **not imported**: their stated energy differs from what their own protein, carbs and fat give by more than 40%. The macros appear to describe the dry ingredients. The importer prints each skipped recipe. Smaller gaps (≤ 40%) are kept and flagged as validator warnings. 96 recipes have no serving unit in the source, so only grams can be logged for them.
