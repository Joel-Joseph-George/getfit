import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { appam, twoAppam } from "../test/food-pages.tsx";
import { openDb, type GritleafDB } from "./db.ts";
import { outboxEntries } from "./repo.ts";
import { createSavedMeals, itemsOf, MAX_NAME, searchMeals, suggestName } from "./saved-meals.ts";

let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`saved-meals-test-${n++}`);
});
afterEach(() => db.delete());

const egg = { food: { ...appam, id: "food:old:egg", name: "Egg curry" }, grams: 150 };

describe("saved meals", () => {
  it("keeps a plate, amounts and units included", async () => {
    const meals = createSavedMeals(db);
    await meals.save(" Sunday breakfast ", [twoAppam, egg]);
    const [meal] = await meals.list();
    expect(meal!.name).toBe("Sunday breakfast");
    expect(itemsOf(meal!)).toEqual([twoAppam, { ...egg, food: { ...egg.food, portions: [] } }]);
    expect((await outboxEntries(db)).map((e) => [e.op, e.table])).toEqual([
      ["insert", "saved_meal"],
    ]);
  });

  it("replaces a meal with the same name, and lists A–Z", async () => {
    const meals = createSavedMeals(db);
    const first = await meals.save("Tea", [twoAppam]);
    await meals.save("Breakfast", [egg]);
    await meals.save("tea ", [egg]);
    const list = await meals.list();
    expect(list.map((m) => m.name)).toEqual(["Breakfast", "tea"]);
    expect(list[1]!.id).toBe(first.id);
    expect(list[1]!.items.map((i) => i.name)).toEqual(["Egg curry"]);
    await meals.remove(first.id);
    expect(await meals.list()).toHaveLength(1);
  });

  it("refuses what can't be a meal", async () => {
    const meals = createSavedMeals(db);
    await expect(meals.save("  ", [egg])).rejects.toThrow("name");
    await expect(meals.save("x".repeat(MAX_NAME + 1), [egg])).rejects.toThrow("name");
    await expect(meals.save("Nothing", [])).rejects.toThrow("food");
    await expect(meals.save("Too much", [{ ...egg, grams: 5001 }])).rejects.toThrow("amount");
    expect(await meals.list()).toEqual([]);
  });

  it("finds meals by their name or their foods", async () => {
    const meals = createSavedMeals(db);
    await meals.save("Sunday breakfast", [twoAppam, egg]);
    await meals.save("Tea", [egg]);
    const found = async (q: string) => searchMeals(await meals.list(), q).map((m) => m.name);
    expect(await found("sunday")).toEqual(["Sunday breakfast"]);
    expect(await found("APPAM curry")).toEqual(["Sunday breakfast"]);
    expect(await found("egg")).toEqual(["Sunday breakfast", "Tea"]);
    expect(await found("dosa")).toEqual([]);
  });

  it("suggests a name that fits", () => {
    expect(suggestName([twoAppam, egg])).toBe("Appam + Egg curry");
    const long = { ...egg, food: { ...egg.food, name: "x".repeat(70) } };
    expect(suggestName([twoAppam, long, egg])).toBe("Appam + Egg curry");
    expect(suggestName([long])).toHaveLength(MAX_NAME);
  });
});
