import type { GritleafDB, SetType } from "../data/db.ts";
import { createWorkouts } from "../data/workouts.ts";

/** [kg, reps, type]; the type is "working" when left out. */
export type SeedSet = [weight_kg: number, reps: number, set_type?: SetType];

/** Logs a finished workout at `at`, through the same calls the app makes. */
export async function seedWorkout(
  db: GritleafDB,
  at: Date,
  exercises: Record<string, SeedSet[]>,
): Promise<string> {
  const workouts = createWorkouts(db, { now: () => at });
  const { id } = await workouts.start();
  for (const [exercise_id, sets] of Object.entries(exercises)) {
    await workouts.addExercise(id, exercise_id);
    for (const [weight_kg, reps, set_type = "working"] of sets)
      await workouts.logSet(id, { exercise_id, weight_kg, reps, set_type });
  }
  await workouts.finish(id);
  return id;
}
