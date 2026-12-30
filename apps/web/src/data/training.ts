import { addDays, daysBetween, isoDate } from "../lib/dates.ts";
import { round2 } from "../lib/numbers.ts";
import type { Point } from "./body.ts";
import type { GritleafDB, WorkoutSet } from "./db.ts";
import { fromCustom, type LibraryExercise } from "./exercises.ts";
import { formatKg, setTypeOf, volumeKg } from "./workouts.ts";

/**
 * Training stats (#32), worked out from the finished workouts on this device.
 * Warm-ups never count (docs/design/README.md, "Gym rules").
 */

/** A finished workout and its sets that count, on the local day it started. */
export interface Trained {
  date: string;
  sets: WorkoutSet[];
}

export interface TrainingData {
  /** Oldest first. Workouts with only warm-ups are left out. */
  workouts: Trained[];
  /** The user's own exercises. Deleted ones too: the sets done with them still count. */
  custom: (LibraryExercise & { deleted: boolean })[];
}

/** Every finished workout, or only its sets of one exercise. */
export async function loadTraining(db: GritleafDB, exerciseId?: string): Promise<TrainingData> {
  const [sessions, sets, custom] = await Promise.all([
    db.workout_session.toArray(),
    db.workout_set.toArray(),
    db.custom_exercise.toArray(),
  ]);
  const bySession = new Map<string, WorkoutSet[]>();
  for (const s of sets) {
    if (s.deleted || setTypeOf(s) === "W" || (exerciseId && s.exercise_id !== exerciseId)) continue;
    const list = bySession.get(s.session_id);
    if (list) list.push(s);
    else bySession.set(s.session_id, [s]);
  }
  return {
    workouts: sessions
      .filter((s) => !s.deleted && s.ended_at && bySession.has(s.id))
      .sort((a, b) => a.started_at.localeCompare(b.started_at))
      .map((s) => ({ date: isoDate(new Date(s.started_at)), sets: bySession.get(s.id)! })),
    custom: custom.map((row) => ({ ...fromCustom(row), deleted: row.deleted })),
  };
}

/** Above this, the formula drifts too far from what people can really lift. */
export const MAX_REPS_FOR_1RM = 12;

/**
 * Estimated one-rep max (Epley), as in crates/core/src/strength.rs. None for
 * sets without weight or with too many reps to say.
 */
export function oneRepMax({ weight_kg, reps }: Pick<WorkoutSet, "weight_kg" | "reps">) {
  if (!(weight_kg > 0) || reps < 1 || reps > MAX_REPS_FOR_1RM) return undefined;
  return reps === 1 ? weight_kg : weight_kg * (1 + reps / 30);
}

/** The heaviest set; more reps breaks a tie. The earlier set wins a full tie. */
export function bestSet(sets: readonly WorkoutSet[]): WorkoutSet | undefined {
  return sets.reduce<WorkoutSet | undefined>(
    (best, s) =>
      !best ||
      s.weight_kg > best.weight_kg ||
      (s.weight_kg === best.weight_kg && s.reps > best.reps)
        ? s
        : best,
    undefined,
  );
}

/** "80 kg × 8", or "12 reps" without weight. */
export function bestSetText(set: Pick<WorkoutSet, "weight_kg" | "reps">): string {
  return set.weight_kg > 0
    ? `${formatKg(set.weight_kg)} kg × ${set.reps}`
    : `${set.reps} ${set.reps === 1 ? "rep" : "reps"}`;
}

export interface NewBest {
  exercise_id: string;
  best: WorkoutSet;
  /** The best set of all workouts before. */
  before: WorkoutSet;
}

/** Exercises that went better in this workout than ever before. The first time isn't a record. */
export function newBests(workouts: readonly Trained[], sessionId: string): NewBest[] {
  const at = workouts.findIndex((w) => w.sets[0]?.session_id === sessionId);
  if (at < 0) return [];
  const { sets } = workouts[at]!;
  const earlier = workouts.slice(0, at).flatMap((w) => w.sets);
  return [...new Set(sets.map((s) => s.exercise_id))].flatMap((exercise_id) => {
    const of = (all: WorkoutSet[]) => bestSet(all.filter((s) => s.exercise_id === exercise_id));
    const before = of(earlier);
    const best = of(sets)!;
    return before && bestSet([before, best]) !== before ? [{ exercise_id, best, before }] : [];
  });
}

