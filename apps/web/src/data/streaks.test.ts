import { expect, it } from "vitest";
import { streak } from "./streaks.ts";

// A Friday; its week starts on Monday 21 December.
const TODAY = "2026-12-25";
const days = (...dates: string[]) => streak(dates, TODAY, "day");
const weeks = (...dates: string[]) => streak(dates, TODAY, "week");

it("is empty without anything logged", () => {
  expect(days()).toEqual({ now: 0, longest: 0, done: false });
});

it("counts days in a row, in any order and with repeats", () => {
  expect(days("2026-12-25", "2026-12-23", "2026-12-24", "2026-12-24")).toEqual({
    now: 3,
    longest: 3,
    done: true,
  });
});

it("isn't broken by a today that has nothing yet", () => {
  expect(days("2026-12-23", "2026-12-24")).toEqual({ now: 2, longest: 2, done: false });
});

it("ends after a whole day without anything, and keeps the longest", () => {
  expect(days("2026-12-20", "2026-12-21", "2026-12-22", "2026-12-23")).toEqual({
    now: 0,
    longest: 4,
    done: false,
  });
  expect(days("2026-12-10", "2026-12-11", "2026-12-25")).toEqual({
    now: 1,
    longest: 2,
    done: true,
  });
});

it("leaves out days that are still to come", () => {
  expect(days("2026-12-24", "2026-12-26")).toEqual({ now: 1, longest: 1, done: false });
});

it("counts weeks from Monday to Sunday, over the turn of a year", () => {
  // Sunday the 20th and Monday the 14th are one week; Sunday the 13th is the one before.
  expect(weeks("2026-12-13", "2026-12-14", "2026-12-20")).toEqual({
    now: 2,
    longest: 2,
    done: false,
  });
  expect(weeks("2026-12-13", "2026-12-20", "2026-12-21")).toMatchObject({ now: 3, done: true });
  expect(streak(["2026-12-31", "2027-01-04"], "2027-01-05", "week")).toMatchObject({ now: 2 });
});

it("ends after a whole week without a workout", () => {
  expect(weeks("2026-12-06", "2026-12-13")).toEqual({ now: 0, longest: 2, done: false });
});
