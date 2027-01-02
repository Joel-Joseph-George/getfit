import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { api, browser, signIn, tokenFor } from "./sign-in.ts";

/** Invite links (#43). Asha is in the `ALLOWED_EMAILS` setting, so she can invite. */

interface Answer {
  code: string;
  expires_at: number;
  places_left: number;
  link: { expires_at: number; places_left: number } | null;
  friends: { id: string; name: string; email: string; invited_at: string }[];
  error: { code: string };
}

async function call(method: string, token?: string, body?: object, path = "") {
  const res = await fetch(`${api}/api/invites${path}`, {
    method,
    headers: token ? { authorization: `Bearer ${token}` } : {},
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  return { status: res.status, body: (await res.json()) as Answer };
}
const refused = (status: number, code: string) => ({ status, body: { error: { code } } });

/** Someone who isn't in the setting. */
function stranger(name = "Meera") {
  const sub = randomUUID();
  return { sub, email: `${sub}@gmail.com`, name };
}
const newCode = async (host: string) => (await call("POST", host)).body.code;

// One after another: a new link, or removing someone, stops Asha's link.
describe("invite links", () => {
  it("lets a friend in, on every device and from then on", async () => {
    const host = await tokenFor({});
    const made = await call("POST", host);
    expect(made).toMatchObject({ status: 200, body: { places_left: 10 } });
    expect(made.body.expires_at).toBeGreaterThan(Date.now() / 1000 + 6 * 24 * 3600);

    const meera = stranger();
    const phone = browser();
    expect(await signIn(phone, meera)).toMatchObject(refused(403, "not_invited"));
    const joined = await signIn(phone, meera, made.body.code);
    expect(joined).toMatchObject({ status: 200, body: { can_invite: false } });
    expect(await phone.post("refresh")).toMatchObject({ status: 200 });
    // The app on the Home Screen doesn't have the link any more.
    expect(await signIn(browser(), meera)).toMatchObject({ status: 200 });

    const { body } = await call("GET", host);
    expect(body.link?.places_left).toBe(9);
    expect(JSON.stringify(body)).not.toContain(made.body.code);
    const { id } = joined.body.user;
    expect(body.friends).toContainEqual({
      id,
      name: "Meera",
      email: meera.email,
      invited_at: expect.any(String) as string,
    });
  });

  it("doesn't use up a place for someone who is in already", async () => {
    const host = await tokenFor({});
    const code = await newCode(host);
    const meera = stranger();
    for (let i = 0; i < 3; i++) await signIn(browser(), meera, code);
    await signIn(browser(), {}, code);
    expect((await call("GET", host)).body.link?.places_left).toBe(9);
  });

  it("refuses a link that was stopped, replaced or made up", async () => {
    const host = await tokenFor({});
    const over = refused(403, "invite_over");
    const old = await newCode(host);
    const code = await newCode(host);
    for (const bad of [old, "", "nonsense", "A".repeat(22)])
      expect(await signIn(browser(), stranger(), bad), bad).toMatchObject(over);
    expect(await call("DELETE", host)).toMatchObject({ status: 200 });
    expect(await signIn(browser(), stranger(), code)).toMatchObject(over);
    expect((await call("GET", host)).body.link).toBeNull();
  });

  it("takes an invite back: signed out, and the same link doesn't help", async () => {
    const host = await tokenFor({});
    const code = await newCode(host);
    const meera = stranger();
    const phone = browser();
    const { id } = (await signIn(phone, meera, code)).body.user;
    expect(await call("POST", host, { id }, "/remove")).toMatchObject({ status: 200 });
    expect(await phone.post("refresh")).toMatchObject(refused(401, "signed_out"));
    expect(await signIn(phone, meera)).toMatchObject(refused(403, "not_invited"));
    expect(await signIn(phone, meera, code)).toMatchObject(refused(403, "invite_over"));
    expect((await call("GET", host)).body.friends.map((f) => f.id)).not.toContain(id);
    // Invited again, they have the same account.
    expect((await signIn(phone, meera, await newCode(host))).body.user.id).toBe(id);
  });

  it("is only for the people who run Gritleaf", async () => {
    const host = await tokenFor({});
    const friend = (await signIn(browser(), stranger(), await newCode(host))).body.access_token;
    const id = randomUUID();
    for (const [token, error] of [
      [friend, refused(403, "not_allowed")],
      [undefined, refused(401, "signed_out")],
      ["nonsense", refused(401, "signed_out")],
    ] as const) {
      for (const method of ["GET", "POST", "DELETE"])
        expect(await call(method, token), method).toMatchObject(error);
      expect(await call("POST", token, { id }, "/remove")).toMatchObject(error);
    }
  });

  it("refuses nonsense", async () => {
    const host = await tokenFor({});
    for (const body of [{}, { id: 1 }, { id: "x".repeat(300) }])
      expect(await call("POST", host, body, "/remove")).toMatchObject(refused(400, "bad_request"));
    expect(await call("PUT", host)).toMatchObject(refused(405, "method_not_allowed"));
  });
});
