// The real catalog bundle, built from the committed parts (data/catalog/parts)
// exactly as `pnpm catalog:build` does: validity of every row, spot-checks of
// known foods, search ranking, size budget and the spot-check report.
import { readdirSync, readFileSync } from "node:fs";
import {
  CatalogSearch,
  Exercise,
  Food,
  mergeCatalogs,
  readChunk,
  type Catalog,
} from "@getfit/catalog";
import { beforeAll, describe, expect, it } from "vitest";
import { BUDGETS } from "./bundle/budget.ts";
import { buildCatalogBundle, type BuildResult } from "./bundle/build.ts";
import { SPELLINGS } from "./spellings.fixture.ts";

const catalogDir = new URL("../../catalog/", import.meta.url);
const read = (name: string) => readFileSync(new URL(name, catalogDir), "utf8");
const partFiles = readdirSync(new URL("parts/", catalogDir))
  .filter((f) => f.endsWith(".json"))
  .sort();

let result: Extract<BuildResult, { ok: true }>;
const chunks = new Map<string, Catalog>();
let search: CatalogSearch;
let foodById: Map<string, Catalog["foods"][number]>;

beforeAll(async () => {
  const built = await buildCatalogBundle({
    parts: partFiles.map((f) => ({
      name: f.replace(/\.json$/, ""),
      json: JSON.parse(read(`parts/${f}`)) as unknown,
    })),
    previousManifest: JSON.parse(read("manifest.json")),
    now: new Date(),
  });
  if (!built.ok) throw new Error(JSON.stringify(built.errors.slice(0, 10)));
  result = built;
  for (const c of built.bundle.manifest.chunks) {
    const r = await readChunk(built.bundle.manifest, c.name, built.bundle.files[c.file]!);
    if (!r.ok) throw new Error(`${c.name}: ${JSON.stringify(r.error).slice(0, 500)}`);
    chunks.set(c.name, r.catalog);
  }
  const merged = mergeCatalogs([...chunks.values()]);
  if (!merged.ok) throw new Error(JSON.stringify(merged.errors.slice(0, 10)));
  search = new CatalogSearch();
  search.add(merged.catalog);
  foodById = new Map(merged.catalog.foods.map((f) => [f.id, f]));
}, 120_000);

describe("catalog bundle v1", () => {
  it("builds with no problems and matches the committed manifest and report", () => {
    expect(result.problems).toEqual([]);
    // If this fails, run `pnpm catalog:build` and commit data/catalog/.
    expect(result.changed).toBe(false);
    expect(`${JSON.stringify(result.bundle.manifest, null, 2)}\n`).toBe(read("manifest.json"));
    expect(result.reportMarkdown).toBe(read("REPORT.md"));
  });

  it("has an eager core and a lazy world chunk", () => {
    expect(result.bundle.manifest.chunks.map((c) => [c.name, c.lazy])).toEqual([
      ["core", false],
      ["world", true],
    ]);
  });

  it("keeps every row from every part exactly once", () => {
    const parts = partFiles.map((f) => JSON.parse(read(`parts/${f}`)) as Catalog);
    const count = (pick: (c: Catalog) => unknown[]) =>
      [...chunks.values()].reduce((n, c) => n + pick(c).length, 0);
    const partCount = (pick: (c: Catalog) => unknown[]) =>
      parts.reduce((n, c) => n + pick(c).length, 0);
    expect(count((c) => c.foods)).toBe(partCount((c) => c.foods));
    expect(count((c) => c.exercises)).toBe(partCount((c) => c.exercises));
    expect(count((c) => c.recipes)).toBe(partCount((c) => c.recipes));
    expect(foodById.size).toBe(partCount((c) => c.foods));
  });

  it("passes the schema for every output row, each with a registered source", () => {
    for (const [name, c] of chunks) {
      const sources = new Set(c.sources.map((s) => s.id));
      for (const f of c.foods) {
        expect(Food.safeParse(f).success, `${name} ${f.id}`).toBe(true);
        expect(sources.has(f.source.source), `${f.id} source`).toBe(true);
        expect(f.source.id.length, `${f.id} source_id`).toBeGreaterThan(0);
      }
      for (const e of c.exercises) {
        expect(Exercise.safeParse(e).success, `${name} ${e.id}`).toBe(true);
        expect(sources.has(e.source.source)).toBe(true);
      }
    }
  });

  // [id, chunk, name fragment, kcal, protein g] — kcal within 1%, protein within 0.05 g.
  // Values come from the cited sources (IFCT 2017, USDA FDC) or, for Kerala
  // dishes, from the recipe calculator (recomputed by validation).
  it.each([
    ["food:ifct:a015", "core", "Rice, raw, milled", 356.4, 7.94],
    ["food:ifct:l002", "core", "Milk, whole, Cow", 72.9, 3.26],
    ["food:kerala:puttu", "core", "Puttu", 245.3, 3.62],
    ["food:indb:osr105", "core", "Rice puttu", 82, 1.26],
    ["food:usda:173468", "core", "Salt, table", 0, 0],
    ["food:usda:2708357", "world", "Pasta, cooked", 157, 5.76],
    ["food:usda:169714", "core", "Rice flour, white", 366, 5.95],
  ])("%s in %s: %s, %d kcal, %d g protein", (id, chunk, name, kcal, protein) => {
    const f = chunks.get(chunk)?.foods.find((x) => x.id === id);
    expect(f?.name).toContain(name);
    expect(Math.abs((f?.per100g.kcal ?? -1) - kcal)).toBeLessThanOrEqual(kcal * 0.01);
    expect(Math.abs((f?.per100g.proteinG ?? -1) - protein)).toBeLessThanOrEqual(0.05);
  });

  it("is within the mobile size budget", () => {
    for (const [name, s] of Object.entries(result.sizes)) {
      const budget = BUDGETS[name]!;
      expect(s.raw, `${name} raw`).toBeLessThanOrEqual(budget.raw);
      expect(s.gzip, `${name} gzip`).toBeLessThanOrEqual(budget.gzip);
      expect(s.brotli, `${name} brotli`).toBeLessThanOrEqual(budget.brotli);
    }
  });

  it("explains every kcal-vs-macros exception, missing macro and outlier", () => {
    const unexplained = [
      ...result.report.kcalExceptions,
      ...result.report.missingMacros,
      ...result.report.outliers,
    ].filter((e) => !e.reason);
    expect(unexplained).toEqual([]);
    // Kerala dishes are computed from recipes, so their energy always matches.
    expect(result.report.kcalExceptions.filter((e) => e.source === "getfit-kerala")).toEqual([]);
  });
});

