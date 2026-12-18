// Usage: pnpm catalog:build:recipes
// Builds every data/recipes/<collection>/ folder into data/catalog/parts/<collection>.json,
// computing dish nutrition from the other parts' ingredients.
import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { Catalog, validateCatalog } from "@getfit/catalog";
import { renderPart } from "../lib/part.ts";
import { buildCollection } from "../recipes/build.ts";
import { loadCollection } from "../recipes/load.ts";

const recipesDir = fileURLToPath(new URL("../../../recipes/", import.meta.url));
const partsDir = fileURLToPath(new URL("../../../catalog/parts/", import.meta.url));

try {
  const collections = existsSync(recipesDir)
    ? (await readdir(recipesDir, { withFileTypes: true }))
        .filter((d) => d.isDirectory())
        .map((d) => d.name)
        .sort()
    : [];
  let failed = false;
  for (const name of collections) {
    const out = `${partsDir}${name}.json`;
    // Ingredients come from every other part (never from this collection's previous output).
    const dependencies: Catalog[] = [];
    for (const f of (await readdir(partsDir))
      .filter((f) => f.endsWith(".json") && f !== `${name}.json`)
      .sort()) {
      dependencies.push(Catalog.parse(JSON.parse(await readFile(`${partsDir}${f}`, "utf8"))));
    }
    const { catalog, errors } = buildCollection({
      ...(await loadCollection(`${recipesDir}${name}`)),
      dependencies,
    });
    if (errors.length > 0) {
      failed = true;
      for (const e of errors) console.error(`error data/recipes/${name}/${e.path}: ${e.message}`);
      continue;
    }
    const { text, warnings } = renderPart(catalog, (c) => validateCatalog(c, { dependencies }));
    await mkdir(partsDir, { recursive: true });
    await writeFile(out, text);
    for (const w of warnings) console.warn(`warning ${w.path}: ${w.message}`);
    console.log(`wrote ${out} (${catalog.foods.length} dishes, ${warnings.length} warnings)`);
  }
  if (collections.length === 0) console.log("no recipe collections in data/recipes/");
  process.exit(failed ? 1 : 0);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
