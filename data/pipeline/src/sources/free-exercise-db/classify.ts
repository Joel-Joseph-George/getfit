import type { z } from "zod";
import type { MovementPattern } from "@getfit/catalog";
import { isUpperBody } from "./muscles.ts";
import type { UpstreamExercise } from "./upstream.ts";

type Pattern = z.infer<typeof MovementPattern>;

const has = (name: string, ...words: string[]) => words.some((w) => name.includes(w));

/**
 * Heuristic movement pattern from name + upstream metadata. Rules run in
 * order; the first match wins. Covered by tests on real exercise names.
 */
export function classifyMovement(ex: UpstreamExercise): Pattern {
  const name = ex.name.toLowerCase();
  const primary = ex.primaryMuscles[0];

  if (ex.category === "stretching" || has(name, "stretch", "smr", "foam roll")) return "mobility";
  if (ex.category === "cardio") return "cardio";
  if (has(name, "carry", "farmer", "yoke", "suitcase walk")) return "carry";
  if (has(name, "lunge", "split squat", "step-up", "step up", "bulgarian")) return "lunge";
  if (
    has(
      name,
      "deadlift",
      "good morning",
      "romanian",
      "hip thrust",
      "bridge",
      "swing",
      "pull through",
      "hyperextension",
      "back extension",
      "clean",
      "snatch",
      "rack pull",
    )
  )
    return "hinge";
  if (has(name, "squat", "leg press", "hack", "thruster", "pistol", "wall sit")) return "squat";
  if (primary === "abdominals" || has(name, "plank", "crunch", "sit-up", "russian twist"))
    return "core";

  // Single-joint movements recognisable by name, whatever the upstream mechanic says.
  if (
    primary !== undefined &&
    (has(name, "curl", "kickback", "shrug") || /reverse.*fl(y|ie)/.test(name))
  ) {
    return isUpperBody(primary) ? "isolation-upper" : "isolation-lower";
  }

  if (ex.force === "push" && has(name, "dip")) return "vertical-push";
  if (
    ex.force === "push" &&
    (primary === "shoulders" ||
      has(name, "overhead", "military", "push press", "jerk", "handstand", "arnold", "pike"))
  ) {
    return ex.mechanic === "isolation" ? "isolation-upper" : "vertical-push";
  }
  if (
    ex.force === "push" &&
    ex.mechanic === "compound" &&
    (primary === "chest" || primary === "triceps")
  )
    return "horizontal-push";

  if (
    ex.force === "pull" &&
    has(name, "pulldown", "pull-down", "pull-up", "pullup", "chin", "upright row")
  )
    return "vertical-pull";
  if (ex.force === "pull" && has(name, "row", "face pull")) return "horizontal-pull";
  if (
    ex.force === "pull" &&
    ex.mechanic === "compound" &&
    (primary === "lats" || primary === "middle back")
  ) {
    return primary === "lats" ? "vertical-pull" : "horizontal-pull";
  }

  if (primary !== undefined && ex.mechanic === "isolation") {
    return isUpperBody(primary) ? "isolation-upper" : "isolation-lower";
  }
  return "other";
}
