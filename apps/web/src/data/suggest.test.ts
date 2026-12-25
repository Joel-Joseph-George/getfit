import { describe, expect, it } from "vitest";
import type { WorkoutSet } from "./db.ts";
import { nextDraft, suggestNext } from "./suggest.ts";

const set = (weight_kg: number, reps: number, more: Partial<WorkoutSet> = {}) =>
  ({ weight_kg, reps, is_warmup: false, set_type: "working", ...more }) as WorkoutSet;
const warmup = set(40, 10, { set_type: "W" });
const next = (...args: Parameters<typeof suggestNext>) => {
  const s = suggestNext(...args);
  return s && [s.weight_kg, s.reps];
};

describe("suggestNext with a template", () => {
  const target = { sets: 3, reps: 8 };
  it("adds weight once every set reached the target", () => {
    expect(next([warmup, set(60, 8), set(60, 8), set(60, 9)], target)).toEqual([62.5, 8]);
  });
  it("asks for one more rep while the weakest set is short", () => {
    expect(next([set(60, 8), set(60, 8), set(60, 6)], target)).toEqual([60, 7]);
  });
  it("wants all the sets done before adding weight", () => {
    const s = suggestNext([set(60, 8), set(60, 8)], target);
    expect(s).toMatchObject({ weight_kg: 60, reps: 8 });
    expect(s!.why).toBe("Do all 3 sets before adding weight.");
  });
  it("goes by the top weight, not lighter back-off sets", () => {
    expect(next([set(80, 8), set(80, 8), set(80, 8), set(60, 5)], target)).toEqual([82.5, 8]);
  });
  it("takes two extra reps to move up from a light weight", () => {
    const three = (kg: number, reps: number) => [set(kg, reps), set(kg, reps), set(kg, reps)];
    expect(next(three(10, 8), target)).toEqual([10, 9]);
    expect(next(three(10, 10), target)).toEqual([12.5, 8]);
    expect(next(three(25, 8), target)).toEqual([27.5, 8]);
  });
});

describe("suggestNext without a template", () => {
  it("works up to 12 reps, then adds weight from 8", () => {
    expect(next([set(60, 8)])).toEqual([60, 9]);
    expect(next([set(60, 12), set(60, 12)])).toEqual([62.5, 8]);
  });
  it("keeps strength work at low reps", () => {
    expect(next([set(100, 5)])).toEqual([100, 6]);
    expect(next([set(100, 6)])).toEqual([102.5, 4]);
  });
  it("adds a rep when there's no weight", () => {
    expect(next([set(0, 12), set(0, 9)])).toEqual([0, 10]);
  });
  it("repeats a set that was all-out", () => {
    expect(next([set(60, 12, { set_type: "F" })])).toEqual([60, 12]);
    expect(next([set(60, 12, { rpe: 10 })])).toEqual([60, 12]);
    expect(next([set(60, 12, { rpe: 9.5 })])).toEqual([62.5, 8]);
  });
  it("says nothing without a set that counts", () => {
    expect(suggestNext([])).toBeUndefined();
    expect(suggestNext([warmup, set(60, 3, { set_type: "R" })])).toBeUndefined();
  });
});

describe("nextDraft", () => {
  const previous = [warmup, set(60, 12), set(60, 12), set(50, 12)];
  const suggestion = suggestNext(previous)!; // 62.5 × 8
  const draft = (...current: WorkoutSet[]) => {
    const d = nextDraft(current, previous, undefined, suggestion);
    return [d.weight_kg, d.reps, d.set_type];
  };
  it("stays with last time until a set is done at the suggestion", () => {
    expect(draft()).toEqual([40, 10, "W"]);
    expect(draft(warmup)).toEqual([60, 12, "working"]);
    expect(draft(warmup, set(60, 12))).toEqual([60, 12, "working"]);
    expect(draft(warmup, set(65, 8))).toEqual([60, 12, "working"]);
  });
  it("then follows it, but leaves back-off sets as they were", () => {
    expect(draft(warmup, set(62.5, 7))).toEqual([62.5, 7, "working"]);
    expect(draft(warmup, set(62.5, 8), set(62.5, 7))).toEqual([50, 12, "working"]);
  });
  it("follows extra reps at the same weight only once they're reached", () => {
    const last = [set(60, 8), set(60, 7)];
    const more = suggestNext(last)!; // 60 × 8
    expect(nextDraft([set(60, 9)], last, undefined, more).reps).toBe(9);
    expect(nextDraft([set(60, 7)], last, undefined, more).reps).toBe(7);
  });
  it("is the plain prefill without a suggestion", () => {
    expect(nextDraft([], [], 8)).toEqual({ weight_kg: 0, reps: 8, set_type: "working" });
  });
});
