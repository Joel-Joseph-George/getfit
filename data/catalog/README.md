# Catalog data (generated)

Files in `parts/` are **generated** by `data/pipeline` from pinned, checksum-verified upstream sources. Don't edit them by hand; change the importer and re-run it.

| Part                                                                               | Command                         | Source                                                                                                                                                                                                                                                                         |
| ---------------------------------------------------------------------------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `parts/exercises.json`                                                             | `pnpm catalog:import:exercises` | [free-exercise-db](https://github.com/yuhonas/free-exercise-db) (Unlicense), pinned commit in `data/pipeline/src/sources/free-exercise-db/upstream.ts`                                                                                                                         |
| `parts/ifct.json`                                                                  | `pnpm catalog:import:ifct`      | Indian Food Composition Tables 2017 (ICMR–NIN) via `@ifct2017/compositions@2.0.9` — the **last MIT-licensed release** (the repo moved to AGPL in 2025). Tarball SHA-256 pinned.                                                                                                |
| `parts/indb.json`                                                                  | `pnpm catalog:import:indb`      | [Indian Nutrient Databank](https://github.com/lindsayjaacks/Indian-Nutrient-Databank-INDB-) (Vijayakumar et al., 2024): 1,014 recipes, pinned commit + file SHA-256. **No licence is stated**; the project owner approved use (2026-12-19). Revisit before any public release. |
| `parts/usda-sr-legacy.json`, `parts/usda-foundation.json`, `parts/usda-fndds.json` | `pnpm catalog:import:usda`      | [USDA FoodData Central](https://fdc.nal.usda.gov): SR Legacy (2018-04), Foundation Foods (2026-10-29), FNDDS survey foods and dishes (2024-10-31). CC0 / public domain. Zip SHA-256 pinned.                                                                                    |
| `parts/kerala.json`                                                                | `pnpm catalog:build:recipes`    | Kerala dishes built from the recipes in [`data/recipes/kerala`](../recipes/kerala). Each recipe cites a published recipe for its amounts; nutrition is **computed** from IFCT and USDA ingredients, never typed in.                                                            |

CI validates every part and re-runs each import; the build fails if the committed file differs from a fresh import.

Exercise photos are our own copy. `pnpm catalog:photos` downloads the originals from the pinned commit (100 MB), checks them against one checksum, and writes them as WebP to `photos/` (49 MB, not committed). `pnpm site:build` does the same when they aren't there yet, and publishes them at `assetBaseUrl` on the source. That address has a version in it, because browsers keep photos for a year: after a new commit or other settings, change `PHOTO_SET` too.

## Corrections to source data

Importers never silently change upstream values. When a value is clearly wrong, the fix lives in code with its reason (e.g. `data/pipeline/src/sources/ifct/corrections.ts`), and the corrected food gets a `notes` field explaining it. Current IFCT corrections:

- **Edible oils, ghee, vanaspati (T001–T014):** source lists 0 kJ; energy computed from macronutrients (100 g fat → 900 kcal).
- **Chicken leg, skinless (N001):** source energy is ~2× its own protein + fat; every other poultry cut matches within 1%. Energy computed from macronutrients.

Remaining `kcal differs >15% from macros` warnings (9 foods) are left as published. They are low-energy vegetables, fruit juices and fibre-rich spices, where fibre and organic acids explain the gap.

## INDB exclusions

154 INDB recipes are **not imported**. The importer prints each one with its reason.

- **27 unreliable recipes** (mostly soups and consommés): their stated energy differs from what their own protein, carbs and fat give by more than 40%. The macros appear to describe the dry ingredients. Smaller gaps (≤ 40%) are kept and flagged as validator warnings.
- **126 deep-fried recipes** (pakoras, kofta curries, cutlets, vadas, pooris, samosas and similar): the cookbook lists the frying fat with no amount ("Fat — for frying"). INDB filled in a full pan of oil, usually 240–480 ml, and its `INDB.do` script adds every ingredient gram to the recipe with no oil-absorption step. So both the per-100 g and the per-serving values count all of that oil as eaten. For example, Potato pakora comes out at 72 g fat per 100 g and 4,568 kcal per plate. We can't know how much oil the food really absorbs, so these recipes are left out. They are found from the pinned `recipes.xlsx`: an oil or fat ingredient (INDB food group `T`) whose source amount mentions frying and has no number, where INDB filled in at least 1 cup (240 ml). Six recipes where INDB filled in only 2 tbsp (masala dosa and five cream soups) are kept, because that small amount of oil is plausibly eaten. One more recipe matches but was already excluded as unreliable.
- **1 recipe with drained water**: `ASC056` Boiled egg. The source says water "enough to immerse egg". INDB filled in 100 ml and counted it with the 50 g egg, which gives 45 kcal per 100 g and a 151 g "egg". Water that stays in the food, such as dough water or the water rice absorbs, is fine and kept. The list is hand-reviewed (`DRAINED_WATER` in `upstream.ts`).

Known gap: `OSR063` Fish orly has the same problem, but its web recipe states an amount ("Oil 500 ml"), so the rule doesn't catch it. It is kept as published.

96 recipes have no serving unit in the source, so only grams can be logged for them. Two servings are real whole items and are allowed above the 2,000 kcal check: a whole tandoori chicken and a whole tutti frutti cake.

## USDA notes

- **Carbohydrate** is stored as _available_ carbohydrate (USDA "by difference" minus fibre), so it matches IFCT.
- **Energy:** USDA counts fibre at 2 kcal/g and uses food-specific factors; IFCT doesn't count fibre. The consistency check accepts either convention. The remaining USDA warnings are mostly alcoholic drinks (alcohol energy isn't a macro here), seaweed, and dry drink mixes. They are left as published.
- **Skipped:** 79 Foundation entries and 1 FNDDS entry ("Milk, human") have no energy or macronutrient values.
- **Duplicates:** generic items such as rice and milk exist in both IFCT and USDA. Both are kept with their source shown. The app's search should rank Kerala → Indian → world.
- **Flaky server:** the FDC download server sometimes returns a stale, broken zip. The importer retries up to 5 times and only accepts bytes that match the pinned checksum.

## Kerala dishes

`parts/kerala.json` is built, not imported. Each dish in `data/recipes/kerala/*.yaml` lists the amounts from a cited, published recipe. Cups, spoons and counts are converted to grams with USDA FoodData Central portion weights, and each ingredient's `note` says which one. The validator recomputes every dish from its ingredients, so a hand-edited number fails CI.

Rules the recipes follow (each dish's `notes` repeat the ones that apply):

- **Salt "to taste"** is not counted, so sodium excludes added salt. Salt with a stated amount is counted.
- **Trace items** with no sourced weight (curry leaves, whole spices, whole dried chillies, kudampuli, a "small piece" of ginger, small onions given only by count) are left out and named in the notes. No published per-bulb weight exists for Kerala small onions; recipes where they are the main ingredient use one that weighs them.
- **Thin or medium coconut milk** is modelled as coconut milk and water 1:1.
- **Ranges** ("4–6 servings", "1–2 chillies") use the midpoint.
- **Method-only amounts** (water to soak or grind, oil drizzled on each dosa) are counted when the method states them; the note says "(method)".
- **Bone-in meat and whole fish** are counted as edible weight, so those dishes may run high (each dish's notes say so).
- **Water boiled off is not deducted** (no reference states a finished weight), so per-100 g values of roasts and reductions run low while values per piece or serving stay right. A cup unit is dropped when the raw ingredients would weigh more than 300 g per stated cup.

### Logging units

Count units come only from a yield the reference states: "makes 12 dosas" → 1 dosa = recipe yield ÷ 12. Each such portion is the default, comes first, and its `note` quotes the reference; "1 serving" is kept next to it. A "1 cup" unit needs a stated finished volume. There is **no ladle unit**: no published volume exists for a serving ladle (ICMR–NIN's _Dietary Guidelines for Indians_ 2024 standardises only katoris and spoons). Dishes whose reference gives no servings at all can only be logged by weight ("100 g").

### Not included

- **Deep-fried dishes** (pazham pori, vadas, unniyappam, banana chips, cutlets, achappam and the rest of the 35 fried candidates): recipes never say how much oil is absorbed.
- **Payasams/pradhamans and Kozhikode halwa**: milk or syrup is reduced and the finished weight is unknown. **Choru** (matta rice): the cooking water is drained.
- **Near-duplicates** of existing dishes: moru curry (pulissery), meen mulakittathu (meen curry), beef fry and beef roast (beef ularthiyathu).
- **No usable reference:** kizhi porotta (filling amounts not stated), karimeen fry (every recipe deep-fries or says "oil for frying"), egg puffs (pastry weight and sauté oil not stated), irachi puttu and ulli chammanthi (oil not stated), mutta mala (cooked in syrup that is lifted off), kallummakkaya fry and njandu roast (weighed in the shell), meen thala curry (edible part of a fish head unknown), thal curry (no quantified stem-only recipe), nannari sarbath (no sourced composition for nannari syrup), injipuli (793 g of raw ingredients reduce to the stated 1 cup).

INDB already has several of these, such as Appam and Rice puttu.

## Bundle (`pnpm catalog:build`)

`pnpm catalog:build` merges every part, validates the whole catalog together and writes the bundle the app downloads and caches offline:

| File                     | Committed | What                                                                                     |
| ------------------------ | --------- | ---------------------------------------------------------------------------------------- |
| `manifest.json`          | yes       | Bundle version, content checksum, and each chunk's file, size, checksum and row counts   |
| `REPORT.md`              | yes       | Spot-check report: kcal vs macros, missing macros, outliers, nutrient coverage by source |
| `dist/catalog-vN-*.json` | no        | Chunk bodies (canonical JSON), published with the app                                    |

- **Chunks.** `core` (exercises, muscles, Kerala and Indian foods, recipes, plus the USDA ingredients those recipes use) is downloaded first. `world` (the other USDA foods) is fetched lazily in the background. Each chunk is a complete, valid catalog, verified on its own with `readChunk`; `mergeCatalogs` joins them.
- **Version.** If the content checksum matches the committed `manifest.json`, the version and date stay the same, so the build is reproducible. If the content changed, the version goes up by one. CI rebuilds the bundle and fails if `manifest.json` or `REPORT.md` differ from the committed files.
- **Bodies aren't committed.** They are ~9 MB per version and are a pure function of the committed parts. The checksums in `manifest.json` pin them.
- **Size budget** (`data/pipeline/src/bundle/budget.ts`, enforced by the build and a test): core ≤ 400 KB gzip / 300 KB brotli / 2.5 MB raw; world ≤ 1 MB gzip / 700 KB brotli / 8 MB raw.
- **Report.** Every flagged food needs a reason from the rules in `data/pipeline/src/bundle/report.ts`. An unexplained row, or a physically impossible value, fails the build.
- **Search.** `CatalogSearch` in `@getfit/catalog` (MiniSearch) indexes names, Malayalam names and aliases of foods and exercises on the device. It ranks Kerala first, then Indian, then world.
