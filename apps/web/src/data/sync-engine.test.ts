import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, SignedOutError, USER_KEY } from "../auth/session.ts";
import { fakeSyncServer } from "../test/fake-sync-server.ts";
import { openDb, type GritleafDB } from "./db.ts";
import { createRepo, outboxEntries } from "./repo.ts";
import { sender, startSync } from "./sync-engine.ts";
import type { SyncRequest } from "./sync.ts";

const ASHA = { id: "u1", name: "Asha", email: "asha@gmail.com" };
const REQUEST = { cursor: 0, changes: [] };

let db: GritleafDB;
let n = 0;
let server: ReturnType<typeof fakeSyncServer>;
/** Set to answer the next sync requests with an error. */
let syncStatus: number;
const tokens: (string | null)[] = [];

beforeEach(() => {
  db = openDb(`engine-test-${n++}`);
  server = fakeSyncServer();
  syncStatus = 200;
  tokens.length = 0;
  let made = 0;
  localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const json = (body: unknown, status = 200) =>
      Promise.resolve(new Response(JSON.stringify(body), { status }));
    if (url !== "/api/sync")
      return json({ access_token: `t${++made}`, expires_in: 900, user: ASHA });
    tokens.push(new Headers(init.headers).get("authorization"));
    if (syncStatus !== 200) return json({ error: { code: "x" } }, syncStatus);
    return json(server.answer(JSON.parse(init.body as string) as SyncRequest));
  });
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  await db.delete();
});

describe("sender", () => {
  it("signs each request, and gets a new token when the server refuses one", async () => {
    const send = sender(createSession(), "u1");
    await send(REQUEST);
    await send(REQUEST);
    syncStatus = 401;
    await expect(send(REQUEST)).rejects.toThrow("401");
    syncStatus = 200;
    await send(REQUEST);
    expect(tokens).toEqual(["Bearer t1", "Bearer t1", "Bearer t1", "Bearer t2"]);
  });

  it("never sends for someone else", async () => {
    const send = sender(createSession(), "somebody else");
    await expect(send(REQUEST)).rejects.toBeInstanceOf(SignedOutError);
    expect(tokens).toEqual([]);
  });

  it("refuses an answer that isn't a sync answer", async () => {
    server.answer = () => ({}) as never;
    await expect(sender(createSession(), "u1")(REQUEST)).rejects.toThrow("answer");
  });
});

it("syncs at the start and after each save, until it's stopped", async () => {
  const weights = createRepo(db, "weight_entry");
  const onStatus = vi.fn();
  const onNews = vi.fn();
  const add = () => weights.add({ date: "2026-12-25", weight_kg: 73 });
  await add();
  const stop = startSync({ db, session: createSession(), userId: "u1", onStatus, onNews });
  await vi.waitFor(() => expect(server.rows.size).toBe(1));
  await vi.waitFor(() =>
    expect(onStatus).toHaveBeenLastCalledWith(expect.objectContaining({ state: "idle" })),
  );
  expect(onNews).not.toHaveBeenCalled();

  // Saved here, and meanwhile on another device.
  const [mine] = server.rows.values();
  server.answer({
    cursor: 0,
    changes: [{ table: "weight_entry", row: { ...mine!.row, id: "from-another-device" } }],
  });
  await add();
  await vi.waitFor(() => expect(server.rows.size).toBe(3), { timeout: 5000 });
  await vi.waitFor(() => expect(onNews).toHaveBeenCalledOnce());
  expect(await weights.get("from-another-device")).toBeDefined();

  stop();
  await add();
  await new Promise((done) => setTimeout(done, 2300));
  expect(server.rows.size).toBe(3);
  expect(await outboxEntries(db)).toHaveLength(1);
}, 15_000);
