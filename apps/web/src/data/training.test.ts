import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { seedWorkout } from "../test/workouts.ts";
import { openDb, type GritleafDB } from "./db.ts";
import { createRepo } from "./repo.ts";
import {
  bestSetText,
  chartPoints,
  exerciseDays,
  loadTraining,
  muscleSets,
  newBests,
  oneRepMax,
  trainingSummary,
} from "./training.ts";
import { createWorkouts } from "./workouts.ts";

describe("oneRepMax", () => {
  it("matches the shared Rust formula", () => {
    // The same cases as crates/core/src/strength.rs.
    expect(oneRepMax({ weight_kg: 100, reps: 1 })).toBe(100);
    expect(oneRepMax({ weight_kg: 60, reps: 10 })).toBeCloseTo(80, 9);
  });
  it("doesn't guess without weight, without reps or from very long sets", () => {
    expect(oneRepMax({ weight_kg: 0, reps: 10 })).toBeUndefined();
    expect(oneRepMax({ weight_kg: 60, reps: 0 })).toBeUndefined();
    expect(oneRepMax({ weight_kg: 60, reps: 12 })).toBeCloseTo(84, 9);
    expect(oneRepMax({ weight_kg: 60, reps: 13 })).toBeUndefined();
  });
});

it("names a best set with and without weight", () => {
  expect(bestSetText({ weight_kg: 62.5, reps: 8 })).toBe("62.5 kg × 8");
  expect(bestSetText({ weight_kg: 0, reps: 12 })).toBe("12 reps");
  expect(bestSetText({ weight_kg: 0, reps: 1 })).toBe("1 rep");
});

