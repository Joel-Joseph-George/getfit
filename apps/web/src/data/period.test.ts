import { expect, it } from "vitest";
import type { CalendarDay } from "./calendar.ts";
import { compareMonth, compareWeek } from "./period.ts";
import type { SessionSummary } from "./workouts.ts";

// A Friday; its week starts on Monday 21 December.
const TODAY = "2026-12-25";
const WEEK = "2026-12-21";
const eaten = (date: string, kcal: number): Pick<CalendarDay, "food"> => ({
  food: {
    date,
    entries: 1,
    total: { kcal, protein_g: kcal / 20, carbs_g: 0, fat_g: 0, fibre_g: 0 },
  },
});
const workout = (sets: number, volume_kg: number) =>
  ({ exercises: 1, sets, volume_kg }) as SessionSummary;
const asMap = (days: Record<string, Partial<CalendarDay>>) =>
  new Map(Object.entries(days).map(([date, d]) => [date, { workouts: [], ...d }]));
const numbers = (days: Record<string, Partial<CalendarDay>>, start = WEEK) =>
  compareWeek(asMap(days), start, TODAY).now;

it("has nothing to say about an empty week", () => {
  expect(numbers({})).toEqual({
    food: undefined,
    foodDays: 0,
    workouts: 0,
    sets: 0,
    volume_kg: 0,
    weight_kg: undefined,
    steps: undefined,
  });
});

it("averages the days that have something, and leaves today's food and steps out", () => {
  const week = numbers({
    "2026-12-21": { ...eaten("2026-12-21", 2000), steps: 8000, weight_kg: 77 },
    "2026-12-23": { ...eaten("2026-12-23", 1500), steps: 6000 },
    // Today: a weight is done once it's logged, the rest isn't over.
    "2026-12-25": { ...eaten("2026-12-25", 300), steps: 100, weight_kg: 76 },
  });
  expect(week).toMatchObject({ foodDays: 2, steps: 7000, weight_kg: 76.5 });
  expect(week.food).toMatchObject({ kcal: 1750, protein_g: 87.5 });
});

it("adds up workouts, today's and two on a day included", () => {
  expect(
    numbers({
      "2026-12-22": { workouts: [workout(9, 2500), workout(3, 500)] },
      "2026-12-25": { workouts: [workout(5, 1000)] },
    }),
  ).toMatchObject({ workouts: 3, sets: 17, volume_kg: 4000 });
});

it("counts Monday to Sunday only", () => {
  const days = {
    "2026-12-13": { weight_kg: 90 },
    "2026-12-14": { weight_kg: 78 },
    "2026-12-20": { weight_kg: 77 },
    "2026-12-21": { weight_kg: 60 },
  };
  expect(numbers(days, "2026-12-14").weight_kg).toBe(77.5);
});

it("compares a week with the whole one before, on any day", () => {
  const { before, beforeSoFar, until, end } = compareWeek(
    asMap({ "2026-12-20": { workouts: [workout(3, 500)] } }),
    WEEK,
    "2026-12-22",
  );
  expect(beforeSoFar).toBe(before);
  expect(before.workouts).toBe(1);
  expect(until).toBeUndefined();
  expect(end).toBe("2026-12-27");
});

const training = asMap({
  "2026-11-01": { workouts: [workout(3, 500)], weight_kg: 78 },
  "2026-11-12": { workouts: [workout(3, 500)] },
  "2026-11-13": { workouts: [workout(3, 500)] },
  "2026-11-30": { workouts: [workout(3, 500)], weight_kg: 77 },
  "2026-12-01": { workouts: [workout(3, 500)], weight_kg: 76 },
  "2026-12-31": { workouts: [workout(3, 500)] },
  "2027-01-01": { workouts: [workout(3, 500)] },
});

it("compares a running month's totals with the same days of the one before", () => {
  const month = compareMonth(training, "2026-12-01", "2026-12-12");
  expect(month.now).toMatchObject({ workouts: 1, weight_kg: 76 });
  expect(month.beforeSoFar.workouts).toBe(2);
  expect(month.until).toBe("12 Nov");
  // Averages are of the whole month.
  expect(month.before).toMatchObject({ workouts: 4, weight_kg: 77.5 });
  expect(month.end).toBe("2026-12-31");
});

it("compares whole months once this one is over, or longer than the one before", () => {
  for (const today of ["2026-12-30", "2026-12-31", "2027-01-05"]) {
    const month = compareMonth(training, "2026-12-01", today);
    expect(month.until, today).toBeUndefined();
    expect(month.beforeSoFar.workouts, today).toBe(4);
  }
  expect(compareMonth(training, "2026-12-01", "2027-01-05").now.workouts).toBe(2);
  // Across the new year, with the year in its name.
  expect(compareMonth(training, "2027-01-01", "2027-01-05").until).toBe("5 Dec 2026");
});
