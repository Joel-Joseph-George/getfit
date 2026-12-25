import { afterEach, describe, expect, it, vi } from "vitest";
import wire from "../../../../crates/core/fixtures/sync.json";
import { deleteUserData } from "./backup.ts";
import { openDb, type GritleafDB } from "./db.ts";
import { createRepo, outboxEntries } from "./repo.ts";
import { fakeSyncServer } from "../test/fake-sync-server.ts";
import {
  MAX_PUSH,
  OtherAccountError,
  syncOnce as sync,
  type SendSync,
  type SyncAnswer,
  type SyncChange,
} from "./sync.ts";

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

function fakeServer(pageSize?: number) {
  const { answer, rows } = fakeSyncServer(pageSize);
  const send: SendSync = (request) => {
    expect(request.changes.length).toBeLessThanOrEqual(MAX_PUSH);
    // Through JSON, as over the network.
    return Promise.resolve(answer(JSON.parse(JSON.stringify(request)) as typeof request));
  };
  return { send, rows };
}
/** Everyone here is the same person, unless the test says otherwise. */
const syncOnce = (db: GritleafDB, send: SendSync, options = {}) =>
  sync(db, send, { account: "asha", ...options });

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
    expect(await phone.meta.get("sync-cursor")).toBeUndefined();
  });

  it("says whether another device changed something here", async () => {
    const [phone, laptop] = [device(), device()];
    const { send } = fakeServer();
    const row = await weights(phone).add(ENTRY);
    // Its own changes are no news.
    expect(await syncOnce(phone, send)).toBe(false);
    expect(await syncOnce(laptop, send)).toBe(true);
    expect(await syncOnce(laptop, send)).toBe(false);
    await weights(laptop, "10:00").remove(row.id);
    await syncOnce(laptop, send);
    expect(await syncOnce(phone, send)).toBe(true);
  });

  it("never sends one account's data to another", async () => {
    const phone = device();
    const { send } = fakeServer();
    await weights(phone).add(ENTRY);
    await syncOnce(phone, send);
    await weights(phone).add(ENTRY);
    const biju = vi.fn(send);
    await expect(sync(phone, biju, { account: "biju" })).rejects.toBeInstanceOf(OtherAccountError);
    expect(biju).not.toHaveBeenCalled();
    // The owner can go on, and a device that was cleared is anyone's.
    await syncOnce(phone, send);
    await deleteUserData(phone);
    await sync(phone, fakeServer().send, { account: "biju" });
    expect(await weights(phone).list()).toEqual([]);
  });

  it("sends large rows in smaller parts", async () => {
    const phone = device();
    const { send, rows } = fakeServer();
    const lengths: number[] = [];
    const name = "x".repeat(50_000);
    for (let i = 0; i < 20; i++) await createRepo(phone, "custom_exercise").add({ name } as never);
    await syncOnce(phone, (request) => {
      lengths.push(JSON.stringify(request).length);
      return send(request);
    });
    expect(Math.max(...lengths)).toBeLessThan(300_000);
    expect(rows.size).toBe(20);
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
