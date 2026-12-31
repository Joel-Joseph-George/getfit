import { describe, expect, it } from "vitest";
import type { FoodLog } from "./db.ts";
import { foodFromLog, formatAmount, macrosFor } from "./foods.ts";
import { isQuick, QUICK_NAME, quickItem, quickProblem } from "./quick.ts";

const input = { name: "", kcal: 700, protein_g: undefined, carbs_g: undefined, fat_g: undefined };

describe("quick calories", () => {
  it("logs exactly the numbers typed, and never shows a weight", () => {
    const { food, ...amount } = quickItem({ ...input, name: " Office lunch ", protein_g: 32.5 });
    const nutrition = macrosFor(food.per100g, amount.grams);
    expect(nutrition).toEqual({ kcal: 700, protein_g: 32.5, carbs_g: 0, fat_g: 0 });
    expect(food.name).toBe("Office lunch");
    expect(formatAmount(amount)).toBe("Quick entry");
    // And the same again from the diary.
    const log = { food_id: food.id, name: food.name, nutrition, ...amount } as FoodLog;
    expect(foodFromLog(log)).toEqual(food);
    expect(isQuick(foodFromLog(log))).toBe(true);
  });

  it("is the same food by name, and always another one without a name", () => {
    const id = (name: string) => quickItem({ ...input, name }).food.id;
    expect(id("Office lunch")).toBe(id("office lunch "));
    expect(id("Office lunch")).not.toBe(id("Wedding"));
    expect(quickItem(input).food.name).toBe(QUICK_NAME);
    expect(id("")).not.toBe(id(""));
  });

  it("says what's wrong", () => {
    expect(quickProblem(input)).toBeUndefined();
    for (const kcal of [NaN, 0, -5, 5001])
      expect(quickProblem({ ...input, kcal })).toBe("Enter the calories, up to 5,000.");
    expect(quickProblem({ ...input, fat_g: NaN })).toBe("Fat should be from 0 to 500 g, or empty.");
    expect(quickProblem({ ...input, protein_g: 501 })).toMatch(/^Protein/);
  });
});
