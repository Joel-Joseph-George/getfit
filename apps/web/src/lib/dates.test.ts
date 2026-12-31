import { describe, expect, it } from "vitest";
import {
  addDays,
  dayName,
  daysBetween,
  isIsoDate,
  isoDate,
  monthName,
  monthStart,
  monthWeeks,
  shortDate,
  shortDay,
  weekName,
  weekStart,
} from "./dates.ts";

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
  it("counts days across months, clock changes and backwards", () => {
    expect(daysBetween("2026-02-27", "2026-03-02")).toBe(3);
    expect(daysBetween("2026-01-01", "2026-12-31")).toBe(364);
    expect(daysBetween("2026-12-25", "2026-12-24")).toBe(-1);
  });
  it("adds the year to short dates only when it differs", () => {
    expect(shortDate("2026-12-01", "2026-12-25")).toBe("1 Dec");
    expect(shortDate("2025-12-01", "2026-12-25")).toBe("1 Dec 2025");
  });
  it("starts weeks on Monday", () => {
    expect(weekStart("2026-12-21")).toBe("2026-12-21");
    expect(weekStart("2026-12-27")).toBe("2026-12-21");
    expect(weekStart("2027-01-02")).toBe("2026-12-28");
  });
  it("moves between months, across years and from their last days", () => {
    expect(monthStart("2026-12-31")).toBe("2026-12-01");
    expect(monthStart("2026-12-31", 1)).toBe("2027-01-01");
    expect(monthStart("2026-03-31", -1)).toBe("2026-02-01");
    expect(monthName("2026-12-31")).toBe("December 2026");
  });
  it("lays a month out in weeks from Monday", () => {
    // 1 December 2026 is a Tuesday.
    const weeks = monthWeeks("2026-12-25");
    expect(weeks).toHaveLength(5);
    expect(weeks[0]!.slice(0, 2)).toEqual([undefined, "2026-12-01"]);
    expect(weeks[4]!.slice(3)).toEqual(["2026-12-31", undefined, undefined, undefined]);
    expect(weeks.flat().filter(Boolean)).toHaveLength(31);
    // February 2027 fits its four weeks exactly.
    expect(monthWeeks("2027-02-10")).toHaveLength(4);
    // August 2026 starts on a Saturday and needs six.
    expect(monthWeeks("2026-08-10")).toHaveLength(6);
  });
  it("names weeks and short days", () => {
    expect(weekName("2026-12-21", "2026-12-25")).toBe("This week");
    expect(weekName("2026-12-14", "2026-12-25")).toBe("Last week");
    expect(weekName("2026-12-07", "2026-12-25")).toBe("7 – 13 December");
    expect(weekName("2026-09-28", "2026-12-25")).toBe("28 September – 4 October");
    expect(shortDay("2026-12-21")).toBe("Mon 21");
  });
  it("names days", () => {
    expect(dayName("2026-12-25", "2026-12-25")).toBe("Today");
    expect(dayName("2026-12-24", "2026-12-25")).toBe("Yesterday");
    expect(dayName("2026-12-21", "2026-12-25")).toBe("Monday 21 December");
  });
});
