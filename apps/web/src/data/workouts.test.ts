import "fake-indexeddb/auto";
import { afterEach, describe, expect, it } from "vitest";
import { openDb, type GritleafDB, type WorkoutSet } from "./db.ts";
import { outboxEntries } from "./repo.ts";
import {
  badges,
  countedSets,
  createWorkouts,
  draftFor,
  formatDuration,
  formatKg,
  formatSet,
  setTypeOf,
  summarize,
  volumeKg,
} from "./workouts.ts";

let db: GritleafDB | undefined;
let n = 0;
afterEach(async () => {
  await db?.delete();
  db = undefined;
});

/** A clock that moves forward one minute per call. */
function ticking(start = "2026-12-21T07:00:00.000Z") {
  let t = Date.parse(start);
  return () => new Date((t += 60_000));
}

function setup() {
  db = openDb(`workouts-test-${n++}`);
  return createWorkouts(db, { now: ticking() });
}

const set = (fields: Partial<WorkoutSet>): WorkoutSet =>
  ({ weight_kg: 60, reps: 8, is_warmup: false, ...fields }) as WorkoutSet;

describe("set helpers", () => {
  it("reads the set type, old rows included", () => {
    expect(setTypeOf({ is_warmup: true })).toBe("W");
    expect(setTypeOf({ is_warmup: false })).toBe("working");
    expect(setTypeOf({ is_warmup: false, set_type: "F" })).toBe("F");
  });

  it("numbers working sets and letters the rest", () => {
    expect(
      badges([
        set({ set_type: "W", is_warmup: true }),
        set({}),
        set({ set_type: "F" }),
        set({ set_type: "working" }),
      ]),
    ).toEqual(["W", "1", "F", "2"]);
  });

  it("formats kg, sets and durations", () => {
    expect(formatKg(62.5)).toBe("62.5");
    expect(formatKg(60)).toBe("60");
    expect(formatSet(set({ weight_kg: 22.5, reps: 10 }))).toBe("22.5 × 10");
    expect(formatDuration(42_000)).toBe("0:42");
    expect(formatDuration(38 * 60_000 + 12_000)).toBe("38:12");
    expect(formatDuration(3_725_000)).toBe("1:02:05");
    expect(formatDuration(-5)).toBe("0:00");
  });

  it("leaves warm-ups out of volume and set counts", () => {
    const sets = [
      set({ set_type: "W", is_warmup: true, weight_kg: 40, reps: 10 }),
      set({}),
      set({}),
    ];
    expect(volumeKg(sets)).toBe(960);
    expect(countedSets(sets)).toBe(2);
  });

  it("prefills from last time, then from this session, then blank", () => {
    const prev = [set({ set_type: "W", weight_kg: 40, reps: 10 }), set({ weight_kg: 60, reps: 8 })];
    expect(draftFor([], prev)).toEqual({ weight_kg: 40, reps: 10, set_type: "W" });
    expect(draftFor([set({}), set({})], prev)).toEqual({
      weight_kg: 60,
      reps: 8,
      set_type: "working",
    });
    expect(draftFor([set({ weight_kg: 70, reps: 5 })], [])).toEqual({
      weight_kg: 70,
      reps: 5,
      set_type: "working",
    });
    expect(draftFor([], [])).toEqual({ weight_kg: 0, set_type: "working" });
  });
});

