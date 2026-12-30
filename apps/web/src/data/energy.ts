import { ageOn, bmr } from "../lib/targets.ts";
import type { Point } from "./body.ts";
import type { FoodLog, GritleafDB, Profile } from "./db.ts";
import { sumMacros } from "./foods.ts";
import { createRepo } from "./repo.ts";

/**
 * What was eaten next to what was burned (#46), by day. Burned is an estimate: resting
 * energy from the person's basics (`bmr`, with its source in targets.ts) plus the active
 * energy that Apple Health sent.
 */

export interface EnergyDay {
  date: string;
  eaten: number;
  burned: number;
}

export interface Energy {
  /** Days with both food and active energy, oldest first. */
  days: EnergyDay[];
  /** False when resting energy can't be worked out: a basic or any weight is missing. */
  ready: boolean;
}

export function energyDays(
  { sex, birth_date, height_cm }: Pick<Profile, "sex" | "birth_date" | "height_cm">,
  /** Oldest first, like `active`. */
  weight: readonly Point[],
  active: readonly Point[],
  logs: readonly Pick<FoodLog, "date" | "nutrition">[],
): Energy {
  if (!sex || !birth_date || !height_cm || weight.length === 0) return { days: [], ready: false };
  const food = new Map<string, FoodLog["nutrition"][]>();
  for (const { date, nutrition } of logs) food.set(date, [...(food.get(date) ?? []), nutrition]);
  const days = active.flatMap(({ date, value }) => {
    const eaten = food.get(date);
    if (!eaten) return [];
    // The weight at that time; before the first one, that first one.
    const kg = (weight.findLast((w) => w.date <= date) ?? weight[0]!).value;
    const resting = bmr(sex, kg, height_cm, ageOn(birth_date, new Date(`${date}T12:00:00`)));
    return [{ date, eaten: sumMacros(eaten).kcal, burned: resting + value }];
  });
  return { days, ready: true };
}

export async function loadEnergy(
  db: GritleafDB,
  weight: readonly Point[],
  active: readonly Point[],
): Promise<Energy> {
  // Most people have no active energy: no need to read their food then.
  if (active.length === 0) return { days: [], ready: false };
  const [[profile], logs] = await Promise.all([
    createRepo(db, "profile").list(),
    db.food_log.where("date").between(active[0]!.date, active.at(-1)!.date, true, true).toArray(),
  ]);
  return energyDays(
    profile ?? {},
    weight,
    active,
    logs.filter((l) => !l.deleted),
  );
}
