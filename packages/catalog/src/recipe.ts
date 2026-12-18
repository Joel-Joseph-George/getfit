/**
 * Recipe nutrition: turns ingredient weights into per-100 g values for the
 * cooked dish. The same rules are implemented in Rust (`crates/core/src/recipe.rs`)
 * for the Worker; both are tested against `test-vectors/recipe.json` so they
 * can never disagree.
 *
 * Rules:
 * - every ingredient contributes `per100g × grams / 100`;
 * - the dish weighs `cookedYieldG` (after water loss) or, if not given, the
 *   sum of the raw weights; a dish can't weigh more than its ingredients
 *   (list absorbed water as an ingredient);
 * - an optional nutrient (fibre, sugar, sodium) is reported only when every
 *   ingredient has it, because a missing value is unknown, not zero;
 * - kcal and sodium are rounded to 0.1, other grams to 0.01.
 */
import type { Nutrients } from "./schema.ts";

export interface RecipeLine {
  per100g: Nutrients;
  grams: number;
}

export type RecipeErrorCode =
  "no-ingredients" | "invalid-grams" | "invalid-nutrients" | "invalid-yield" | "yield-exceeds-raw";

export class RecipeError extends Error {
  override name = "RecipeError";
  constructor(
    readonly code: RecipeErrorCode,
    message: string,
  ) {
    super(message);
  }
}

export interface RecipeResult {
  per100g: Nutrients;
  /** Sum of raw ingredient weights. */
  rawG: number;
  /** Weight of the finished dish. */
  yieldG: number;
}

const REQUIRED = ["kcal", "proteinG", "carbsG", "fatG"] as const;
const OPTIONAL = ["fibreG", "sugarG", "sodiumMg"] as const;
const PLACES: Record<keyof Nutrients, number> = {
  kcal: 1,
  proteinG: 2,
  carbsG: 2,
  fatG: 2,
  fibreG: 2,
  sugarG: 2,
  sodiumMg: 1,
};

const isAmount = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0;
export const roundTo = (n: number, places: number) => Math.round(n * 10 ** places) / 10 ** places;

/** Nutrition for `grams` of a food, rounded like per-100 g values. */
export function nutrientsForGrams(per100g: Nutrients, grams: number): Nutrients {
  if (!isAmount(grams))
    throw new RecipeError("invalid-grams", `grams must be a non-negative number, got ${grams}`);
  const out: Partial<Record<keyof Nutrients, number>> = {};
  for (const key of [...REQUIRED, ...OPTIONAL]) {
    const v = per100g[key];
    if (v !== undefined) out[key] = roundTo((v * grams) / 100, PLACES[key]);
  }
  return out as Nutrients;
}

export function computeRecipe(lines: readonly RecipeLine[], cookedYieldG?: number): RecipeResult {
  if (lines.length === 0)
    throw new RecipeError("no-ingredients", "a recipe needs at least one ingredient");

  const totals: Record<keyof Nutrients, number> = {
    kcal: 0,
    proteinG: 0,
    carbsG: 0,
    fatG: 0,
    fibreG: 0,
    sugarG: 0,
    sodiumMg: 0,
  };
  const complete: Record<(typeof OPTIONAL)[number], boolean> = {
    fibreG: true,
    sugarG: true,
    sodiumMg: true,
  };
  let rawG = 0;

  lines.forEach((line, i) => {
    if (!isAmount(line.grams) || line.grams === 0) {
      throw new RecipeError(
        "invalid-grams",
        `ingredient ${i}: grams must be a positive number, got ${line.grams}`,
      );
    }
    for (const key of REQUIRED) {
      if (!isAmount(line.per100g[key])) {
        throw new RecipeError(
          "invalid-nutrients",
          `ingredient ${i}: ${key} must be a non-negative number`,
        );
      }
      totals[key] += (line.per100g[key] * line.grams) / 100;
    }
    for (const key of OPTIONAL) {
      const v = line.per100g[key];
      if (v === undefined) complete[key] = false;
      else if (!isAmount(v))
        throw new RecipeError(
          "invalid-nutrients",
          `ingredient ${i}: ${key} must be a non-negative number`,
        );
      else totals[key] += (v * line.grams) / 100;
    }
    rawG += line.grams;
  });

  const yieldG = cookedYieldG ?? rawG;
  if (!isAmount(yieldG) || yieldG === 0) {
    throw new RecipeError("invalid-yield", `cooked yield must be a positive number, got ${yieldG}`);
  }
  // Tiny slack for floating-point sums of decimal weights.
  if (yieldG > rawG + 1e-9) {
    throw new RecipeError(
      "yield-exceeds-raw",
      `cooked yield ${yieldG} g is more than the ${rawG} g of ingredients; list absorbed water as an ingredient`,
    );
  }

  const per100 = (key: keyof Nutrients) => roundTo((totals[key] * 100) / yieldG, PLACES[key]);
  const per100g: Nutrients = {
    kcal: per100("kcal"),
    proteinG: per100("proteinG"),
    carbsG: per100("carbsG"),
    fatG: per100("fatG"),
  };
  for (const key of OPTIONAL) if (complete[key]) per100g[key] = per100(key);
  return { per100g, rawG, yieldG };
}
