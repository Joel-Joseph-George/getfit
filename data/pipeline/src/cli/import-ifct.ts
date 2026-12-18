// Usage: pnpm catalog:import:ifct
// Downloads the pinned MIT release of IFCT 2017, verifies it and writes data/catalog/parts/ifct.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { renderPart } from "../lib/part.ts";
import { fetchIfctCsv } from "../sources/ifct/fetch.ts";
import { importIfct } from "../sources/ifct/transform.ts";

const out = new URL("../../../catalog/parts/ifct.json", import.meta.url);
try {
  const { catalog, skipped } = importIfct(await fetchIfctCsv());
  const { text, warnings } = renderPart(catalog);
  mkdirSync(new URL(".", out), { recursive: true });
  writeFileSync(out, text);
  for (const s of skipped) console.warn(`skipped ${s.path}: ${s.message}`);
  for (const w of warnings) console.warn(`warning ${w.path}: ${w.message}`);
  console.log(
    `wrote ${out.pathname} (${catalog.foods.length} foods, ${skipped.length} skipped, ${warnings.length} warnings)`,
  );
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
