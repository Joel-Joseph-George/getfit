import { readFileSync } from "node:fs";
import { validateCatalog } from "@getfit/catalog";
import { describe, expect, it } from "vitest";
import { importExercises, slugify, toExercise } from "./transform.ts";
import { UpstreamExercise } from "./upstream.ts";

const sample: unknown[] = JSON.parse(
  readFileSync(
    new URL("../../../test/fixtures/free-exercise-db-sample.json", import.meta.url),
    "utf8",
  ),
);
const bench = UpstreamExercise.parse(sample[0]);

describe("slugify", () => {
  it.each([
    ["Barbell_Bench_Press_-_Medium_Grip", "barbell-bench-press-medium-grip"],
    ["3_4_Sit-Up", "3-4-sit-up"],
    ["Farmer's Walk", "farmer-s-walk"],
    ["  Café  Curl ", "cafe-curl"],
  ])("%s → %s", (input, expected) => expect(slugify(input)).toBe(expected));
});

describe("toExercise", () => {
  it("maps a real record", () => {
    expect(toExercise(bench)).toMatchObject({
      id: "ex:barbell-bench-press-medium-grip",
      name: "Barbell Bench Press - Medium Grip",
      category: "strength",
      movementPattern: "horizontal-push",
      equipment: ["barbell"],
      level: "beginner",
      mechanic: "compound",
      primaryMuscles: ["muscle:chest"],
      secondaryMuscles: ["muscle:shoulders", "muscle:triceps"],
      images: [
        "Barbell_Bench_Press_-_Medium_Grip/0.webp",
        "Barbell_Bench_Press_-_Medium_Grip/1.webp",
      ],
      source: { source: "free-exercise-db", id: "Barbell_Bench_Press_-_Medium_Grip" },
    });
  });

  it("handles nulls, duplicates, overlaps and blank lines", () => {
    const e = toExercise({
      ...bench,
      equipment: null,
      mechanic: null,
      category: "olympic weightlifting",
      primaryMuscles: ["chest", "chest"],
      secondaryMuscles: ["chest", "lower back", "lower back"],
      instructions: ["  Lift.  ", "", "   "],
      images: [" a/0.jpg ", ""],
    });
    expect(e.equipment).toEqual(["other"]);
    expect(e).not.toHaveProperty("mechanic");
    expect(e.category).toBe("olympic");
    expect(e.primaryMuscles).toEqual(["muscle:chest"]);
    expect(e.secondaryMuscles).toEqual(["muscle:lower-back"]);
    expect(e.instructions).toEqual(["Lift."]);
    expect(e.images).toEqual(["a/0.webp"]);
  });
});

describe("importExercises", () => {
  it("imports the real sample into a valid catalog part", () => {
    const { catalog, skipped } = importExercises(sample);
    expect(skipped).toEqual([]);
    expect(catalog.exercises).toHaveLength(sample.length);
    const result = validateCatalog(catalog);
    expect(result.ok).toBe(true);
    // the one sample record without images yields a warning, not an error
    expect(result.warnings.map((w) => w.message)).toEqual([expect.stringMatching(/has no images/)]);
  });

  it("records source licence, attribution, pinned version and image base", () => {
    const [source] = importExercises([]).catalog.sources;
    expect(source).toMatchObject({ id: "free-exercise-db", licence: "Unlicense" });
    expect(source?.attribution).toMatch(/Free Exercise DB/);
    expect(source?.version).toMatch(/^[0-9a-f]{40}$/);
    // Our own copy, with the commit in its address.
    expect(source?.assetBaseUrl).toMatch(/^\/exercise-photos\//);
    expect(source?.assetBaseUrl).toContain(source!.version!.slice(0, 8));
  });

  it("throws when the input is not an array", () => {
    expect(() => importExercises({ exercises: [] })).toThrow(TypeError);
  });

  it("skips and reports invalid records, missing primary muscles and duplicates", () => {
    const { catalog, skipped } = importExercises([
      sample[0],
      { ...(sample[0] as object), level: "godlike" },
      { ...(sample[0] as object), primaryMuscles: [] },
      sample[0],
      42,
    ]);
    expect(catalog.exercises).toHaveLength(1);
    expect(skipped.map((s) => s.path)).toEqual(["[1].level", "[2]", "[3]", "[4]"]);
    expect(skipped[1]?.message).toMatch(/no primary muscle/);
    expect(skipped[2]?.message).toMatch(/duplicate id/);
  });
});
