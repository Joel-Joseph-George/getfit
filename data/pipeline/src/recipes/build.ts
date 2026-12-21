import {
  CATALOG_SCHEMA_VERSION,
  computeRecipe,
  formatPath,
  RecipeError,
  roundTo,
  type Catalog,
  type CatalogInput,
  type Food,
  type Issue,
} from "@getfit/catalog";
import { CollectionFile, RecipeFile } from "./format.ts";

type FoodInput = CatalogInput["foods"][number];
type RecipeInput = CatalogInput["recipes"][number];

export interface RecipeSource {
  /** File name without extension; becomes the dish slug. */
  name: string;
  data: unknown;
}

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

/**
 * Builds a catalog part from a collection of recipe files. Ingredients are
 * looked up in `dependencies` (the other catalog parts). Every problem is
 * collected, so one run reports all broken files.
 */
export function buildCollection(input: {
  collection: unknown;
  recipes: readonly RecipeSource[];
  dependencies: readonly Catalog[];
}): { catalog: CatalogInput; errors: Issue[] } {
  const errors: Issue[] = [];
  const collection = CollectionFile.safeParse(input.collection);
  const empty: CatalogInput = {
    schemaVersion: CATALOG_SCHEMA_VERSION,
    sources: [],
    muscles: [],
    exercises: [],
    foods: [],
    recipes: [],
  };
  if (!collection.success) {
    for (const i of collection.error.issues) {
      errors.push({ path: `collection.yaml:${formatPath(i.path)}`, message: i.message });
    }
    return { catalog: empty, errors };
  }
  const { source, foodPrefix, cuisine } = collection.data;
  const known = new Map<string, Food>(
    input.dependencies.flatMap((d) => d.foods.map((f) => [f.id, f])),
  );
  const foods: FoodInput[] = [];
  const recipes: RecipeInput[] = [];

  for (const file of [...input.recipes].sort((a, b) => a.name.localeCompare(b.name))) {
    const at = (path: PropertyKey[] = []) =>
      `${file.name}.yaml${path.length ? `:${formatPath(path)}` : ""}`;
    if (!SLUG.test(file.name)) {
      errors.push({ path: at(), message: "file name must be a lowercase slug, e.g. puttu.yaml" });
      continue;
    }
    const parsed = RecipeFile.safeParse(file.data);
    if (!parsed.success) {
      for (const i of parsed.error.issues) errors.push({ path: at(i.path), message: i.message });
      continue;
    }
    const r = parsed.data;

    const unknown = r.ingredients.flatMap((ing, j) => (known.has(ing.food) ? [] : [j]));
    for (const j of unknown) {
      errors.push({
        path: at(["ingredients", j, "food"]),
        message: `unknown food "${r.ingredients[j]!.food}"`,
      });
    }
    if (unknown.length > 0) continue;

    let result;
    try {
      result = computeRecipe(
        r.ingredients.map((ing) => ({ per100g: known.get(ing.food)!.per100g, grams: ing.grams })),
        r.cookedYieldG,
      );
    } catch (err) {
      if (!(err instanceof RecipeError)) throw err;
      errors.push({ path: at(), message: err.message });
      continue;
    }

    const defaults = r.portions.filter((p) => p.default).length;
    if (defaults > 1)
      errors.push({
        path: at(["portions"]),
        message: `${defaults} default portions; at most 1 allowed`,
      });
    // A logging unit other than the default must say where its weight comes from.
    r.portions.forEach((p, j) => {
      if (!p.default && !p.note)
        errors.push({
          path: at(["portions", j, "note"]),
          message: `portion "${p.id}" needs a note saying where its weight comes from`,
        });
    });
    const foodId = `food:${foodPrefix}:${file.name}`;
    const recipeId = `recipe:${foodPrefix}-${file.name}`;
    const ref = `Amounts from "${r.reference.title}" (${r.reference.url})`;
    foods.push({
      id: foodId,
      name: r.name,
      ...(r.nameMl ? { nameMl: r.nameMl } : {}),
      aliases: r.aliases,
      kind: "dish",
      cuisine,
      category: r.category,
      per100g: result.per100g,
      portions: r.portions.map((p) => ({
        id: p.id,
        label: p.label,
        grams: p.grams ?? roundTo(result.yieldG / p.count!, 1),
        isDefault: p.default,
        ...(p.note ? { note: p.note } : {}),
      })),
      recipe: recipeId,
      notes: `Nutrition computed from the recipe's ingredients. ${ref}.${r.notes ? ` ${r.notes}` : ""}`,
      source: { source: source.id, id: file.name },
    });
    recipes.push({
      id: recipeId,
      food: foodId,
      ingredients: r.ingredients.map((ing) => ({
        food: ing.food,
        grams: ing.grams,
        ...(ing.note ? { note: ing.note } : {}),
      })),
      ...(r.cookedYieldG !== undefined ? { cookedYieldG: r.cookedYieldG } : {}),
      notes: ref,
      source: { source: source.id, id: file.name },
    });
  }

  return { catalog: { ...empty, sources: [source], foods, recipes }, errors };
}
