import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createBody, dateProblem, movingAverage, toShown, toStored, valueProblem } from "./body.ts";
import { openDb, type GritleafDB } from "./db.ts";
import { createRepo, outboxEntries } from "./repo.ts";

describe("movingAverage", () => {
  it("averages the last seven days and skips days with no value", () => {
    const points = [
      { date: "2026-12-01", value: 80 },
      { date: "2026-12-03", value: 78 },
      { date: "2026-12-07", value: 76 }, // 1–7 December: all three.
      { date: "2026-12-08", value: 77 }, // The 1st is out now.
      { date: "2026-12-30", value: 75 },
    ];
    expect(movingAverage(points).map((p) => p.value)).toEqual([80, 79, 78, 77, 75]);
    expect(movingAverage([])).toEqual([]);
  });
});

describe("units and limits", () => {
  it("shows what was typed, in pounds and inches too", () => {
    for (const lb of [160.5, 171.3, 99.9])
      expect(toShown(toStored(lb, "weight", "imperial"), "weight", "imperial")).toBe(lb);
    for (const inch of [32.5, 14.1])
      expect(toShown(toStored(inch, "waist", "imperial"), "waist", "imperial")).toBe(inch);
    expect(toStored(100, "waist", "imperial")).toBe(254);
    expect(toStored(18, "body_fat", "imperial")).toBe(18);
  });
  it("catches typos and says the range in the user's unit", () => {
    expect(valueProblem(77.1, "weight", "metric")).toBeUndefined();
    expect(valueProblem(771, "weight", "metric")).toBe("Weight should be from 30 to 300 kg.");
    expect(valueProblem(20, "weight", "imperial")).toBe("Weight should be from 66 to 661 lb.");
    expect(valueProblem(NaN, "waist", "metric")).toBe("Waist should be from 10 to 250 cm.");
    expect(valueProblem(1, "body_fat", "imperial")).toBe("Body fat should be from 2 to 70 %.");
  });
  it("refuses missing and future dates", () => {
    expect(dateProblem("", "2026-12-25")).toBe("Choose a date.");
    expect(dateProblem("2026-12-26", "2026-12-25")).toMatch("future");
    expect(dateProblem("2026-12-25", "2026-12-25")).toBeUndefined();
  });
});

describe("createBody", () => {
  let db: GritleafDB;
  let n = 0;
  beforeEach(() => {
    db = openDb(`body-test-${n++}`);
  });
  afterEach(() => db.delete());

  it("keeps one weight a day, in date order", async () => {
    const body = createBody(db);
    await body.setWeight("2026-12-25", 77);
    await body.setWeight("2026-12-20", 78);
    await body.setWeight("2026-12-25", 76.5);
    expect(await body.load()).toMatchObject({
      units: "metric",
      weight: [
        { date: "2026-12-20", value: 78 },
        { date: "2026-12-25", value: 76.5 },
      ],
    });
    await body.setWeight("2026-12-25", undefined);
    await body.setWeight("2026-12-24", undefined); // Nothing there: fine.
    expect((await body.load()).weight).toHaveLength(1);
  });

  it("copes with several rows for a day: the newest shows, and a change leaves one", async () => {
    // The profile adds a row each time the weight there changes.
    const repo = createRepo(db, "weight_entry");
    await repo.add({ date: "2026-12-25", weight_kg: 70 });
    await repo.add({ date: "2026-12-25", weight_kg: 80 });
    const body = createBody(db);
    expect((await body.load()).weight).toEqual([{ date: "2026-12-25", value: 80 }]);
    await body.setWeight("2026-12-25", 79);
    expect((await repo.list()).map((r) => r.weight_kg)).toEqual([79]);
  });

  it("sets a day's measurements together and removes the ones left out", async () => {
    const body = createBody(db);
    await body.setMeasurements("2026-12-25", { waist: 82, body_fat: 18 });
    await body.setMeasurements("2026-12-25", { waist: 81, chest: 100 });
    const { measurements } = await body.load();
    expect(measurements.waist).toEqual([{ date: "2026-12-25", value: 81 }]);
    expect(measurements.chest).toHaveLength(1);
    expect(measurements.body_fat).toEqual([]);
  });

  it("saves all of a day's measurements or none", async () => {
    const body = createBody(db);
    db.measurement.hook("creating", (_key, row) => {
      if (row.kind === "chest") throw new Error("QuotaExceededError");
    });
    await expect(body.setMeasurements("2026-12-25", { waist: 82, chest: 100 })).rejects.toThrow();
    expect((await body.load()).measurements.waist).toEqual([]);
    expect(await outboxEntries(db)).toEqual([]);
  });
});
