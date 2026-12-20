import { readFileSync } from "node:fs";
import { validateCatalog } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import {
  aliasesFromName,
  energyGap,
  expandSlashes,
  fryingOilGuesses,
  importIndb,
  IndbRow,
  rowsToObjects,
  servingGrams,
  toFood,
} from "./transform.ts";

/** Real rows from the pinned INDB.xlsx (subset of columns). */
const sheet = JSON.parse(
  readFileSync(new URL("../../../test/fixtures/indb-sample.json", import.meta.url), "utf8"),
) as unknown[][];
/** Real rows from the pinned recipes.xlsx (ingredient lists). */
const recipes = JSON.parse(
  readFileSync(new URL("../../../test/fixtures/indb-recipes-sample.json", import.meta.url), "utf8"),
) as unknown[][];
const objects = rowsToObjects(sheet);
const row = (code: string) => IndbRow.parse(objects.find((o) => o["food_code"] === code));

describe("rowsToObjects", () => {
  it("keys rows by header and fills missing cells with null", () => {
    expect(rowsToObjects([["a", " b "], [1]])).toEqual([{ a: 1, b: null }]);
  });
  it("rejects a sheet without a header", () => {
    expect(() => rowsToObjects([])).toThrow(/no header row/);
  });
});

describe("expandSlashes", () => {
  it.each([
    ["Suji/Rava dosa", ["Suji dosa", "Rava dosa"]],
    ["Nariyal aur sem/phali", ["Nariyal aur sem", "Nariyal aur phali"]],
    ["Semiya/Seviyan/Shavige upma", ["Semiya upma", "Seviyan upma", "Shavige upma"]],
    ["Kheer/Payasam", ["Kheer", "Payasam"]],
    ["Masala chai/Spiced milk tea", ["Masala chai", "Spiced milk tea"]],
    ["Garam Chai", ["Garam Chai"]],
    [" / ", []],
  ])("%s", (input, expected) => expect(expandSlashes(input)).toEqual(expected));
});

describe("aliasesFromName", () => {
  it("collects names in brackets, split on ; and ,", () => {
    expect(aliasesFromName("Beans with coconut (Nariyal aur sem/phali; Beans thoran)")).toEqual([
      "Nariyal aur sem",
      "Nariyal aur phali",
      "Beans thoran",
    ]);
  });
  it("skips 'with …' qualifiers and names without brackets", () => {
    expect(aliasesFromName("Minced meat pancake (with chicken)")).toEqual([]);
    expect(aliasesFromName("Mutton biryani/biriyani")).toEqual([]);
  });
});

describe("servingGrams", () => {
  it("derives grams per serving from the energy ratio", () => {
    expect(servingGrams(row("ASC144"))).toBe(25); // one idli
  });
  it("is undefined without a unit or serving energy", () => {
    expect(servingGrams({ ...row("ASC144"), servings_unit: null })).toBeUndefined();
    expect(servingGrams({ ...row("ASC144"), unit_serving_energy_kj: null })).toBeUndefined();
    expect(servingGrams({ ...row("ASC144"), unit_serving_energy_kj: 0.001 })).toBeUndefined();
  });
});

describe("energyGap", () => {
  it("is small for consistent rows and large for broken soups", () => {
    expect(energyGap(row("ASC167"))).toBeLessThan(0.1);
    expect(energyGap(row("ASC080"))).toBeGreaterThan(0.4);
  });
  it("handles zero macros", () => {
    const zero = { ...row("ASC001"), protein_g: 0, carb_g: 0, fat_g: 0 };
    expect(energyGap({ ...zero, energy_kcal: 0 })).toBe(0);
    expect(energyGap({ ...zero, energy_kcal: 5 })).toBe(1);
  });
});

describe("fryingOilGuesses", () => {
  it("finds frying fat that the source recipe gave no amount for", () => {
    expect(fryingOilGuesses(recipes)).toEqual(
      new Map([
        ["ASC198", "2 C Oil, sunflower"],
        ["ASC351", "480 ml Oil, sunflower"],
        ["BFP203", "240 ml Oil, sunflower"],
      ]),
    );
  });

  it("ignores measured oil and non-fat ingredients that mention frying", () => {
    const [header] = recipes;
    const col = (name: string) => header!.indexOf(name);
    const make = (fields: Record<string, unknown>) => {
      const r: unknown[] = header!.map(() => null);
      for (const [k, v] of Object.entries(fields)) r[col(k)] = v;
      return r;
    };
    // Each row fails exactly one condition unless it is expected to match.
    const pan = { food_code: "T508", amount: 2, unit: "C", food_name: "Oil" };
    const rows = [
      header!,
      // Measured frying oil: the recipe says how much.
      make({ ...pan, recipe_code: "X1", ingredient_name_org: "Oil for frying", amount_org: "2" }),
      // Not a fat, even though the name mentions frying.
      make({ ...pan, recipe_code: "X2", ingredient_name_org: "Onion to fry", food_code: "D001" }),
      // A fat with no amount, but not for frying.
      make({ ...pan, recipe_code: "X3", ingredient_name_org: "Ghee", amount_org: "to taste" }),
      // Typos and amount-less names, as in the real sheet.
      make({ ...pan, recipe_code: "X4", ingredient_name_org: "Fat", amount_org: "for fryng" }),
      make({
        ...pan,
        recipe_code: "X5",
        ingredient_name_org: "Oil (for frying)",
        amount: 240,
        unit: "ml",
      }),
      // A small shallow-fry guess (masala dosa: 2 tbsp) is plausibly eaten.
      make({ ...pan, recipe_code: "X6", ingredient_name_org: "Oil for frying", unit: "tbsp" }),
      // A unit we can't convert is never treated as a full pan.
      make({ ...pan, recipe_code: "X7", ingredient_name_org: "Fat for frying", unit: "pinch" }),
    ];
    expect([...fryingOilGuesses(rows).keys()]).toEqual(["X4", "X5"]);
  });
});

