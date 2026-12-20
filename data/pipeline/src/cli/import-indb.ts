// Usage: pnpm catalog:import:indb
// Downloads the pinned INDB.xlsx and recipes.xlsx, verifies them and writes data/catalog/parts/indb.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { renderPart } from "../lib/part.ts";
import { fetchIndbRecipesSheet, fetchIndbSheet } from "../sources/indb/fetch.ts";
import { importIndb } from "../sources/indb/transform.ts";

const out = new URL("../../../catalog/parts/indb.json", import.meta.url);
try {
  const { catalog, skipped } = importIndb(await fetchIndbSheet(), await fetchIndbRecipesSheet());
  const { text, warnings } = renderPart(catalog);
  mkdirSync(new URL(".", out), { recursive: true });
  writeFileSync(out, text);
  for (const s of skipped) console.warn(`skipped ${s.path}: ${s.message}`);
  console.log(
    `wrote ${out.pathname} (${catalog.foods.length} foods, ${skipped.length} skipped, ${warnings.length} warnings)`,
  );
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
