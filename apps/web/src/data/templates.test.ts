import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { openDb, type GritleafDB, type WorkoutSet } from "./db.ts";
import { outboxEntries } from "./repo.ts";
import {
  createTemplates,
  exercisesFromWorkout,
  MAX_NAME,
  MAX_REPS,
  MAX_SETS,
  templateProblem,
} from "./templates.ts";
import { createWorkouts, draftFor } from "./workouts.ts";

let db: GritleafDB | undefined;
let n = 0;
afterEach(async () => {
  await db?.delete();
  db = undefined;
});
const setup = () => (db = openDb(`templates-test-${n++}`));

const bench = { exercise_id: "ex:bench", sets: 3, reps: 8 };
const dips = { exercise_id: "ex:dips", sets: 2, reps: 12 };
const set = (fields: Partial<WorkoutSet>) =>
  ({ exercise_id: "ex:bench", weight_kg: 60, reps: 8, is_warmup: false, ...fields }) as WorkoutSet;

describe("templateProblem", () => {
  it("accepts a valid template, limits included", () => {
    expect(templateProblem({ name: "Push day", exercises: [bench, dips] })).toBeUndefined();
    expect(
      templateProblem({
        name: "x".repeat(MAX_NAME),
        exercises: [{ ...bench, sets: MAX_SETS, reps: MAX_REPS }],
      }),
    ).toBeUndefined();
  });

  it.each([
    ["a blank name", { name: "  ", exercises: [bench] }, /name/],
    ["a long name", { name: "x".repeat(MAX_NAME + 1), exercises: [bench] }, /60 characters/],
    ["no exercises", { name: "Push", exercises: [] }, /at least one/],
    ["a repeated exercise", { name: "Push", exercises: [bench, bench] }, /once/],
    ["zero sets", { name: "Push", exercises: [{ ...bench, sets: 0 }] }, /Sets/],
    ["too many sets", { name: "Push", exercises: [{ ...bench, sets: 21 }] }, /Sets/],
    ["part reps", { name: "Push", exercises: [{ ...bench, reps: 7.5 }] }, /Reps/],
    ["reps that aren't a number", { name: "Push", exercises: [{ ...bench, reps: NaN }] }, /Reps/],
  ])("refuses %s", (_, input, message) => {
    expect(templateProblem(input)).toMatch(message);
  });
});

describe("exercisesFromWorkout", () => {
  it("keeps the order, counts working sets and takes the most common reps", () => {
    expect(
      exercisesFromWorkout({ exercise_ids: ["ex:dips", "ex:bench"] }, [
        set({ set_type: "W", is_warmup: true, reps: 15 }),
        set({ reps: 10 }),
        set({ reps: 8 }),
        set({ reps: 8, set_type: "F" }),
        set({ exercise_id: "ex:dips", reps: 12 }),
        set({ exercise_id: "ex:dips", reps: 9 }),
      ]),
    ).toEqual([
      { exercise_id: "ex:dips", sets: 2, reps: 12 },
      { exercise_id: "ex:bench", sets: 3, reps: 8 },
    ]);
  });

  it("leaves out exercises with no working sets and handles old sessions without a list", () => {
    expect(exercisesFromWorkout({ exercise_ids: ["ex:none"] }, [set({ is_warmup: true })])).toEqual(
      [],
    );
    expect(exercisesFromWorkout({}, [set({})])).toEqual([{ ...bench, sets: 1 }]);
  });

  it("keeps very long workouts within the template limits", () => {
    const many = Array.from({ length: 25 }, () => set({ reps: 150 }));
    const exercises = exercisesFromWorkout({}, many);
    expect(exercises).toEqual([{ ...bench, sets: MAX_SETS, reps: MAX_REPS }]);
    expect(templateProblem({ name: "Long", exercises })).toBeUndefined();
  });
});

describe("createTemplates", () => {
  it("saves, lists A–Z, edits and deletes, queueing each write", async () => {
    const templates = createTemplates(setup());
    const push = await templates.save({ name: "  Push day ", exercises: [bench] });
    expect(push.name).toBe("Push day");
    await templates.save({ name: "Legs", exercises: [dips] });
    expect((await templates.list()).map((t) => t.name)).toEqual(["Legs", "Push day"]);

    await templates.save({ name: "Upper", exercises: [dips, bench] }, push.id);
    expect(await templates.get(push.id)).toMatchObject({ name: "Upper", exercises: [dips, bench] });
    await templates.remove(push.id);
    expect(await templates.get(push.id)).toBeUndefined();
    expect((await outboxEntries(db!)).map((e) => [e.op, e.table])).toEqual([
      ["insert", "workout_template"],
      ["insert", "workout_template"],
      ["update", "workout_template"],
      ["delete", "workout_template"],
    ]);
  });

  it("writes nothing when the template isn't valid or is gone", async () => {
    const templates = createTemplates(setup());
    await expect(templates.save({ name: "", exercises: [bench] })).rejects.toThrow("name");
    await expect(templates.save({ name: "Push", exercises: [bench] }, "nope")).rejects.toThrow(
      "not found",
    );
    expect(await outboxEntries(db!)).toEqual([]);
  });
});

describe("starting from a template", () => {
  it("copies the exercises and reads the targets", async () => {
    const templates = createTemplates(setup());
    const w = createWorkouts(db!);
    const push = await templates.save({ name: "Push day", exercises: [bench, dips] });
    const session = await w.start(push);
    expect(session).toMatchObject({
      template_id: push.id,
      exercise_ids: ["ex:bench", "ex:dips"],
    });
    expect(await w.targets(session)).toEqual({
      "ex:bench": { sets: 3, reps: 8 },
      "ex:dips": { sets: 2, reps: 12 },
    });
    await templates.remove(push.id);
    expect(await w.targets(session)).toEqual({});
  });

  it("never starts two workouts, even when tapped twice at once", async () => {
    const w = createWorkouts(setup());
    const [a, b] = await Promise.all([w.start(), w.start({ id: "t", exercises: [bench] })]);
    expect(b.id).toBe(a.id);
    expect(await db!.workout_session.count()).toBe(1);
    expect(await w.targets(a)).toEqual({});
  });

  it("prefills target reps only when there's nothing better", () => {
    expect(draftFor([], [], 8)).toEqual({ weight_kg: 0, reps: 8, set_type: "working" });
    expect(draftFor([], [set({ reps: 5 })], 8).reps).toBe(5);
    expect(draftFor([set({ reps: 6 })], [], 8).reps).toBe(6);
    expect(draftFor([], [])).toEqual({ weight_kg: 0, set_type: "working" });
  });
});
