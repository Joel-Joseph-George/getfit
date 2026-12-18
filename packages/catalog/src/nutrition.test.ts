import { describe, expect, it } from "vitest";
import { kcalFromMacros, kcalIsConsistent } from "./nutrition.ts";

describe("kcalFromMacros", () => {
  it("applies 4/4/9 Atwater factors", () => {
    expect(kcalFromMacros(10, 20, 5)).toBe(165);
  });
});

describe("kcalIsConsistent", () => {
  it("accepts values within tolerance", () => {
    expect(kcalIsConsistent(170, 10, 20, 5)).toBe(true);
  });
  it("flags values far from the macro-implied energy", () => {
    expect(kcalIsConsistent(400, 10, 20, 5)).toBe(false);
  });
  it("treats zero-macro foods (water, black coffee) as consistent only at 0 kcal", () => {
    expect(kcalIsConsistent(0, 0, 0, 0)).toBe(true);
    expect(kcalIsConsistent(5, 0, 0, 0)).toBe(false);
  });
});
