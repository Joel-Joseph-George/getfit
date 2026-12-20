import { readChunk } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import { buildCatalogBundle } from "./build.ts";
import { testParts } from "./test-parts.ts";

const now = new Date("2026-12-20T00:00:00.000Z");

describe("buildCatalogBundle", () => {
  it("builds verified chunks, a report and sizes from parts", async () => {
    const r = await buildCatalogBundle({
      parts: testParts().parts,
      previousManifest: undefined,
      now,
    });
    if (!r.ok) throw new Error(JSON.stringify(r.errors));
    expect(r.problems).toEqual([]);
    expect(r.changed).toBe(true);
    expect(Object.keys(r.sizes)).toEqual(["core", "world"]);
    expect(r.reportMarkdown).toMatch(/^# Catalog spot-check report \(bundle v1\)/);
    for (const c of r.bundle.manifest.chunks) {
      const read = await readChunk(r.bundle.manifest, c.name, r.bundle.files[c.file]!);
      expect(read.ok).toBe(true);
    }
  });

  it("returns validation errors instead of a bundle", async () => {
    const r = await buildCatalogBundle({
      parts: testParts().parts.slice(0, 1),
      previousManifest: undefined,
      now,
    });
    expect(r.ok).toBe(false);
  });

  it("reports unexplained rows as problems", async () => {
    const { parts, usda } = testParts();
    const bad = {
      ...usda,
      foods: usda.foods.map((f) =>
        f.id === "food:usda:pasta" ? { ...f, per100g: { ...f.per100g, kcal: 950 } } : f,
      ),
    };
    const r = await buildCatalogBundle({
      parts: [parts[0]!, { name: "usda", json: bad }],
      previousManifest: undefined,
      now,
    });
    expect(r.ok ? r.problems.join("\n") : "").toMatch(/food:usda:pasta.*more than pure fat/);
  });
});
