import { afterEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "./db.ts";
import { askToKeep, keepLoggedData, keepState } from "./keep-data.ts";
import { createRepo } from "./repo.ts";

let db: GritleafDB | undefined;
afterEach(async () => {
  await db?.delete();
  db = undefined;
});

const storage = (kept: boolean, answer = false) => ({
  persisted: vi.fn(() => Promise.resolve(kept)),
  persist: vi.fn(() => Promise.resolve(answer)),
});

describe("keeping data", () => {
  it("reads the state without asking", async () => {
    const s = storage(false);
    expect(await keepState(s)).toBe("not-kept");
    expect(s.persist).not.toHaveBeenCalled();
    expect(await keepState(storage(true))).toBe("kept");
    expect(await keepState({})).toBe("unsupported");
    expect(await askToKeep({})).toBe("unsupported");
  });

  it("asks only while it isn't kept yet", async () => {
    expect(await askToKeep(storage(false, true))).toBe("kept");
    expect(await askToKeep(storage(false, false))).toBe("not-kept");
    const kept = storage(true);
    expect(await askToKeep(kept)).toBe("kept");
    expect(kept.persist).not.toHaveBeenCalled();
  });

  it("asks at startup only once something has been logged", async () => {
    db = openDb("keep-data-test");
    const s = storage(false);
    await keepLoggedData(db, s);
    expect(s.persist).not.toHaveBeenCalled();
    await createRepo(db, "weight_entry").add({ date: "2026-12-25", weight_kg: 77 });
    await keepLoggedData(db, s);
    expect(s.persist).toHaveBeenCalledOnce();
  });
});
