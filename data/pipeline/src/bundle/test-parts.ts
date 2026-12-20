// Small catalog parts for bundle tests: a Kerala/Indian part whose recipe uses
// one ingredient from a USDA part. Values are illustrative test data.
import { Catalog, CATALOG_SCHEMA_VERSION, type Food } from "@getfit/catalog";
import { sampleCatalog } from "@getfit/catalog/fixtures";
import type { PartInput } from "./assemble.ts";

export const usdaSource = {
  id: "usda-test",
  name: "USDA test",
  url: "https://example.com/usda",
  licence: "CC0-1.0",
};

const usdaFood = (id: string, name: string, over: Partial<Food> = {}): Food => ({
  id: `food:usda:${id}`,
  name,
  aliases: [],
  kind: "ingredient",
  cuisine: "world",
  category: "Test",
  per100g: { kcal: 100, proteinG: 5, carbsG: 15, fatG: 2 },
  portions: [],
  source: { source: "usda-test", id },
  ...over,
});

/** `local` (sample catalog, water moved to USDA) + `usda` (water + two world foods). */
export function testParts(): { local: Catalog; usda: Catalog; parts: PartInput[] } {
  const sample = Catalog.parse(sampleCatalog());
  const local: Catalog = {
    ...sample,
    foods: sample.foods.filter((f) => f.id !== "food:test:water"),
    recipes: sample.recipes.map((r) => ({
      ...r,
      ingredients: r.ingredients.map((i) =>
        i.food === "food:test:water" ? { ...i, food: "food:usda:water" } : i,
      ),
    })),
  };
  const usda: Catalog = {
    schemaVersion: CATALOG_SCHEMA_VERSION,
    sources: [usdaSource],
    muscles: [],
    exercises: [],
    foods: [
      usdaFood("water", "Water", {
        per100g: { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0, fibreG: 0 },
      }),
      usdaFood("pasta", "Pasta, cooked", { kind: "dish" }),
      usdaFood("burger", "Hamburger", { kind: "dish" }),
    ],
    recipes: [],
  };
  return {
    local,
    usda,
    parts: [
      { name: "local", json: local },
      { name: "usda", json: usda },
    ],
  };
}
