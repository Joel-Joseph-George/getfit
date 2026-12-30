import "fake-indexeddb/auto";
import { expect, it } from "vitest";
import { openDb, type HealthDay } from "./db.ts";
import { loadHealth } from "./health.ts";

const day = (date: string, numbers: Partial<HealthDay>): HealthDay => ({
  id: date,
  user_id: "local",
  created_at: `${date}T10:00:00.000Z`,
  updated_at: `${date}T10:00:00.000Z`,
  deleted: false,
  date,
  ...numbers,
});

it("gives each number's days in order, without gaps filled in or removed days", async () => {
  const db = openDb("health-test");
  await db.health_day.bulkPut([
    day("2026-12-25", { steps: 9000, resting_hr: 61 }),
    day("2026-12-23", { steps: 4000 }),
    day("2026-12-24", { steps: 1, deleted: true }),
  ]);
  expect(await loadHealth(db)).toEqual({
    steps: [
      { date: "2026-12-23", value: 4000 },
      { date: "2026-12-25", value: 9000 },
    ],
    active_kcal: [],
    exercise_min: [],
    resting_hr: [{ date: "2026-12-25", value: 61 }],
  });
  await db.delete();
});
