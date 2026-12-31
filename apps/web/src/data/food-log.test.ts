import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { openDb, type FoodLog, type GritleafDB } from "./db.ts";
import {
  createFoodLog,
  frequentFoods,
  lastMeal,
  MAX_GRAMS,
  mealSlots,
  recentFoods,
  weekSummary,
} from "./food-log.ts";
import type { LoggableFood } from "./foods.ts";
import { outboxEntries } from "./repo.ts";

let db: GritleafDB | undefined;
let n = 0;
afterEach(async () => {
  await db?.delete();
  db = undefined;
});
const setup = () => createFoodLog((db = openDb(`food-log-test-${n++}`)));

const food = (id: string, kcal = 100): LoggableFood => ({
  id,
  name: id,
  per100g: { kcal, protein_g: 1, carbs_g: 2, fat_g: 3 },
  portions: [{ label: "piece", grams: 50 }],
});
const log = (id: string, date: string, food_id: string, meal = "Lunch") =>
  ({ id, date, food_id, meal }) as FoodLog;

describe("mealSlots", () => {
  it("uses the user's slots, or the starter ones without goals", () => {
    const own = [{ name: "Brunch", kcal: 650 }];
    expect(mealSlots({ meal_slots: own })).toEqual(own);
    for (const p of [undefined, {}, { meal_slots: [] }]) {
      expect(mealSlots(p)).toHaveLength(5);
      expect(mealSlots(p)[0]).toEqual({ name: "Breakfast" });
    }
  });
});

describe("suggestions from past logs", () => {
  const logs = [
    log("1", "2026-12-20", "puttu", "Breakfast"),
    log("2", "2026-12-21", "rice"),
    log("3", "2026-12-23", "puttu", "Breakfast"),
    log("4", "2026-12-22", "sambar"),
    log("5", "2026-12-22", "rice"),
    log("6", "2026-12-23", "puttu"),
  ];
  const ids = (rows: FoodLog[]) => rows.map((r) => r.id);

  it("lists each food once, by last eaten or by how often", () => {
    expect(ids(recentFoods(logs))).toEqual(["6", "5", "4"]);
    expect(ids(frequentFoods(logs))).toEqual(["6", "5", "4"]);
    expect(ids(frequentFoods([...logs, log("7", "2026-12-24", "egg")]))).toEqual([
      "6",
      "5",
      "7",
      "4",
    ]);
  });

  it("finds the last time a meal was logged before the day", () => {
    const lunch = lastMeal(logs, "Lunch", "2026-12-23");
    expect(lunch?.date).toBe("2026-12-22");
    expect(ids(lunch!.items)).toEqual(["4", "5"]);
    expect(lastMeal(logs, "Dinner", "2026-12-23")).toBeUndefined();
    expect(lastMeal(logs, "Breakfast", "2026-12-20")).toBeUndefined();
  });
});

describe("days", () => {
  it("adds up each day of the diary, oldest first, without removed food", async () => {
    const diary = setup();
    const item = { food: food("rice"), grams: 100 };
    await diary.logPlate("2026-12-22", "Lunch", [item]);
    await diary.logPlate("2026-12-20", "Lunch", [item, item]);
    const [removed] = await diary.logPlate("2026-12-21", "Lunch", [item]);
    await diary.remove(removed!.id);
    expect((await diary.days()).map((d) => [d.date, d.entries, d.total.kcal])).toEqual([
      ["2026-12-20", 2, 200],
      ["2026-12-22", 1, 100],
    ]);
  });
});

describe("weekSummary", () => {
  const ate = (date: string, kcal: number, fibre?: number) =>
    ({
      ...log(date + kcal, date, "rice"),
      nutrition: {
        kcal,
        protein_g: kcal / 100,
        carbs_g: 0,
        fat_g: 0,
        ...(fibre === undefined ? {} : { fibre_g: fibre }),
      },
    }) as FoodLog;

  it("totals each day and averages the finished days that have food", () => {
    const week = weekSummary(
      [
        ate("2026-12-20", 9999), // The week before.
        ate("2026-12-21", 1000, 10),
        ate("2026-12-21", 500),
        ate("2026-12-23", 2000, 5),
        ate("2026-12-25", 100),
      ],
      "2026-12-21",
      "2026-12-25",
    );
    expect(week.days.map((d) => [d.date.slice(-2), d.entries, d.total.kcal])).toEqual([
      ["21", 2, 1500],
      ["22", 0, 0],
      ["23", 1, 2000],
      ["24", 0, 0],
      ["25", 1, 100],
      ["26", 0, 0],
      ["27", 0, 0],
    ]);
    expect(week.averageDays).toBe(2);
    expect(week.average).toEqual({
      kcal: 1750,
      protein_g: 17.5,
      carbs_g: 0,
      fat_g: 0,
      fibre_g: 7.5,
    });
  });

  it("has no average until a day is finished", () => {
    const week = weekSummary([ate("2026-12-25", 100)], "2026-12-21", "2026-12-25");
    expect(week).toMatchObject({ average: undefined, averageDays: 0 });
  });
});

