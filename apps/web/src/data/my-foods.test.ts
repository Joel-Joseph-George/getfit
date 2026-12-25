import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseDecimal } from "../lib/numbers.ts";
import { openDb, type GritleafDB } from "./db.ts";
import type { LoggableFood } from "./foods.ts";
import {
  createMyFoods,
  customFoodProblem,
  energyHint,
  recipeNutrition,
  recipeProblem,
  searchMyFoods,
  type CustomFoodInput,
  type RecipeInput,
} from "./my-foods.ts";
import { outboxEntries } from "./repo.ts";

const values = { kcal: 150, protein_g: 2, carbs_g: 20, fat_g: 7 };
const chips: CustomFoodInput = {
  name: "Banana chips",
  per: "portion",
  portion: { label: "packet", grams: 30 },
  values,
};
const rice: LoggableFood = {
  id: "food:test:rice",
  name: "Rice",
  per100g: { kcal: 360, protein_g: 7, carbs_g: 80, fat_g: 1, fibre_g: 1 },
  portions: [{ label: "cup", grams: 200 }],
};
const water: LoggableFood = {
  id: "food:test:water",
  name: "Water",
  per100g: { kcal: 0, protein_g: 0, carbs_g: 0, fat_g: 0, fibre_g: 0 },
  portions: [],
};
const kanji: RecipeInput = {
  name: "Kanji",
  servings: 4,
  ingredients: [
    { food: rice, grams: 200, portion_name: "cup", portion_count: 1 },
    { food: water, grams: 800 },
  ],
};

describe("parseDecimal", () => {
  it("takes a dot or a comma, and nothing that isn't a number", () => {
    expect([" 12.5 ", "12,5", "0"].map(parseDecimal)).toEqual([12.5, 12.5, 0]);
    expect(["", "  ", "abc", "1,2,3"].map(parseDecimal)).toEqual([NaN, NaN, NaN, NaN]);
  });
});

describe("customFoodProblem", () => {
  const problem = (change: Partial<CustomFoodInput>) => customFoodProblem({ ...chips, ...change });
  const withValues = (change: object) => problem({ values: { ...values, ...change } });

  it("accepts a food per portion or per 100 g, with or without a portion", () => {
    expect(problem({})).toBeUndefined();
    const plain = { name: chips.name, values };
    expect(customFoodProblem({ ...plain, per: "100g" })).toBeUndefined();
    expect(customFoodProblem({ ...plain, per: "portion" })).toMatch("Name the portion");
  });

  it("explains what's missing or impossible", () => {
    expect(problem({ name: " " })).toBe("Give it a name.");
    expect(problem({ portion: { label: " ", grams: 30 } })).toMatch("Name the portion");
    for (const grams of [0, NaN, 5001])
      expect(problem({ portion: { label: "packet", grams } })).toMatch("what one packet weighs");
    expect(withValues({ fat_g: NaN })).toMatch("Use 0 if there is none");
    expect(withValues({ kcal: -1 })).toMatch("Use 0 if there is none");
    expect(withValues({ fibre_g: NaN })).toMatch("Fibre");
    expect(withValues({ carbs_g: 40 })).toMatch("more than the 30 g");
    expect(withValues({ fibre_g: 40 })).toMatch("more than the 30 g");
    expect(withValues({ kcal: 628 })).toMatch("kJ"); // 150 kcal in kJ
  });
});

describe("energyHint", () => {
  it("speaks up only when calories and macros clearly disagree", () => {
    expect(energyHint(values)).toBeUndefined();
    expect(energyHint({ kcal: 5, protein_g: 0, carbs_g: 0, fat_g: 0 })).toBeUndefined();
    expect(energyHint({ ...values, kcal: NaN })).toBeUndefined();
    expect(energyHint({ ...values, kcal: 15 })).toMatch("about 151 kcal");
  });
});

describe("recipes", () => {
  it("computes a serving from the ingredients", () => {
    // 720 kcal in 1,000 g, 4 servings of 250 g.
    expect(recipeNutrition(kanji)).toEqual({
      per100g: { kcal: 72, protein_g: 1.4, carbs_g: 16, fat_g: 0.2, fibre_g: 0.2 },
      servingG: 250,
    });
    // Boiled down to 800 g: same food, less water.
    expect(recipeNutrition({ ...kanji, cooked_g: 800 })).toMatchObject({
      per100g: { kcal: 90 },
      servingG: 200,
    });
  });

  it("doesn't know the fibre when an ingredient doesn't say", () => {
    const ingredients = [{ food: { ...rice, per100g: values }, grams: 100 }];
    expect(recipeNutrition({ ...kanji, ingredients })?.per100g).not.toHaveProperty("fibre_g");
  });

  it("explains what's missing or impossible", () => {
    const problem = (change: Partial<RecipeInput>) => recipeProblem({ ...kanji, ...change });
    expect(problem({})).toBeUndefined();
    expect(problem({ name: "" })).toBe("Give it a name.");
    expect(problem({ ingredients: [] })).toMatch("at least one ingredient");
    expect(problem({ ingredients: [{ food: rice, grams: 0 }] })).toMatch("up to 5 kg");
    for (const servings of [0, 1.5, 101, NaN]) expect(problem({ servings })).toMatch("Servings");
    expect(problem({ cooked_g: NaN })).toMatch("cooked weight");
    expect(problem({ cooked_g: 1001 })).toMatch("ingredients (1000 g)");
    const big = [
      { food: rice, grams: 4000 },
      { food: water, grams: 4000 },
    ];
    expect(problem({ servings: 1, ingredients: big })).toMatch("more servings");
    expect(recipeNutrition({ ...kanji, servings: 0 })).toBeUndefined();
  });
});

