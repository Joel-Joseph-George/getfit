import { afterEach, describe, expect, it, vi } from "vitest";
import wire from "../../../../crates/core/fixtures/sync.json";
import { deleteUserData } from "./backup.ts";
import { openDb, type GritleafDB } from "./db.ts";
import { createRepo, outboxEntries } from "./repo.ts";
import { MAX_PUSH, syncOnce, type SendSync, type SyncAnswer, type SyncChange } from "./sync.ts";

const open: GritleafDB[] = [];
let n = 0;
function device() {
  const db = openDb(`sync-test-${n++}`);
  open.push(db);
  return db;
}
afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(open.splice(0).map((db) => db.delete()));
});

/** The rules of crates/core/src/sync.rs in a few lines. */
function fakeServer(pageSize = 200) {
  const rows = new Map<string, SyncChange & { version: number }>();
  let version = 0;
  const send: SendSync = (request) => {
    // Through JSON, as over the network.
    const { cursor, changes } = JSON.parse(JSON.stringify(request)) as typeof request;
    expect(changes.length).toBeLessThanOrEqual(MAX_PUSH);
    for (const change of changes) {
      version += 1;
      const key = `${change.table}/${change.row.id}`;
      const stored = rows.get(key);
      if (stored && stored.row.updated_at > change.row.updated_at) continue;
      rows.set(key, { ...change, version });
    }
    const newer = [...rows.values()]
      .filter((r) => r.version > cursor)
      .sort((a, b) => a.version - b.version);
    const page = newer.slice(0, pageSize);
    return Promise.resolve({
      cursor: page.at(-1)?.version ?? cursor,
      changes: page.map(({ table, row }) => ({ table, row })),
      more: newer.length > pageSize,
      refused: [],
    });
  };
  return { send, rows };
}

const at = (time: string) => ({ now: () => new Date(`2026-12-25T${time}:00.000Z`) });
const weights = (db: GritleafDB, time = "08:00") => createRepo(db, "weight_entry", at(time));
const ENTRY = { date: "2026-12-25", weight_kg: 73.5 };

describe("syncOnce", () => {
  it("brings a new device everything, page by page, and empties the outbox", async () => {
    const [phone, laptop] = [device(), device()];
    const { send } = fakeServer(100);
    const repo = weights(phone);
    for (let i = 0; i < MAX_PUSH + 30; i++) await repo.add({ ...ENTRY, weight_kg: 60 + i });
    await syncOnce(phone, send);
    expect(await outboxEntries(phone)).toEqual([]);
    await syncOnce(laptop, send);
    expect(await weights(laptop).list()).toEqual(await repo.list());
    expect(await outboxEntries(laptop)).toEqual([]);
  });

  it("carries edits and deletions both ways, the later one winning", async () => {
    const [phone, laptop] = [device(), device()];
    const { send } = fakeServer();
    const [kept, gone] = [await weights(phone).add(ENTRY), await weights(phone).add(ENTRY)];
    await syncOnce(phone, send);
    await syncOnce(laptop, send);
    await weights(laptop, "10:00").update(kept.id, { weight_kg: 74 });
    await weights(phone, "09:00").update(kept.id, { weight_kg: 99 });
    await weights(phone, "09:00").remove(gone.id);
    for (const db of [laptop, phone, laptop]) await syncOnce(db, send);
    for (const db of [phone, laptop]) {
      const list = await weights(db).list();
      expect(list).toMatchObject([{ id: kept.id, weight_kg: 74 }]);
    }
  });

  it("loses nothing when an answer never arrives", async () => {
    const [phone, laptop] = [device(), device()];
    const { send } = fakeServer();
    await weights(phone).add(ENTRY);
    const lost: SendSync = async (request) => {
      await send(request);
      throw new Error("connection lost");
    };
    await expect(syncOnce(phone, lost)).rejects.toThrow("connection lost");
    expect(await outboxEntries(phone)).toHaveLength(1);
    await syncOnce(phone, send);
    await syncOnce(laptop, send);
    expect(await weights(laptop).list()).toHaveLength(1);
  });

  it("keeps an edit made while the request was on its way", async () => {
    const phone = device();
    const { send, rows } = fakeServer();
    const row = await weights(phone).add(ENTRY);
    let first = true;
    await syncOnce(phone, async (request) => {
      const answer = await send(request);
      if (first) await weights(phone, "09:00").update(row.id, { weight_kg: 75 });
      first = false;
      return answer;
    });
    expect(await weights(phone).get(row.id)).toMatchObject({ weight_kg: 75 });
    expect(rows.get(`weight_entry/${row.id}`)?.row).toMatchObject({ weight_kg: 75 });
  });

  it("drops an answer that arrives after the data was deleted here", async () => {
    const phone = device();
    const { send } = fakeServer();
    await weights(phone).add(ENTRY);
    await syncOnce(phone, send);
    await weights(phone).add(ENTRY);
    let calls = 0;
    const seen: number[] = [];
    await syncOnce(phone, async (request) => {
      seen.push(request.cursor);
      const answer = await send(request);
      if (calls++ === 0) await deleteUserData(phone);
      return answer;
    });
    // It starts over as a new device.
    expect(seen).toEqual([1, 0]);
    expect(await weights(phone).list()).toHaveLength(2);
  });

  it("ends with one profile, the one changed last", async () => {
    const [phone, laptop] = [device(), device()];
    const { send } = fakeServer();
    await createRepo(phone, "profile", at("08:00")).add({ height_cm: 170 });
    await createRepo(laptop, "profile", at("09:00")).add({ height_cm: 171 });
    for (const db of [phone, laptop, phone]) await syncOnce(db, send, at("10:00"));
    for (const db of [phone, laptop])
      expect(await createRepo(db, "profile").list()).toMatchObject([{ height_cm: 171 }]);
  });

  it("isn't held up by a change the server refuses", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const phone = device();
    const row = await weights(phone).add(ENTRY);
    await syncOnce(phone, () =>
      Promise.resolve({
        cursor: 0,
        changes: [],
        more: false,
        refused: [{ index: 0, reason: "date is missing" }],
      }),
    );
    expect(log.mock.calls[0]![0]).toContain(`${row.id}: date is missing`);
    expect(await outboxEntries(phone)).toEqual([]);
    expect(await weights(phone).get(row.id)).toEqual(row);
  });

  it("stores nothing from a newer version it doesn't understand", async () => {
    const phone = device();
    await weights(phone).add(ENTRY);
    const change = { table: "sleep", row: {} as SyncChange["row"] };
    const answer = { cursor: 9, changes: [change], more: false, refused: [] };
    await expect(syncOnce(phone, () => Promise.resolve(answer))).rejects.toThrow('"sleep"');
    expect(await outboxEntries(phone)).toHaveLength(1);
    expect(await phone.meta.count()).toBe(0);
  });

  it("speaks the server's language: the same example as its own test", async () => {
    const phone = device();
    await phone.meta.put({ key: "sync-cursor", value: wire.request.cursor });
    for (const [i, { table, row }] of wire.request.changes.entries())
      await phone.outbox.add({
        id: String(i),
        op: "insert",
        table: table as "weight_entry",
        row_id: row.id,
        row: { ...row, user_id: "local" },
        at: row.updated_at,
      });
    vi.spyOn(console, "error").mockImplementation(() => {});
    const send = vi.fn<SendSync>(() => Promise.resolve(wire.answer satisfies SyncAnswer));
    await syncOnce(phone, send);
    expect(send.mock.calls[0]![0]).toMatchObject(wire.request);
    expect(await weights(phone).list()).toMatchObject([wire.answer.changes[0]!.row]);
  });
});
