import { round2 } from "../lib/numbers.ts";
import type { PlateItem } from "./food-log.ts";
import { QUICK_UNIT, type LoggableFood, type Macros } from "./foods.ts";

/**
 * Quick calories (#102): a meal logged as only its numbers, for food nobody can look up.
 * It's stored like any food, so the diary, sync, backups and saved meals need nothing new:
 * one "quick entry" stands for 100 g, which makes its per-100 g values the numbers typed.
 */

export const QUICK_NAME = "Quick calories";
export const MAX_QUICK_NAME = 60;
/** Enough for any one meal, tight enough to catch a typo. */
const MAX_KCAL = 5000;
const MAX_MACRO_G = 500;

export interface QuickInput {
  /** May be empty. */
  name: string;
  kcal: number;
  /** Undefined when the person doesn't know. */
  protein_g: number | undefined;
  carbs_g: number | undefined;
  fat_g: number | undefined;
}

export const isQuick = (food: Pick<LoggableFood, "id">) => food.id.startsWith("quick:");
/** Without a name there's nothing to recognise it by, so it isn't offered again. */
export const isNameless = (name: string) => name === QUICK_NAME;

/** What's wrong with what was typed, in words for the user. */
export function quickProblem(q: QuickInput): string | undefined {
  if (!(q.kcal >= 1 && q.kcal <= MAX_KCAL))
    return `Enter the calories, up to ${MAX_KCAL.toLocaleString("en-GB")}.`;
  for (const [name, grams] of [
    ["Protein", q.protein_g],
    ["Carbs", q.carbs_g],
    ["Fat", q.fat_g],
  ] as const)
    if (grams !== undefined && !(grams >= 0 && grams <= MAX_MACRO_G))
      return `${name} should be from 0 to ${MAX_MACRO_G} g, or empty.`;
  return undefined;
}

export function quickItem(q: QuickInput): PlateItem {
  const name = q.name.trim().slice(0, MAX_QUICK_NAME) || QUICK_NAME;
  const per100g: Macros = {
    kcal: round2(q.kcal),
    protein_g: round2(q.protein_g ?? 0),
    carbs_g: round2(q.carbs_g ?? 0),
    fat_g: round2(q.fat_g ?? 0),
  };
  return {
    food: {
      // The same name is the same food, so Recent lists it once, with its newest numbers.
      id: `quick:${isNameless(name) ? crypto.randomUUID() : name.toLowerCase()}`,
      name,
      per100g,
      portions: [{ label: QUICK_UNIT, grams: 100 }],
    },
    grams: 100,
    portion_name: QUICK_UNIT,
    portion_count: 1,
  };
}
