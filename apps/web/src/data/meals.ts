import { MIN_SLOT_KCAL, type SlotGoal } from "../lib/targets.ts";
import type { GritleafDB, Profile } from "./db.ts";
import { createRepo, type RepoOptions } from "./repo.ts";

/** Changing the day's meals (#102): their names, order and share of the day goal. */

export const MAX_MEALS = 12;
export const MAX_MEAL_NAME = 30;

/** A meal as edited; `was` is the name it had before, if it isn't new. */
export interface EditedMeal extends SlotGoal {
  was?: string | undefined;
}

/** What's wrong with the list, or undefined when it can be saved. */
export function mealsProblem(meals: readonly EditedMeal[], dayKcal: number): string | undefined {
  if (meals.length === 0) return "Keep at least one meal.";
  if (meals.length > MAX_MEALS) return `Up to ${MAX_MEALS} meals.`;
  const names = meals.map((m) => m.name.trim());
  if (names.includes("")) return "Give every meal a name.";
  if (names.some((n) => n.length > MAX_MEAL_NAME))
    return `Meal names: up to ${MAX_MEAL_NAME} characters.`;
  const twice = names.find(
    (n, i) => names.findIndex((x) => x.toLowerCase() === n.toLowerCase()) !== i,
  );
  if (twice) return `Two meals are called ${twice}. Give one another name.`;
  if (meals.some((m) => !(Number.isInteger(m.kcal) && m.kcal >= MIN_SLOT_KCAL)))
    return `Give every meal at least ${MIN_SLOT_KCAL} kcal, in whole numbers.`;
  if (meals.reduce((a, m) => a + m.kcal, 0) !== dayKcal)
    return "The meals don't add up to your day goal.";
  return undefined;
}

/**
 * Adds `diff` kcal evenly to the meals (or takes it, when negative), leaving out
 * the one at `keep` unless the others can't take it all.
 */
export function spreadKcal(kcals: readonly number[], diff: number, keep?: number): number[] {
  const result = [...kcals];
  let left = diff;
  for (const who of [result.map((_, i) => i).filter((i) => i !== keep), result.map((_, i) => i)]) {
    let moved = true;
    while (left !== 0 && moved) {
      moved = false;
      for (const i of who) {
        const step =
          left > 0 ? Math.min(10, left) : -Math.min(10, -left, result[i]! - MIN_SLOT_KCAL);
        if (left === 0 || step === 0) continue;
        result[i]! += step;
        left -= step;
        moved = true;
      }
    }
  }
  return result;
}

/**
 * Saves the meals. Food logged under a renamed meal moves along with it, so
 * "Copy yesterday's lunch" and the meal's usual foods keep working; so do days it
 * was skipped. Food of a removed meal keeps its old name. All of it is saved, or nothing.
 */
export async function saveMeals(
  db: GritleafDB,
  profile: Profile,
  meals: readonly EditedMeal[],
  dayKcal: number,
  options: RepoOptions = {},
): Promise<void> {
  const problem = mealsProblem(meals, dayKcal);
  if (problem) throw new Error(problem);
  if (!profile.macro_targets) throw new Error("No day goal yet");
  const targets = profile.macro_targets;
  const renamed = new Map(
    meals.flatMap((m) => (m.was && m.was !== m.name.trim() ? [[m.was, m.name.trim()]] : [])) as [
      string,
      string,
    ][],
  );
  const logs = createRepo(db, "food_log", options);
  const skips = createRepo(db, "skipped_meal", options);
  await db.transaction("rw", db.profile, db.food_log, db.skipped_meal, db.outbox, async () => {
    await createRepo(db, "profile", options).update(profile.id, {
      meal_slots: meals.map((m) => ({ name: m.name.trim(), kcal: m.kcal })),
      ...(dayKcal !== targets.kcal && {
        macro_targets: { ...targets, kcal: dayKcal },
        targets_custom: true,
      }),
    });
    if (renamed.size === 0) return;
    // Read first, then write: with two names swapped, no entry is moved twice.
    const moving = (await logs.list()).filter((l) => renamed.has(l.meal));
    const skipped = (await skips.list()).filter((s) => renamed.has(s.meal));
    for (const l of moving) await logs.update(l.id, { meal: renamed.get(l.meal)! });
    for (const s of skipped) await skips.update(s.id, { meal: renamed.get(s.meal)! });
  });
}