describe("toFood", () => {
  it("maps a dish with a default serving portion", () => {
    const food = toFood(row("ASC144"));
    expect(food).toMatchObject({
      id: "food:indb:asc144",
      name: "Idli",
      kind: "dish",
      category: "Recipes",
      portions: [{ id: "idli", label: "idli", grams: 25, isDefault: true }],
      source: { source: "indb", id: "ASC144" },
    });
    expect(food.per100g.kcal).toBeCloseTo(137.5, 1);
    expect(food).not.toHaveProperty("cuisine");
  });
  it("omits portions and optional nutrients when absent", () => {
    const food = toFood({
      ...row("ASC492"),
      fibre_g: null,
      freesugar_g: undefined,
      sodium_mg: null,
    });
    expect(food.portions).toEqual([]);
    expect(Object.keys(food.per100g).sort()).toEqual(["carbsG", "fatG", "kcal", "proteinG"]);
  });
});

describe("IndbRow", () => {
  it.each([
    ["an unknown code prefix", { food_code: "XYZ001" }, "food_code"],
    ["negative energy", { energy_kcal: -1 }, "energy_kcal"],
    ["text in a number column", { fat_g: "Tr" }, "fat_g"],
    ["an empty name", { food_name: " " }, "food_name"],
  ])("rejects %s", (_, override, field) => {
    const r = IndbRow.safeParse({ ...objects[0], ...override });
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.path).toEqual([field]);
  });
});

describe("importIndb", () => {
  it("imports real rows, skipping unreliable and deep-fried ones, as a valid attributed part", () => {
    const { catalog, skipped } = importIndb(sheet, recipes);
    expect(catalog.foods.map((f) => f.source.id).sort()).toEqual(
      ["ASC001", "ASC144", "ASC167", "ASC219", "ASC492", "BFP153", "OSR105"].sort(),
    );
    expect(skipped).toEqual([
      {
        path: expect.any(String),
        message: expect.stringMatching(/ASC080 "Lentil soup": unreliable/),
      },
      {
        path: expect.any(String),
        message:
          'ASC351 "Potato pakora/pakoda (Aloo pakoda)": deep-fried — counts all frying oil (480 ml Oil, sunflower, no amount in source recipe)',
      },
    ]);
    expect(catalog.sources[0]).toMatchObject({
      id: "indb",
      version: expect.stringMatching(/^[0-9a-f]{40}$/),
    });
    expect(catalog.sources[0]?.attribution).toMatch(/Indian Nutrient Databank/);
    const result = validateCatalog(catalog);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("skips hand-reviewed recipes whose drained cooking water is counted", () => {
    const [header] = sheet;
    const egg: unknown[] = header!.map((h) => (h === "food_code" ? "ASC056" : null));
    const fields: Record<string, unknown> = {
      food_name: "Boiled egg (Ubla anda)",
      energy_kj: 189.8,
      energy_kcal: 45.4,
      carb_g: 0.3,
      protein_g: 4.4,
      fat_g: 3.0,
    };
    header!.forEach((h, i) => {
      if (String(h) in fields) egg[i] = fields[String(h)];
    });
    const { catalog, skipped } = importIndb([header!, egg], recipes);
    expect(catalog.foods).toEqual([]);
    expect(skipped.map((s) => s.message)).toEqual([
      'ASC056 "Boiled egg (Ubla anda)": drained water — 100 ml boiling water is counted as eaten',
    ]);
  });

  it("reports invalid and duplicate rows", () => {
    const [header, first] = sheet;
    const bad = [...first!];
    bad[0] = "nope";
    const { catalog, skipped } = importIndb([header!, first!, first!, bad], recipes);
    expect(catalog.foods).toHaveLength(1);
    expect(skipped.map((s) => s.message)).toEqual([
      expect.stringMatching(/duplicate food code/),
      "unexpected food code",
    ]);
    expect(skipped[1]?.path).toBe("[2].food_code");
  });
});
