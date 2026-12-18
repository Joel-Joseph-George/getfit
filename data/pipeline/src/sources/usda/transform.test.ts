import { readFileSync } from "node:fs";
import { validateCatalog } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import {
  csvRows,
  importUsda,
  kindOf,
  nutrientIdMapper,
  nutrientsFrom,
  portionLabel,
  toPortions,
  type UsdaTables,
} from "./transform.ts";
import { NUTRIENT, USDA_DATASETS, type UsdaDataset } from "./upstream.ts";

const dataset = (id: string) => USDA_DATASETS.find((d) => d.sourceId === id)!;
const SR = dataset("usda-sr-legacy");
const FNDDS = dataset("usda-fndds");

/** Real rows from the pinned FDC releases (see test/fixtures/usda). */
function tables(d: UsdaDataset): UsdaTables {
  const read = (f: string) =>
    readFileSync(
      new URL(`../../../test/fixtures/usda/${d.sourceId}/${f}`, import.meta.url),
      "utf8",
    );
  return {
    food: read("food.csv"),
    food_nutrient: read("food_nutrient.csv"),
    food_portion: read("food_portion.csv"),
    measure_unit: read("measure_unit.csv"),
    nutrient: read("nutrient.csv"),
    categories: read(d.categories.file),
  };
}
const units = new Map([
  ["1000", "cup"],
  ["9999", "undetermined"],
]);

describe("nutrientsFrom", () => {
  const n = (entries: Record<string, number>) => new Map(Object.entries(entries));

  it("stores available carbohydrate (by difference minus fibre)", () => {
    expect(
      nutrientsFrom(
        n({
          [NUTRIENT.energyKcal]: 100,
          [NUTRIENT.protein]: 1,
          [NUTRIENT.fat]: 2,
          [NUTRIENT.carbsByDifference]: 20,
          [NUTRIENT.fibre]: 5,
        }),
      ),
    ).toEqual({ kcal: 100, proteinG: 1, fatG: 2, carbsG: 15, fibreG: 5 });
  });
  it("falls back to Atwater energy, NLEA fat and carbs by summation", () => {
    expect(
      nutrientsFrom(
        n({
          [NUTRIENT.energyAtwaterGeneral]: 50,
          [NUTRIENT.protein]: 1,
          [NUTRIENT.fatNlea]: 2,
          [NUTRIENT.carbsBySummation]: 7,
          [NUTRIENT.sugarsNlea]: 3,
          [NUTRIENT.sodium]: 12.345,
        }),
      ),
    ).toEqual({ kcal: 50, proteinG: 1, fatG: 2, carbsG: 7, sugarG: 3, sodiumMg: 12.3 });
  });
  it("prefers specific over general Atwater energy", () => {
    const r = nutrientsFrom(
      n({
        [NUTRIENT.energyAtwaterSpecific]: 60,
        [NUTRIENT.energyAtwaterGeneral]: 50,
        [NUTRIENT.protein]: 0,
        [NUTRIENT.fat]: 0,
        [NUTRIENT.carbsByDifference]: 0,
      }),
    );
    expect(r).toMatchObject({ kcal: 60 });
  });
  it("never goes negative when fibre exceeds carbs by difference", () => {
    const r = nutrientsFrom(
      n({
        [NUTRIENT.energyKcal]: 10,
        [NUTRIENT.protein]: 0,
        [NUTRIENT.fat]: 0,
        [NUTRIENT.carbsByDifference]: 1,
        [NUTRIENT.fibre]: 3,
      }),
    );
    expect(r).toMatchObject({ carbsG: 0 });
  });
  it("names every missing required value", () => {
    expect(nutrientsFrom(n({ [NUTRIENT.protein]: 1 }))).toBe("missing energy, fat, carbohydrate");
  });
});

describe("kindOf", () => {
  it("uses the WWEIA mixed-dish range for FNDDS", () => {
    expect(kindOf(FNDDS, "3702", "Burgers")).toBe("dish");
    expect(kindOf(FNDDS, "6004", "Bananas")).toBe("ingredient");
  });
  it("uses categories for SR Legacy", () => {
    expect(kindOf(SR, "21", "Fast Foods")).toBe("dish");
    expect(kindOf(SR, "26", "Branded Food Products Database")).toBe("packaged");
    expect(kindOf(SR, "2", "Spices and Herbs")).toBe("ingredient");
  });
});

describe("portionLabel", () => {
  it.each([
    [{ portion_description: "1 cup, cooked" }, "1 cup, cooked"],
    [{ portion_description: "Quantity not specified" }, "typical serving"],
    [{ amount: "1", measure_unit_id: "9999", modifier: "tbsp" }, "1 tbsp"],
    [{ amount: "0.5", measure_unit_id: "1000", modifier: "chopped" }, "0.5 cup chopped"],
    [{ amount: "1.3333", measure_unit_id: "1000", modifier: "" }, "1.33 cup"],
    [{ amount: "abc", measure_unit_id: "1000" }, "cup"],
    [{}, ""],
  ])("%j → %s", (row, label) => expect(portionLabel(row, units)).toBe(label));
});

