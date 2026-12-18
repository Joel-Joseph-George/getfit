import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { computeRecipe, nutrientsForGrams, RecipeError, type RecipeLine } from "./recipe.ts";
import type { Nutrients } from "./schema.ts";

interface Case {
  name: string;
  ingredients: RecipeLine[];
  cookedYieldG?: number;
  expect?: { rawG: number; yieldG: number; per100g: Nutrients };
  error?: string;
}
const { cases } = JSON.parse(
  readFileSync(new URL("../test-vectors/recipe.json", import.meta.url), "utf8"),
) as {
  cases: Case[];
};

describe("computeRecipe (shared vectors, also run by crates/core)", () => {
  it.each(cases.filter((c) => c.expect))("$name", (c) => {
    expect(computeRecipe(c.ingredients, c.cookedYieldG)).toEqual(c.expect);
  });

  it.each(cases.filter((c) => c.error))("rejects: $name", (c) => {
    const err = (() => {
      try {
        computeRecipe(c.ingredients, c.cookedYieldG);
      } catch (e) {
        return e;
      }
    })();
    expect(err).toBeInstanceOf(RecipeError);
    expect((err as RecipeError).code).toBe(c.error);
  });
});

describe("computeRecipe (TypeScript-only edge cases)", () => {
  const water = { kcal: 0, proteinG: 0, carbsG: 0, fatG: 0 };
  it("rejects NaN and Infinity", () => {
    expect(() => computeRecipe([{ grams: Number.NaN, per100g: water }])).toThrow(RecipeError);
    expect(() => computeRecipe([{ grams: 1, per100g: { ...water, kcal: Infinity } }])).toThrow(
      /kcal must be/,
    );
    expect(() => computeRecipe([{ grams: 1, per100g: water }], Number.NaN)).toThrow(/cooked yield/);
  });
  it("explains how to fix a yield heavier than the ingredients", () => {
    expect(() => computeRecipe([{ grams: 100, per100g: water }], 150)).toThrow(
      /list absorbed water as an ingredient/,
    );
  });
  it("tolerates floating-point sums equal to the yield", () => {
    const lines = [0.1, 0.2].map((grams) => ({ grams, per100g: water }));
    expect(computeRecipe(lines, 0.3).yieldG).toBe(0.3);
  });
});

describe("nutrientsForGrams", () => {
  it("scales and rounds a portion", () => {
    expect(
      nutrientsForGrams(
        { kcal: 183, proteinG: 2.98, carbsG: 38.87, fatG: 0.71, sodiumMg: 292.7 },
        120,
      ),
    ).toEqual({
      kcal: 219.6,
      proteinG: 3.58,
      carbsG: 46.64,
      fatG: 0.85,
      sodiumMg: 351.2,
    });
  });
  it("rejects negative grams", () => {
    expect(() => nutrientsForGrams({ kcal: 1, proteinG: 0, carbsG: 0, fatG: 0 }, -1)).toThrow(
      RecipeError,
    );
  });
});
