import {
  createHmac,
  createPrivateKey,
  generateKeyPairSync,
  sign,
  type KeyObject,
} from "node:crypto";
import { describe, expect, inject, it } from "vitest";

const api = inject("apiUrl");
const googleKey = createPrivateKey({ key: inject("googleKey"), format: "jwk" });
const SESSION_SECRET = "only for tests, at least 32 letters";

const base64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
const seconds = () => Math.floor(Date.now() / 1000);

/** The fields of every sign-in answer; each has only some of them. */
interface SignInAnswer {
  client_id: string;
  nonce: string;
  access_token: string;
  expires_in: number;
  user: { id: string; email: string; name: string };
}

let lastAddress = 0;

/** A browser: it keeps cookies, and has its own address, so tests don't share the rate limit. */
function browser() {
  const cookies = new Map<string, string>();
  const address = `192.0.2.${++lastAddress}`;
  async function post(path: string, body: unknown = {}, headers: Record<string, string> = {}) {
    const res = await fetch(`${api}/api/auth/${path}`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "cf-connecting-ip": address,
        cookie: [...cookies].map(([k, v]) => `${k}=${v}`).join("; "),
        ...headers,
      },
      body: JSON.stringify(body),
    });
    const set = res.headers.getSetCookie();
    for (const line of set) {
      const [, name, value] = /^([^=]+)=([^;]*)/.exec(line)!;
      if (/Max-Age=0\b/.test(line)) cookies.delete(name!);
      else cookies.set(name!, value!);
    }
    return { status: res.status, set, body: (await res.json()) as SignInAnswer };
  }
  return { cookies, post };
}
type Browser = ReturnType<typeof browser>;

async function nonceFor(b: Browser): Promise<string> {
  const { status, body } = await b.post("nonce");
  expect(status).toBe(200);
  expect(body.client_id).toBe("test-client");
  return body.nonce;
}

/** What Google would send for this person. */
function idToken(claims: object, { key = googleKey, header = {} as object } = {}) {
  const now = seconds();
  const all = {
    iss: "https://accounts.google.com",
    aud: "test-client",
    sub: "asha",
    email: "asha@gmail.com",
    email_verified: true,
    name: "Asha",
    iat: now,
    exp: now + 3600,
    ...claims,
  };
  const signed = `${base64({ alg: "RS256", kid: "test-key", ...header })}.${base64(all)}`;
  return `${signed}.${sign("sha256", Buffer.from(signed), key as KeyObject).toString("base64url")}`;
}

async function signIn(b: Browser, claims: object = {}) {
  const nonce = await nonceFor(b);
  return b.post("google", { credential: idToken({ nonce, ...claims }) });
}

const me = async (token?: string) => {
  const headers = token === undefined ? undefined : { authorization: `Bearer ${token}` };
  const res = await fetch(`${api}/api/me`, headers && { headers });
  return { status: res.status, body: (await res.json()) as unknown };
};
const refused = (status: number, code: string) => ({ status, body: { error: { code } } });

describe("signing in", () => {
  it("lets an invited person in, and says who they are", async () => {
    const b = browser();
    const { status, body, set } = await signIn(b);
    expect(status).toBe(200);
    const user = { id: expect.any(String) as string, email: "asha@gmail.com", name: "Asha" };
    expect(body).toEqual({ access_token: expect.any(String) as string, expires_in: 900, user });
    expect(await me(body.access_token)).toEqual({ status: 200, body: body.user });

    // The script on the page never sees the refresh token.
    const cookie = set.find((c) => c.startsWith("gritleaf_refresh="))!;
    expect(cookie).toContain("; HttpOnly");
    expect(cookie).toContain("; SameSite=Strict");
    expect(cookie).toContain("; Path=/api/auth;");
    expect(JSON.stringify(body)).not.toContain(b.cookies.get("gritleaf_refresh"));
  });

  it("finds the same account on another device, and after an email change", async () => {
    const id = async (claims: object) => (await signIn(browser(), claims)).body.user.id;
    const first = await id({ sub: "biju", email: "biju@gmail.com" });
    expect(await id({ sub: "biju", email: "invited@example.com", hd: "example.com" })).toBe(first);
    expect(await id({ sub: "someone else", email: "biju@gmail.com" })).not.toBe(first);
  });

  it("refuses people who aren't invited, or whose email Google can't confirm", async () => {
    const b = browser();
    expect(await signIn(b, { email: "stranger@gmail.com" })).toMatchObject(
      refused(403, "not_invited"),
    );
    expect(b.cookies.has("gritleaf_refresh")).toBe(false);
    for (const claims of [{ email_verified: false }, { email: "invited@example.com" }])
      expect(await signIn(b, claims)).toMatchObject(refused(403, "unconfirmed_email"));
  });

  it("refuses forged, expired and foreign tokens", async () => {
    const b = browser();
    const nonce = await nonceFor(b);
    const thief = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey;
    const good = idToken({ nonce });
    const [header, , signature] = good.split(".");
    const tokens = {
      "another key": idToken({ nonce }, { key: thief }),
      "unknown key id": idToken({ nonce }, { header: { kid: "other" } }),
      "changed claims": `${header}.${base64({ nonce, sub: "asha" })}.${signature}`,
      "no signature": `${base64({ alg: "none", kid: "test-key" })}.${good.split(".")[1]}.`,
      expired: idToken({ nonce, exp: seconds() - 120 }),
      "for another app": idToken({ nonce, aud: "other-client" }),
      "not from google": idToken({ nonce, iss: "https://evil.example" }),
      nonsense: "nonsense",
    };
    for (const [name, credential] of Object.entries(tokens))
      expect(await b.post("google", { credential }), name).toMatchObject(
        refused(401, "sign_in_failed"),
      );
    // Nothing else was wrong.
    expect(await b.post("google", { credential: good })).toMatchObject({ status: 200 });
  });

  it("refuses a token stolen from another browser, or used twice", async () => {
    const [owner, thief] = [browser(), browser()];
    const credential = idToken({ nonce: await nonceFor(owner) });
    await nonceFor(thief);
    const failed = refused(401, "sign_in_failed");
    expect(await thief.post("google", { credential })).toMatchObject(failed);
    expect(await browser().post("google", { credential })).toMatchObject(failed);
    expect(await owner.post("google", { credential })).toMatchObject({ status: 200 });
    expect(await owner.post("google", { credential })).toMatchObject(failed);
  });

  it("refuses requests that aren't what the app sends", async () => {
    const b = browser();
    const bad = refused(400, "bad_request");
    // What a form on another website could send.
    for (const kind of ["text/plain", "application/x-www-form-urlencoded"])
      expect(await b.post("google", {}, { "content-type": kind })).toMatchObject(bad);
    expect(await b.post("google", {})).toMatchObject(bad);
    expect(await b.post("google", { credential: "x".repeat(9000) })).toMatchObject(bad);
    const res = await fetch(`${api}/api/auth/google`);
    expect(res.status).toBe(405);
    await res.arrayBuffer();
  });

  it("doesn't let other websites read or send anything", async () => {
    const res = await fetch(`${api}/api/auth/refresh`, {
      method: "OPTIONS",
      headers: { origin: "https://evil.example", "access-control-request-method": "POST" },
    });
    expect(res.headers.get("access-control-allow-origin")).toBeNull();
    await res.arrayBuffer();
  });
});

