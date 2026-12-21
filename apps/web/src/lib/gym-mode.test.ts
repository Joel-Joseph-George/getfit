import { describe, expect, it } from "vitest";
import {
  currentExerciseIndex,
  exerciseStartedAt,
  GYM_MODE_KEY,
  readGymModePref,
  saveGymModePref,
} from "./gym-mode.ts";

const set = (exercise_id: string, order: number, created_at = "") => ({
  exercise_id,
  order,
  created_at,
});

describe("gym mode preference", () => {
  it("is off by default and round-trips through storage", () => {
    const store = new Map<string, string>();
    const storage = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
    };
    expect(readGymModePref(storage)).toBe(false);
    saveGymModePref(storage, true);
    expect(store.get(GYM_MODE_KEY)).toBe("on");
    expect(readGymModePref(storage)).toBe(true);
    saveGymModePref(storage, false);
    expect(readGymModePref(storage)).toBe(false);
  });

  it("treats missing or throwing storage as off", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    expect(readGymModePref(undefined)).toBe(false);
    expect(readGymModePref(broken)).toBe(false);
    expect(() => saveGymModePref(broken, true)).not.toThrow();
    expect(() => saveGymModePref(undefined, true)).not.toThrow();
  });
});

describe("currentExerciseIndex", () => {
  it("picks the exercise of the latest set, else the first", () => {
    expect(currentExerciseIndex(["a", "b"], [])).toBe(0);
    expect(currentExerciseIndex(["a", "b", "c"], [set("a", 0), set("b", 2), set("a", 1)])).toBe(1);
    // A set for an exercise no longer in the list falls back to the first.
    expect(currentExerciseIndex(["a"], [set("gone", 0)])).toBe(0);
  });
});

describe("exerciseStartedAt", () => {
  const session = { started_at: "2026-12-21T07:00:00.000Z" };
  const at = (min: number) => `2026-12-21T07:${String(min).padStart(2, "0")}:00.000Z`;
  const sets = [set("a", 0, at(5)), set("a", 1, at(8)), set("b", 2, at(12))];

  it("starts the first exercise at the session start", () => {
    expect(exerciseStartedAt(session, sets, "a")).toBe(Date.parse(session.started_at));
  });
  it("starts a later exercise at the set before its first", () => {
    expect(exerciseStartedAt(session, sets, "b")).toBe(Date.parse(at(8)));
  });
  it("starts an exercise with no sets at the latest set, or the session start", () => {
    expect(exerciseStartedAt(session, sets, "c")).toBe(Date.parse(at(12)));
    expect(exerciseStartedAt(session, [], "c")).toBe(Date.parse(session.started_at));
  });
});
