// Writes the fixture catalog bundle into dist/catalog/ after the e2e build, so
// Playwright tests load a real (small) catalog from the preview server. A
// page.route can't stand in: WebKit doesn't show it requests that pass through
// the service worker. Production builds never run this.
// Usage: tsx scripts/e2e-catalog.ts [outDir]
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { fixtureBundle } from "../src/test/catalog-bundle.ts";

/** Writes manifest.json and every chunk file into `outDir`; returns the file names. */
export async function writeFixtureCatalog(outDir: string): Promise<string[]> {
  const bundle = await fixtureBundle();
  await mkdir(outDir, { recursive: true });
  const files = { "manifest.json": JSON.stringify(bundle.manifest), ...bundle.files };
  for (const [name, body] of Object.entries(files)) await writeFile(join(outDir, name), body);
  return Object.keys(files);
}

/* v8 ignore next 3 -- CLI entry, run by `pnpm build:e2e` */
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  await writeFixtureCatalog(process.argv[2] ?? "dist/catalog");
}
