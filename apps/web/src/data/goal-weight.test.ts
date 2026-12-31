import { expect, it } from "vitest";
import {
  caloriesFor,
  goalInView,
  goalProblem,
  goalProgress,
  goalSince,
  type GoalProgress,
} from "./goal-weight.ts";

const at = (date: string, value: number) => ({ date, value });
// More than a week apart, so each average is its own day.
const LOSING = [at("2026-11-01", 80), at("2026-11-20", 78), at("2026-12-20", 76)];
const goal = (target_weight_kg: number, target_weight_on = "2026-11-20") => ({
  target_weight_kg,
  target_weight_on,
});

it("counts from the day the goal was set", () => {
  expect(goalProgress(goal(74), LOSING, "metric")).toEqual({
    target: 74,
    start: 78,
    now: 76,
    change: -2,
    left: 2,
    reached: false,
  });
  // Between two weights: the last one before it. Before all of them: the first.
  expect(goalProgress(goal(74, "2026-12-01"), LOSING, "metric")?.start).toBe(78);
  expect(goalProgress(goal(74, "2026-10-01"), LOSING, "metric")?.start).toBe(80);
  expect(goalProgress({ target_weight_kg: 74 }, LOSING, "metric")?.start).toBe(76);
});

it("goes by the 7-day average", () => {
  const heavyDay = [at("2026-11-20", 78), at("2026-12-19", 74), at("2026-12-20", 75)];
  expect(goalProgress(goal(74.5), heavyDay, "metric")).toMatchObject({ now: 74.5, reached: true });
});

it("has nothing to say without a goal or a weight", () => {
  expect(goalProgress({}, LOSING, "metric")).toBeUndefined();
  expect(goalProgress(goal(74), [], "metric")).toBeUndefined();
});

it("is reached at or past the goal, in the direction it was set", () => {
  const reached = (target: number, now: number) =>
    goalProgress(goal(target), [at("2026-11-20", 78), at("2026-12-20", now)], "metric")?.reached;
  expect([reached(75, 75.1), reached(75, 75), reached(75, 74)]).toEqual([false, true, true]);
  expect([reached(80, 79.9), reached(80, 80), reached(80, 81)]).toEqual([false, true, true]);
  // Staying the same has some room both ways.
  expect([reached(78, 77), reached(78, 79), reached(78, 79.5)]).toEqual([true, true, false]);
});

it("adds up in pounds as shown", () => {
  const p = goalProgress(goal(74), LOSING, "imperial")!;
  expect(p).toMatchObject({ start: 172, now: 167.6, target: 163.1, change: -4.4, left: 4.5 });
});

it("keeps the start when the goal moves on in the same direction", () => {
  const since = (newTarget: number, old = goal(74)) =>
    goalSince(old, LOSING, newTarget, "metric", "2026-12-25");
  expect(since(72)).toBe("2026-11-20");
  expect(since(82)).toBe("2026-12-25");
  // The old one was reached: this is a new goal.
  expect(since(72, goal(77))).toBe("2026-12-25");
  expect(goalSince(undefined, LOSING, 72, "metric", "2026-12-25")).toBe("2026-12-25");
});

it("doesn't take a goal that's underweight, unless it's on the way up", () => {
  // 18.5 × 1.75² = 56.66 kg.
  expect(goalProblem(56, 175, LOSING, "metric")).toContain("starts at 56.7 kg");
  expect(goalProblem(56.7, 175, LOSING, "metric")).toBeUndefined();
  expect(goalProblem(56, 175, LOSING, "imperial")).toContain("starts at 125 lb");
  expect(goalProblem(54, 175, [at("2026-12-20", 50)], "metric")).toBeUndefined();
  // Without a height or a weight there's nothing to go by.
  expect(goalProblem(56, undefined, LOSING, "metric")).toBeUndefined();
  expect(goalProblem(56, 175, [], "metric")).toBeUndefined();
});

it("notices calories that don't fit the goal weight", () => {
  const p = (now: number, reached = false) => ({ now, target: 75, reached }) as GoalProgress;
  expect(caloriesFor({ goal: "lose" }, p(78))).toBeUndefined();
  expect(caloriesFor({ goal: "gain" }, p(78))).toBe("gain");
  expect(caloriesFor({ goal: "lose" }, p(75, true))).toBe("lose");
  expect(caloriesFor({ goal: "maintain" }, p(72))).toBe("maintain");
  expect(caloriesFor({ goal: "gain", targets_custom: true }, p(78))).toBeUndefined();
  expect(caloriesFor({}, p(78))).toBeUndefined();
});

it("draws the goal only where it doesn't flatten the line", () => {
  expect(goalInView(LOSING, 74)).toBe(74);
  expect(goalInView(LOSING, 60)).toBeUndefined();
  expect(goalInView([at("2026-12-20", 76)], 78)).toBe(78);
  expect(goalInView([], 78)).toBeUndefined();
  expect(goalInView(LOSING, undefined)).toBeUndefined();
});
