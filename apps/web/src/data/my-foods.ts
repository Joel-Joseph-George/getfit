import { computeRecipe, kcalFromMacros, kcalIsConsistent, type Nutrients } from "@getfit/catalog";
import { round2 } from "../lib/numbers.ts";
import type { CustomFood, CustomRecipe, GritleafDB, MacroTargets, RecipeIngredient } from "./db.ts";
import { MAX_GRAMS, type PlateItem } from "./food-log.ts";
import { amountOf, formatAmount, type LoggableFood, type Macros } from "./foods.ts";
import { createRepo, type RepoOptions } from "./repo.ts";

/**
 * Foods the user made (#29): their own numbers, or a recipe whose nutrition is
 * computed from its ingredients with the same calculator as the Kerala dishes.
 */

export const MAX_FOOD_NAME = 80;
export const MAX_UNIT_NAME = 30;
export const MAX_SERVINGS = 100;

// --- Custom foods ----------------------------------------------------------

/** What the form holds: values for 100 g, or for one portion of a known weight. */
export interface CustomFoodInput {
  name: string;
  values: Macros;
  /** The counted unit ("packet", 30 g), if it has one. */
  portion?: { label: string; grams: number };
  /** What `values` are for. "portion" needs a portion. */
  per: "100g" | "portion";
  /** Of a packaged food that was scanned. */
  barcode?: string;
}

const isAmount = (n: number) => Number.isFinite(n) && n >= 0;
const baseGrams = (f: CustomFoodInput) => (f.per === "portion" ? (f.portion?.grams ?? NaN) : 100);

/** What's wrong with a food, in words for the user; undefined when it can be saved. */
export function customFoodProblem(f: CustomFoodInput): string | undefined {
  if (!f.name.trim()) return "Give it a name.";
  if (f.portion || f.per === "portion") {
    if (!f.portion?.label.trim()) return "Name the portion, like piece or packet.";
    if (!(f.portion.grams > 0 && f.portion.grams <= MAX_GRAMS))
      return `Enter what one ${f.portion.label.trim()} weighs, up to ${MAX_GRAMS / 1000} kg.`;
  }
  const { kcal, protein_g, carbs_g, fat_g, fibre_g } = f.values;
  if (![kcal, protein_g, carbs_g, fat_g].every(isAmount))
    return "Enter calories, protein, carbs and fat. Use 0 if there is none.";
  if (fibre_g !== undefined && !isAmount(fibre_g)) return "Fibre must be a number, or left empty.";
  // Labels round to whole grams, so allow a little over.
  const base = baseGrams(f);
  if (protein_g + carbs_g + fat_g > base + 2 || (fibre_g ?? 0) > base + 2)
    return `The macros weigh more than the ${round2(base)} g they're for.`;
  // Pure fat is 9 kcal per gram; nothing has more.
  if (kcal > base * 9 + 20)
    return `That's more calories than ${round2(base)} g can have. Is it in kJ?`;
  return undefined;
}

/** A nudge, not an error: the calories don't fit the macros (a typo, or kJ for kcal). */
export function energyHint({
  kcal,
  protein_g,
  carbs_g,
  fat_g,
  fibre_g,
}: Macros): string | undefined {
  if (![kcal, protein_g, carbs_g, fat_g].every(isAmount)) return undefined;
  const implied = Math.round(kcalFromMacros(protein_g, carbs_g, fat_g, fibre_g));
  const macros = { proteinG: protein_g, carbsG: carbs_g, fatG: fat_g, fibreG: fibre_g };
  // Small amounts are all rounding.
  if (Math.abs(kcal - implied) <= 20 || kcalIsConsistent(kcal, macros, 0.25)) return undefined;
  return `These macros add up to about ${implied} kcal. Check the label if that looks off.`;
}

const scale = (m: Macros, by: number, round = (n: number) => n): Macros => ({
  kcal: round(m.kcal * by),
  protein_g: round(m.protein_g * by),
  carbs_g: round(m.carbs_g * by),
  fat_g: round(m.fat_g * by),
  ...(m.fibre_g !== undefined ? { fibre_g: round(m.fibre_g * by) } : {}),
});

/** The food as the form shows it: the numbers the user typed. */
export function customFoodInput(row: CustomFood): CustomFoodInput {
  const per = row.per ?? "100g";
  const by = per === "portion" && row.portion ? row.portion.grams / 100 : 1;
  return {
    name: row.name,
    per,
    values: scale(row.per_100g, by, round2),
    ...(row.portion ? { portion: row.portion } : {}),
    ...(row.barcode ? { barcode: row.barcode } : {}),
  };
}

