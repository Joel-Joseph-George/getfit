/**
 * Catalog validation: schema parsing plus the cross-reference rules a schema
 * alone can't express (unique ids, links that must exist, recipe cycles,
 * physically impossible nutrition).
 *
 * Never throws for bad input: every problem is returned as a structured
 * issue so the pipeline can report all of them at once.
 */
import type { z } from "zod";
import { kcalIsConsistent } from "./nutrition.ts";
import { Catalog, type Food } from "./schema.ts";

export interface Issue {
  /** Location, e.g. `foods[3].per100g.kcal` or `recipes[recipe:puttu].ingredients[0].food`. */
  path: string;
  message: string;
}

export type ValidationResult =
  | { ok: true; catalog: Catalog; warnings: Issue[] }
  | { ok: false; errors: Issue[]; warnings: Issue[] };

/** Max grams of macros + fibre per 100 g before we call a row impossible (rounding slack). */
const MAX_MACRO_GRAMS_PER_100G = 101;

export function formatPath(path: readonly PropertyKey[]): string {
  let out = "";
  for (const key of path) {
    if (typeof key === "number") out += `[${key}]`;
    else out += out ? `.${String(key)}` : String(key);
  }
  return out || "(root)";
}

function schemaIssues(error: z.ZodError): Issue[] {
  return error.issues.map((i) => ({ path: formatPath(i.path), message: i.message }));
}

/** Records each id once; reports duplicates. */
function indexById<T extends { id: string }>(
  items: readonly T[],
  collection: string,
  errors: Issue[],
): Map<string, T> {
  const map = new Map<string, T>();
  items.forEach((item, i) => {
    if (map.has(item.id)) {
      errors.push({ path: `${collection}[${i}].id`, message: `duplicate id "${item.id}"` });
    } else {
      map.set(item.id, item);
    }
  });
  return map;
}

/** Finds a recipe cycle reachable from `start` (dish → ingredient → … → dish). */
function findCycle(
  start: string,
  recipeOfFood: ReadonlyMap<string, readonly string[]>,
): string[] | undefined {
  const stack: string[] = [];
  const onStack = new Set<string>();
  const done = new Set<string>();

  const visit = (food: string): string[] | undefined => {
    if (onStack.has(food)) return [...stack.slice(stack.indexOf(food)), food];
    if (done.has(food)) return undefined;
    stack.push(food);
    onStack.add(food);
    for (const next of recipeOfFood.get(food) ?? []) {
      const cycle = visit(next);
      if (cycle) return cycle;
    }
    stack.pop();
    onStack.delete(food);
    done.add(food);
    return undefined;
  };

  return visit(start);
}

