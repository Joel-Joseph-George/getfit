import { describe, expect, it } from "vitest";
import { BUDGETS, checkBudget, formatBytes, measure } from "./budget.ts";

describe("measure", () => {
  it("reports raw UTF-8 bytes and smaller compressed sizes for repetitive JSON", () => {
    const text = JSON.stringify(Array.from({ length: 500 }, (_, i) => ({ name: "പുട്ട്", i })));
    const s = measure(text);
    expect(s.raw).toBe(Buffer.byteLength(text));
    expect(s.gzip).toBeLessThan(s.raw / 4);
    expect(s.brotli).toBeLessThan(s.gzip);
  });
});

describe("checkBudget", () => {
  it("passes sizes within the budget", () => {
    expect(checkBudget("core", { raw: 1, gzip: 1, brotli: 1 })).toEqual([]);
  });

  it("lists every size over the budget", () => {
    const over = { ...BUDGETS["core"]!, gzip: BUDGETS["core"]!.gzip + 1 };
    expect(checkBudget("core", over)).toEqual(["core: gzip 400.0 KB is over the 400.0 KB budget"]);
  });

  it("fails a chunk that has no budget", () => {
    expect(checkBudget("extra", { raw: 1, gzip: 1, brotli: 1 })).toEqual([
      'chunk "extra" has no size budget',
    ]);
  });

  it("keeps the eager core small enough for a slow phone link", () => {
    // ≤ 400 KB gzip ≈ 2 s at 1.6 Mbit/s.
    expect(BUDGETS["core"]!.gzip).toBeLessThanOrEqual(400_000);
    expect(BUDGETS["world"]!.gzip).toBeLessThanOrEqual(1_000_000);
  });
});

describe("formatBytes", () => {
  it.each([
    [999, "1.0 KB"],
    [277_812, "277.8 KB"],
    [1_590_000, "1.59 MB"],
  ])("%d → %s", (n, s) => {
    expect(formatBytes(n)).toBe(s);
  });
});