function foodFromCustom(row: CustomFood): LoggableFood {
  return {
    id: row.id,
    name: row.name,
    per100g: row.per_100g,
    portions: row.portion ? [row.portion] : [],
    tag: "My food",
    origin: row.barcode
      ? `Barcode ${row.barcode}. Numbers from Open Food Facts or the pack, saved by you.`
      : "The numbers you entered.",
  };
}

// --- Recipes ---------------------------------------------------------------

export interface RecipeInput {
  name: string;
  servings: number;
  /** Weight of the finished dish, if it was weighed; else the ingredients' weight. */
  cooked_g?: number;
  ingredients: readonly PlateItem[];
}

const toNutrients = (m: Macros): Nutrients => ({
  kcal: m.kcal,
  proteinG: m.protein_g,
  carbsG: m.carbs_g,
  fatG: m.fat_g,
  ...(m.fibre_g !== undefined ? { fibreG: m.fibre_g } : {}),
});

export const rawWeight = (ingredients: readonly { grams: number }[]) =>
  round2(ingredients.reduce((t, i) => t + i.grams, 0));

/** What's wrong with a recipe, in words for the user; undefined when it can be saved. */
export function recipeProblem(r: RecipeInput): string | undefined {
  if (!r.name.trim()) return "Give it a name.";
  return recipeAmountsProblem(r);
}

/** The part of `recipeProblem` that nutrition depends on. */
function recipeAmountsProblem(r: Omit<RecipeInput, "name">): string | undefined {
  if (r.ingredients.length === 0) return "Add at least one ingredient.";
  if (!r.ingredients.every((i) => i.grams > 0 && i.grams <= MAX_GRAMS))
    return `Each ingredient can be up to ${MAX_GRAMS / 1000} kg.`;
  if (!(Number.isInteger(r.servings) && r.servings >= 1 && r.servings <= MAX_SERVINGS))
    return `Servings must be a whole number from 1 to ${MAX_SERVINGS}.`;
  const raw = rawWeight(r.ingredients);
  if (r.cooked_g !== undefined) {
    if (!(r.cooked_g > 0)) return "The cooked weight must be a number, or left empty.";
    if (r.cooked_g > raw)
      return `It can't weigh more than its ingredients (${raw} g). Add the water as an ingredient.`;
  }
  if ((r.cooked_g ?? raw) / r.servings > MAX_GRAMS)
    return `One serving can be up to ${MAX_GRAMS / 1000} kg. Add more servings.`;
  return undefined;
}

/** Nutrition per 100 g and the weight of one serving; undefined while the recipe isn't valid. */
export function recipeNutrition(
  r: Omit<RecipeInput, "name">,
): { per100g: Macros; servingG: number } | undefined {
  if (recipeAmountsProblem(r)) return undefined;
  const lines = r.ingredients.map((i) => ({
    per100g: toNutrients(i.food.per100g),
    grams: i.grams,
  }));
  const { per100g: n, yieldG } = computeRecipe(lines, r.cooked_g);
  return {
    per100g: {
      kcal: n.kcal,
      protein_g: n.proteinG,
      carbs_g: n.carbsG,
      fat_g: n.fatG,
      ...(n.fibreG !== undefined ? { fibre_g: n.fibreG } : {}),
    },
    servingG: round2(yieldG / r.servings),
  };
}

function foodFromRecipe(id: string, input: RecipeInput): LoggableFood | undefined {
  const nutrition = recipeNutrition(input);
  if (!nutrition) return undefined;
  const list = input.ingredients.map((i) => `${i.food.name} ${formatAmount({ grams: i.grams })}`);
  return {
    id,
    name: input.name,
    per100g: nutrition.per100g,
    portions: [{ label: "serving", grams: nutrition.servingG }],
    tag: "My recipe",
    origin: `Your recipe: ${list.join(", ")}.`,
  };
}

/** An ingredient as it was saved, for when its food is gone or the catalog isn't loaded. */
const ingredientFood = (row: RecipeIngredient): LoggableFood => ({
  id: row.food_id,
  name: row.name,
  per100g: row.per_100g,
  portions:
    row.portion_name && row.portion_count
      ? [{ label: row.portion_name, grams: row.grams / row.portion_count }]
      : [],
});

// --- Storage ---------------------------------------------------------------

export interface MyFood {
  kind: "food" | "recipe";
  food: LoggableFood;
}

/** Everything the user made, by id. */
export interface MyFoods {
  /** A–Z. */
  all: MyFood[];
  foods: Map<string, CustomFoodInput>;
  recipes: Map<string, RecipeInput>;
}

const words = (s: string) => s.toLowerCase().split(/\s+/).filter(Boolean);

