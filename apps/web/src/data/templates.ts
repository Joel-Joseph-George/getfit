import type { GritleafDB, WorkoutSession, WorkoutSet, WorkoutTemplate } from "./db.ts";
import { createRepo, type RepoOptions } from "./repo.ts";
import { setTypeOf } from "./workouts.ts";

/** Workout templates (#27): named routines ("Push day") with target sets and reps. */

export type TemplateExercise = WorkoutTemplate["exercises"][number];
export type TemplateInput = Pick<WorkoutTemplate, "name" | "exercises">;

export const MAX_NAME = 60;
export const MAX_SETS = 20;
export const MAX_REPS = 100;
/** Starting targets for an exercise added by hand; the user can change them. */
export const DEFAULT_TARGET = { sets: 3, reps: 10 };

const inRange = (n: number, max: number) => Number.isInteger(n) && n >= 1 && n <= max;

/** What's wrong with a template, in words for the user; undefined when it can be saved. */
export function templateProblem({ name, exercises }: TemplateInput): string | undefined {
  if (!name.trim()) return "Give it a name.";
  if (name.trim().length > MAX_NAME) return `Keep the name to ${MAX_NAME} characters.`;
  if (exercises.length === 0) return "Add at least one exercise.";
  if (new Set(exercises.map((e) => e.exercise_id)).size !== exercises.length)
    return "Each exercise can be in a template once.";
  if (!exercises.every((e) => inRange(e.sets, MAX_SETS)))
    return `Sets must be a whole number from 1 to ${MAX_SETS}.`;
  if (!exercises.every((e) => inRange(e.reps, MAX_REPS)))
    return `Reps must be a whole number from 1 to ${MAX_REPS}.`;
  return undefined;
}

/** The value that appears most often; the earliest one wins a tie. */
function mostCommon(values: readonly number[]): number {
  const count = (v: number) => values.filter((x) => x === v).length;
  return values.reduce((best, v) => (count(v) > count(best) ? v : best));
}

/**
 * Targets from a workout: its exercises in order, with the number of sets done
 * and the most common reps. Warm-ups don't count, so an exercise with none but
 * warm-ups (or no sets) is left out.
 */
export function exercisesFromWorkout(
  session: Pick<WorkoutSession, "exercise_ids">,
  sets: readonly WorkoutSet[],
): TemplateExercise[] {
  const ids = [...new Set([...(session.exercise_ids ?? []), ...sets.map((s) => s.exercise_id)])];
  return ids.flatMap((exercise_id) => {
    const reps = sets
      .filter((s) => s.exercise_id === exercise_id && setTypeOf(s) !== "W")
      .map((s) => s.reps);
    if (reps.length === 0) return [];
    return [
      {
        exercise_id,
        sets: Math.min(reps.length, MAX_SETS),
        reps: Math.min(mostCommon(reps), MAX_REPS),
      },
    ];
  });
}

/** Template operations; every write goes through the repo (and so the outbox). */
export function createTemplates(db: GritleafDB, options: RepoOptions = {}) {
  const repo = createRepo(db, "workout_template", options);
  return {
    get: (id: string) => repo.get(id),

    /** Live templates, A–Z. */
    async list(): Promise<WorkoutTemplate[]> {
      return (await repo.list()).sort((a, b) => a.name.localeCompare(b.name));
    },

    /** Creates a template, or replaces the name and exercises of `id`. Throws if it isn't valid. */
    async save(input: TemplateInput, id?: string): Promise<WorkoutTemplate> {
      const problem = templateProblem(input);
      if (problem) throw new Error(problem);
      const fields = { name: input.name.trim(), exercises: input.exercises };
      return id ? repo.update(id, fields) : repo.add(fields);
    },

    remove: (id: string) => repo.remove(id),
  };
}

export type Templates = ReturnType<typeof createTemplates>;