describe("staying signed in", () => {
  it("gives a new access token and replaces the cookie", async () => {
    const b = browser();
    const { body } = await signIn(b);
    const before = b.cookies.get("gritleaf_refresh");
    const next = await b.post("refresh");
    expect(next).toMatchObject({ status: 200, body: { user: body.user, expires_in: 900 } });
    expect(b.cookies.get("gritleaf_refresh")).not.toBe(before);
    expect(await me(next.body.access_token)).toMatchObject({ status: 200 });
  });

  it("ends the session when an old cookie turns up", async () => {
    const b = browser();
    await signIn(b);
    const copied = b.cookies.get("gritleaf_refresh")!;
    await b.post("refresh");
    await b.post("refresh");
    const thief = browser();
    thief.cookies.set("gritleaf_refresh", copied);
    expect(await thief.post("refresh")).toMatchObject(refused(401, "signed_out"));
    expect(await b.post("refresh")).toMatchObject(refused(401, "signed_out"));
    expect(b.cookies.has("gritleaf_refresh")).toBe(false);
  });

  it("needs a real cookie", async () => {
    const b = browser();
    for (const value of [undefined, "x", "a.b", "' OR 1=1 --.x"]) {
      if (value) b.cookies.set("gritleaf_refresh", value);
      expect(await b.post("refresh"), value).toMatchObject(refused(401, "signed_out"));
    }
  });

  it("signs out this browser only", async () => {
    const [phone, laptop] = [browser(), browser()];
    await signIn(phone);
    await signIn(laptop);
    const cookie = phone.cookies.get("gritleaf_refresh")!;
    expect(await phone.post("sign-out")).toMatchObject({ status: 200 });
    expect(phone.cookies.has("gritleaf_refresh")).toBe(false);
    phone.cookies.set("gritleaf_refresh", cookie);
    expect(await phone.post("refresh")).toMatchObject(refused(401, "signed_out"));
    expect(await laptop.post("refresh")).toMatchObject({ status: 200 });
    // Signing out twice is fine.
    expect(await phone.post("sign-out")).toMatchObject({ status: 200 });
  });
});

describe("GET /api/me", () => {
  it("needs an access token that this server made and that still works", async () => {
    const { body } = await signIn(browser());
    const { id } = body.user;
    const make = (claims: object, secret = SESSION_SECRET) => {
      const signed = `${base64({ alg: "HS256", typ: "JWT" })}.${base64(claims)}`;
      return `${signed}.${createHmac("sha256", secret).update(signed).digest("base64url")}`;
    };
    const exp = seconds() + 60;
    // The same way of making one works, so the refusals below are for the right reason.
    expect(await me(make({ sub: id, exp }))).toMatchObject({ status: 200 });
    for (const token of [
      undefined,
      "",
      "nonsense",
      make({ sub: id, exp }, "another secret of at least 32 letters"),
      make({ sub: id, exp: seconds() - 1 }),
      make({ sub: "deleted-user", exp }),
      idToken({}),
    ])
      expect(await me(token), token).toMatchObject(refused(401, "signed_out"));
  });
});

it("limits how often one address can try", async () => {
  const b = browser();
  const statuses: number[] = [];
  for (let i = 0; i < 65; i++) statuses.push((await b.post("refresh")).status);
  // The limit counts by the clock's minute, which may turn during the test.
  expect(statuses).toContain(429);
  expect(statuses.slice(0, 30)).not.toContain(429);
  expect((await browser().post("refresh")).status).toBe(401);
});