describe("createFoodLog", () => {
  it("logs a plate with its nutrition and reads it back by day", async () => {
    const diary = setup();
    await diary.logPlate("2026-12-25", "Lunch", [
      { food: food("rice", 130), grams: 200 },
      { food: food("egg"), grams: 100, portion_name: "piece", portion_count: 2 },
    ]);
    const day = await diary.day("2026-12-25");
    expect(day).toMatchObject([
      { food_id: "rice", meal: "Lunch", grams: 200, nutrition: { kcal: 260 } },
      { food_id: "egg", portion_name: "piece", portion_count: 2, nutrition: { kcal: 100 } },
    ]);
    expect(await diary.day("2026-12-24")).toEqual([]);
    expect(await outboxEntries(db!)).toHaveLength(2);
  });

  it("logs all of a plate or none of it", async () => {
    const diary = setup();
    for (const grams of [0, -5, NaN, MAX_GRAMS + 1]) {
      await expect(
        diary.logPlate("2026-12-25", "Lunch", [
          { food: food("rice"), grams: 100 },
          { food: food("egg"), grams },
        ]),
      ).rejects.toThrow("Bad amount");
    }
    expect(await diary.day("2026-12-25")).toEqual([]);
    expect(await outboxEntries(db!)).toEqual([]);
  });

  it("changes an amount, clears the old unit and removes entries", async () => {
    const diary = setup();
    const egg = food("egg");
    const [row] = await diary.logPlate("2026-12-25", "Lunch", [
      { food: egg, grams: 50, portion_name: "piece", portion_count: 1 },
    ]);
    const changed = await diary.setAmount(row!.id, egg, { grams: 80 });
    expect(changed).toMatchObject({ grams: 80, nutrition: { kcal: 80 } });
    expect(changed.portion_name).toBeUndefined();
    expect(changed).toMatchObject({ date: "2026-12-25", meal: "Lunch" });
    await expect(diary.setAmount(row!.id, egg, { grams: 0 })).rejects.toThrow("Bad amount");
    await diary.remove(row!.id);
    expect(await diary.day("2026-12-25")).toEqual([]);
  });

  it("moves an entry to another meal and day", async () => {
    const diary = setup();
    const [row] = await diary.logPlate("2026-12-25", "Lunch", [{ food: food("egg"), grams: 50 }]);
    const to = { date: "2026-12-24", meal: "Dinner" };
    await diary.setAmount(row!.id, food("egg"), { grams: 60 }, to);
    expect(await diary.day("2026-12-25")).toEqual([]);
    expect(await diary.day("2026-12-24")).toMatchObject([{ id: row!.id, grams: 60, ...to }]);
  });

  it("reads the week a day is in, Monday to Sunday", async () => {
    const diary = setup();
    for (const date of ["2026-12-20", "2026-12-21", "2026-12-27", "2026-12-28"])
      await diary.logPlate(date, "Lunch", [{ food: food("rice"), grams: 100 }]);
    expect((await diary.week("2026-12-25")).map((l) => l.date)).toEqual([
      "2026-12-21",
      "2026-12-27",
    ]);
  });

  it("looks back 90 days for suggestions, not into the future", async () => {
    const diary = setup();
    for (const date of ["2026-09-25", "2026-09-26", "2026-12-25", "2026-12-26"])
      await diary.logPlate(date, "Lunch", [{ food: food(date), grams: 100 }]);
    expect((await diary.upTo("2026-12-25")).map((l) => l.date)).toEqual([
      "2026-09-26",
      "2026-12-25",
    ]);
  });
});
