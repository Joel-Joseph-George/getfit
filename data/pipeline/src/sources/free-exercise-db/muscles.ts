import type { Muscle } from "@getfit/catalog";
import type { UpstreamMuscle } from "./upstream.ts";

/** Our muscle list (matches free-exercise-db's 17 groups; drawn by the muscle map in #11). */
export const MUSCLES: readonly Muscle[] = [
  { id: "muscle:abdominals", name: "Abdominals", group: "core", views: ["front"] },
  { id: "muscle:abductors", name: "Abductors", group: "legs", views: ["front", "back"] },
  { id: "muscle:adductors", name: "Adductors", group: "legs", views: ["front", "back"] },
  { id: "muscle:biceps", name: "Biceps", group: "arms", views: ["front"] },
  { id: "muscle:calves", name: "Calves", group: "legs", views: ["back", "front"] },
  { id: "muscle:chest", name: "Chest", group: "chest", views: ["front"] },
  { id: "muscle:forearms", name: "Forearms", group: "arms", views: ["front", "back"] },
  { id: "muscle:glutes", name: "Glutes", group: "legs", views: ["back"] },
  { id: "muscle:hamstrings", name: "Hamstrings", group: "legs", views: ["back"] },
  { id: "muscle:lats", name: "Lats", group: "back", views: ["back"] },
  { id: "muscle:lower-back", name: "Lower back", group: "back", views: ["back"] },
  { id: "muscle:middle-back", name: "Middle back", group: "back", views: ["back"] },
  { id: "muscle:neck", name: "Neck", group: "neck", views: ["front", "back"] },
  { id: "muscle:quadriceps", name: "Quadriceps", group: "legs", views: ["front"] },
  { id: "muscle:shoulders", name: "Shoulders", group: "shoulders", views: ["front", "back"] },
  { id: "muscle:traps", name: "Traps", group: "back", views: ["back", "front"] },
  { id: "muscle:triceps", name: "Triceps", group: "arms", views: ["back"] },
];

export const muscleId = (m: UpstreamMuscle): string => `muscle:${m.replace(/\s+/g, "-")}`;

const UPPER = new Set<UpstreamMuscle>([
  "chest",
  "shoulders",
  "biceps",
  "triceps",
  "forearms",
  "lats",
  "middle back",
  "traps",
  "neck",
]);
export const isUpperBody = (m: UpstreamMuscle): boolean => UPPER.has(m);