/** What was done with one exercise on one day. */
export interface ExerciseDay {
  date: string;
  sets: number;
  best: WorkoutSet;
  /** The day's highest estimate, in kg. */
  one_rm?: number;
  volume_kg: number;
}

/** One entry per day, oldest first; two workouts on a day count as one. */
export function exerciseDays(workouts: readonly Trained[], exerciseId: string): ExerciseDay[] {
  const days = new Map<string, WorkoutSet[]>();
  for (const w of workouts) {
    const own = w.sets.filter((s) => s.exercise_id === exerciseId);
    if (own.length > 0) days.set(w.date, [...(days.get(w.date) ?? []), ...own]);
  }
  return [...days].map(([date, sets]) => {
    const estimates = sets.flatMap((s) => oneRepMax(s) ?? []);
    return {
      date,
      sets: sets.length,
      best: bestSet(sets)!,
      ...(estimates.length > 0 ? { one_rm: round2(Math.max(...estimates)) } : {}),
      volume_kg: round2(volumeKg(sets)),
    };
  });
}

/** What an exercise's chart can show. Without weight, only reps say anything. */
export const EXERCISE_CHARTS = [
  { value: "one_rm", label: "1RM", unit: "kg" },
  { value: "volume", label: "Volume", unit: "kg" },
  { value: "reps", label: "Reps", unit: "reps" },
] as const;
export type ExerciseChart = (typeof EXERCISE_CHARTS)[number]["value"];

export function chartPoints(days: readonly ExerciseDay[], chart: ExerciseChart): Point[] {
  return days.flatMap((d) => {
    const value =
      chart === "one_rm"
        ? d.one_rm
        : chart === "volume"
          ? d.volume_kg || undefined
          : d.best.weight_kg > 0
            ? undefined
            : d.best.reps;
    return value === undefined ? [] : [{ date: d.date, value }];
  });
}

export interface ExerciseSummary {
  id: string;
  sets: number;
  best: WorkoutSet;
  /** The best set of the first day, when the best has gone up since. */
  first?: WorkoutSet;
}

export interface TrainingSummary {
  workouts: number;
  /** Weeks the averages are over: at least one, and none from before the first workout ever. */
  weeks: number;
  /** Most sets first. */
  exercises: ExerciseSummary[];
}

/** Totals for from…to (both days included). */
export function trainingSummary(
  all: readonly Trained[],
  from: string,
  to: string,
): TrainingSummary & { inRange: Trained[] } {
  const inRange = all.filter((w) => w.date >= from && w.date <= to);
  const firstEver = all[0]?.date ?? to;
  const start = firstEver > from ? firstEver : from;
  const ids = new Set(inRange.flatMap((w) => w.sets.map((s) => s.exercise_id)));
  const exercises = [...ids].map((id): ExerciseSummary => {
    const days = exerciseDays(inRange, id);
    const best = bestSet(days.map((d) => d.best))!;
    const first = days[0]!.best;
    const better = bestSet([first, best]) !== first;
    return {
      id,
      sets: days.reduce((n, d) => n + d.sets, 0),
      best,
      ...(better ? { first } : {}),
    };
  });
  return {
    inRange,
    workouts: inRange.length,
    weeks: Math.max(1, daysBetween(addDays(start, -1), to) / 7),
    exercises: exercises.sort((a, b) => b.sets - a.sets || a.id.localeCompare(b.id)),
  };
}

type Muscles = Pick<LibraryExercise, "primaryMuscles" | "secondaryMuscles">;

/**
 * Sets a week by muscle: 1 for each main muscle, ½ for each helper. `unknown`
 * counts the sets whose exercise isn't in the library, so they aren't lost silently.
 */
export function muscleSets(
  workouts: readonly Trained[],
  weeks: number,
  find: (exerciseId: string) => Muscles | undefined,
): { perWeek: Record<string, number>; unknown: number } {
  const totals = new Map<string, number>();
  let unknown = 0;
  for (const { exercise_id } of workouts.flatMap((w) => w.sets)) {
    const exercise = find(exercise_id);
    if (!exercise) {
      unknown += 1;
      continue;
    }
    const main = new Set(exercise.primaryMuscles);
    for (const m of main) totals.set(m, (totals.get(m) ?? 0) + 1);
    for (const m of new Set(exercise.secondaryMuscles))
      if (!main.has(m)) totals.set(m, (totals.get(m) ?? 0) + 0.5);
  }
  return {
    perWeek: Object.fromEntries([...totals].map(([m, n]) => [m, n / weeks])),
    unknown,
  };
}
