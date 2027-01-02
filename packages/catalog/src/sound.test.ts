import { describe, expect, it } from "vitest";
import { hasOtherNames, soundKey, soundKeys } from "./sound.ts";

describe("soundKey", () => {
  it.each([
    ["puttu", "putt", "pootu", "putu"],
    ["avial", "aviyal", "avyal"],
    ["dosa", "dosha", "thosa", "dhosa"],
    ["chemmeen", "chemeen", "chemmin"],
    ["theeyal", "thiyal"],
    ["biryani", "biriyani", "biriani"],
    ["pulissery", "pulisseri", "pulishery"],
    ["konju", "konchu"],
    ["parotta", "barotta"],
    ["kadala", "kadalayum"],
    ["sambar", "sambhar", "saambaar"],
  ])("is the same for %s, %s", (first, ...others) => {
    for (const other of others) expect(soundKey(other), other).toBe(soundKey(first));
  });

  it("tells different dishes apart", () => {
    const dishes = ["puttu", "dosa", "idli", "avial", "olan", "kaalan", "kappa", "kanji", "appam"];
    expect(new Set(dishes.map(soundKey)).size).toBe(dishes.length);
  });

  it("leaves Malayalam letters alone", () => {
    expect(soundKey("പുട്ട്")).toBe("പുട്ട്");
  });
});

describe("soundKeys", () => {
  it("knows the Malayalam and English words for the same thing", () => {
    expect(soundKeys("kari")).toEqual(soundKeys("curry"));
    expect(soundKeys("meen")).toEqual(soundKeys("fish"));
    expect(soundKeys("kozhi")).toEqual(soundKeys("chicken"));
  });

  it("takes cemmeen, parata and pathal for chemmeen, parotta and pathiri", () => {
    expect(soundKeys("cemmeen")).toEqual(soundKeys("chemmeen"));
    expect(soundKeys("parata")).toEqual(soundKeys("parotta"));
    expect(soundKeys("pathal")).toEqual(soundKeys("pathiri"));
    expect(["pathal", "cemmeen"].every(hasOtherNames)).toBe(true);
    expect(["milk", "puttu", ""].some(hasOtherNames)).toBe(false);
  });

  it("splits a curry written as one word", () => {
    expect(soundKeys("meencurry")).toEqual(soundKeys("meen").concat(soundKeys("curry")));
    expect(soundKeys("kadalakari")).toEqual(soundKeys("kadala").concat(soundKeys("curry")));
    expect(soundKeys("curry")).toHaveLength(1);
  });

  it("gives nothing when too little is left to tell words apart", () => {
    expect(soundKeys("")).toEqual([]);
    expect(soundKeys("zzzzzz")).toEqual([]);
  });
});
