import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { api, browser, signIn, tokenFor } from "./sign-in.ts";

/** Notes about the app (#164). Asha is in the `ALLOWED_EMAILS` setting, so she reads them. */

interface Answer {
  notes: { id: string; text: string; page: string | null; name: string; created_at: number }[];
  error: { code: string };
}

async function call(method: string, token?: string, body?: object, path = "") {
  const res = await fetch(`${api}/api/feedback${path}`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: (await res.json()) as Answer };
}
const refused = (status: number, code: string) => ({ status, body: { error: { code } } });
const note = (more: object = {}) => ({
  id: randomUUID(),
  text: "The plus button is hard to reach",
  page: "/food/add",
  version: "939d45f",
  ...more,
});

/** Someone new, let in with a link from Asha. */
async function friend(host: string) {
  const made = await fetch(`${api}/api/invites`, {
    method: "POST",
    headers: { authorization: `Bearer ${host}` },
  });
  const { code } = (await made.json()) as { code: string };
  const sub = randomUUID();
  const meera = { sub, email: `${sub}@gmail.com`, name: "Meera" };
  return (await signIn(browser(), meera, code)).body.access_token;
}

describe("feedback", () => {
  it("goes from a friend to the people who run Gritleaf, who can remove it", async () => {
    const host = await tokenFor({});
    const meera = await friend(host);
    const sent = note({ text: "  കൊള്ളാം 👍 \n" });
    expect(await call("POST", meera, sent)).toMatchObject({ status: 200 });
    // Its answer got lost, so the app sends it again.
    expect(await call("POST", meera, sent)).toMatchObject({ status: 200 });
    const mine = async () => (await call("GET", host)).body.notes.filter((n) => n.id === sent.id);
    expect(await mine()).toEqual([
      { ...sent, text: "കൊള്ളാം 👍", name: "Meera", created_at: expect.any(Number) as number },
    ]);
    expect(await call("POST", host, { id: sent.id }, "/remove")).toMatchObject({ status: 200 });
    expect(await mine()).toEqual([]);
  });

  it("takes ten notes an hour from one person", async () => {
    const meera = await friend(await tokenFor({}));
    for (let i = 0; i < 10; i++)
      expect(await call("POST", meera, note({ page: null }))).toMatchObject({ status: 200 });
    expect(await call("POST", meera, note())).toMatchObject(refused(429, "too_many_requests"));
  });

  it("is read only by the people who run Gritleaf, and sent only by people signed in", async () => {
    const meera = await friend(await tokenFor({}));
    for (const [token, error] of [
      [meera, refused(403, "not_allowed")],
      [undefined, refused(401, "signed_out")],
    ] as const) {
      expect(await call("GET", token)).toMatchObject(error);
      expect(await call("POST", token, { id: "x" }, "/remove")).toMatchObject(error);
    }
    expect(await call("POST", undefined, note())).toMatchObject(refused(401, "signed_out"));
    // Their account is gone, but the token works for a few minutes more.
    const headers = { authorization: `Bearer ${meera}` };
    await fetch(`${api}/api/me`, { method: "DELETE", headers });
    expect(await call("POST", meera, note())).toMatchObject(refused(401, "signed_out"));
  });

  it("refuses nonsense", async () => {
    const host = await tokenFor({});
    const bad = refused(400, "bad_request");
    for (const more of [{ text: " " }, { text: "a".repeat(2001) }, { id: 1 }, { page: "/a?b" }])
      expect(await call("POST", host, note(more)), JSON.stringify(more).slice(0, 40)).toMatchObject(
        bad,
      );
    expect(await call("POST", host, note({ text: "a".repeat(20_000) }))).toMatchObject(bad);
    expect(await call("POST", host, {}, "/remove")).toMatchObject(bad);
    expect(await call("PUT", host)).toMatchObject(refused(405, "method_not_allowed"));
  });
});