describe("from logged workouts", () => {
  let db: GritleafDB;
  let n = 0;
  const day = (d: number, h = 9) => new Date(2026, 11, d, h);
  beforeEach(() => {
    db = openDb(`training-test-${n++}`);
  });
  afterEach(() => db.delete());

  it("loads finished workouts, oldest first, without warm-ups or deleted sets", async () => {
    await seedWorkout(db, day(10), { bench: [[60, 8]] });
    const second = await seedWorkout(db, day(3), {
      bench: [
        [40, 10, "W"],
        [55, 8],
        [55, 7],
      ],
    });
    await seedWorkout(db, day(4), { bench: [[40, 10, "W"]] }); // Only a warm-up.
    const discarded = await seedWorkout(db, day(5), { bench: [[200, 1]] });
    const workouts = createWorkouts(db, { now: () => day(12) });
    await workouts.discard(discarded);
    await workouts.deleteSet((await workouts.setsOf(second))[2]!.id);
    const going = await workouts.start();
    await workouts.logSet(going.id, {
      exercise_id: "bench",
      weight_kg: 90,
      reps: 1,
      set_type: "working",
    });

    const { workouts: loaded } = await loadTraining(db);
    expect(loaded.map((w) => [w.date, w.sets.map((s) => s.weight_kg)])).toEqual([
      ["2026-12-03", [55]],
      ["2026-12-10", [60]],
    ]);
  });

  it("sums up an exercise per day, two workouts on a day together", async () => {
    await seedWorkout(db, day(3, 9), {
      bench: [
        [60, 10],
        [70, 3],
      ],
      squat: [[100, 5]],
    });
    await seedWorkout(db, day(3, 18), { bench: [[70, 5]] });
    await seedWorkout(db, day(9), { squat: [[100, 5]] });
    const { workouts } = await loadTraining(db, "bench");
    const days = exerciseDays(workouts, "bench");
    expect(days).toMatchObject([
      {
        date: "2026-12-03",
        sets: 3,
        best: { weight_kg: 70, reps: 5 },
        one_rm: 81.67, // 70 × 5 beats 60 × 10 (80).
        volume_kg: 600 + 210 + 350,
      },
    ]);
    expect(chartPoints(days, "one_rm")).toEqual([{ date: "2026-12-03", value: 81.67 }]);
    expect(chartPoints(days, "volume")).toEqual([{ date: "2026-12-03", value: 1160 }]);
    expect(chartPoints(days, "reps")).toEqual([]);
  });

  it("finds what went better than in every workout before", async () => {
    await seedWorkout(db, day(1), { bench: [[60, 8]], squat: [[100, 5]], dip: [[0, 10]] });
    await seedWorkout(db, day(3), { bench: [[50, 12]] });
    const id = await seedWorkout(db, day(5), {
      // A heavier warm-up doesn't count.
      bench: [
        [90, 1, "W"],
        [60, 8],
        [62.5, 5],
      ],
      squat: [[100, 5]], // The same again.
      dip: [[0, 12]],
      row: [[40, 10]], // The first time.
    });
    await seedWorkout(db, day(9), { bench: [[80, 5]] }); // Later ones don't matter.
    const { workouts } = await loadTraining(db);
    expect(
      newBests(workouts, id).map((b) => [
        b.exercise_id,
        bestSetText(b.best),
        bestSetText(b.before),
      ]),
    ).toEqual([
      ["bench", "62.5 kg × 5", "60 kg × 8"],
      ["dip", "12 reps", "10 reps"],
    ]);
    expect(newBests(workouts, "gone")).toEqual([]);
  });

  it("charts reps for an exercise without weight", async () => {
    await seedWorkout(db, day(3), {
      pullup: [
        [0, 8],
        [0, 10],
      ],
    });
    const days = exerciseDays((await loadTraining(db)).workouts, "pullup");
    expect(days[0]).not.toHaveProperty("one_rm");
    expect(chartPoints(days, "volume")).toEqual([]);
    expect(chartPoints(days, "reps")).toEqual([{ date: "2026-12-03", value: 10 }]);
  });

  it("summarises a range, averaging only over weeks since the first workout", async () => {
    await seedWorkout(db, day(5), { bench: [[60, 8]], squat: [[80, 5]] });
    await seedWorkout(db, day(18), {
      bench: [
        [65, 8],
        [65, 8],
      ],
    });
    const { workouts } = await loadTraining(db);
    const month = trainingSummary(workouts, "2026-11-26", "2026-12-25");
    expect(month.workouts).toBe(2);
    expect(month.weeks).toBe(3); // 5–25 December, not the whole month.
    expect(
      month.exercises.map((e) => [e.id, e.sets, e.best.weight_kg, e.first?.weight_kg]),
    ).toEqual([
      ["bench", 3, 65, 60],
      ["squat", 1, 80, undefined],
    ]);
    const week = trainingSummary(workouts, "2026-12-19", "2026-12-25");
    expect(week).toMatchObject({ workouts: 0, weeks: 1, exercises: [] });
    expect(trainingSummary([], "2026-12-19", "2026-12-25").weeks).toBe(1);
  });

  it("counts 1 per main muscle and ½ per helper, a week", async () => {
    await seedWorkout(db, day(5), {
      bench: [
        [60, 8],
        [60, 8],
        [60, 8],
      ],
      dips: [[0, 10]],
      gone: [[10, 10]],
    });
    const { workouts } = await loadTraining(db);
    const library: Record<string, { primaryMuscles: string[]; secondaryMuscles: string[] }> = {
      bench: { primaryMuscles: ["chest"], secondaryMuscles: ["triceps", "chest"] },
      dips: { primaryMuscles: ["triceps"], secondaryMuscles: ["chest"] },
    };
    const find = (id: string) => library[id];
    expect(muscleSets(workouts, 1, find)).toEqual({
      perWeek: { chest: 3.5, triceps: 2.5 },
      unknown: 1,
    });
    expect(muscleSets(workouts, 2, find).perWeek["chest"]).toBe(1.75);
  });

  it("keeps the names and muscles of deleted custom exercises", async () => {
    const repo = createRepo(db, "custom_exercise");
    const row = await repo.add({
      name: "Band pull",
      equipment: ["band"],
      primary_muscles: ["muscle:lats"],
      secondary_muscles: [],
      instructions: [],
    });
    await repo.remove(row.id);
    expect((await loadTraining(db)).custom).toMatchObject([
      { id: row.id, name: "Band pull", primaryMuscles: ["muscle:lats"], deleted: true },
    ]);
  });
});
