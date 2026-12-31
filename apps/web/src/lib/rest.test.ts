import { expect, it } from "vitest";
import { DEFAULT_REST_S, readRest, REST_KEY, restFor, saveRest, withRest } from "./rest.ts";

function storage(value?: string) {
  const store = new Map(value === undefined ? [] : [[REST_KEY, value]]);
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
}
const DEFAULTS = { usual_s: DEFAULT_REST_S, own_s: {} };

it("starts with the usual rest and comes back as saved", () => {
  const s = storage();
  expect(readRest(s)).toEqual(DEFAULTS);
  const state = {
    ...withRest(DEFAULTS, "ex:squat", 180, false),
    running: { session: "s1", ends_at: 1000 },
  };
  saveRest(s, state);
  expect(readRest(s)).toEqual(state);
});

it("has a rest for one exercise, or one for all", () => {
  const squat = withRest(DEFAULTS, "ex:squat", 180, false);
  expect([restFor(squat, "ex:squat"), restFor(squat, "ex:curl")]).toEqual([180, 90]);
  const all = withRest(squat, "ex:curl", 0, true);
  expect([restFor(all, "ex:squat"), restFor(all, "ex:curl")]).toEqual([0, 0]);
});

it("ignores what it can't read, and storage that isn't there", () => {
  for (const bad of ["{", "null", "[]", '{"usual_s":"x","own_s":{"a":-1},"running":{"ends_at":1}}'])
    expect(readRest(storage(bad)), bad).toEqual(DEFAULTS);
  const blocked = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  expect(readRest(blocked)).toEqual(DEFAULTS);
  expect(() => saveRest(blocked, DEFAULTS)).not.toThrow();
  expect(readRest(undefined)).toEqual(DEFAULTS);
});
