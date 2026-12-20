import { describe, expect, it } from "vitest";
import { assembleCatalog, splitChunks } from "./assemble.ts";
import { buildRelease } from "./release.ts";
import { testParts } from "./test-parts.ts";

const assembled = assembleCatalog(testParts().parts);
if (!assembled.ok) throw new Error("test parts are invalid");
const chunks = splitChunks(assembled.catalog);
const first = new Date("2026-12-20T00:00:00.000Z");
const later = new Date("2027-01-05T00:00:00.000Z");

describe("buildRelease", () => {
  it("starts at version 1 dated now", async () => {
    const { bundle, changed } = await buildRelease(chunks, undefined, first);
    expect(changed).toBe(true);
    expect(bundle.manifest).toMatchObject({ version: 1, createdAt: first.toISOString() });
    expect(Object.keys(bundle.files)).toEqual(["catalog-v1-core.json", "catalog-v1-world.json"]);
  });

  it("keeps the version and date when the content is unchanged (reproducible)", async () => {
    const v1 = await buildRelease(chunks, undefined, first);
    const again = await buildRelease(chunks, v1.bundle.manifest, later);
    expect(again.changed).toBe(false);
    expect(again.bundle).toEqual(v1.bundle);
  });

  it("bumps the version and date when the content changes", async () => {
    const v1 = await buildRelease(chunks, undefined, first);
    const edited = chunks.map((c) =>
      c.name === "world" ? { ...c, catalog: { ...c.catalog, foods: c.catalog.foods.slice(1) } } : c,
    );
    const v2 = await buildRelease(edited, v1.bundle.manifest, later);
    expect(v2.changed).toBe(true);
    expect(v2.bundle.manifest).toMatchObject({ version: 2, createdAt: later.toISOString() });
    expect(v2.bundle.manifest.checksum).not.toBe(v1.bundle.manifest.checksum);
    expect(Object.keys(v2.bundle.files)).toEqual(["catalog-v2-core.json", "catalog-v2-world.json"]);
  });

  it("treats an unreadable previous manifest as no release", async () => {
    const { bundle } = await buildRelease(chunks, { version: "x" }, first);
    expect(bundle.manifest.version).toBe(1);
  });
});
