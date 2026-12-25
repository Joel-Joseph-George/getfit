import { describe, expect, it } from "vitest";
import { nearest, niceTicks } from "./chart.ts";

describe("niceTicks", () => {
  it("covers the values in round steps", () => {
    expect(niceTicks(76.8, 78.4)).toEqual([76, 77, 78, 79]);
    expect(niceTicks(60, 95)).toEqual([60, 80, 100]);
    expect(niceTicks(20, 23)).toEqual([20, 21, 22, 23]);
  });
  it("gives a flat line some height, without rounding noise", () => {
    expect(niceTicks(77, 77)).toEqual([76.5, 77, 77.5]);
    expect(niceTicks(77.1, 77.3)).toEqual([76.5, 77, 77.5, 78]);
  });
});

describe("nearest", () => {
  it("finds the closest position; the earlier one wins a tie", () => {
    expect(nearest([0, 10, 50], 12)).toBe(1);
    expect(nearest([0, 10, 50], 30)).toBe(1);
    expect(nearest([0, 10, 50], 99)).toBe(2);
    expect(nearest([40], -5)).toBe(0);
  });
});
