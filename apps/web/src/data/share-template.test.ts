import "fake-indexeddb/auto";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openDb, type GritleafDB } from "./db.ts";
import type { LibraryExercise } from "./exercises.ts";
import { addShared, codeIn, readTemplate, templateLink } from "./share-template.ts";

let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`share-template-test-${n++}`);
});
afterEach(async () => {
  await db.delete();
});

const own: LibraryExercise = {
  id: "0199-own",
  name: "Towel row – ടവൽ 💪",
  equipment: ["bodyweight"],
  level: "beginner",
  primaryMuscles: ["muscle:lats"],
  secondaryMuscles: [],
  instructions: ["Not in the link."],
  images: [],
  custom: true,
};
const pull = {
  name: "Pull day",
  exercises: [
    { exercise_id: "ex:pullups", sets: 4, reps: 6 },
    { exercise_id: own.id, sets: 3, reps: 12 },
  ],
};
/** A code with this in it, whatever it is. */
const code = (value: unknown) => btoa(JSON.stringify(value)).replaceAll("=", "");
const read = (link: string) => readTemplate(codeIn(link)!);

it("comes back whole from its link, own exercises included", () => {
  const link = templateLink(pull, [own], "https://example.test");
  expect(link).toMatch(/^https:\/\/example\.test\/gym\/templates\/shared#t=[\w-]+$/);
  expect(read(`Look: ${link} nice`)).toEqual({
    name: "Pull day",
    exercises: [
      { exercise: "ex:pullups", sets: 4, reps: 6 },
      {
        exercise: {
          name: own.name,
          equipment: ["bodyweight"],
          level: "beginner",
          primary: ["muscle:lats"],
          secondary: [],
        },
        sets: 3,
        reps: 12,
      },
    ],
  });
});

it("refuses to share an exercise that was deleted", () => {
  expect(() => templateLink(pull, [])).toThrow("No exercise 0199-own");
});

it("refuses anything that isn't a whole, valid template", () => {
  const good = { v: 1, n: "Pull", e: [["ex:pullups", 4, 6]] };
  expect(readTemplate(code(good))).toBeDefined();
  const mine = { n: "Row", q: [], p: [], s: [] };
  const bad = [
    null,
    [],
    { ...good, v: 2 },
    { ...good, n: " " },
    { ...good, n: "x".repeat(61) },
    { ...good, e: "no" },
    { ...good, e: [] },
    { ...good, e: ["no"] },
    { ...good, e: [["pullups", 4, 6]] },
    { ...good, e: [["ex:pullups", 0, 6]] },
    { ...good, e: [["ex:pullups", "4", 6]] },
    { ...good, e: [["ex:pullups", 4, 1000]] },
    {
      ...good,
      e: [
        ["ex:pullups", 4, 6],
        ["ex:pullups", 3, 5],
      ],
    },
    { ...good, e: [[7, 4, 6]] },
    { ...good, e: [[{ ...mine, n: "" }, 4, 6]] },
    { ...good, e: [[{ ...mine, p: [["muscle:lats"]] }, 4, 6]] },
    { ...good, e: [[{ ...mine, s: "muscle:lats" }, 4, 6]] },
    {
      ...good,
      e: [
        [mine, 4, 6],
        [{ ...mine, n: "ROW" }, 3, 5],
      ],
    },
  ];
  for (const value of bad) expect(readTemplate(code(value)), JSON.stringify(value)).toBeUndefined();
  expect(readTemplate(code(good).slice(0, -4))).toBeUndefined();
  expect(readTemplate("a".repeat(20_001))).toBeUndefined();
});

it("leaves out equipment and levels it doesn't know", () => {
  const mine = { n: "Row", q: ["bodyweight", "spaceship", 3], l: "godlike", p: [], s: [] };
  expect(
    readTemplate(code({ v: 1, n: "Pull", e: [[mine, 4, 6]] }))?.exercises[0]?.exercise,
  ).toEqual({ name: "Row", equipment: ["bodyweight"], primary: [], secondary: [] });
});

it("adds the template with a copy of the own exercise, and only one copy", async () => {
  const shared = read(templateLink(pull, [own]))!;
  const first = await addShared(db, shared);
  const second = await addShared(db, shared);
  const exercises = await db.custom_exercise.toArray();
  expect(exercises).toHaveLength(1);
  expect(exercises[0]).toMatchObject({ name: own.name, primary_muscles: ["muscle:lats"] });
  const rows = [
    { exercise_id: "ex:pullups", sets: 4, reps: 6 },
    { exercise_id: exercises[0]!.id, sets: 3, reps: 12 },
  ];
  expect(first.exercises).toEqual(rows);
  expect(second.exercises).toEqual(rows);
  expect(second.id).not.toBe(first.id);
  // Each new row waits for sync.
  expect(await db.outbox.count()).toBe(3);
});

it("adds nothing when a part can't be saved", async () => {
  const shared = read(templateLink(pull, [own]))!;
  db.workout_template.hook("creating", () => {
    throw new Error("full");
  });
  await expect(addShared(db, shared)).rejects.toThrow("full");
  expect(await db.custom_exercise.count()).toBe(0);
  expect(await db.outbox.count()).toBe(0);
});
