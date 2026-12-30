import { readFileSync } from "node:fs";
import { join } from "node:path";
import { expect, it } from "vitest";
import { COMMON_EXERCISES } from "./common-exercises.ts";

it("names exercises that are in the catalog, each once", () => {
  const file = join(import.meta.dirname, "../../../../data/catalog/parts/exercises.json");
  const { exercises } = JSON.parse(readFileSync(file, "utf8")) as { exercises: { id: string }[] };
  const ids = new Set(exercises.map((e) => e.id));
  expect(COMMON_EXERCISES.filter((id) => !ids.has(id))).toEqual([]);
  expect(new Set(COMMON_EXERCISES).size).toBe(COMMON_EXERCISES.length);
});
