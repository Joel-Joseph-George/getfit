import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSession, SignedOutError, USER_KEY } from "./session.ts";

const ASHA = { id: "u1", name: "Asha", email: "asha@gmail.com" };
const NOW = 1_800_000_000_000;

/** The server's answers, in order. */
const answers: (() => Response | Promise<Response>)[] = [];
const reply = (body: unknown, status = 200) =>
  answers.push(() => new Response(JSON.stringify(body), { status }));
const signedIn = (token: string) =>
  reply({ access_token: token, expires_in: 900, user: { ...ASHA, extra: 1 } });
const request = vi.fn(async (path: string, init: RequestInit) => {
  void [path, init];
  return answers.shift()!();
});

let now = NOW;
const make = () => createSession({ now: () => now });

beforeEach(() => {
  localStorage.clear();
  now = NOW;
  answers.length = 0;
  request.mockClear();
  vi.stubGlobal("fetch", request);
});
afterEach(() => vi.unstubAllGlobals());

const paths = () => request.mock.calls.map(([path]) => path);

describe("createSession", () => {
  it("signs in, and remembers who it is without keeping the token", async () => {
    const session = make();
    const heard = vi.fn();
    session.subscribe(heard);
    signedIn("t1");
    await session.signIn("google-token");
    expect(request.mock.calls[0]![0]).toBe("/api/auth/google");
    expect(request.mock.calls[0]![1].body).toBe('{"credential":"google-token"}');
    expect(session.getUser()).toEqual(ASHA);
    expect(heard).toHaveBeenCalledOnce();
    expect(await session.accessToken()).toBe("t1");
    expect(paths()).toHaveLength(1);
    // After a restart, offline too.
    expect(make().getUser()).toEqual(ASHA);
    expect(JSON.stringify({ ...localStorage })).not.toContain("t1");
  });

  it("gets a new token shortly before the old one expires, once for everyone who asks", async () => {
    const session = make();
    signedIn("t1");
    await session.signIn("x");
    now += 869_000;
    expect(await session.accessToken()).toBe("t1");
    now += 1_000;
    signedIn("t2");
    const both = await Promise.all([session.accessToken(), session.accessToken()]);
    expect(both).toEqual(["t2", "t2"]);
    expect(paths()).toEqual(["/api/auth/google", "/api/auth/refresh"]);
  });

  it.each(["signed_out", "not_invited"])("is signed out when the server says %s", async (code) => {
    localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
    const session = make();
    reply({ error: { code } }, 401);
    await expect(session.accessToken()).rejects.toBeInstanceOf(SignedOutError);
    expect(session.getUser()).toBeNull();
    expect(make().getUser()).toBeNull();
    // Doesn't ask again.
    await expect(session.accessToken()).rejects.toBeInstanceOf(SignedOutError);
    expect(paths()).toHaveLength(1);
  });

  it("stays signed in through a lost connection, a broken server or a strange answer", async () => {
    localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
    const session = make();
    answers.push(() => Promise.reject(new TypeError("offline")));
    reply({ error: { code: "internal" } }, 500);
    reply({}, 502);
    reply({ hello: 1 });
    answers.push(() => new Response("<!doctype html>"));
    while (answers.length > 0) await expect(session.accessToken()).rejects.toThrow();
    expect(session.getUser()).toEqual(ASHA);
    signedIn("t1");
    expect(await session.accessToken()).toBe("t1");
  });

  it("signs out only when the server has ended the session", async () => {
    localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
    const session = make();
    answers.push(() => Promise.reject(new TypeError("offline")));
    await expect(session.signOut()).rejects.toThrow("offline");
    expect(session.getUser()).toEqual(ASHA);
    reply({});
    await session.signOut();
    expect(session.getUser()).toBeNull();
    expect(localStorage.getItem(USER_KEY)).toBeNull();
  });

  it("asks for one nonce at a time", async () => {
    const session = make();
    reply({ client_id: "c", nonce: "n1" });
    const both = await Promise.all([session.start(), session.start()]);
    expect(both).toEqual([
      { clientId: "c", nonce: "n1" },
      { clientId: "c", nonce: "n1" },
    ]);
    reply({ client_id: "c", nonce: "n2" });
    expect(await session.start()).toMatchObject({ nonce: "n2" });
    reply({});
    await expect(session.start()).rejects.toThrow("answer");
  });

  it("follows sign-ins and sign-outs in other tabs", () => {
    const session = make();
    const heard = vi.fn();
    const stop = session.subscribe(heard);
    const otherTab = (key: string | null) =>
      window.dispatchEvent(new StorageEvent("storage", { key }));
    localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
    otherTab("something-else");
    expect(heard).not.toHaveBeenCalled();
    otherTab(USER_KEY);
    expect(session.getUser()).toEqual(ASHA);
    localStorage.clear();
    otherTab(null);
    expect(session.getUser()).toBeNull();
    expect(heard).toHaveBeenCalledTimes(2);
    stop();
    otherTab(USER_KEY);
    expect(heard).toHaveBeenCalledTimes(2);
  });

  it("takes turns with other tabs, as each refresh replaces the cookie", async () => {
    const locks = { request: vi.fn((_name: string, run: () => Promise<unknown>) => run()) };
    vi.stubGlobal("navigator", { locks });
    signedIn("t1");
    await make().signIn("x");
    expect(locks.request).toHaveBeenCalledWith("gritleaf-auth", expect.any(Function));
  });

  it("ignores a damaged memory of who it was", () => {
    for (const bad of ["{", "null", '{"id":1}']) {
      localStorage.setItem(USER_KEY, bad);
      expect(make().getUser()).toBeNull();
    }
  });
});
