import { addDays, daysBetween, monthStart, shortDate } from "../lib/dates.ts";
import type { CalendarDay } from "./calendar.ts";
import { averageDay } from "./food-log.ts";
import type { Macros } from "./foods.ts";

/** A week or a month in numbers (#102), to read next to the one before. */
export interface PeriodNumbers {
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

/** The days from `from` up to and including `to`. */
export function periodNumbers(
  days: ReadonlyMap<string, CalendarDay>,
  from: string,
  to: string,
  today: string,
): PeriodNumbers {
  const length = daysBetween(from, to) + 1;
  const period = Array.from({ length }, (_, i) => addDays(from, i)).flatMap((date) => {
    const day = days.get(date);
    return day && date <= today ? [{ date, ...day }] : [];
  });
  const { average, averageDays } = averageDay(
    period.flatMap((d) => d.food ?? []),
    today,
  );
  const workouts = period.flatMap((d) => d.workouts);
  return {
    food: average,
    foodDays: averageDays,
    workouts: workouts.length,
    sets: workouts.reduce((sum, w) => sum + w.sets, 0),
    volume_kg: workouts.reduce((sum, w) => sum + w.volume_kg, 0),
    weight_kg: mean(period.flatMap((d) => d.weight_kg ?? [])),
    steps: mean(period.flatMap((d) => (d.date < today ? (d.steps ?? []) : []))),
  };
}

/** The week or month from `start`, next to the one before it. */
export interface Comparison {
  now: PeriodNumbers;
  /** The whole one before: its averages can be compared at any time. */
  before: PeriodNumbers;
  /**
   * What was done by the same point of the one before, for totals: four workouts by the
   * 12th say nothing next to a full month's twelve.
   */
  beforeSoFar: PeriodNumbers;
  /** That point, like "12 Nov"; undefined when it's the whole one before. */
  until: string | undefined;
  /** The period's last day. */
  end: string;
}

export function compareWeek(
  days: ReadonlyMap<string, CalendarDay>,
  start: string,
  today: string,
): Comparison {
  const end = addDays(start, 6);
  const before = periodNumbers(days, addDays(start, -7), addDays(start, -1), today);
  return {
    now: periodNumbers(days, start, end, today),
    before,
    beforeSoFar: before,
    until: undefined,
    end,
  };
}

export function compareMonth(
  days: ReadonlyMap<string, CalendarDay>,
  start: string,
  today: string,
): Comparison {
  const end = addDays(monthStart(start, 1), -1);
  const [first, last] = [monthStart(start, -1), addDays(start, -1)];
  const before = periodNumbers(days, first, last, today);
  const same = addDays(first, daysBetween(start, today));
  // Months differ in length: the 30th and 31st compare with all of a shorter one.
  const running = today < end && same < last;
  return {
    now: periodNumbers(days, start, end, today),
    before,
    beforeSoFar: running ? periodNumbers(days, first, same, today) : before,
    until: running ? shortDate(same, today) : undefined,
    end,
  };
}
