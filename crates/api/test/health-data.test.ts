import { randomInt } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { api, browser, signIn } from "./sign-in.ts";

/** What iOS sent, with made-up numbers on the phone. */
const real = JSON.parse(
  readFileSync(new URL("../../core/fixtures/apple-health.json", import.meta.url), "utf8"),
) as { week: object; empty: object };

const as = async (sub: string, email = "biju@gmail.com") =>
  (await signIn(browser(), { sub, email })).body.access_token;

interface Answer {
  key: string;
  connected: boolean;
  received_at: string | null;
  days: number;
  error: { code: string };
}

async function call(method: string, token?: string, body?: unknown) {
  const res = await fetch(`${api}/api/health-data`, {
    method,
    headers: {
      ...(token ? { authorization: token } : {}),
      // Its own address, so tests don't share the rate limit.
      "cf-connecting-ip": `2001:db8:1::${randomInt(1, 0xffff).toString(16)}`,
    },
    ...(body === undefined ? {} : { body: typeof body === "string" ? body : JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as Answer };
}

const newKey = async (token: string) => (await call("PUT", `Bearer ${token}`)).body.key;

/** What a device of this person gets. */
async function pull(token: string, cursor = 0) {
  const res = await fetch(`${api}/api/sync`, {
    method: "POST",
    headers: { authorization: `Bearer ${token}` },
    body: JSON.stringify({ cursor, changes: [] }),
  });
  return (await res.json()) as {
    cursor: number;
    changes: { table: string; row: Record<string, unknown> }[];
  };
}

const today = () => new Date().toISOString().slice(0, 10);

describe("health data", () => {
  it("goes from the shortcut to the person's devices", async () => {
    const token = await as("health-1");
    const status = () => call("GET", `Bearer ${token}`);
    expect((await status()).body).toEqual({ connected: false, received_at: null });
    const key = await newKey(token);
    expect((await status()).body).toEqual({ connected: true, received_at: null });

    // The date of a real week is only in the past once it is.
    const day = today();
    const sent = { steps: `${day} 1500`, active_energy: `${day} 824.4699999999999` };
    expect(await call("POST", `Bearer ${key}`, sent)).toEqual({ status: 200, body: { days: 1 } });
    const first = await pull(token);
    expect(first.changes).toMatchObject([
      { table: "health_day", row: { id: day, date: day, steps: 1500, active_kcal: 824.5 } },
    ]);
    expect((await status()).body.received_at).toMatch(/^\d{4}-.*Z$/);

    // The same again changes nothing; more steps change that day only.
    await call("POST", `Bearer ${key}`, sent);
    expect((await pull(token, first.cursor)).changes).toEqual([]);
    await call("POST", key, { steps: `${day} 2500` });
    const { changes } = await pull(token, first.cursor);
    expect(changes).toMatchObject([{ row: { steps: 2500, active_kcal: 824.5 } }]);
  });

  it("takes what an iPhone really sends", async () => {
    const key = await newKey(await as("health-2"));
    expect((await call("POST", key, real.week)).status).toBe(200);
    expect(await call("POST", key, real.empty)).toEqual({ status: 200, body: { days: 0 } });
  });

  it("a key is good for sending only, and only until the next one", async () => {
    const token = await as("health-3");
    const old = await newKey(token);
    for (const path of ["sync", "me"]) {
      const res = await fetch(`${api}/api/${path}`, {
        method: path === "sync" ? "POST" : "GET",
        headers: { authorization: `Bearer ${old}` },
      });
      expect(res.status, path).toBe(401);
    }
    const next = await newKey(token);
    const refused = { status: 401, body: { error: { code: "unknown_key" } } };
    expect(await call("POST", old, {})).toMatchObject(refused);
    expect((await call("POST", next, {})).status).toBe(200);
    expect((await call("DELETE", `Bearer ${token}`)).status).toBe(200);
    expect(await call("POST", next, {})).toMatchObject(refused);
    // A sign-in isn't a key, nor is nothing.
    expect(await call("POST", `Bearer ${token}`, {})).toMatchObject(refused);
    expect(await call("POST", undefined, {})).toMatchObject(refused);
  });

  it("refuses what isn't health data", async () => {
    const key = await newKey(await as("health-4"));
    for (const body of [
      "nonsense",
      "null",
      { steps: 5 },
      { steps: "2026-12-30" },
      { steps: "yesterday 5" },
      { stairs: "2026-12-30 5" },
      { steps: " ".repeat(70_000) },
    ])
      expect(await call("POST", key, body), JSON.stringify(body).slice(0, 40)).toMatchObject({
        status: 400,
        body: { error: { code: "bad_health_data" } },
      });
  });

  it("needs a sign-in to make, see or stop a key", async () => {
    for (const method of ["GET", "PUT", "DELETE"])
      expect(await call(method), method).toMatchObject({
        status: 401,
        body: { error: { code: "signed_out" } },
      });
    expect((await call("PATCH")).status).toBe(405);
  });

  it("no key for an account that was just deleted", async () => {
    const token = await as("health-5");
    const headers = { authorization: `Bearer ${token}` };
    await fetch(`${api}/api/me`, { method: "DELETE", headers });
    expect((await call("PUT", `Bearer ${token}`)).status).toBe(401);
  });
});
