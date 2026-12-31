import { expect, it } from "vitest";
import { loadBar, PLATES, PLATES_KEY, readPlates, savePlates } from "./plates.ts";

function storage(value?: string) {
  const store = new Map(value === undefined ? [] : [[PLATES_KEY, value]]);
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
  };
}
const ALL = { bar: 20, plates: [...PLATES] };

it("loads each side with the fewest plates", () => {
  const side = (kg: number, setup = ALL) => loadBar(kg, setup)?.side;
  expect(side(60)).toEqual([20]);
  expect(side(62.5)).toEqual([20, 1.25]);
  expect(side(100)).toEqual([25, 15]);
  expect(side(20)).toEqual([]);
  expect(side(15)).toBeUndefined();
  // Without a 5, the heaviest plate first would leave 5 kg over.
  expect(side(60, { bar: 20, plates: [15, 10] })).toEqual([10, 10]);
  expect(side(60, { bar: 10, plates: [...PLATES] })).toEqual([25]);
});

it("says what it weighs when the plates can't make it", () => {
  expect(loadBar(61, ALL)).toEqual({ side: [20], total_kg: 60 });
  expect(loadBar(63.7, { bar: 20, plates: [20, 2.5] })).toEqual({ side: [20], total_kg: 60 });
  expect(loadBar(500, { bar: 20, plates: [] })).toEqual({ side: [], total_kg: 20 });
  // The heaviest the app takes.
  expect(loadBar(500, ALL)?.total_kg).toBe(500);
});

it("keeps the gym's bar and plates, and ignores what it can't read", () => {
  const s = storage();
  expect(readPlates(s)).toEqual(ALL);
  savePlates(s, { bar: 15, plates: [20, 10] });
  expect(readPlates(s)).toEqual({ bar: 15, plates: [20, 10] });
  for (const bad of ["{", "null", '{"bar":7,"plates":"x"}'])
    expect(readPlates(storage(bad)), bad).toEqual(ALL);
  expect(readPlates(storage('{"plates":[3,10,"5"]}')).plates).toEqual([10]);
  const blocked = {
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
  };
  expect(readPlates(blocked)).toEqual(ALL);
  expect(() => savePlates(blocked, ALL)).not.toThrow();
});
