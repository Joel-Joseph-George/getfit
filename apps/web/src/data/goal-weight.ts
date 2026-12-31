import { KG_PER_LB, type Goal } from "../lib/targets.ts";
import { movingAverage, toShown, unitOf, type Point, type Units } from "./body.ts";
import type { Profile } from "./db.ts";

/**
 * How far the goal weight is (#102). It goes by the 7-day average, so one heavy day
 * doesn't take a reached goal away. Weights are in the person's unit, rounded as shown,
 * so the numbers on screen always add up.
 */
export interface GoalProgress {
  target: number;
  /** The average when the goal was set, and now. */
  start: number;
  now: number;
  /** From the start: negative is lighter. */
  change: number;
  /** Still to lose or gain, never negative. */
  left: number;
  reached: boolean;
}

const oneDecimal = (n: number) => Math.round(n * 10) / 10;

/** Someone who wants to stay the same is on target this close to it: weight moves by itself. */
const STAY_KG = 1;

/** Undefined without a goal, or without any weight. */
export function goalProgress(
  { target_weight_kg, target_weight_on }: Pick<Profile, "target_weight_kg" | "target_weight_on">,
  weight: readonly Point[],
  units: Units,
): GoalProgress | undefined {
  const trend = movingAverage(weight);
  const latest = trend.at(-1);
  if (target_weight_kg === undefined || !latest) return undefined;
  const on = target_weight_on ?? latest.date;
  // Someone may set the goal first and step on the scale later.
  const first = trend.findLast((p) => p.date <= on) ?? trend[0]!;
  const [target, start, now] = [target_weight_kg, first.value, latest.value].map((kg) =>
    toShown(kg, "weight", units),
  ) as [number, number, number];
  const gap = oneDecimal(now - target);
  const reached =
    start === target
      ? Math.abs(gap) <= toShown(STAY_KG, "weight", units)
      : start > target
        ? gap <= 0
        : gap >= 0;
  return {
    target,
    start,
    now,
    change: oneDecimal(now - start),
    left: reached ? 0 : Math.abs(gap),
    reached,
  };
}

/** The day a changed goal counts from: going on in the same direction keeps what's been done. */
export function goalSince(
  profile: Pick<Profile, "target_weight_kg" | "target_weight_on"> | undefined,
  weight: readonly Point[],
  newTarget: number,
  units: Units,
  today: string,
): string {
  const old = profile && goalProgress(profile, weight, units);
  const target = toShown(newTarget, "weight", units);
  const sameWay =
    old && !old.reached && Math.sign(old.target - old.start) === Math.sign(target - old.start);
  return (sameWay && profile.target_weight_on) || today;
}

/**
 * Below a body mass index of 18.5, adults count as underweight: World Health
 * Organization, "Obesity: preventing and managing the global epidemic", Technical
 * Report Series 894, Geneva 2000.
 */
const LOWEST_BMI = 18.5;

/** Why a goal isn't one to lose weight for, in words for the user. Gaining towards it is fine. */
export function goalProblem(
  target: number,
  heightCm: number | undefined,
  weight: readonly Point[],
  units: Units,
): string | undefined {
  const now = movingAverage(weight).at(-1)?.value;
  if (!heightCm || now === undefined || target >= now) return undefined;
  const lowest = LOWEST_BMI * (heightCm / 100) ** 2;
  if (target >= lowest) return undefined;
  // Rounded up, so the weight in the message is itself allowed.
  const shown = Math.ceil((lowest / (units === "metric" ? 1 : KG_PER_LB)) * 10) / 10;
  return `That's underweight for your height. The healthy range starts at ${shown} ${unitOf("weight", units)}.`;
}

/** What the calories are for when that no longer fits the goal weight. Own targets are left alone. */
export function caloriesFor(
  profile: Pick<Profile, "goal" | "targets_custom">,
  { reached, now, target }: GoalProgress,
): Goal | undefined {
  const fits: Goal = reached ? "maintain" : now > target ? "lose" : "gain";
  const goal = profile.goal as Goal | undefined;
  return goal && !profile.targets_custom && goal !== fits ? goal : undefined;
}

/** The goal for the chart, unless it's so far off that it would flatten the line. */
export function goalInView(line: readonly Point[], goal: number | undefined): number | undefined {
  if (goal === undefined || line.length === 0) return undefined;
  const values = line.map((p) => p.value);
  const [low, high] = [Math.min(...values), Math.max(...values)];
  const room = Math.max(2, high - low);
  return goal >= low - room && goal <= high + room ? goal : undefined;
}
