/**
 * Who is signed in, and the token for requests to the server (#35).
 *
 * The server's side is crates/api/src/auth.rs. Staying signed in depends on a cookie
 * that scripts can't read; this module keeps the short-lived access token in memory, and
 * the user's name and email in localStorage, so the app knows them offline too.
 */

export interface User {
  id: string;
  name: string;
  email: string;
  /** They run Gritleaf, so they can invite friends. */
  canInvite?: true;
}

export function isUser(value: unknown): value is User {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  return typeof v.id === "string" && typeof v.name === "string" && typeof v.email === "string";
}

/** The server said no. `code` is from crates/api/src/error.rs. */
export class AuthError extends Error {
  constructor(readonly code: string) {
    super(`The server answered "${code}"`);
  }
}

/** There's no session, or it has ended: trying again won't help, signing in will. */
export class SignedOutError extends Error {}

export const USER_KEY = "gritleaf-user";
/** A token about to expire could be too old when it arrives. */
const SPARE_MS = 30_000;
const TIMEOUT_MS = 15_000;

type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function readUser(storage: Store): User | null {
  try {
    const value: unknown = JSON.parse(storage.getItem(USER_KEY) ?? "null");
    return isUser(value) ? value : null;
  } catch {
    return null;
  }
}

/** One tab at a time: each refresh replaces the cookie that the next one needs. */
function inTurn<T>(run: () => Promise<T>): Promise<T> {
  const locks = globalThis.navigator?.locks as LockManager | undefined;
  return locks ? locks.request("gritleaf-auth", run) : run();
}

export function createSession({
  storage = globalThis.localStorage as Store,
  now = Date.now,
}: { storage?: Store; now?: () => number } = {}) {
  let user = readUser(storage);
  let access: { token: string; until: number } | undefined;
  let refreshing: Promise<string> | undefined;
  let starting: Promise<{ clientId: string; nonce: string }> | undefined;
  const listeners = new Set<() => void>();

  function setUser(next: User | null) {
    // The same person: keep the object, so nothing renders again.
    if (JSON.stringify(next) === JSON.stringify(user)) return;
    user = next;
    if (next) storage.setItem(USER_KEY, JSON.stringify(next));
    else storage.removeItem(USER_KEY);
    listeners.forEach((listener) => listener());
  }

  async function post(path: string, body: object = {}): Promise<Record<string, unknown>> {
    const res = await fetch(`/api/auth/${path}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    const answer = (await res.json()) as { error?: { code?: string } };
    if (!res.ok) throw new AuthError(answer.error?.code ?? `status ${res.status}`);
    return answer;
  }

  /** Takes in the answer to a sign-in or refresh. */
  function accept(answer: Record<string, unknown>): string {
    const { access_token: token, expires_in: seconds, user: who } = answer;
    if (typeof token !== "string" || typeof seconds !== "number" || !isUser(who))
      throw new Error("The server's answer isn't one this version knows");
    access = { token, until: now() + seconds * 1000 - SPARE_MS };
    const canInvite = answer.can_invite === true ? { canInvite: true as const } : {};
    setUser({ id: who.id, name: who.name, email: who.email, ...canInvite });
    return token;
  }

  async function refresh(): Promise<string> {
    try {
      return accept(await inTurn(() => post("refresh")));
    } catch (cause) {
      const ended =
        cause instanceof AuthError && ["signed_out", "not_invited"].includes(cause.code);
      if (!ended) throw cause;
      access = undefined;
      setUser(null);
      throw new SignedOutError("The session has ended", { cause });
    }
  }

  return {
    getUser: () => user,

    /** For `useSyncExternalStore`. Also hears sign-ins and sign-outs in other tabs. */
    subscribe(listener: () => void) {
      const onStorage = (e: StorageEvent) => {
        if (e.key !== USER_KEY && e.key !== null) return;
        user = readUser(storage);
        access = undefined;
        listener();
      };
      listeners.add(listener);
      window.addEventListener("storage", onStorage);
      return () => {
        listeners.delete(listener);
        window.removeEventListener("storage", onStorage);
      };
    },

    /** What Google's button needs. Asked for twice at once, both get the same answer. */
    start() {
      starting ??= post("nonce")
        .then(({ client_id: clientId, nonce }) => {
          if (typeof clientId !== "string" || typeof nonce !== "string")
            throw new Error("The server's answer isn't one this version knows");
          return { clientId, nonce };
        })
        .finally(() => (starting = undefined));
      return starting;
    },

    /** Signs in with the token that Google's button gave, and the code of an invite link. */
    async signIn(credential: string, invite?: string): Promise<void> {
      accept(await inTurn(() => post("google", { credential, invite })));
    },

    /** Needs the server: only it can end the session and remove the cookie. */
    async signOut(): Promise<void> {
      await inTurn(() => post("sign-out"));
      access = undefined;
      setUser(null);
    },

    /** Deletes the account and all the server has of this person. This device keeps its data. */
    async deleteAccount(): Promise<void> {
      const token = await this.accessToken();
      await inTurn(async () => {
        const res = await fetch("/api/me", {
          method: "DELETE",
          headers: { authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        if (!res.ok) throw new Error(`The server answered ${res.status}`);
        access = undefined;
        setUser(null);
      });
    },

    /** The server didn't take the token, so the next request needs a new one. */
    dropAccessToken() {
      access = undefined;
    },

    /** The token for a request. Throws `SignedOutError` when the user must sign in again. */
    async accessToken(): Promise<string> {
      if (!user) throw new SignedOutError("Nobody is signed in");
      if (access && access.until > now()) return access.token;
      refreshing ??= refresh().finally(() => (refreshing = undefined));
      return refreshing;
    },
  };
}

export type Session = ReturnType<typeof createSession>;
