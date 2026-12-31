import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { openDb, type GritleafDB } from "./db.ts";
import { createExerciseNotes, MAX_NOTE } from "./exercise-notes.ts";
import { createRepo, outboxEntries } from "./repo.ts";

let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`exercise-notes-test-${n++}`);
});
afterEach(() => db.delete());

describe("exercise notes", () => {
  it("adds, changes and removes a note", async () => {
    const notes = createExerciseNotes(db);
    await notes.save("ex:row", "  Seat on 4 ");
    await notes.save("ex:squat", "Belt from 80 kg");
    expect(await notes.all()).toEqual({ "ex:row": "Seat on 4", "ex:squat": "Belt from 80 kg" });
    await notes.save("ex:row", "Seat on 5");
    await notes.save("ex:squat", " ");
    expect(await notes.all()).toEqual({ "ex:row": "Seat on 5" });
    // One row for each exercise, changed in place, and every change goes to the server.
    expect(await db.exercise_note.count()).toBe(2);
    expect((await outboxEntries(db)).map((e) => e.op)).toEqual([
      "insert",
      "insert",
      "update",
      "delete",
    ]);
  });

  it("writes nothing when nothing changed", async () => {
    const notes = createExerciseNotes(db);
    await notes.save("ex:row", "");
    expect(await outboxEntries(db)).toHaveLength(0);
    await notes.save("ex:row", "Seat on 4");
    await notes.save("ex:row", "Seat on 4 ");
    expect(await outboxEntries(db)).toHaveLength(1);
  });

  it("keeps a note short", async () => {
    const notes = createExerciseNotes(db);
    await notes.save("ex:row", "x".repeat(MAX_NOTE + 50));
    expect((await notes.all())["ex:row"]).toHaveLength(MAX_NOTE);
  });

  it("shows the last one changed when two devices each made one, then keeps one", async () => {
    const at = (time: string) => ({ now: () => new Date(time) });
    const add = (time: string, note: string) =>
      createRepo(db, "exercise_note", at(time)).add({ exercise_id: "ex:row", note });
    await add("2026-12-31T10:00:00Z", "Newer");
    await add("2026-12-31T09:00:00Z", "Older");
    const notes = createExerciseNotes(db, at("2026-12-31T11:00:00Z"));
    expect(await notes.all()).toEqual({ "ex:row": "Newer" });
    await notes.save("ex:row", "Both");
    expect(await notes.all()).toEqual({ "ex:row": "Both" });
    expect(await createRepo(db, "exercise_note").list()).toHaveLength(1);
  });
});
