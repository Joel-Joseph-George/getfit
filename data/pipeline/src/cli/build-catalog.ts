// Usage: pnpm catalog:build
// Combines data/catalog/parts/*.json into the versioned catalog bundle:
//   data/catalog/manifest.json  (committed: version, checksums, counts)
//   data/catalog/REPORT.md      (committed: spot-check report)
//   data/catalog/dist/          (not committed: chunk bodies, published with the app by `pnpm site:build`)
// Fails on invalid data, unexplained report rows or a blown size budget.
import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { CatalogSearch, mergeCatalogs, type Catalog } from "@getfit/catalog";
import { BUDGETS, formatBytes } from "../bundle/budget.ts";
import { buildCatalogBundle } from "../bundle/build.ts";

const catalogDir = fileURLToPath(new URL("../../../catalog/", import.meta.url));
const partsDir = `${catalogDir}parts/`;
const distDir = `${catalogDir}dist/`;
const manifestPath = `${catalogDir}manifest.json`;

try {
  const files = (await readdir(partsDir)).filter((f) => f.endsWith(".json")).sort();
  const parts = await Promise.all(
    files.map(async (f) => ({
      name: f.replace(/\.json$/, ""),
      json: JSON.parse(await readFile(`${partsDir}${f}`, "utf8")) as unknown,
    })),
  );
  // Read directly (no exists-check first): a missing manifest means "first release".
  const previousManifest: unknown = await readFile(manifestPath, "utf8").then(
    (text) => JSON.parse(text) as unknown,
    (err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return undefined;
      throw err;
    },
  );

  const result = await buildCatalogBundle({ parts, previousManifest, now: new Date() });
  if (!result.ok) {
    for (const e of result.errors) console.error(`error ${e.path}: ${e.message}`);
    process.exit(1);
  }
  const { bundle, report, sizes, problems } = result;
  const m = bundle.manifest;

  await rm(distDir, { recursive: true, force: true });
  await mkdir(distDir, { recursive: true });
  for (const [file, body] of Object.entries(bundle.files))
    await writeFile(`${distDir}${file}`, body);
  const manifestText = `${JSON.stringify(m, null, 2)}\n`;
  await writeFile(`${distDir}catalog-v${m.version}.manifest.json`, manifestText);
  await writeFile(manifestPath, manifestText);
  await writeFile(`${catalogDir}REPORT.md`, result.reportMarkdown);

  console.log(
    `bundle v${m.version} ${result.changed ? "(new content)" : "(unchanged)"} ${m.checksum}`,
  );
  console.log(`parts: ${files.join(", ")}`);
  for (const c of m.chunks) {
    const s = sizes[c.name]!;
    const b = BUDGETS[c.name];
    console.log(
      `  ${c.name.padEnd(6)} ${c.lazy ? "lazy " : "eager"} ${String(c.counts.foods).padStart(6)} foods ${String(c.counts.exercises).padStart(4)} exercises  ` +
        `raw ${formatBytes(s.raw)}  gzip ${formatBytes(s.gzip)}${b ? ` / ${formatBytes(b.gzip)}` : ""}  ` +
        `brotli ${formatBytes(s.brotli)}${b ? ` / ${formatBytes(b.brotli)}` : ""}`,
    );
  }

  // How long the app would take to build its search index (this machine; a phone is ~3–5× slower).
  const merged = mergeCatalogs(
    await Promise.all(m.chunks.map(async (c) => JSON.parse(bundle.files[c.file]!) as Catalog)),
  );
  if (merged.ok) {
    const t = performance.now();
    const search = new CatalogSearch();
    search.add(merged.catalog);
    console.log(`search index: ${search.size} rows in ${(performance.now() - t).toFixed(0)} ms`);
  }

  console.log(
    `report: ${report.kcalExceptions.length} kcal-vs-macros exceptions, ${report.missingMacros.length} without macros, ` +
      `${report.outliers.length} outliers — all with reasons unless listed below (data/catalog/REPORT.md)`,
  );
  for (const p of problems) console.error(`problem: ${p}`);
  process.exit(problems.length > 0 ? 1 : 0);
} catch (err) {
  console.error((err as Error).message);
  process.exit(1);
}