describe("search over the bundle", () => {
  const top = (q: string, kind?: "food" | "exercise") =>
    search.search(q, kind ? { kind, limit: 5 } : { limit: 5 });

  it("returns the Kerala dish first for puttu", () => {
    expect(top("puttu")[0]).toMatchObject({ id: "food:kerala:puttu", tier: "kerala" });
  });

  it("matches a Malayalam name", () => {
    expect(top("പുട്ട്")[0]?.id).toBe("food:kerala:puttu");
    expect(top("ഇടിയപ്പം")[0]?.id).toBe("food:kerala:idiyappam");
  });

  it("finds Kerala dishes however they're spelled", () => {
    expect(SPELLINGS.length).toBeGreaterThan(200);
    const missed = SPELLINGS.filter(([typed, ids]) => {
      const top = search.search(typed, { kind: "food", limit: 3 }).map((h) => h.id);
      return !ids.split("|").some((id) => top.includes(`food:kerala:${id}`));
    });
    expect(missed).toEqual([]);
  });

  it("only looks up dishes that exist", () => {
    const ids = SPELLINGS.flatMap(([, list]) => list.split("|"));
    expect(ids.filter((id) => !foodById.has(`food:kerala:${id}`))).toEqual([]);
  });

  it("finds nothing for nonsense", () => {
    expect(search.search("zzzzzz")).toEqual([]);
  });

  it("matches an alias", () => {
    expect(top("string hoppers")[0]?.id).toBe("food:kerala:idiyappam");
    expect(top("veg stew")[0]?.id).toBe("food:kerala:vegetable-stew");
    expect(top("nalla mathi")[0]?.id).toBe("food:ifct:p071");
  });

  it("ranks Kerala, then Indian, then world for a shared dish name", () => {
    // Kerala now has several fish curries, so look past the first 5 hits.
    const tiers = search.search("fish curry", { kind: "food", limit: 40 }).map((h) => h.tier);
    expect(tiers[0]).toBe("kerala");
    expect(tiers.lastIndexOf("kerala")).toBeLessThan(tiers.indexOf("indian"));
    expect(tiers.indexOf("indian")).toBeLessThan(tiers.indexOf("world"));
  });

  it("finds world dishes from the lazy chunk", () => {
    expect(top("hamburger", "food")[0]?.tier).toBe("world");
  });

  it("finds exercises", () => {
    expect(top("bench press", "exercise")[0]?.name).toMatch(/Bench Press/);
    expect(top("squat", "exercise").length).toBeGreaterThan(0);
  });
});
