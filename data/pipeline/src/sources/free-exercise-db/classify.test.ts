import { describe, expect, it } from "vitest";
import { classifyMovement } from "./classify.ts";
import type { UpstreamExercise } from "./upstream.ts";

function ex(name: string, over: Partial<UpstreamExercise> = {}): UpstreamExercise {
  return {
    id: name,
    name,
    force: "push",
    level: "beginner",
    mechanic: "compound",
    equipment: "barbell",
    primaryMuscles: ["chest"],
    secondaryMuscles: [],
    instructions: [],
    category: "strength",
    images: [],
    ...over,
  };
}

describe("classifyMovement", () => {
  it.each([
    ["Quad Stretch", { category: "stretching" as const }, "mobility"],
    ["Lats-SMR", { category: "strength" as const }, "mobility"],
    ["Elliptical Trainer", { category: "cardio" as const }, "cardio"],
    ["Farmer's Walk", { primaryMuscles: ["forearms" as const] }, "carry"],
    ["Barbell Walking Lunge", { primaryMuscles: ["quadriceps" as const] }, "lunge"],
    ["Bulgarian Split Squat", { primaryMuscles: ["quadriceps" as const] }, "lunge"],
    ["Dumbbell Step Ups", { primaryMuscles: ["quadriceps" as const] }, "lunge"],
    [
      "Barbell Deadlift",
      { force: "pull" as const, primaryMuscles: ["lower back" as const] },
      "hinge",
    ],
    ["Barbell Hip Thrust", { primaryMuscles: ["glutes" as const] }, "hinge"],
    ["Power Clean", { force: "pull" as const, primaryMuscles: ["hamstrings" as const] }, "hinge"],
    ["Barbell Squat", { primaryMuscles: ["quadriceps" as const] }, "squat"],
    ["Leg Press", { primaryMuscles: ["quadriceps" as const] }, "squat"],
    ["Plank", { force: "static" as const, primaryMuscles: ["abdominals" as const] }, "core"],
    ["Cable Crunch", { force: "pull" as const, primaryMuscles: ["abdominals" as const] }, "core"],
    [
      "Hammer Curls",
      {
        force: "pull" as const,
        mechanic: "isolation" as const,
        primaryMuscles: ["biceps" as const],
      },
      "isolation-upper",
    ],
    [
      "Drag Curl",
      { force: "pull" as const, primaryMuscles: ["biceps" as const] },
      "isolation-upper",
    ],
    [
      "Seated Leg Curl",
      { force: "pull" as const, primaryMuscles: ["hamstrings" as const] },
      "isolation-lower",
    ],
    ["Glute Kickback", { primaryMuscles: ["glutes" as const] }, "isolation-lower"],
    [
      "Barbell Shrug",
      { force: "pull" as const, primaryMuscles: ["traps" as const] },
      "isolation-upper",
    ],
    [
      "Reverse Machine Flyes",
      { force: "pull" as const, primaryMuscles: ["shoulders" as const] },
      "isolation-upper",
    ],
    ["Dips - Triceps Version", { primaryMuscles: ["triceps" as const] }, "vertical-push"],
    ["Standing Military Press", { primaryMuscles: ["shoulders" as const] }, "vertical-push"],
    ["Push Press", { primaryMuscles: ["shoulders" as const] }, "vertical-push"],
    [
      "Side Lateral Raise",
      { mechanic: "isolation" as const, primaryMuscles: ["shoulders" as const] },
      "isolation-upper",
    ],
    ["Barbell Bench Press - Medium Grip", {}, "horizontal-push"],
    ["Close-Grip Push-Up", { primaryMuscles: ["triceps" as const] }, "horizontal-push"],
    [
      "Wide-Grip Lat Pulldown",
      { force: "pull" as const, primaryMuscles: ["lats" as const] },
      "vertical-pull",
    ],
    ["Pullups", { force: "pull" as const, primaryMuscles: ["lats" as const] }, "vertical-pull"],
    [
      "Upright Row - With Bands",
      { force: "pull" as const, primaryMuscles: ["traps" as const] },
      "vertical-pull",
    ],
    [
      "Bent Over Barbell Row",
      { force: "pull" as const, primaryMuscles: ["middle back" as const] },
      "horizontal-pull",
    ],
    [
      "Face Pull",
      { force: "pull" as const, primaryMuscles: ["shoulders" as const] },
      "horizontal-pull",
    ],
    ["Rope Climb", { force: "pull" as const, primaryMuscles: ["lats" as const] }, "vertical-pull"],
    [
      "Inverted Hang",
      { force: "pull" as const, primaryMuscles: ["middle back" as const] },
      "horizontal-pull",
    ],
    [
      "Leg Extensions",
      { mechanic: "isolation" as const, primaryMuscles: ["quadriceps" as const] },
      "isolation-lower",
    ],
    [
      "Box Jump",
      { category: "plyometrics" as const, primaryMuscles: ["quadriceps" as const] },
      "other",
    ],
    ["Mystery Move", { force: null, mechanic: null, primaryMuscles: [] }, "other"],
  ] satisfies [string, Partial<UpstreamExercise>, string][])("%s → %s", (name, over, expected) => {
    expect(classifyMovement(ex(name, over))).toBe(expected);
  });
});
