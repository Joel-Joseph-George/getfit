import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { sampleCatalog } from "@getfit/catalog/fixtures";
import { validateFile, validateFiles } from "./validate-file.ts";

const dir = mkdtempSync(join(tmpdir(), "getfit-validate-"));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

function write(name: string, content: string): string {
  const path = join(dir, name);
  writeFileSync(path, content);
  return path;
}

describe("validateFile", () => {
  it("passes a valid catalog and prints a summary", async () => {
    const r = await validateFile(write("ok.json", JSON.stringify(sampleCatalog())));
    expect(r.exitCode).toBe(0);
    expect(r.lines.at(-1)).toMatch(
      /✔ .*ok\.json: 1 exercises, 4 foods, 1 recipes, 3 muscles, 1 sources — 0 warning/,
    );
  });

  it("prints warnings but still passes", async () => {
    const c = sampleCatalog();
    c.foods[3]!.portions = [];
    const r = await validateFile(write("warn.json", JSON.stringify(c)));
    expect(r.exitCode).toBe(0);
    expect(r.lines[0]).toMatch(/^warning foods\[food:test:puttu\]\.portions: .*has no portions/);
  });

  it("fails with exit 1 and lists every error", async () => {
    const c = sampleCatalog();
    c.foods[0]!.source.source = "nope";
    c.exercises[0]!.primaryMuscles = ["muscle:glutes"];
    const r = await validateFile(write("bad.json", JSON.stringify(c)));
    expect(r.exitCode).toBe(1);
    expect(r.lines.filter((l) => l.startsWith("error "))).toHaveLength(2);
    expect(r.lines.at(-1)).toMatch(/✖ .*bad\.json: 2 error\(s\)/);
  });

  it("fails with exit 2 on invalid JSON", async () => {
    const r = await validateFile(write("broken.json", "{ nope"));
    expect(r.exitCode).toBe(2);
    expect(r.lines[0]).toMatch(/is not valid JSON/);
  });

  it("fails with exit 2 when the file is missing", async () => {
    const r = await validateFile(join(dir, "missing.json"));
    expect(r).toEqual({
      exitCode: 2,
      lines: [expect.stringMatching(/cannot read .*missing\.json: ENOENT/)],
    });
  });

  it("reports read errors that have no errno code", async () => {
    const r = await validateFile("x.json", () => Promise.reject(new Error("disk on fire")));
    expect(r).toEqual({ exitCode: 2, lines: ["cannot read x.json: disk on fire"] });
  });
});

describe("validateFiles", () => {
  /** The sample split into an ingredient part and a recipe part that uses it. */
  function parts() {
    const full = sampleCatalog();
    const own = { source: "test-recipes", id: "puttu" };
    const ingredients = { ...full, foods: full.foods.slice(0, 3), recipes: [] };
    const recipes = {
      ...full,
      sources: [
        {
          id: "test-recipes",
          name: "Test recipes",
          url: "https://example.org",
          licence: "CC0-1.0",
        },
      ],
      foods: full.foods.slice(3).map((f) => ({ ...f, source: own })),
      recipes: full.recipes.map((r) => ({ ...r, source: own })),
      exercises: [],
      muscles: [],
    };
    return { ingredients, recipes };
  }

  it("validates parts together so one can use another's foods", async () => {
    const { ingredients, recipes } = parts();
    const a = write("ingredients.json", JSON.stringify(ingredients));
    const b = write("recipes.json", JSON.stringify(recipes));
    expect((await validateFile(b)).exitCode).toBe(1);
    const results = await validateFiles([a, b]);
    expect(results.map((r) => r.exitCode)).toEqual([0, 0]);
  });

  it("reports unreadable files without blocking the others", async () => {
    const { ingredients } = parts();
    const a = write("solo.json", JSON.stringify(ingredients));
    const results = await validateFiles([a, write("junk.json", "{")]);
    expect(results.map((r) => r.exitCode)).toEqual([0, 2]);
  });

  it("does not use schema-invalid files as dependencies", async () => {
    const { ingredients, recipes } = parts();
    const bad = write(
      "bad-ingredients.json",
      JSON.stringify({ ...ingredients, schemaVersion: 99 }),
    );
    const b = write("recipes2.json", JSON.stringify(recipes));
    const results = await validateFiles([bad, b]);
    expect(results.map((r) => r.exitCode)).toEqual([1, 1]);
    expect(results[1]!.lines.join("\n")).toMatch(/unknown food "food:test:rice-flour"/);
  });

  it("rejects two parts defining the same food", async () => {
    const a = write("dup-a.json", JSON.stringify(sampleCatalog()));
    const b = write("dup-b.json", JSON.stringify(sampleCatalog()));
    const results = await validateFiles([a, b]);
    expect(results[0]!.lines.join("\n")).toMatch(/already defined in a dependency/);
  });
});
