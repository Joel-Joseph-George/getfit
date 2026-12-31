import { addDays } from "../lib/dates.ts";
import type { CalendarDay } from "./calendar.ts";
import { averageDay } from "./food-log.ts";
import type { Macros } from "./foods.ts";

/** One week in numbers (#102), to read next to the week before. */
export interface WeekNumbers {
  /** The average day of those with food logged; today isn't over, so it doesn't count. */
  food: Required<Macros> | undefined;
  foodDays: number;
  workouts: number;
  sets: number;
  volume_kg: number;
  /** The average of the days with a weight. */
  weight_kg: number | undefined;
  /** The average day, without today. */
  steps: number | undefined;
}

const mean = (values: readonly number[]) =>
  values.length > 0 ? values.reduce((sum, v) => sum + v, 0) / values.length : undefined;

/** The seven days from `start`. */
export function weekNumbers(
  days: ReadonlyMap<string, CalendarDay>,
  start: string,
  today: string,
): WeekNumbers {
  const week = Array.from({ length: 7 }, (_, i) => addDays(start, i)).flatMap((date) => {
    const day = days.get(date);
    return day && date <= today ? [{ date, ...day }] : [];
  });
  const { average, averageDays } = averageDay(
    week.flatMap((d) => d.food ?? []),
    today,
  );
  const workouts = week.flatMap((d) => d.workouts);
  return {
    food: average,
    foodDays: averageDays,
    workouts: workouts.length,
    sets: workouts.reduce((sum, w) => sum + w.sets, 0),
    volume_kg: workouts.reduce((sum, w) => sum + w.volume_kg, 0),
    weight_kg: mean(week.flatMap((d) => d.weight_kg ?? [])),
    steps: mean(week.flatMap((d) => (d.date < today ? (d.steps ?? []) : []))),
  };
}