describe("createWorkouts", () => {
  it("runs a whole session through the outbox", async () => {
    const w = setup();
    expect(await w.active()).toBeUndefined();
    const s = await w.start();
    expect(await w.start()).toEqual(s); // one session at a time
    await w.addExercise(s.id, "ex:bench");
    await w.addExercise(s.id, "ex:bench"); // no duplicates
    await w.addExercise(s.id, "ex:row");
    expect((await w.get(s.id))?.exercise_ids).toEqual(["ex:bench", "ex:row"]);

    const warm = await w.logSet(s.id, {
      exercise_id: "ex:bench",
      weight_kg: 40,
      reps: 10,
      set_type: "W",
    });
    expect(warm).toMatchObject({ order: 0, is_warmup: true, set_type: "W" });
    const work = await w.logSet(s.id, {
      exercise_id: "ex:bench",
      weight_kg: 60,
      reps: 8,
      set_type: "working",
      rpe: 8,
    });
    expect(work).toMatchObject({ order: 1, is_warmup: false, rpe: 8 });

    const edited = await w.updateSet(warm.id, { set_type: "F", reps: 12 });
    expect(edited).toMatchObject({ set_type: "F", is_warmup: false, reps: 12 });
    expect((await w.updateSet(work.id, { rpe: undefined })).rpe).toBeUndefined();
    expect((await w.updateSet(work.id, { weight_kg: 62.5 })).is_warmup).toBe(false);
    await w.deleteSet(warm.id);
    expect((await w.setsOf(s.id)).map((x) => x.id)).toEqual([work.id]);

    await w.setNotes(s.id, "Felt strong");
    const done = await w.finish(s.id);
    expect(done.ended_at).toBeDefined();
    expect(await w.active()).toBeUndefined();

    const [summary] = await w.history();
    expect(summary).toMatchObject({ exercises: 2, sets: 1, volume_kg: 500 });
    expect(summary!.duration_ms).toBeGreaterThan(0);
    expect(summary!.session.notes).toBe("Felt strong");

    const ops = (await outboxEntries(db!)).map((e) => `${e.table}:${e.op}`);
    expect(ops).toContain("workout_set:delete");
    expect(ops.filter((o) => o.startsWith("workout_session"))).toHaveLength(5);
  });

  it("lists the exercises done lately, the latest workout's first and each once", async () => {
    const w = setup();
    expect(await w.recentExercises()).toEqual([]);
    const first = await w.start();
    await w.addExercise(first.id, "ex:bench");
    await w.addExercise(first.id, "ex:row");
    await w.finish(first.id);
    const second = await w.start();
    await w.addExercise(second.id, "ex:squat");
    await w.addExercise(second.id, "ex:bench");
    expect(await w.recentExercises()).toEqual(["ex:squat", "ex:bench", "ex:row"]);
  });

  it("finds last time's sets for an exercise, skipping this and unfinished sessions", async () => {
    const w = setup();
    const first = await w.start();
    await w.logSet(first.id, {
      exercise_id: "ex:bench",
      weight_kg: 50,
      reps: 8,
      set_type: "working",
    });
    await w.finish(first.id);
    const second = await w.start();
    await w.logSet(second.id, {
      exercise_id: "ex:row",
      weight_kg: 40,
      reps: 10,
      set_type: "working",
    });
    await w.finish(second.id);
    const now = await w.start();
    await w.logSet(now.id, {
      exercise_id: "ex:bench",
      weight_kg: 55,
      reps: 8,
      set_type: "working",
    });

    const prev = await w.previous("ex:bench", now.id);
    expect(prev.map((s) => s.weight_kg)).toEqual([50]);
    expect(await w.previous("ex:squat", now.id)).toEqual([]);
    expect((await w.history()).map((h) => h.session.id)).toEqual([second.id, first.id]);
  });

  it("moves an exercise up or down, and no further than the ends", async () => {
    const w = setup();
    const s = await w.start();
    for (const id of ["ex:bench", "ex:squat", "ex:row"]) await w.addExercise(s.id, id);
    const order = async () => (await w.get(s.id))?.exercise_ids;
    await w.moveExercise(s.id, "ex:row", -1);
    expect(await order()).toEqual(["ex:bench", "ex:row", "ex:squat"]);
    await w.moveExercise(s.id, "ex:bench", 1);
    expect(await order()).toEqual(["ex:row", "ex:bench", "ex:squat"]);
    await w.moveExercise(s.id, "ex:row", -1);
    await w.moveExercise(s.id, "ex:squat", 1);
    await w.moveExercise(s.id, "ex:curl", 1);
    await w.moveExercise("gone", "ex:row", 1);
    expect(await order()).toEqual(["ex:row", "ex:bench", "ex:squat"]);
  });

  it("puts another exercise in the place of one", async () => {
    const w = setup();
    const s = await w.start();
    for (const id of ["ex:bench", "ex:squat", "ex:row"]) await w.addExercise(s.id, id);
    await w.swapExercise(s.id, "ex:squat", "ex:leg-press");
    // Already there, not there, and no such workout: nothing changes.
    await w.swapExercise(s.id, "ex:bench", "ex:row");
    await w.swapExercise(s.id, "ex:squat", "ex:lunge");
    await w.swapExercise("gone", "ex:bench", "ex:lunge");
    expect((await w.get(s.id))?.exercise_ids).toEqual(["ex:bench", "ex:leg-press", "ex:row"]);
  });

  it("removes an exercise with its sets", async () => {
    const w = setup();
    const s = await w.start();
    await w.addExercise(s.id, "ex:bench");
    await w.logSet(s.id, { exercise_id: "ex:bench", weight_kg: 50, reps: 8, set_type: "working" });
    await w.removeExercise(s.id, "ex:bench");
    expect(await w.setsOf(s.id)).toEqual([]);
    expect((await w.get(s.id))?.exercise_ids).toEqual([]);
  });

  it("summarizes a session still going without a duration", () => {
    const summary = summarize({ started_at: "2026-12-21T07:00:00.000Z" } as never, [
      set({ exercise_id: "ex:a" }),
    ]);
    expect(summary).toEqual({
      session: expect.anything(),
      exercise_ids: ["ex:a"],
      exercises: 1,
      sets: 1,
      volume_kg: 480,
    });
  });
});