describe("createMyFoods", () => {
  let db: GritleafDB;
  let n = 0;
  beforeEach(() => {
    db = openDb(`my-foods-test-${n++}`);
  });
  afterEach(() => db.delete());

  it("saves a food per portion and gives back the numbers as typed", async () => {
    const store = createMyFoods(db);
    const typed = { ...chips, values: { ...values, protein_g: 1.7, fibre_g: 0.9 } };
    const saved = await store.saveFood(typed);
    expect(saved).toMatchObject({ tag: "My food", portions: [{ label: "packet", grams: 30 }] });
    expect(saved.per100g.kcal).toBeCloseTo(500);
    const { all, foods } = await store.list();
    expect(all).toHaveLength(1);
    expect(foods.get(saved.id)).toEqual(typed);

    // Back to per 100 g without a portion: the old portion is gone.
    await store.saveFood({ name: "Chips", per: "100g", values }, saved.id);
    expect((await store.list()).foods.get(saved.id)).toEqual({
      name: "Chips",
      per: "100g",
      values,
    });
    await store.remove("food", saved.id);
    expect((await store.list()).all).toEqual([]);
    await expect(store.saveFood({ ...chips, name: "" })).rejects.toThrow("name");
  });

  it("saves, changes and deletes a recipe with its ingredients in order", async () => {
    const store = createMyFoods(db);
    const saved = await store.saveRecipe({ ...kanji, name: " Kanji ", cooked_g: 900 });
    expect(saved).toMatchObject({
      name: "Kanji",
      tag: "My recipe",
      portions: [{ label: "serving", grams: 225 }],
      origin: "Your recipe: Rice 200 g, Water 800 g.",
    });
    const read = async () => (await store.list()).recipes.get(saved.id);
    expect(await read()).toMatchObject({ cooked_g: 900, servings: 4, ingredients: [{}, {}] });
    expect((await read())!.ingredients.map((i) => i.food.name)).toEqual(["Rice", "Water"]);
    expect((await read())!.ingredients[0]).toMatchObject({ portion_name: "cup", portion_count: 1 });

    await store.saveRecipe({ ...kanji, ingredients: [kanji.ingredients[1]!] }, saved.id);
    expect((await read())!.ingredients).toHaveLength(1);
    expect(await read()).not.toHaveProperty("cooked_g");

    await store.remove("recipe", saved.id);
    expect(await read()).toBeUndefined();
    expect(await db.recipe_ingredient.filter((i) => !i.deleted).count()).toBe(0);
    await expect(store.saveRecipe({ ...kanji, servings: 0 })).rejects.toThrow("Servings");
  });

  it("saves all of a recipe or none of it", async () => {
    const store = createMyFoods(db);
    db.recipe_ingredient.hook("creating", (_key, row) => {
      if (row.name === "Water") throw new Error("QuotaExceededError");
    });
    await expect(store.saveRecipe(kanji)).rejects.toThrow();
    expect((await store.list()).all).toEqual([]);
    expect(await outboxEntries(db)).toEqual([]);
  });

  it("follows a changed food into recipes, and keeps the numbers when it's deleted", async () => {
    const store = createMyFoods(db);
    const food = await store.saveFood({ name: "Podi", per: "100g", values });
    const recipe = await store.saveRecipe({
      name: "Mix",
      servings: 1,
      ingredients: [{ food, grams: 100 }],
    });
    const mixKcal = async () =>
      (await store.list()).all.find((m) => m.food.id === recipe.id)!.food.per100g.kcal;
    await store.saveFood({ name: "Podi", per: "100g", values: { ...values, kcal: 160 } }, food.id);
    expect(await mixKcal()).toBe(160);
    await store.remove("food", food.id);
    expect(await mixKcal()).toBe(150);
  });

  it("finds foods by any words in the name", async () => {
    const store = createMyFoods(db);
    await store.saveFood(chips);
    await store.saveRecipe(kanji);
    const { all } = await store.list();
    const names = (q: string) => searchMyFoods(all, q).map((f) => f.name);
    expect(names("CHIPS ban")).toEqual(["Banana chips"]);
    expect(names("an")).toEqual(["Banana chips", "Kanji"]);
    expect(names("banana kanji")).toEqual([]);
  });
});
