import type { Food } from "@getfit/catalog";
import { sampleCatalog } from "@getfit/catalog/fixtures";
import { Catalog } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import type { FoodLog } from "./db.ts";
import {
  amountOf,
  defaultAmount,
  foodFromCatalog,
  foodFromLog,
  FoodLibrary,
  formatAmount,
  formatCount,
  macrosFor,
  sourceTag,
  sumMacros,
} from "./foods.ts";

const catalog = Catalog.parse(sampleCatalog());
const puttu = catalog.foods.find((f) => f.id === "food:test:puttu")!;

describe("foods from the catalog", () => {
  it("keeps the source's values and puts the default portion first", () => {
    const food = foodFromCatalog({
      ...puttu,
      portions: [
        { id: "cup", label: "cup", grams: 120, isDefault: false },
        { id: "piece", label: "piece", grams: 90, isDefault: true },
      ],
    });
    expect(food).toMatchObject({
      nameMl: "പുട്ട്",
      tag: "Kerala recipe",
      per100g: { kcal: 239.2, protein_g: 3.59, carbs_g: 44.08, fat_g: 5.08, fibre_g: 2.45 },
      portions: [
        { label: "piece", grams: 90 },
        { label: "cup", grams: 120 },
      ],
    });
    expect(defaultAmount(food)).toEqual({ grams: 90, portion_name: "piece", portion_count: 1 });
    expect(defaultAmount({ portions: [] })).toEqual({ grams: 100 });
  });

  it("says where the numbers come from", () => {
    const library = new FoodLibrary();
    library.add(catalog);
    expect(library.get("food:test:rice-flour")?.origin).toBe(catalog.sources[0]!.name);
    expect(library.get("food:nope")).toBeUndefined();
    const from = (source: string) => sourceTag({ source: { source, id: "1" } } as Food);
    expect(["ifct2017", "indb", "usda-fndds", "other"].map(from)).toEqual([
      "IFCT",
      "INDB",
      "USDA",
      "other",
    ]);
  });

  it("leaves fibre out when the source has none, instead of saying 0", () => {
    const rest = { ...puttu.per100g };
    delete rest.fibreG;
    const food = foodFromCatalog({ ...puttu, per100g: rest });
    expect(food.per100g).not.toHaveProperty("fibre_g");
    expect(macrosFor(food.per100g, 50)).not.toHaveProperty("fibre_g");
  });
});

describe("amounts", () => {
  it("scales and adds up", () => {
    const m = macrosFor({ kcal: 239.2, protein_g: 3.59, carbs_g: 44.08, fat_g: 5.08 }, 90);
    expect(m).toEqual({ kcal: 215.28, protein_g: 3.23, carbs_g: 39.67, fat_g: 4.57 });
    expect(sumMacros([m, { ...m, fibre_g: 2 }])).toEqual({
      kcal: 430.56,
      protein_g: 6.46,
      carbs_g: 79.34,
      fat_g: 9.14,
      fibre_g: 2,
    });
    expect(sumMacros([]).kcal).toBe(0);
  });

  it("reads like people write them", () => {
    expect([0.25, 0.5, 0.75, 1, 1.5, 2, 1.2].map(formatCount)).toEqual([
      "¼",
      "½",
      "¾",
      "1",
      "1½",
      "2",
      "1.2",
    ]);
    expect(formatAmount({ grams: 100 })).toBe("100 g");
    expect(formatAmount({ grams: 90, portion_name: "piece", portion_count: 1 })).toBe(
      "1 piece · 90 g",
    );
    // Portions that are only a weight.
    const weight = { portion_name: "100 g", portion_count: 2, grams: 200 };
    expect(formatAmount(weight)).toBe("200 g");
    // Portions that already carry a count.
    const one = { portion_name: "1 puttu", grams: 151.2 };
    expect(formatAmount({ ...one, portion_count: 1 })).toBe("1 puttu · 151.2 g");
    expect(formatAmount({ ...one, portion_count: 2 })).toBe("2 × puttu · 151.2 g");
    expect(formatAmount({ ...one, portion_count: 0.5 })).toBe("½ puttu · 151.2 g");
    const four = { portion_name: "4 pieces", grams: 60 };
    expect(formatAmount({ ...four, portion_count: 1 })).toBe("4 pieces · 60 g");
    expect(formatAmount({ ...four, portion_count: 2 })).toBe("2 × 4 pieces · 60 g");
    expect(formatAmount({ grams: 180, portion_name: "piece", portion_count: 2 })).toBe(
      "2 × piece · 180 g",
    );
  });

  it("rebuilds a food from a log, unit and per-100 g values included", () => {
    const log = {
      food_id: "f",
      name: "Puttu",
      grams: 180,
      portion_name: "piece",
      portion_count: 2,
      nutrition: { kcal: 430.56, protein_g: 6.46, carbs_g: 79.34, fat_g: 9.14 },
    } as FoodLog;
    expect(foodFromLog(log)).toMatchObject({
      id: "f",
      portions: [{ label: "piece", grams: 90 }],
      per100g: { kcal: 239.2 },
    });
    expect(amountOf(log)).toEqual({ grams: 180, portion_name: "piece", portion_count: 2 });
    const plain = { ...log } as Partial<FoodLog>;
    delete plain.portion_name;
    expect(foodFromLog(plain as FoodLog).portions).toEqual([]);
    expect(amountOf(plain as FoodLog)).toEqual({ grams: 180 });
  });
});
