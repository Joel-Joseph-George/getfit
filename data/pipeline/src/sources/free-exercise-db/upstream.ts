/**
 * free-exercise-db (https://github.com/yuhonas/free-exercise-db), Unlicense.
 * Pinned to an exact commit + SHA-256 so imports are reproducible and a
 * changed or tampered upstream file is detected.
 */
import { z } from "zod";

export const SOURCE_ID = "free-exercise-db";
export const COMMIT = "1970b4a8326c2e2f65d289aca7f9b7420fddf48e";
export const DATA_URL = `https://raw.githubusercontent.com/yuhonas/free-exercise-db/${COMMIT}/dist/exercises.json`;
/** The whole repository at COMMIT, for the photos: one download instead of 1,746. */
export const ARCHIVE_URL = `https://codeload.github.com/yuhonas/free-exercise-db/tar.gz/${COMMIT}`;
/**
 * `photosDigest()` of every photo at COMMIT. Update together with COMMIT. It covers the photos
 * and not the archive, because GitHub may compress the same files differently one day.
 */
export const PHOTOS_SHA256 = "01a1a7a342c2a2c218757a247b790192512eb3b88a1a2b4ce64d07827e2ef39c";
/** Where our copy is served. New photos or settings need a new name: browsers keep the old ones. */
export const PHOTO_SET = `${COMMIT.slice(0, 8)}-1`;
export const PHOTO_BASE_PATH = `/exercise-photos/${PHOTO_SET}/`;
/** SHA-256 of `dist/exercises.json` at COMMIT. Update together with COMMIT. */
export const DATA_SHA256 = "11a126919fd0778c7fc9b696ecee9f003876bd854f830d9def5fe02727884755";

export const UpstreamMuscle = z.enum([
  "abdominals",
  "abductors",
  "adductors",
  "biceps",
  "calves",
  "chest",
  "forearms",
  "glutes",
  "hamstrings",
  "lats",
  "lower back",
  "middle back",
  "neck",
  "quadriceps",
  "shoulders",
  "traps",
  "triceps",
]);
export type UpstreamMuscle = z.infer<typeof UpstreamMuscle>;

/** One upstream record. Lenient on nullables, strict on the values we map. */
export const UpstreamExercise = z.object({
  id: z.string().min(1),
  name: z.string().trim().min(1),
  force: z.enum(["push", "pull", "static"]).nullable(),
  level: z.enum(["beginner", "intermediate", "expert"]),
  mechanic: z.enum(["compound", "isolation"]).nullable(),
  equipment: z
    .enum([
      "body only",
      "machine",
      "other",
      "foam roll",
      "kettlebells",
      "dumbbell",
      "cable",
      "barbell",
      "bands",
      "medicine ball",
      "exercise ball",
      "e-z curl bar",
    ])
    .nullable(),
  primaryMuscles: z.array(UpstreamMuscle),
  secondaryMuscles: z.array(UpstreamMuscle),
  instructions: z.array(z.string()),
  category: z.enum([
    "strength",
    "stretching",
    "plyometrics",
    "strongman",
    "powerlifting",
    "cardio",
    "olympic weightlifting",
  ]),
  images: z.array(z.string()),
});
export type UpstreamExercise = z.infer<typeof UpstreamExercise>;
