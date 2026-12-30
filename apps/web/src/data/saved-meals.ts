import type { GritleafDB, SavedMeal } from "./db.ts";
import { checkGrams, type PlateItem } from "./food-log.ts";
import { amountOf } from "./foods.ts";
import { createRepo, type RepoOptions } from "./repo.ts";

/** Meals the user eats often (#102): chapati and a curry, on the plate in one tap. */

export const MAX_NAME = 60;

const sameName = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

export const findMeal = (meals: readonly SavedMeal[], name: string) =>
  meals.find((m) => sameName(m.name, name));

/** "Chapati + Kadala curry": a name to start with, from as many foods as fit. */
export function suggestName(items: readonly PlateItem[]): string {
  const [first = "", ...rest] = items.map((i) => i.food.name);
  return rest.reduce(
    (name, next) => (`${name} + ${next}`.length <= MAX_NAME ? `${name} + ${next}` : name),
    first.slice(0, MAX_NAME),
  );
}

/** Meals with every word of the query in their name or their foods' names. */
export function searchMeals(meals: readonly SavedMeal[], query: string): SavedMeal[] {
  const wanted = query.toLowerCase().split(/\s+/).filter(Boolean);
  return meals.filter((m) => {
    const text = [m.name, ...m.items.map((i) => i.name)].join(" ").toLowerCase();
    return wanted.every((w) => text.includes(w));
  });
}

/** A meal's foods as they were when it was saved. */
export const itemsOf = (meal: SavedMeal): PlateItem[] =>
  meal.items.map((i) => ({
    food: {
      id: i.food_id,
      name: i.name,
      per100g: i.per_100g,
      portions:
        i.portion_name && i.portion_count
          ? [{ label: i.portion_name, grams: i.grams / i.portion_count }]
          : [],
    },
    ...amountOf(i),
  }));

export function createSavedMeals(db: GritleafDB, options: RepoOptions = {}) {
  const repo = createRepo(db, "saved_meal", options);
  const list = async () => (await repo.list()).sort((a, b) => a.name.localeCompare(b.name));
  return {
    /** A–Z. */
    list,

    /** Saves a plate. A meal with the same name is replaced: that's how to change one. */
    save(name: string, plate: readonly PlateItem[]): Promise<SavedMeal> {
      const fields = {
        name: name.trim(),
        items: plate.map(({ food, ...amount }) => ({
          food_id: food.id,
          name: food.name,
          per_100g: food.per100g,
          ...amountOf(amount),
        })),
      };
      return db.transaction("rw", db.saved_meal, db.outbox, async () => {
        if (!fields.name || fields.name.length > MAX_NAME) throw new Error("Bad meal name");
        if (fields.items.length === 0) throw new Error("A meal needs a food");
        for (const { grams } of fields.items) checkGrams(grams);
        const old = findMeal(await list(), fields.name);
        return old ? repo.update(old.id, fields) : repo.add(fields);
      });
    },

    remove: (id: string) => repo.remove(id),
  };
}

export type SavedMeals = ReturnType<typeof createSavedMeals>;
