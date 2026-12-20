import { describe, expect, it } from "vitest";
import { assembleCatalog, isWorldSource, splitChunks } from "./assemble.ts";
import { testParts } from "./test-parts.ts";

describe("assembleCatalog", () => {
  it("merges parts and validates cross-part references", () => {
    const { parts, local, usda } = testParts();
    const r = assembleCatalog(parts);
    expect(r.ok ? r.catalog.foods.length : 0).toBe(local.foods.length + usda.foods.length);
    expect(r.ok ? r.catalog.sources.map((s) => s.id) : []).toEqual(["test-data", "usda-test"]);
  });

  it("fails when a part a recipe depends on is missing", () => {
    const { parts } = testParts();
    const r = assembleCatalog(parts.slice(0, 1));
    expect(r.ok ? [] : r.errors.map((e) => e.message)).toContain('unknown food "food:usda:water"');
  });

  it("names a part that doesn't match the schema", () => {
    const { parts } = testParts();
    const r = assembleCatalog([...parts, { name: "broken", json: { foods: 1 } }]);
    expect(r.ok ? [] : r.errors).toEqual([
      { path: "broken", message: "does not match the catalog schema" },
    ]);
  });

  it("fails with no parts", () => {
    expect(assembleCatalog([])).toEqual({
      ok: false,
      errors: [{ path: "(parts)", message: "no catalog parts found" }],
    });
  });

  it("fails when two parts define the same food", () => {
    const { parts } = testParts();
    const r = assembleCatalog([...parts, { ...parts[1]!, name: "usda-copy" }]);
    expect(r.ok ? [] : r.errors.map((e) => e.message)).toContain('duplicate id "food:usda:water"');
  });
});

describe("splitChunks", () => {
  const assembled = assembleCatalog(testParts().parts);
  if (!assembled.ok) throw new Error("test parts are invalid");
  const [core, world] = splitChunks(assembled.catalog);

  it("puts local foods, exercises, recipes and their world ingredients in an eager core", () => {
    expect(core).toMatchObject({ name: "core", lazy: false });
    expect(core!.catalog.foods.map((f) => f.id).sort()).toEqual([
      "food:test:coconut-grated",
      "food:test:puttu",
      "food:test:rice-flour",
      "food:usda:water",
    ]);
    expect(core!.catalog.exercises).toHaveLength(1);
    expect(core!.catalog.muscles).toHaveLength(3);
    expect(core!.catalog.recipes).toHaveLength(1);
    expect(core!.catalog.sources.map((s) => s.id)).toEqual(["test-data", "usda-test"]);
  });

  it("puts the other world foods in a lazy world chunk with only the sources it uses", () => {
    expect(world).toMatchObject({ name: "world", lazy: true });
    expect(world!.catalog.foods.map((f) => f.id)).toEqual(["food:usda:pasta", "food:usda:burger"]);
    expect(world!.catalog.sources.map((s) => s.id)).toEqual(["usda-test"]);
    expect(world!.catalog.exercises).toEqual([]);
    expect(world!.catalog.recipes).toEqual([]);
  });

  it("has no world chunk when there are no world foods", () => {
    const { local } = testParts();
    const onlyLocal = { ...local, recipes: [], foods: local.foods.filter((f) => !f.recipe) };
    expect(splitChunks(onlyLocal).map((c) => c.name)).toEqual(["core"]);
  });

  it.each([
    ["usda-sr-legacy", true],
    ["usda-fndds", true],
    ["ifct2017", false],
    ["getfit-kerala", false],
  ])("isWorldSource(%s) = %s", (source, world) => {
    expect(isWorldSource(source)).toBe(world);
  });
});
