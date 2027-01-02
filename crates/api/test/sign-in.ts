import { createPrivateKey, randomInt, sign, type KeyObject } from "node:crypto";
import { expect, inject } from "vitest";

/** Signing in as a browser would, with a stand-in for Google. */

export const api = inject("apiUrl");
const googleKey = createPrivateKey({ key: inject("googleKey"), format: "jwk" });

export const base64 = (value: object) => Buffer.from(JSON.stringify(value)).toString("base64url");
export const seconds = () => Math.floor(Date.now() / 1000);

/** The fields of every sign-in answer; each has only some of them. */
interface SignInAnswer {
  client_id: string;
  nonce: string;
  access_token: string;
  expires_in: number;
  user: { id: string; email: string; name: string };
  can_invite: boolean;
}

/** A browser: it keeps cookies, and has its own address, so tests don't share the rate limit. */
export function browser() {
  const cookies = new Map<string, string>();
  const address = `2001:db8::${randomInt(1, 0xffff).toString(16)}:${randomInt(1, 0xffff).toString(16)}`;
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

export async function nonceFor(b: Browser): Promise<string> {
  const { status, body } = await b.post("nonce");
  expect(status).toBe(200);
  expect(body.client_id).toBe("test-client");
  return body.nonce;
}

/** What Google would send for this person. */
export function idToken(claims: object, { key = googleKey, header = {} as object } = {}) {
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

export async function signIn(b: Browser, claims: object = {}, invite?: string) {
  const nonce = await nonceFor(b);
  return b.post("google", { credential: idToken({ nonce, ...claims }), invite });
}

/** An access token for this person; if signing in fails, the test says what the server answered. */
export async function tokenFor(claims: object, b = browser()): Promise<string> {
  const { status, body } = await signIn(b, claims);
  expect({ status, body }).toMatchObject({
    status: 200,
    body: { access_token: expect.any(String) },
  });
  return body.access_token;
}
