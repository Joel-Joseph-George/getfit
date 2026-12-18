// Usage: pnpm catalog:import:usda
// Downloads the pinned USDA FoodData Central releases, verifies them and writes
// data/catalog/parts/usda-*.json (one part per dataset).
import { mkdirSync, writeFileSync } from "node:fs";
import { renderPart } from "../lib/part.ts";
import { fetchUsdaTables } from "../sources/usda/fetch.ts";
import { importUsda } from "../sources/usda/transform.ts";
import { USDA_DATASETS } from "../sources/usda/upstream.ts";

const verbose = process.argv.includes("--verbose");
try {
  for (const dataset of USDA_DATASETS) {
    const out = new URL(`../../../catalog/parts/${dataset.sourceId}.json`, import.meta.url);
    const { catalog, skipped } = importUsda(dataset, await fetchUsdaTables(dataset));
    const { text, warnings } = renderPart(catalog);
    mkdirSync(new URL(".", out), { recursive: true });
    writeFileSync(out, text);
    if (verbose) {
      for (const s of skipped) console.warn(`skipped ${s.path}: ${s.message}`);
      for (const w of warnings) console.warn(`warning ${w.path}: ${w.message}`);
    }
    console.log(
      `wrote ${out.pathname} (${catalog.foods.length} foods, ${skipped.length} skipped, ${warnings.length} warnings)`,
    );
  }
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