/** The user's foods whose name has every word of the query. */
export function searchMyFoods(all: readonly MyFood[], query: string): LoggableFood[] {
  const wanted = words(query);
  return all
    .filter(({ food }) => wanted.every((w) => food.name.toLowerCase().includes(w)))
    .map(({ food }) => food);
}

export function createMyFoods(db: GritleafDB, options: RepoOptions = {}) {
  const foods = createRepo(db, "custom_food", options);
  const recipes = createRepo(db, "custom_recipe", options);
  const ingredients = createRepo(db, "recipe_ingredient", options);

  const ingredientsOf = async (recipeId: string) =>
    (await db.recipe_ingredient.where("recipe_id").equals(recipeId).toArray())
      .filter((i) => !i.deleted)
      .sort((a, b) => a.order - b.order);

  return {
    async list(): Promise<MyFoods> {
      const [foodRows, recipeRows, ingredientRows] = await Promise.all([
        foods.list(),
        recipes.list(),
        ingredients.list(),
      ]);
      const made = foodRows.map(foodFromCustom);
      const inputs = new Map(
        recipeRows.map((r): [string, RecipeInput] => [
          r.id,
          {
            name: r.name,
            servings: r.servings,
            ...(r.cooked_g !== undefined ? { cooked_g: r.cooked_g } : {}),
            ingredients: ingredientRows
              .filter((i) => i.recipe_id === r.id)
              .sort((a, b) => a.order - b.order)
              // The user's own food as it is now, so fixing a typo there fixes the recipe.
              .map((i) => ({
                food: made.find((f) => f.id === i.food_id) ?? ingredientFood(i),
                ...amountOf(i),
              })),
          },
        ]),
      );
      const all: MyFood[] = [
        ...made.map((food) => ({ kind: "food" as const, food })),
        ...[...inputs].flatMap(([id, input]) => {
          const food = foodFromRecipe(id, input);
          return food ? [{ kind: "recipe" as const, food }] : [];
        }),
      ];
      return {
        all: all.sort((a, b) => a.food.name.localeCompare(b.food.name)),
        foods: new Map(foodRows.map((r) => [r.id, customFoodInput(r)])),
        recipes: inputs,
      };
    },

    /** Creates a food, or replaces `id`. Throws if it isn't valid. */
    async saveFood(input: CustomFoodInput, id?: string): Promise<LoggableFood> {
      const problem = customFoodProblem(input);
      if (problem) throw new Error(problem);
      const fields = {
        name: input.name.trim(),
        // Not rounded, so per-portion numbers come back exactly as typed.
        per_100g: scale(input.values, 100 / baseGrams(input)) as MacroTargets,
        per: input.per,
        barcode: input.barcode,
        portion: input.portion && {
          label: input.portion.label.trim(),
          grams: input.portion.grams,
        },
      } as Omit<CustomFood, "id" | "user_id" | "created_at" | "updated_at" | "deleted">;
      return foodFromCustom(id ? await foods.update(id, fields) : await foods.add(fields));
    },

    /** Creates a recipe with its ingredients, or replaces `id`: all of it or none. */
    async saveRecipe(input: RecipeInput, id?: string): Promise<LoggableFood> {
      const problem = recipeProblem(input);
      if (problem) throw new Error(problem);
      const name = input.name.trim();
      const fields = {
        name,
        servings: input.servings,
        cooked_g: input.cooked_g,
      } as Pick<CustomRecipe, "name" | "servings" | "cooked_g">;
      const row = await db.transaction(
        "rw",
        db.custom_recipe,
        db.recipe_ingredient,
        db.outbox,
        async () => {
          const saved = id ? await recipes.update(id, fields) : await recipes.add(fields);
          for (const old of id ? await ingredientsOf(id) : []) await ingredients.remove(old.id);
          for (const [order, { food, ...amount }] of input.ingredients.entries())
            await ingredients.add({
              recipe_id: saved.id,
              food_id: food.id,
              name: food.name,
              per_100g: food.per100g,
              order,
              ...amountOf(amount),
            });
          return saved;
        },
      );
      return foodFromRecipe(row.id, { ...input, name })!;
    },

    /** Deletes a food or recipe. Past days and recipes keep their own copy of the numbers. */
    async remove(kind: MyFood["kind"], id: string): Promise<void> {
      if (kind === "food") {
        await foods.remove(id);
        return;
      }
      await db.transaction("rw", db.custom_recipe, db.recipe_ingredient, db.outbox, async () => {
        await recipes.remove(id);
        for (const i of await ingredientsOf(id)) await ingredients.remove(i.id);
      });
    },
  };
}

export type MyFoodStore = ReturnType<typeof createMyFoods>;
