import { ageOn, bmr } from "../lib/targets.ts";
import type { Point } from "./body.ts";
import type { Profile } from "./db.ts";
import type { DayTotal } from "./food-log.ts";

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
  food: readonly DayTotal[],
): Energy {
  if (!sex || !birth_date || !height_cm || weight.length === 0) return { days: [], ready: false };
  const eatenOn = new Map(food.map((d) => [d.date, d.total.kcal]));
  const days = active.flatMap(({ date, value }) => {
    const eaten = eatenOn.get(date);
    if (eaten === undefined) return [];
    // The weight at that time; before the first one, that first one.
    const kg = (weight.findLast((w) => w.date <= date) ?? weight[0]!).value;
    const resting = bmr(sex, kg, height_cm, ageOn(birth_date, new Date(`${date}T12:00:00`)));
    return [{ date, eaten, burned: resting + value }];
  });
  return { days, ready: true };
}
