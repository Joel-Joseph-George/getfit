import type { WorkoutSession, WorkoutSet } from "../data/db.ts";
import { WEIGHT_STEP_KG } from "../data/suggest.ts";

/**
 * Gym mode (#26) logic, kept pure so it's unit-testable: the "start in Gym mode"
 * preference, which exercise to show first, and when the current exercise began.
 */

export const GYM_MODE_KEY = "gritleaf.gymMode";

/** kg stepper step, the same as a suggested increase. */
export const KG_STEP = WEIGHT_STEP_KG;

type ReadStorage = Pick<Storage, "getItem">;
type WriteStorage = Pick<Storage, "setItem">;

/** Whether starting or resuming a workout opens Gym mode. Off unless turned on. */
export function readGymModePref(storage: ReadStorage | undefined): boolean {
  try {
    return storage?.getItem(GYM_MODE_KEY) === "on";
  } catch {
    // Storage can throw (private mode, blocked cookies): treat as off.
    return false;
  }
}

export function saveGymModePref(storage: WriteStorage | undefined, on: boolean): void {
  try {
    storage?.setItem(GYM_MODE_KEY, on ? "on" : "off");
  } catch {
    // Not saved; the toggle still works for this visit.
  }
}

/**
 * The exercise to show when Gym mode opens: the one the latest set was logged
 * for (so a reload mid-workout lands where you were), else the first.
 */
export function currentExerciseIndex(
  exerciseIds: readonly string[],
  sets: readonly Pick<WorkoutSet, "exercise_id" | "order">[],
): number {
  const latest = [...sets].sort((a, b) => b.order - a.order)[0];
  const i = latest ? exerciseIds.indexOf(latest.exercise_id) : -1;
  return Math.max(0, i);
}

/**
 * When the exercise "started", for the this-exercise clock (ms since epoch):
 * the set logged just before its first set (when you moved on to it), or the
 * session start. With no sets for it yet: the latest set in the session, or the
 * session start.
 */
export function exerciseStartedAt(
  session: Pick<WorkoutSession, "started_at">,
  sets: readonly Pick<WorkoutSet, "exercise_id" | "order" | "created_at">[],
  exerciseId: string,
): number {
  const sorted = [...sets].sort((a, b) => a.order - b.order);
  const firstOwn = sorted.findIndex((s) => s.exercise_id === exerciseId);
  const before = firstOwn === -1 ? sorted.at(-1) : sorted[firstOwn - 1];
  return Date.parse(before?.created_at ?? session.started_at);
}
