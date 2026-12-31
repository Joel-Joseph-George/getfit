import type { TemplateInput } from "./templates.ts";

/**
 * Templates to start from (#102), for someone who has none: the usual split of common lifts,
 * our own choice, with the catalog's ids. Once added they're the user's, to change as they like.
 */
export interface ReadyTemplate extends TemplateInput {
  /** What it trains, or when to do it. */
  about: string;
}

const lift = (id: string, sets: number, reps: number) => ({ exercise_id: `ex:${id}`, sets, reps });

export const READY_TEMPLATES: readonly ReadyTemplate[] = [
  {
    name: "Full body A",
    about: "Everything in one workout. Take turns with B, with a rest day between.",
    exercises: [
      lift("barbell-squat", 3, 8),
      lift("barbell-bench-press-medium-grip", 3, 8),
      lift("bent-over-barbell-row", 3, 8),
      lift("side-lateral-raise", 2, 12),
      lift("crunches", 2, 15),
    ],
  },
  {
    name: "Full body B",
    about: "Take turns with A.",
    exercises: [
      lift("romanian-deadlift", 3, 8),
      lift("dumbbell-shoulder-press", 3, 10),
      lift("wide-grip-lat-pulldown", 3, 10),
      lift("leg-press", 3, 10),
      lift("dumbbell-bicep-curl", 2, 12),
    ],
  },
  {
    name: "Push",
    about: "Chest, shoulders and triceps.",
    exercises: [
      lift("barbell-bench-press-medium-grip", 3, 8),
      lift("dumbbell-shoulder-press", 3, 10),
      lift("incline-dumbbell-press", 3, 10),
      lift("side-lateral-raise", 3, 12),
      lift("triceps-pushdown", 3, 12),
    ],
  },
  {
    name: "Pull",
    about: "Back and biceps.",
    exercises: [
      lift("wide-grip-lat-pulldown", 3, 10),
      lift("seated-cable-rows", 3, 10),
      lift("one-arm-dumbbell-row", 3, 10),
      lift("face-pull", 3, 15),
      lift("hammer-curls", 3, 10),
    ],
  },
  {
    name: "Legs",
    about: "Thighs, glutes and calves.",
    exercises: [
      lift("barbell-squat", 3, 8),
      lift("romanian-deadlift", 3, 10),
      lift("leg-press", 3, 10),
      lift("lying-leg-curls", 3, 12),
      lift("standing-calf-raises", 3, 15),
    ],
  },
  {
    name: "At home",
    about: "No weights needed, only a chair or bench for the dips.",
    exercises: [
      lift("bodyweight-squat", 3, 15),
      lift("pushups", 3, 10),
      lift("butt-lift-bridge", 3, 15),
      lift("bench-dips", 3, 10),
      lift("crunches", 3, 15),
    ],
  },
];