export function validateCatalog(input: unknown): ValidationResult {
  const parsed = Catalog.safeParse(input);
  if (!parsed.success) {
    return { ok: false, errors: schemaIssues(parsed.error), warnings: [] };
  }
  const catalog = parsed.data;
  const errors: Issue[] = [];
  const warnings: Issue[] = [];

  const sources = indexById(catalog.sources, "sources", errors);
  const muscles = indexById(catalog.muscles, "muscles", errors);
  indexById(catalog.exercises, "exercises", errors);
  const foods = indexById(catalog.foods, "foods", errors);
  const recipes = indexById(catalog.recipes, "recipes", errors);

  const checkSource = (path: string, source: string) => {
    if (!sources.has(source)) errors.push({ path, message: `unknown source "${source}"` });
  };

  // Exercises -------------------------------------------------------------
  catalog.exercises.forEach((ex, i) => {
    const at = `exercises[${ex.id}]`;
    checkSource(`${at}.source.source`, ex.source.source);
    for (const [field, list] of [
      ["primaryMuscles", ex.primaryMuscles],
      ["secondaryMuscles", ex.secondaryMuscles],
    ] as const) {
      const seen = new Set<string>();
      list.forEach((m, j) => {
        if (!muscles.has(m))
          errors.push({ path: `${at}.${field}[${j}]`, message: `unknown muscle "${m}"` });
        if (seen.has(m))
          errors.push({ path: `${at}.${field}[${j}]`, message: `muscle "${m}" listed twice` });
        seen.add(m);
      });
    }
    for (const m of ex.secondaryMuscles) {
      if (ex.primaryMuscles.includes(m)) {
        errors.push({
          path: `${at}.secondaryMuscles`,
          message: `"${m}" is both primary and secondary`,
        });
      }
    }
    if (ex.images.length === 0) {
      warnings.push({ path: `exercises[${i}]`, message: `"${ex.name}" has no images` });
    }
  });

  // Foods -----------------------------------------------------------------
  const checkFood = (food: Food) => {
    const at = `foods[${food.id}]`;
    checkSource(`${at}.source.source`, food.source.source);

    const n = food.per100g;
    const macroGrams = n.proteinG + n.carbsG + n.fatG + (n.fibreG ?? 0);
    if (macroGrams > MAX_MACRO_GRAMS_PER_100G) {
      errors.push({
        path: `${at}.per100g`,
        message: `protein + carbs + fat + fibre = ${macroGrams.toFixed(1)} g, more than 100 g per 100 g`,
      });
    }
    if (!kcalIsConsistent(n.kcal, n.proteinG, n.carbsG, n.fatG)) {
      warnings.push({
        path: `${at}.per100g.kcal`,
        message: `${n.kcal} kcal differs >15% from macros (${(n.proteinG * 4 + n.carbsG * 4 + n.fatG * 9).toFixed(0)} kcal)`,
      });
    }

    const portionIds = new Set<string>();
    let defaults = 0;
    food.portions.forEach((p, j) => {
      if (portionIds.has(p.id))
        errors.push({ path: `${at}.portions[${j}].id`, message: `duplicate portion "${p.id}"` });
      portionIds.add(p.id);
      if (p.isDefault) defaults++;
    });
    if (defaults > 1)
      errors.push({
        path: `${at}.portions`,
        message: `${defaults} default portions; at most 1 allowed`,
      });
    if (food.kind === "dish" && food.portions.length === 0) {
      warnings.push({
        path: `${at}.portions`,
        message: `dish "${food.name}" has no portions (only grams can be logged)`,
      });
    }

    if (food.recipe !== undefined) {
      const recipe = recipes.get(food.recipe);
      if (!recipe)
        errors.push({ path: `${at}.recipe`, message: `unknown recipe "${food.recipe}"` });
      else if (recipe.food !== food.id) {
        errors.push({
          path: `${at}.recipe`,
          message: `recipe "${recipe.id}" belongs to "${recipe.food}"`,
        });
      }
    }
  };
  catalog.foods.forEach(checkFood);

  // Recipes ---------------------------------------------------------------
  const recipeOfFood = new Map<string, string[]>();
  catalog.recipes.forEach((recipe) => {
    const at = `recipes[${recipe.id}]`;
    checkSource(`${at}.source.source`, recipe.source.source);
    const dish = foods.get(recipe.food);
    if (!dish) {
      errors.push({ path: `${at}.food`, message: `unknown food "${recipe.food}"` });
    } else {
      if (dish.kind !== "dish")
        errors.push({ path: `${at}.food`, message: `"${dish.id}" is a ${dish.kind}, not a dish` });
      if (dish.recipe !== recipe.id) {
        errors.push({
          path: `${at}.food`,
          message: `food "${dish.id}" does not point back to this recipe`,
        });
      }
    }
    recipe.ingredients.forEach((ing, j) => {
      if (!foods.has(ing.food)) {
        errors.push({
          path: `${at}.ingredients[${j}].food`,
          message: `unknown food "${ing.food}"`,
        });
      }
    });
    recipeOfFood.set(
      recipe.food,
      recipe.ingredients.map((i) => i.food),
    );
  });

  const reported = new Set<string>();
  for (const dish of recipeOfFood.keys()) {
    const cycle = findCycle(dish, recipeOfFood);
    if (cycle) {
      const key = [...new Set(cycle)].sort().join("|");
      if (!reported.has(key)) {
        reported.add(key);
        errors.push({ path: `recipes[${dish}]`, message: `recipe cycle: ${cycle.join(" → ")}` });
      }
    }
  }

  return errors.length > 0 ? { ok: false, errors, warnings } : { ok: true, catalog, warnings };
}
