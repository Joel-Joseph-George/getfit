import type { WorkoutSet } from "./db.ts";
import { draftFor, setTypeOf, type SetDraft, type Target } from "./workouts.ts";

/**
 * What to try next for an exercise (#51), from the last workout that had it.
 * "Double progression": add reps until every set reaches the goal, then add
 * weight and start again. Plain rules, so the reason can always be shown.
 */

export interface Suggestion {
  weight_kg: number;
  reps: number;
  /** Last time's top weight, which this builds on. */
  from_kg: number;
  /** Shown to the user, after "Try 62.5 kg × 8". */
  why: string;
}

/** The smallest common plate pair (2 × 1.25 kg). */
export const WEIGHT_STEP_KG = 2.5;
/** Below this a step is over 10% more, so it takes a few extra reps to earn it. */
const LIGHT_KG = 25;
const LIGHT_EXTRA_REPS = 2;

/** Without a template: the reps to reach before adding weight, and to start again from. */
const NORMAL = { goal: 12, restart: 8 };
/** The same for strength work, which is what 6 reps or fewer looks like. */
const HEAVY = { goal: 6, restart: 4 };

export function suggestNext(
  previous: readonly WorkoutSet[],
  target?: Target,
): Suggestion | undefined {
  // Warm-ups say nothing about strength, and rest-pause sets are cut short on purpose.
  const work = previous.filter((s) => !["W", "R"].includes(setTypeOf(s)));
  if (work.length === 0) return undefined;
  const from_kg = Math.max(...work.map((s) => s.weight_kg));
  const top = work.filter((s) => s.weight_kg === from_kg);
  // The weakest set decides: the goal is for all of them to get there.
  const reps = Math.min(...top.map((s) => s.reps));
  const same = { from_kg, weight_kg: from_kg };

  if (from_kg === 0) return { ...same, reps: reps + 1, why: "One more rep than last time." };

  const allOut = top.some((s) => setTypeOf(s) === "F" || (s.rpe ?? 0) >= 10);
  if (allOut) return { ...same, reps, why: "Last time was all-out, so repeat it first." };

  const range = target
    ? { goal: target.reps, restart: target.reps }
    : reps <= HEAVY.goal
      ? HEAVY
      : NORMAL;
  const needed = range.goal + (from_kg < LIGHT_KG ? LIGHT_EXTRA_REPS : 0);
  if (reps < needed) return { ...same, reps: reps + 1, why: "One more rep than last time." };
  if (target && top.length < target.sets)
    return { ...same, reps: range.goal, why: `Do all ${target.sets} sets before adding weight.` };
  return {
    from_kg,
    weight_kg: from_kg + WEIGHT_STEP_KG,
    reps: range.restart,
    why: `You did ${reps} reps in every set last time.`,
  };
}

/**
 * The next row, prefilled from last time (`draftFor`). Once a set has been done
 * at the suggestion, the sets that were at last time's top weight follow it.
 */
export function nextDraft(
  current: readonly WorkoutSet[],
  previous: readonly WorkoutSet[],
  targetReps?: number,
  suggestion?: Suggestion,
): SetDraft {
  const draft = draftFor(current, previous, targetReps);
  const last = current.findLast((s) => setTypeOf(s) !== "W");
  if (!suggestion || !last || draft.set_type !== "working") return draft;
  const following =
    last.weight_kg === suggestion.weight_kg &&
    (suggestion.weight_kg > suggestion.from_kg || last.reps >= suggestion.reps);
  return following && draft.weight_kg === suggestion.from_kg
    ? { ...draft, weight_kg: last.weight_kg, reps: last.reps }
    : draft;
}
