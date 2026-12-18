import { mkdtempSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { loadCollection, parseYaml, RecipeLoadError } from "./load.ts";

const root = mkdtempSync(join(tmpdir(), "getfit-recipes-"));
afterAll(() => rmSync(root, { recursive: true, force: true }));

function collectionDir(name: string, files: Record<string, string>): string {
  const dir = join(root, name);
  mkdirSync(dir);
  for (const [f, text] of Object.entries(files)) writeFileSync(join(dir, f), text);
  return dir;
}

describe("parseYaml", () => {
  it("parses YAML", () => {
    expect(parseYaml("a: 1\nb: [x, y]\n", "f.yaml")).toEqual({ a: 1, b: ["x", "y"] });
  });
  it("reports syntax errors with file, line and column", () => {
    expect(() => parseYaml("name: Puttu\ngrams: [1, 2\n", "kerala/puttu.yaml")).toThrow(
      /^kerala\/puttu\.yaml:\d+:\d+: \S/,
    );
  });
  it("rejects duplicate keys (a common copy-paste mistake)", () => {
    expect(() => parseYaml("grams: 1\ngrams: 2\n", "f.yaml")).toThrow(RecipeLoadError);
  });
});

describe("loadCollection", () => {
  it("loads collection.yaml and the recipes in name order, ignoring other files", async () => {
    const dir = collectionDir("ok", {
      "collection.yaml": "foodPrefix: test\n",
      "puttu.yaml": "name: Puttu\n",
      "appam.yaml": "name: Appam\n",
      "README.md": "# notes",
    });
    expect(await loadCollection(dir)).toEqual({
      collection: { foodPrefix: "test" },
      recipes: [
        { name: "appam", data: { name: "Appam" } },
        { name: "puttu", data: { name: "Puttu" } },
      ],
    });
  });
  it("requires collection.yaml", async () => {
    await expect(loadCollection(collectionDir("none", { "puttu.yaml": "a: 1" }))).rejects.toThrow(
      /has no collection\.yaml/,
    );
  });
});
