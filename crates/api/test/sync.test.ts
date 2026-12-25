import { describe, expect, it } from "vitest";
import rows from "../../core/fixtures/rows.json";
import example from "../../core/fixtures/sync.json";
import { api, browser, signIn } from "./sign-in.ts";

interface Change {
  table: string;
  row: Record<string, unknown>;
}
interface SyncAnswer {
  cursor: number;
  changes: Change[];
  more: boolean;
  refused: { index: number; reason: string }[];
}

let people = 0;
/** Signs in a person nobody else in these tests is, or the same one again. */
async function token(sub = `sync-${++people}`) {
  return (await signIn(browser(), { sub })).body.access_token;
}

async function post(auth: string | undefined, body: unknown) {
  const res = await fetch(`${api}/api/sync`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...(auth === undefined ? {} : { authorization: `Bearer ${auth}` }),
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as SyncAnswer };
}
async function sync(auth: string, cursor: number, changes: Change[] = []) {
  const { status, body } = await post(auth, { cursor, changes });
  expect(status).toBe(200);
  return body;
}

const weight = (id: string, kg: number, time = "06:00"): Change => ({
  table: "weight_entry",
  row: {
    ...example.request.changes[0]!.row,
    id,
    weight_kg: kg,
    updated_at: `2026-12-25T${time}:00.000Z`,
  },
});

describe("POST /api/sync", () => {
  it("answers the example that the app's own test uses", async () => {
    expect(await sync(await token(), 0, example.request.changes)).toEqual(example.answer);
  });

  it("gives back every kind of row exactly as it was sent", async () => {
    const auth = await token();
    const changes = Object.entries(rows).map(([table, row]) => ({ table, row }) as Change);
    expect((await sync(auth, 0, changes)).refused).toEqual([]);
    const { changes: back } = await sync(auth, 0);
    const byTable = (list: Change[]) => list.toSorted((a, b) => a.table.localeCompare(b.table));
    expect(byTable(back)).toEqual(byTable(changes));
  });

  it("brings two devices to the same rows, the later edit winning", async () => {
    // Two sign-ins of one person, as on a phone and a laptop.
    const sub = `sync-${++people}`;
    const [phone, laptop] = [await token(sub), await token(sub)];
    const first = await sync(phone, 0, [weight("a", 70), weight("b", 71)]);
    const seen = await sync(laptop, 0);
    expect(seen.changes).toEqual([weight("a", 70), weight("b", 71)]);

    await sync(laptop, seen.cursor, [weight("a", 72, "09:00")]);
    const late = await sync(phone, first.cursor, [weight("a", 99, "08:00")]);
    expect(late.changes).toEqual([weight("a", 72, "09:00")]);
    // Sent again after a lost answer: nothing changes.
    await sync(phone, first.cursor, [weight("a", 99, "08:00")]);
    expect((await sync(laptop, 0)).changes).toContainEqual(weight("a", 72, "09:00"));
  });

  it("sends a long history in parts", async () => {
    const auth = await token();
    for (const part of [0, 1])
      await sync(
        auth,
        0,
        Array.from({ length: 150 }, (_, i) => weight(`${part}-${i}`, 60 + i / 10)),
      );
    const one = await sync(auth, 0);
    const two = await sync(auth, one.cursor);
    expect([one.changes.length, one.more]).toEqual([200, true]);
    expect([two.changes.length, two.more]).toEqual([100, false]);
    expect(new Set([...one.changes, ...two.changes].map((c) => c.row["id"])).size).toBe(300);
  });

  it("never shows or changes another person's rows", async () => {
    const [asha, biju] = [await token(), await token()];
    await sync(asha, 0, [weight("shared-id", 70)]);
    expect((await sync(biju, 0)).changes).toEqual([]);
    // The same id, later: it's Biju's own row, not an edit of Asha's.
    await sync(biju, 0, [weight("shared-id", 99, "09:00")]);
    expect((await sync(asha, 0)).changes).toEqual([weight("shared-id", 70)]);
    // A user id in the row doesn't help.
    const forged = weight("forged", 99);
    forged.row["user_id"] = "someone-else";
    await sync(biju, 0, [forged]);
    expect((await sync(asha, 0)).changes).toHaveLength(1);
  });

  it("needs a sign-in", async () => {
    for (const auth of [undefined, "", "nonsense"])
      expect(await post(auth, example.request), auth).toMatchObject({
        status: 401,
        body: { error: { code: "signed_out" } },
      });
  });

  it("refuses requests that aren't what the app sends", async () => {
    const auth = await token();
    const many = Array.from({ length: 201 }, (_, i) => weight(String(i), 70));
    for (const body of [
      "{",
      {},
      { cursor: -1, changes: [] },
      { cursor: 0, changes: [], user_id: "someone-else" },
      { cursor: 0, changes: many },
      { cursor: 0, changes: [], padding: "x".repeat(1024 * 1024) },
    ])
      expect(await post(auth, body)).toMatchObject({
        status: 400,
        body: { error: { code: "bad_request" } },
      });
    const unknown = { table: "user", row: weight("a", 1).row };
    expect((await sync(auth, 0, [unknown])).refused).toMatchObject([{ index: 0 }]);
    expect((await sync(auth, 0)).changes).toEqual([]);
  });
});

describe("DELETE /api/me", () => {
  const remove = async (auth?: string) => {
    const headers = auth === undefined ? undefined : { authorization: `Bearer ${auth}` };
    const res = await fetch(`${api}/api/me`, { method: "DELETE", ...(headers && { headers }) });
    return { status: res.status, cookies: res.headers.getSetCookie(), body: await res.text() };
  };

  it("deletes everything of this person, on every device, and nobody else's", async () => {
    const sub = `sync-${++people}`;
    const [phone, laptop] = [browser(), browser()];
    const [auth, other] = [
      (await signIn(phone, { sub })).body.access_token,
      (await signIn(laptop, { sub })).body.access_token,
    ];
    const biju = await token();
    for (const who of [auth, biju]) await sync(who, 0, [weight("a", 70)]);

    const gone = await remove(auth);
    expect(gone.status).toBe(200);
    expect(gone.cookies.join()).toMatch(/gritleaf_refresh=;.*Max-Age=0/);

    const out = { status: 401, body: { error: { code: "signed_out" } } };
    for (const b of [phone, laptop]) expect(await b.post("refresh")).toMatchObject(out);
    // The other device's token still runs, but can't bring anything back.
    expect(await post(other, { cursor: 0, changes: [weight("b", 71)] })).toMatchObject(out);
    expect((await sync(other, 0)).changes).toEqual([]);
    expect((await sync(biju, 0)).changes).toEqual([weight("a", 70)]);

    // Signing in again starts a new, empty account.
    expect((await sync(await token(sub), 0)).changes).toEqual([]);
  });

  it("needs a sign-in", async () => {
    for (const auth of [undefined, "nonsense"]) expect((await remove(auth)).status).toBe(401);
  });
});
