import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { starterSlotGoals } from "../lib/targets.ts";
import { openDb, type GritleafDB, type Profile } from "./db.ts";
import { MAX_MEALS, mealsProblem, saveMeals, spreadKcal } from "./meals.ts";
import { createRepo } from "./repo.ts";

const three = [
  { name: "Brunch", kcal: 800 },
  { name: "Snack", kcal: 200 },
  { name: "Dinner", kcal: 1000 },
];

describe("mealsProblem", () => {
  it("accepts meals that add up to the day goal", () => {
    expect(mealsProblem(three, 2000)).toBeUndefined();
  });

  it.each([
    [[], "at least one meal"],
    [Array.from({ length: MAX_MEALS + 1 }, (_, i) => ({ name: `M${i}`, kcal: 100 })), "Up to 12"],
    [[...three, { name: "  ", kcal: 10 }], "a name"],
    [[...three, { name: "x".repeat(31), kcal: 10 }], "up to 30 characters"],
    [[...three, { name: " brunch ", kcal: 10 }], "Two meals are called"],
    [[...three, { name: "Tea", kcal: 5 }], "at least 10 kcal"],
    [[...three, { name: "Tea", kcal: 10.5 }], "whole numbers"],
    [[...three, { name: "Tea", kcal: NaN }], "at least 10 kcal"],
    [[...three, { name: "Tea", kcal: 100 }], "don't add up"],
  ])("refuses a list it can't save (%#)", (meals, text) => {
    expect(mealsProblem(meals, 2000)).toContain(text);
  });
});

describe("spreadKcal", () => {
  it("shares evenly, leaving out the meal just typed", () => {
    expect(spreadKcal([500, 500, 500], 300, 0)).toEqual([500, 650, 650]);
    expect(spreadKcal([500, 500, 500], -300, 2)).toEqual([350, 350, 500]);
    expect(spreadKcal([500, 500], 25)).toEqual([515, 510]);
    expect(spreadKcal([500, 500], 0)).toEqual([500, 500]);
  });

  it("never takes a meal below 10, and turns to the typed one last", () => {
    expect(spreadKcal([1900, 30, 15], -100, 0)).toEqual([1825, 10, 10]);
    expect(spreadKcal([300], 700, 0)).toEqual([1000]);
  });
});

describe("saveMeals", () => {
  let db: GritleafDB;
  let profile: Profile;
  let n = 0;

  const log = (meal: string, date = "2026-12-21") =>
    createRepo(db, "food_log").add({
      date,
      meal,
      food_id: "x:1",
      name: "Rice",
      grams: 100,
      nutrition: { kcal: 130, protein_g: 2, carbs_g: 28, fat_g: 0 },
    });
  const mealOf = async (id: string) => (await createRepo(db, "food_log").get(id))?.meal;

  beforeEach(async () => {
    db = openDb(`meals-test-${n++}`);
    profile = await createRepo(db, "profile").add({
      macro_targets: { kcal: 2000, protein_g: 100, carbs_g: 250, fat_g: 60 },
      meal_slots: starterSlotGoals(2000),
    });
  });
  afterEach(() => db.delete());

  it("moves logged food along with a renamed meal, also when two names are swapped", async () => {
    const lunch = await log("Lunch", "2026-01-02");
    const dinner = await log("Dinner");
    const snack = await log("Evening snack");
    await saveMeals(
      db,
      profile,
      [
        { was: "Lunch", name: "Dinner", kcal: 1000 },
        { was: "Dinner", name: " Lunch ", kcal: 1000 },
      ],
      2000,
    );
    expect(await mealOf(lunch.id)).toBe("Dinner");
    expect(await mealOf(dinner.id)).toBe("Lunch");
    // A removed meal's food stays as it was.
    expect(await mealOf(snack.id)).toBe("Evening snack");
    const saved = await createRepo(db, "profile").get(profile.id);
    expect(saved?.meal_slots).toEqual([
      { name: "Dinner", kcal: 1000 },
      { name: "Lunch", kcal: 1000 },
    ]);
    expect(saved?.targets_custom).toBeUndefined();
    // Every change is queued to sync: 4 adds, the profile and the 2 moved entries.
    expect(await db.outbox.count()).toBe(7);
  });

  it("changes the day goal too when asked, keeping the macros", async () => {
    await saveMeals(db, profile, [{ name: "Brunch", kcal: 1500 }], 1500);
    expect(await createRepo(db, "profile").get(profile.id)).toMatchObject({
      macro_targets: { kcal: 1500, protein_g: 100 },
      targets_custom: true,
    });
  });

  it("saves nothing when the list is wrong or the profile is gone", async () => {
    const lunch = await log("Lunch");
    const renamed = [{ was: "Lunch", name: "Brunch", kcal: 2000 }];
    await expect(saveMeals(db, profile, renamed, 1900)).rejects.toThrow("don't add up");
    await expect(saveMeals(db, { ...profile, id: "gone" }, renamed, 2000)).rejects.toThrow();
    const noGoal = { ...profile };
    delete noGoal.macro_targets;
    await expect(saveMeals(db, noGoal, renamed, 2000)).rejects.toThrow("No day goal");
    expect(await mealOf(lunch.id)).toBe("Lunch");
  });
});
