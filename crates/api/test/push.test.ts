import { execFileSync } from "node:child_process";
import { createPublicKey, verify } from "node:crypto";
import { describe, expect, inject, it } from "vitest";
import { api, browser, seconds, signIn } from "./sign-in.ts";

const service = inject("pushUrl");

const as = async (sub: string) =>
  (await signIn(browser(), { sub, email: "biju@gmail.com" })).body.access_token;

async function call(method: string, token?: string, body?: unknown) {
  const res = await fetch(`${api}/api/push`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
  return { status: res.status, body: (await res.json()) as { key: string } };
}

interface Got {
  path: string;
  headers: Record<string, string>;
  body: string;
}
const got = async (path: string) =>
  ((await (await fetch(service)).json()) as Got[]).filter((g) => g.path === path);

/** Runs the timer as if it were this moment for the Worker. */
async function timer() {
  const res = await fetch(`${api}/cdn-cgi/handler/scheduled?cron=*/5+*+*+*+*`);
  expect(await res.text()).toBe("ok");
}

/** Lets a device's time come, by moving it in the database. */
function makeDue(...paths: string[]) {
  const list = paths.map((p) => `'${service}${p}'`).join();
  const sql = `UPDATE push_device SET next_at = ${seconds()} WHERE endpoint IN (${list})`;
  const args = ["exec", "wrangler", "d1", "execute", "DB", "--local", "--persist-to"];
  for (let attempt = 1; ; attempt++) {
    try {
      execFileSync("pnpm", [...args, inject("state"), "--command", sql], {
        cwd: new URL("..", import.meta.url),
        stdio: "pipe",
      });
      return;
    } catch (error) {
      // The Worker may be writing for another test at this moment. Starting wrangler again
      // takes long enough to be the pause.
      if (attempt === 5 || !String(error).includes("SQLITE_BUSY")) throw error;
    }
  }
}

/** A minute of the week that isn't soon: twelve hours from now, in UTC. */
const FAR = (Math.floor(seconds() / 60) + 3 * 1440 + 720) % 10080;

describe("reminders", () => {
  it(
    "nudges a device at its time, once, with nothing in the message",
    { timeout: 90_000 },
    async () => {
      const token = await as("push-1");
      const all = ["/phone", "/gone", "/broken", "/later", "/stopped"];
      for (const path of all)
        expect(await call("PUT", token, { endpoint: service + path, minutes: [FAR] })).toEqual({
          status: 200,
          body: {},
        });
      await call("DELETE", token, { endpoint: `${service}/stopped` });
      await timer();
      expect(await got("/phone")).toEqual([]);

      makeDue("/phone", "/gone", "/broken", "/stopped");
      await timer();
      await timer();
      const [message, ...more] = await got("/phone");
      expect(more).toEqual([]);
      expect(message!.body).toBe("");
      expect(message!.headers).toMatchObject({ ttl: "3600" });
      for (const path of ["/gone", "/broken"]) expect(await got(path), path).toHaveLength(1);
      for (const path of ["/later", "/stopped"]) expect(await got(path), path).toEqual([]);

      // The pass is signed with the key that the browser got.
      const { key } = (await call("GET", token)).body;
      const [, pass, k] = /^vapid t=(.+), k=(.+)$/.exec(message!.headers.authorization!)!;
      expect(k).toBe(key);
      const point = Buffer.from(key, "base64url");
      expect(point).toHaveLength(65);
      const publicKey = createPublicKey({
        format: "jwk",
        key: {
          kty: "EC",
          crv: "P-256",
          x: point.subarray(1, 33).toString("base64url"),
          y: point.subarray(33).toString("base64url"),
        },
      });
      const [header, claims, signature] = pass!.split(".");
      expect(
        verify(
          "sha256",
          Buffer.from(`${header}.${claims}`),
          { key: publicKey, dsaEncoding: "ieee-p1363" },
          Buffer.from(signature!, "base64url"),
        ),
      ).toBe(true);
      const said = JSON.parse(Buffer.from(claims!, "base64url").toString()) as { exp: number };
      expect(said).toMatchObject({ aud: service, sub: "https://gritleaf.example" });
      expect(said.exp).toBeGreaterThan(seconds());
      expect(said.exp).toBeLessThan(seconds() + 86_400);
    },
  );

  it("needs a sign-in", async () => {
    const body = { endpoint: `${service}/x`, minutes: [1] };
    for (const [method, sent] of [["GET"], ["PUT", body], ["DELETE", body]] as const)
      expect(await call(method, undefined, sent), method).toMatchObject({
        status: 401,
        body: { error: { code: "signed_out" } },
      });
    expect((await call("POST", undefined, body)).status).toBe(405);
  });

  it("refuses other addresses and times that can't be", async () => {
    const token = await as("push-2");
    const endpoint = `${service}/ok`;
    for (const body of [
      { endpoint: "https://evil.example/x", minutes: [1] },
      { endpoint, minutes: [] },
      { endpoint, minutes: [10080] },
      { endpoint, minutes: ["1"] },
      { endpoint },
      { endpoint, minutes: [1], more: "x".repeat(5000) },
      "nonsense",
    ])
      expect(await call("PUT", token, body), JSON.stringify(body).slice(0, 60)).toMatchObject({
        status: 400,
        body: { error: { code: "bad_request" } },
      });
  });

  it("someone else can't stop a device's reminders", async () => {
    const [mine, other] = [await as("push-3"), await as("push-4")];
    const device = { endpoint: `${service}/mine`, minutes: [FAR] };
    await call("PUT", mine, device);
    // The same answer either way, so it doesn't tell whether the device exists.
    expect(await call("DELETE", other, device)).toEqual({ status: 200, body: {} });
    expect(await call("DELETE", mine, device)).toEqual({ status: 200, body: {} });
  });
});
