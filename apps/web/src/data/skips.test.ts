import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appam } from "../test/food-pages.tsx";
import { loadCalendar } from "./calendar.ts";
import { openDb, type GritleafDB } from "./db.ts";
import { createFoodLog } from "./food-log.ts";
import { saveMeals } from "./meals.ts";
import { createRepo } from "./repo.ts";
import { createSkips, goalWithout } from "./skips.ts";

const DAY = "2026-12-25";
const macro_targets = { kcal: 2000, protein_g: 100, carbs_g: 250, fat_g: 60 };
let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`skips-test-${n++}`);
});
afterEach(() => db.delete());

const names = async (from = DAY, to = DAY) =>
  (await createSkips(db).between(from, to)).map((s) => s.meal);

describe("skipped meals", () => {
  it("lowers only the calories, never below nothing", async () => {
    const skips = createSkips(db);
    const snack = await skips.skip(DAY, "Evening snack", 200);
    expect(goalWithout(macro_targets, [snack])).toEqual({ ...macro_targets, kcal: 1800 });
    expect(goalWithout(macro_targets, [])).toBe(macro_targets);
    expect(goalWithout(undefined, [snack])).toBeUndefined();
    expect(goalWithout({ kcal: 100 }, [snack])).toEqual({ kcal: 0 });
  });

  it("belongs to one day and can be undone, also when two devices skipped it", async () => {
    const skips = createSkips(db);
    await skips.skip(DAY, "Lunch", 600);
    await skips.skip(DAY, "Lunch", 600);
    await skips.skip(DAY, "Dinner", 500);
    await skips.skip("2026-12-24", "Lunch", 600);
    expect(await names()).toEqual(["Lunch", "Dinner"]);
    expect(await names("2026-12-24")).toHaveLength(3);
    await skips.undo(DAY, "Lunch");
    expect(await names()).toEqual(["Dinner"]);
    expect(await names("2026-12-24", "2026-12-24")).toEqual(["Lunch"]);
    // 4 skips and 2 removals wait to sync.
    expect(await db.outbox.count()).toBe(6);
  });

  it("doesn't count once food is logged there after all", async () => {
    await createSkips(db).skip(DAY, "Lunch", 600);
    const diary = createFoodLog(db);
    const [log] = await diary.logPlate(DAY, "Lunch", [{ food: appam, grams: 60 }]);
    expect(await names()).toEqual([]);
    await diary.remove(log!.id);
    expect(await names()).toEqual(["Lunch"]);
  });

  it("follows a renamed meal", async () => {
    await createSkips(db).skip(DAY, "Lunch", 600);
    const profile = await createRepo(db, "profile").add({ macro_targets });
    await saveMeals(db, profile, [{ was: "Lunch", name: "Brunch", kcal: 2000 }], 2000);
    expect(await names()).toEqual(["Brunch"]);
  });

  it("shows in the calendar's day", async () => {
    await createSkips(db).skip(DAY, "Lunch", 600);
    await createSkips(db).skip(DAY, "Dinner", 500);
    const { days } = await loadCalendar(db);
    expect(days.get(DAY)?.skipped_kcal).toBe(1100);
  });
});
