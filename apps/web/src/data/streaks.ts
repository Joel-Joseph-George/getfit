import { daysBetween } from "../lib/dates.ts";
import type { GritleafDB } from "./db.ts";
import type { Trained } from "./training.ts";

/**
 * Streaks (#50), worked out from what's on this device. Food counts days in a row;
 * training counts weeks in a row (Monday to Sunday), because rest days are part of it.
 */

export interface Streak {
  /** Days or weeks in a row, up to now. The one that's still going on never breaks it. */
  now: number;
  longest: number;
  /** Whether today, or this week, already counts. */
  done: boolean;
}

export interface Streaks {
  food: Streak;
  training: Streak;
}

const A_MONDAY = "2000-01-03";
const dayNumber = (date: string) => daysBetween(A_MONDAY, date);
const weekNumber = (date: string) => Math.floor(dayNumber(date) / 7);

/** Dates in any order, repeats included; ones after today are planned, so they don't count yet. */
export function streak(dates: Iterable<string>, today: string, by: "day" | "week"): Streak {
  const toNumber = by === "day" ? dayNumber : weekNumber;
  const past = [...new Set(dates)].filter((d) => d <= today);
  const numbers = [...new Set(past.map(toNumber))].sort((a, b) => a - b);
  let run = 0;
  let longest = 0;
  numbers.forEach((n, i) => {
    run = numbers[i - 1] === n - 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
  });
  const current = toNumber(today);
  const last = numbers.at(-1);
  const alive = last !== undefined && last >= current - 1;
  return { now: alive ? run : 0, longest, done: last === current };
}

export async function loadStreaks(
  db: GritleafDB,
  workouts: readonly Trained[],
  today: string,
): Promise<Streaks> {
  const logs = await db.food_log.toArray();
  return {
    food: streak(
      logs.filter((l) => !l.deleted).map((l) => l.date),
      today,
      "day",
    ),
    training: streak(
      workouts.map((w) => w.date),
      today,
      "week",
    ),
  };
}