describe("toPortions", () => {
  it("orders by seq_num, makes ids unique, marks the first as default and skips unusable rows", () => {
    const rows = [
      { seq_num: "2", amount: "1", measure_unit_id: "1000", gram_weight: "240" },
      { seq_num: "1", amount: "1", measure_unit_id: "1000", gram_weight: "230" },
      { seq_num: "3", amount: "1", measure_unit_id: "9999", modifier: "dash", gram_weight: "0.01" },
      { seq_num: "4", amount: "1", measure_unit_id: "9999", modifier: "", gram_weight: "10" },
      { seq_num: "", portion_description: "1 slice", gram_weight: "28.35" },
    ];
    expect(toPortions(rows, units)).toEqual([
      { id: "1-cup", label: "1 cup", grams: 230, isDefault: true },
      { id: "1-cup-2", label: "1 cup", grams: 240, isDefault: false },
      { id: "1", label: "1", grams: 10, isDefault: false },
      { id: "1-slice", label: "1 slice", grams: 28.4, isDefault: false },
    ]);
  });
});

describe("nutrientIdMapper", () => {
  const csv =
    '"id","name","unit_name","nutrient_nbr","rank"\n"1003","Protein","G","203","600"\n"1050","Carbohydrate, by summation","G","205.2","1120"\n';
  it("passes ids through for id-keyed datasets", () => {
    expect(nutrientIdMapper(SR, csv)("1003")).toBe("1003");
  });
  it("translates legacy nutrient numbers for FNDDS", () => {
    const map = nutrientIdMapper(FNDDS, csv);
    expect(map("203")).toBe("1003");
    expect(map("203.0")).toBe("1003");
    expect(map("205.2")).toBe("1050");
    expect(map("999")).toBeUndefined();
  });
});

describe("csvRows", () => {
  it("filters while parsing and strips a BOM", () => {
    expect(csvRows('\uFEFF"a","b"\n"1","x"\n"2","y"\n', (r) => r["a"] === "2")).toEqual([
      { a: "2", b: "y" },
    ]);
  });
});

describe("importUsda (real fixture rows)", () => {
  it("imports SR Legacy foods with portions as a valid part", () => {
    const { catalog, skipped } = importUsda(SR, tables(SR));
    expect(skipped).toEqual([]);
    const byId = new Map(catalog.foods.map((f) => [f.source.id, f]));
    expect(byId.get("173468")).toMatchObject({
      id: "food:usda:173468",
      name: "Salt, table",
      kind: "ingredient",
      cuisine: "world",
      category: "Spices and Herbs",
      per100g: { kcal: 0, sodiumMg: 38758 },
    });
    expect(byId.get("170172")?.per100g).toMatchObject({ kcal: 230, fatG: 23.84 });
    expect(byId.get("170720")).toMatchObject({
      name: "McDONALD'S, BIG MAC",
      kind: "dish",
      category: "Fast Foods",
    });
    expect(byId.get("169714")?.portions?.[0]).toMatchObject({ label: "1 cup", isDefault: true });
    expect(catalog.sources[0]).toMatchObject({
      id: "usda-sr-legacy",
      licence: "CC0 1.0 (public domain)",
      version: "2018-04",
    });
    const result = validateCatalog(catalog);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("imports FNDDS using legacy nutrient numbers, skipping foods without nutrients", () => {
    const { catalog, skipped } = importUsda(FNDDS, tables(FNDDS));
    const byId = new Map(catalog.foods.map((f) => [f.source.id, f]));
    expect(byId.get("2706920")).toMatchObject({
      name: "Hamburger, NFS",
      kind: "dish",
      category: "Burgers",
      per100g: { kcal: 288 },
    });
    expect(byId.get("2706920")?.portions).toContainEqual(
      expect.objectContaining({ label: "typical serving" }),
    );
    expect(byId.get("2709224")).toMatchObject({ name: "Banana, raw", kind: "ingredient" });
    expect(skipped).toEqual([
      { path: "fdc:2705383", message: '"Milk, human": missing energy, protein, fat, carbohydrate' },
    ]);
    const result = validateCatalog(catalog);
    expect(result.ok ? [] : result.errors).toEqual([]);
  });

  it("skips quality-control materials and reports rows without an id or name", () => {
    const t = tables(SR);
    const food = [
      '"fdc_id","data_type","description","food_category_id","publication_date"',
      '"1","sr_legacy_food","QC sample","27","2019"',
      '"x","sr_legacy_food","Bad id","2","2019"',
      '"2","sr_legacy_food","","2","2019"',
      '"3","sample_food","Lab sample","2","2019"',
    ].join("\n");
    const { catalog, skipped } = importUsda(SR, { ...t, food });
    expect(catalog.foods).toEqual([]);
    expect(skipped.map((s) => s.path)).toEqual(["fdc:x", "fdc:2"]);
  });

  it("labels unknown categories", () => {
    const t = tables(SR);
    const food =
      '"fdc_id","data_type","description","food_category_id","publication_date"\n"173468","sr_legacy_food","Salt, table","404","2019"\n';
    expect(importUsda(SR, { ...t, food }).catalog.foods[0]?.category).toBe("Uncategorised");
  });
});
