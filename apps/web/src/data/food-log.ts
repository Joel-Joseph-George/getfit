import type { FoodLog, GritleafDB, Profile } from "./db.ts";
import { macrosFor, sumMacros, type Amount, type LoggableFood, type Macros } from "./foods.ts";
import { createRepo, type RepoOptions } from "./repo.ts";
import { STARTER_SLOTS } from "../lib/targets.ts";
import { addDays, weekStart } from "../lib/dates.ts";
import { round2 } from "../lib/numbers.ts";

/** The food diary (#28): what was eaten, by day and meal slot. */

/** How far back Recent, Frequent and "usual" look. */
export const LOOK_BACK_DAYS = 90;
/** The most one entry can weigh: catches a slipped decimal, not a big meal. */
export const MAX_GRAMS = 5000;

export interface MealSlot {
  name: string;
  /** Undefined until the user has targets. */
  kcal?: number;
}

/** The user's meal slots, or the starter ones (without goals) before onboarding. */
export function mealSlots(profile: Pick<Profile, "meal_slots"> | undefined): MealSlot[] {
  return profile?.meal_slots?.length
    ? profile.meal_slots
    : STARTER_SLOTS.map(({ name }) => ({ name }));
}

/** Where an entry is in the diary. */
export type LogPlace = Pick<FoodLog, "date" | "meal">;

/** Food waiting to be logged. */
export interface PlateItem extends Amount {
  food: LoggableFood;
}

const inOrder = (a: FoodLog, b: FoodLog) => a.id.localeCompare(b.id);

/** The newest entry for each food, most recently eaten first. */
export function recentFoods(logs: readonly FoodLog[]): FoodLog[] {
  const seen = new Set<string>();
  return [...logs]
    .sort((a, b) => b.date.localeCompare(a.date) || inOrder(b, a))
    .filter((l) => !seen.has(l.food_id) && seen.add(l.food_id));
}

/** The newest entry for each food, most often eaten first (ties: most recent). */
export function frequentFoods(logs: readonly FoodLog[]): FoodLog[] {
  const count = new Map<string, number>();
  for (const l of logs) count.set(l.food_id, (count.get(l.food_id) ?? 0) + 1);
  return recentFoods(logs).sort((a, b) => count.get(b.food_id)! - count.get(a.food_id)!);
}

/** The last day before `date` when this meal was logged, with what was eaten. */
export function lastMeal(
  logs: readonly FoodLog[],
  meal: string,
  date: string,
): { date: string; items: FoodLog[] } | undefined {
  const past = logs.filter((l) => l.meal === meal && l.date < date);
  const day = past.reduce((latest, l) => (l.date > latest ? l.date : latest), "");
  return day ? { date: day, items: past.filter((l) => l.date === day).sort(inOrder) } : undefined;
}

export interface DayTotal {
  date: string;
  /** How many foods were logged. */
  entries: number;
  total: Required<Macros>;
}

/** Every day with food logged, oldest first. */
export function foodDays(logs: readonly FoodLog[]): DayTotal[] {
  const byDate = new Map<string, FoodLog["nutrition"][]>();
  for (const { date, nutrition } of logs) {
    const day = byDate.get(date);
    if (day) day.push(nutrition);
    else byDate.set(date, [nutrition]);
  }
  return [...byDate]
    .map(([date, eaten]) => ({ date, entries: eaten.length, total: sumMacros(eaten) }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * The average day. Only days with food logged count, and today doesn't: it isn't
 * over, so it would pull the average down.
 */
export function averageDay(
  days: readonly DayTotal[],
  today: string,
): { average: Required<Macros> | undefined; averageDays: number } {
  const full = days.filter((d) => d.entries > 0 && d.date < today);
  if (full.length === 0) return { average: undefined, averageDays: 0 };
  const sum = sumMacros(full.map((d) => d.total));
  const mean = (n: number) => round2(n / full.length);
  return {
    averageDays: full.length,
    average: {
      kcal: mean(sum.kcal),
      protein_g: mean(sum.protein_g),
      carbs_g: mean(sum.carbs_g),
      fat_g: mean(sum.fat_g),
      fibre_g: mean(sum.fibre_g),
    },
  };
}

/** The seven days from `start`, and the average day. */
export function weekSummary(
  logs: readonly FoodLog[],
  start: string,
  today: string,
): { days: DayTotal[]; average: Required<Macros> | undefined; averageDays: number } {
  const days = Array.from({ length: 7 }, (_, i): DayTotal => {
    const date = addDays(start, i);
    const eaten = logs.filter((l) => l.date === date);
    return { date, entries: eaten.length, total: sumMacros(eaten.map((l) => l.nutrition)) };
  });
  return { days, ...averageDay(days, today) };
}

export function checkGrams(grams: number): void {
  if (!(grams > 0 && grams <= MAX_GRAMS)) throw new Error(`Bad amount: ${grams} g`);
}

export function createFoodLog(db: GritleafDB, options: RepoOptions = {}) {
  const logs = createRepo(db, "food_log", options);

  async function between(from: string, to: string): Promise<FoodLog[]> {
    const rows = await db.food_log.where("date").between(from, to, true, true).toArray();
    return rows.filter((l) => !l.deleted).sort(inOrder);
  }

  return {
    /** Entries from one day up to and including another. */
    between,

    /** The whole diary, as days. */
    days: async () => foodDays((await db.food_log.toArray()).filter((l) => !l.deleted)),

    /** One day's entries, in the order they were logged. */
    day: (date: string) => between(date, date),

    /** The Monday-to-Sunday week that `date` is in. */
    week: (date: string) => between(weekStart(date), addDays(weekStart(date), 6)),

    /** Entries from the look-back window up to and including `date`. */
    upTo: (date: string) => between(addDays(date, -LOOK_BACK_DAYS), date),

    /**
     * Logs a whole plate to a meal: all of it or, if anything fails, none. The
     * nutrition is stored with each entry, so past days don't change when the
     * catalog does, and the diary opens without loading the catalog.
     */
    logPlate(date: string, meal: string, items: readonly PlateItem[]): Promise<FoodLog[]> {
      return db.transaction("rw", db.food_log, db.outbox, async () => {
        const saved: FoodLog[] = [];
        for (const { food, ...amount } of items) {
          checkGrams(amount.grams);
          saved.push(
            await logs.add({
              date,
              meal,
              food_id: food.id,
              name: food.name,
              nutrition: macrosFor(food.per100g, amount.grams),
              ...amount,
            }),
          );
        }
        return saved;
      });
    },

    /** Changes how much was eaten or what a quick entry says, and moves it if `place` is given. */
    async setAmount(
      id: string,
      food: LoggableFood,
      amount: Amount,
      place?: LogPlace,
    ): Promise<FoodLog> {
      checkGrams(amount.grams);
      // Explicit undefineds clear the old unit when switching to grams (hence the cast).
      return logs.update(id, {
        food_id: food.id,
        name: food.name,
        grams: amount.grams,
        portion_name: amount.portion_name,
        portion_count: amount.portion_count,
        nutrition: macrosFor(food.per100g, amount.grams),
        ...(place ? { date: place.date, meal: place.meal } : {}),
      } as Partial<FoodLog>);
    },

    remove: (id: string) => logs.remove(id),
  };
}

export type FoodDiary = ReturnType<typeof createFoodLog>;
