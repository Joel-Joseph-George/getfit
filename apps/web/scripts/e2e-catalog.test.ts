import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import { fixtureBundle } from "../src/test/catalog-bundle.ts";
import { writeFixtureCatalog } from "./e2e-catalog.ts";

it("writes the fixture manifest and chunks for the e2e preview", async () => {
  const dir = await mkdtemp(join(tmpdir(), "e2e-catalog-"));
  try {
    const bundle = await fixtureBundle();
    expect(await writeFixtureCatalog(dir)).toEqual([
      "manifest.json",
      "catalog-v1-core.json",
      "catalog-v1-extra.json",
    ]);
    expect(JSON.parse(await readFile(join(dir, "manifest.json"), "utf8"))).toEqual(bundle.manifest);
    expect(await readFile(join(dir, "catalog-v1-core.json"), "utf8")).toBe(
      bundle.files["catalog-v1-core.json"],
    );
  } finally {
    await rm(dir, { recursive: true });
  }
});
