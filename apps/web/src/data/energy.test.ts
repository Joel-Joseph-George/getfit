import { expect, it } from "vitest";
import { energyDays } from "./energy.ts";

const basics = { sex: "male", birth_date: "1996-12-24", height_cm: 180 } as const;
const ate = (date: string, kcal: number) => ({
  date,
  nutrition: { kcal, protein_g: 0, carbs_g: 0, fat_g: 0 },
});

it("adds active energy to resting energy, with the weight and age of that day", () => {
  const weight = [
    { date: "2026-12-22", value: 80 },
    { date: "2026-12-24", value: 78 },
  ];
  const active = [
    { date: "2026-12-20", value: 300 },
    { date: "2026-12-23", value: 400 },
    { date: "2026-12-24", value: 500 },
  ];
  const logs = [
    ate("2026-12-20", 2000),
    ate("2026-12-23", 1500),
    ate("2026-12-23", 700),
    ate("2026-12-24", 1800),
  ];
  // Mifflin-St Jeor by hand: 10 × kg + 6.25 × 180 − 5 × age + 5.
  expect(energyDays(basics, weight, active, logs)).toEqual({
    ready: true,
    days: [
      { date: "2026-12-20", eaten: 2000, burned: 800 + 1125 - 145 + 5 + 300 },
      { date: "2026-12-23", eaten: 2200, burned: 800 + 1125 - 145 + 5 + 400 },
      // Lighter, and 30 that day.
      { date: "2026-12-24", eaten: 1800, burned: 780 + 1125 - 150 + 5 + 500 },
    ],
  });
});

it("leaves out days that miss either side", () => {
  const { days } = energyDays(
    basics,
    [{ date: "2026-12-01", value: 80 }],
    [{ date: "2026-12-20", value: 300 }],
    [ate("2026-12-21", 2000)],
  );
  expect(days).toEqual([]);
});

it("isn't ready without a basic or a weight", () => {
  const weight = [{ date: "2026-12-01", value: 80 }];
  const none = { days: [], ready: false };
  expect(energyDays(basics, [], [], [])).toEqual(none);
  for (const missing of ["sex", "birth_date", "height_cm"])
    expect(energyDays({ ...basics, [missing]: undefined }, weight, [], [])).toEqual(none);
});
