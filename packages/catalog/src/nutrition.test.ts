import { describe, expect, it } from "vitest";
import { kcalFromMacros, kcalIsConsistent } from "./nutrition.ts";

const m = (proteinG: number, carbsG: number, fatG: number, fibreG?: number) => ({
  proteinG,
  carbsG,
  fatG,
  fibreG,
});

describe("kcalFromMacros", () => {
  it("uses 4/4/9 Atwater factors", () => {
    expect(kcalFromMacros(10, 20, 5)).toBe(165);
  });
  it("counts fibre at 2 kcal/g when given", () => {
    expect(kcalFromMacros(10, 20, 5, 10)).toBe(185);
  });
});

describe("kcalIsConsistent", () => {
  it("accepts values within 15%", () => {
    expect(kcalIsConsistent(170, m(10, 20, 5))).toBe(true);
  });
  it("rejects values far off", () => {
    expect(kcalIsConsistent(400, m(10, 20, 5))).toBe(false);
  });
  it("accepts sources that count fibre energy (USDA) and ones that don't (IFCT)", () => {
    // high-fibre food: 165 without fibre, 225 with 30 g fibre
    expect(kcalIsConsistent(225, m(10, 20, 5, 30))).toBe(true);
    expect(kcalIsConsistent(165, m(10, 20, 5, 30))).toBe(true);
    expect(kcalIsConsistent(300, m(10, 20, 5, 30))).toBe(false);
  });
  it("handles zero macros", () => {
    expect(kcalIsConsistent(0, m(0, 0, 0))).toBe(true);
    expect(kcalIsConsistent(5, m(0, 0, 0))).toBe(false);
  });
  it("honours a custom tolerance", () => {
    expect(kcalIsConsistent(180, m(10, 20, 5), 0.05)).toBe(false);
  });
});
