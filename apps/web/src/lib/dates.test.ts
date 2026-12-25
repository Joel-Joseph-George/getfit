import { describe, expect, it } from "vitest";
import { addDays, dayName, isIsoDate, isoDate } from "./dates.ts";

describe("dates", () => {
  it("writes the local date", () => {
    expect(isoDate(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05");
  });
  it("adds days across months, years and leap days", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2026-03-01", -1)).toBe("2026-02-28");
    expect(addDays("2028-02-28", 1)).toBe("2028-02-29");
  });
  it("only accepts real dates", () => {
    expect(isIsoDate("2026-12-25")).toBe(true);
    for (const bad of ["2026-02-30", "2026-13-01", "25-12-2026", "", 20261225, undefined])
      expect(isIsoDate(bad)).toBe(false);
  });
  it("names days", () => {
    expect(dayName("2026-12-25", "2026-12-25")).toBe("Today");
    expect(dayName("2026-12-24", "2026-12-25")).toBe("Yesterday");
    expect(dayName("2026-12-21", "2026-12-25")).toBe("Monday 21 December");
  });
});
