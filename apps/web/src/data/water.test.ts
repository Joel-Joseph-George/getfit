import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { loadCalendar } from "./calendar.ts";
import { openDb, type GritleafDB } from "./db.ts";
import { createRepo } from "./repo.ts";
import { createWater, waterProblem } from "./water.ts";

const DAY = "2026-12-25";
let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`water-test-${n++}`);
});
afterEach(() => db.delete());

describe("water", () => {
  it("adds up one day's drinks, and remembers the last amount", async () => {
    const water = createWater(db);
    expect(await water.day(DAY)).toEqual({ drinks: [], total: 0, goal: undefined, glass: 250 });
    await water.add("2026-12-24", 1000);
    await water.add(DAY, 250);
    const big = await water.add(DAY, 500);
    expect(await water.day(DAY)).toMatchObject({ total: 750, glass: 500 });
    await water.remove(big.id);
    const day = await water.day(DAY);
    expect(day).toMatchObject({ total: 250, glass: 250 });
    expect(day.drinks).toHaveLength(1);
    // 3 drinks and 1 removal wait to sync.
    expect(await db.outbox.count()).toBe(4);
  });

  it("shows in the calendar, without removed drinks", async () => {
    const water = createWater(db);
    await water.add(DAY, 250);
    await water.add(DAY, 300);
    const gone = await water.add("2026-12-24", 300);
    await water.remove(gone.id);
    const { days } = await loadCalendar(db);
    expect(days.get(DAY)?.water_ml).toBe(550);
    expect(days.has("2026-12-24")).toBe(false);
  });

  it("keeps the goal in the profile, with or without one", async () => {
    const water = createWater(db);
    await water.save(DAY, undefined, undefined);
    expect(await db.profile.count()).toBe(0);
    await water.save(DAY, 300, 2000);
    expect(await water.day(DAY)).toMatchObject({ goal: 2000, total: 300 });
    const [profile] = await createRepo(db, "profile").list();
    await createRepo(db, "profile").update(profile!.id, { height_cm: 170 });
    await water.save(DAY, undefined, undefined);
    expect((await water.day(DAY)).goal).toBeUndefined();
    expect(await db.profile.count()).toBe(1);
    expect((await db.profile.get(profile!.id))?.height_cm).toBe(170);
  });

  it("takes only whole amounts in range", () => {
    expect(waterProblem("amount", 250, 1, 3000)).toBeUndefined();
    for (const bad of [0, -5, 3001, 2.5, NaN])
      expect(waterProblem("amount", bad, 1, 3000)).toBe(
        "The amount must be a whole number from 1 to 3,000 ml.",
      );
  });
});
