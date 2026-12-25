import { afterEach, describe, expect, it } from "vitest";
import { LOCAL_USER_ID, openDb, type GritleafDB } from "./db.ts";
import { createRepo, outboxEntries } from "./repo.ts";

let db: GritleafDB;
let n = 0;
afterEach(async () => {
  await db.delete();
});
function fresh() {
  db = openDb(`repo-test-${n++}`);
  let tick = 0;
  // A clock that moves 1 s per call, so timestamps are predictable.
  const now = () => new Date(Date.UTC(2026, 11, 21, 0, 0, tick++));
  return createRepo(db, "weight_entry", { now });
}

describe("repo", () => {
  it("adds a row with id, user, timestamps and deleted=false", async () => {
    const repo = fresh();
    const row = await repo.add({ date: "2026-12-21", weight_kg: 72.5 });
    expect(row).toMatchObject({
      date: "2026-12-21",
      weight_kg: 72.5,
      user_id: LOCAL_USER_ID,
      created_at: "2026-12-21T00:00:00.000Z",
      updated_at: "2026-12-21T00:00:00.000Z",
      deleted: false,
    });
    expect(await repo.get(row.id)).toEqual(row);
    expect(await repo.list()).toEqual([row]);
  });

  it("never dates a change before the row's last one, if the clock was set back", async () => {
    fresh();
    const at = (time: string) =>
      createRepo(db, "weight_entry", { now: () => new Date(`2026-12-21T${time}:00.000Z`) });
    const row = await at("09:00").add({ date: "2026-12-21", weight_kg: 72.5 });
    expect((await at("08:00").update(row.id, { weight_kg: 72 })).updated_at).toBe(row.updated_at);
    expect((await at("08:00").remove(row.id)).updated_at).toBe(row.updated_at);
  });

  it("updates fields and updated_at, keeping created_at", async () => {
    const repo = fresh();
    const row = await repo.add({ date: "2026-12-21", weight_kg: 72.5 });
    const updated = await repo.update(row.id, { weight_kg: 72 });
    expect(updated).toMatchObject({
      id: row.id,
      weight_kg: 72,
      created_at: row.created_at,
      updated_at: "2026-12-21T00:00:01.000Z",
    });
    expect(await repo.get(row.id)).toEqual(updated);
  });

  it("soft-deletes: the row is hidden but kept for sync", async () => {
    const repo = fresh();
    const keep = await repo.add({ date: "2026-12-20", weight_kg: 73 });
    const gone = await repo.add({ date: "2026-12-21", weight_kg: 72 });
    await repo.remove(gone.id);
    expect(await repo.get(gone.id)).toBeUndefined();
    expect(await repo.list()).toEqual([keep]);
    expect(await db.weight_entry.get(gone.id)).toMatchObject({ deleted: true });
    await expect(repo.update(gone.id, { weight_kg: 1 })).rejects.toThrow("not found");
    await expect(repo.remove("missing")).rejects.toThrow("weight_entry missing not found");
  });

  it("records every write in the outbox, in order, with a snapshot", async () => {
    const repo = fresh();
    const row = await repo.add({ date: "2026-12-21", weight_kg: 72.5 });
    await repo.update(row.id, { note: "after run" });
    await repo.remove(row.id);
    const outbox = await outboxEntries(db);
    expect(outbox.map((e) => [e.op, e.table, e.row_id])).toEqual([
      ["insert", "weight_entry", row.id],
      ["update", "weight_entry", row.id],
      ["delete", "weight_entry", row.id],
    ]);
    expect(outbox[1]!.row).toMatchObject({ note: "after run", deleted: false });
    expect(outbox[2]!.row).toMatchObject({ deleted: true });
    expect(outbox[2]!.at).toBe(outbox[2]!.row.updated_at);
  });

  it("writes nothing if the outbox append fails", async () => {
    db = openDb(`repo-test-${n++}`);
    let calls = 0;
    // The second id (the outbox entry's) collides with the first entry's id.
    const repo = createRepo(db, "weight_entry", {
      newId: () => (calls++ < 2 ? `id-${calls}` : "id-2"),
    });
    await repo.add({ date: "2026-12-20", weight_kg: 70 });
    await expect(repo.add({ date: "2026-12-21", weight_kg: 71 })).rejects.toThrow();
    expect(await db.weight_entry.count()).toBe(1);
    expect(await db.outbox.count()).toBe(1);
  });
});
