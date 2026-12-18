import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { jsonSchemas } from "./json-schema.ts";

describe("generated JSON Schema files", () => {
  it.each(Object.entries(jsonSchemas()))(
    "schema/%s is up to date (run `pnpm --filter @getfit/catalog schema:generate`)",
    (file, expected) => {
      const committed = readFileSync(new URL(`../schema/${file}`, import.meta.url), "utf8");
      expect(committed).toBe(expected);
    },
  );

  it("describes the catalog's top-level collections", () => {
    const schema = JSON.parse(jsonSchemas()["catalog.schema.json"]!) as {
      properties: Record<string, unknown>;
    };
    expect(Object.keys(schema.properties)).toEqual(
      expect.arrayContaining([
        "schemaVersion",
        "sources",
        "muscles",
        "exercises",
        "foods",
        "recipes",
      ]),
    );
  });
});
