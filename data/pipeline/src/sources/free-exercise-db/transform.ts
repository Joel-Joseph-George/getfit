import {
  CATALOG_SCHEMA_VERSION,
  formatPath,
  type CatalogInput,
  type Exercise,
  type Issue,
} from "@getfit/catalog";
import { ourPhoto } from "./photos.ts";
import { z } from "zod";
import { classifyMovement } from "./classify.ts";
import { MUSCLES, muscleId } from "./muscles.ts";
import { COMMIT, PHOTO_BASE_PATH, SOURCE_ID, UpstreamExercise } from "./upstream.ts";

type ExerciseInput = z.input<typeof import("@getfit/catalog").Exercise>;

const EQUIPMENT: Record<
  NonNullable<UpstreamExercise["equipment"]>,
  Exercise["equipment"][number]
> = {
  "body only": "bodyweight",
  machine: "machine",
  other: "other",
  "foam roll": "foam-roll",
  kettlebells: "kettlebell",
  dumbbell: "dumbbell",
  cable: "cable",
  barbell: "barbell",
  bands: "band",
  "medicine ball": "medicine-ball",
  "exercise ball": "exercise-ball",
  "e-z curl bar": "ez-bar",
};

const CATEGORY: Record<UpstreamExercise["category"], Exercise["category"]> = {
  strength: "strength",
  stretching: "stretching",
  plyometrics: "plyometrics",
  strongman: "strongman",
  powerlifting: "powerlifting",
  cardio: "cardio",
  "olympic weightlifting": "olympic",
};

export const slugify = (s: string): string =>
  s
    .normalize("NFKD")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

const unique = <T>(xs: readonly T[]): T[] => [...new Set(xs)];

/** Maps one validated upstream record to a catalog exercise. */
export function toExercise(ex: UpstreamExercise): ExerciseInput {
  const primary = unique(ex.primaryMuscles.map(muscleId));
  const secondary = unique(ex.secondaryMuscles.map(muscleId)).filter((m) => !primary.includes(m));
  return {
    id: `ex:${slugify(ex.id)}`,
    name: ex.name.trim(),
    aliases: [],
    category: CATEGORY[ex.category],
    movementPattern: classifyMovement(ex),
    equipment: [ex.equipment ? EQUIPMENT[ex.equipment] : "other"],
    level: ex.level,
    ...(ex.mechanic ? { mechanic: ex.mechanic } : {}),
    primaryMuscles: primary,
    secondaryMuscles: secondary,
    instructions: ex.instructions.map((s) => s.trim()).filter((s) => s.length > 0),
    images: ex.images
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .map(ourPhoto),
    source: { source: SOURCE_ID, id: ex.id },
  };
}

export interface ImportResult {
  catalog: CatalogInput;
  /** Upstream records that were skipped, with the reason. */
  skipped: Issue[];
}

/**
 * Validates every upstream record and maps the good ones. Bad records are
 * skipped and reported (never silently dropped); the input as a whole must
 * be an array.
 */
export function importExercises(raw: unknown): ImportResult {
  if (!Array.isArray(raw)) throw new TypeError("free-exercise-db data must be a JSON array");
  const skipped: Issue[] = [];
  const exercises: ExerciseInput[] = [];
  const seen = new Set<string>();

  raw.forEach((item, i) => {
    const parsed = UpstreamExercise.safeParse(item);
    if (!parsed.success) {
      const first = parsed.error.issues[0];
      skipped.push({
        path: formatPath([i, ...(first?.path ?? [])]),
        message: first?.message ?? "invalid record",
      });
      return;
    }
    if (parsed.data.primaryMuscles.length === 0) {
      skipped.push({ path: `[${i}]`, message: `"${parsed.data.name}" has no primary muscle` });
      return;
    }
    const exercise = toExercise(parsed.data);
    if (seen.has(exercise.id)) {
      skipped.push({ path: `[${i}]`, message: `duplicate id "${exercise.id}"` });
      return;
    }
    seen.add(exercise.id);
    exercises.push(exercise);
  });

  return {
    catalog: {
      schemaVersion: CATALOG_SCHEMA_VERSION,
      sources: [
        {
          id: SOURCE_ID,
          name: "Free Exercise DB",
          url: "https://github.com/yuhonas/free-exercise-db",
          licence: "Unlicense",
          attribution:
            "Exercise data and images: Free Exercise DB (github.com/yuhonas/free-exercise-db)",
          version: COMMIT,
          assetBaseUrl: PHOTO_BASE_PATH,
        },
      ],
      muscles: [...MUSCLES],
      exercises,
      foods: [],
      recipes: [],
    },
    skipped,
  };
}
