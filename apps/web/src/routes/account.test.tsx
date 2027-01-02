import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/auth.tsx";
import { USER_KEY } from "../auth/session.ts";
import { getDb } from "../data/db.ts";
import { createRepo, outboxEntries } from "../data/repo.ts";
import { AccountPage } from "./account.tsx";

const ASHA = { id: "u1", name: "Asha", email: "asha@gmail.com" };
const SIGNED_IN = { access_token: "t", expires_in: 900, user: ASHA };

let online = true;
/** What the server says at each address: a status and a body. */
let server: Record<string, [number, unknown]>;
const nonces: string[] = [];

beforeEach(() => {
  localStorage.clear();
  online = true;
  nonces.length = 0;
  server = {
    google: [200, SIGNED_IN],
    refresh: [200, SIGNED_IN],
    "sign-out": [200, {}],
    me: [200, {}],
  };
  let n = 0;
  vi.stubGlobal("fetch", (url: string) => {
    const path = url.replace("/api/auth/", "").replace("/api/", "");
    const [status, body] =
      path === "nonce" ? [200, { client_id: "c", nonce: `n${++n}` }] : server[path]!;
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  });
  // jsdom has none. What it's for is tested in auth/google.test.ts.
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
    },
  );
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

/** Google's script, once the page has asked for it. */
const googleScript = () =>
  waitFor(() => {
    const script = document.querySelector<HTMLScriptElement>("script[src*='accounts.google.com']");
    expect(script).not.toBeNull();
    return script!;
  });

/** Google's script: a button that gives a token straight away. */
const google = {
  accounts: {
    id: {
      choose: () => {},
      initialize(o: { nonce: string; callback: (a: { credential: string }) => void }) {
        nonces.push(o.nonce);
        this.choose = () => o.callback({ credential: "token" });
      },
      renderButton(parent: HTMLElement) {
        const button = document.createElement("button");
        button.textContent = "Sign in with Google";
        button.onclick = () => this.choose();
        parent.append(button);
      },
    },
  },
};
function googleLoads(script: HTMLScriptElement) {
  vi.stubGlobal("google", google);
  act(() => script.onload!(new Event("load")));
}

const show = async () => {
  // A router of one page: the page has links.
  const router = createRouter({
    routeTree: createRootRoute({ component: AccountPage }),
    history: createMemoryHistory({ initialEntries: ["/"] }),
  });
  // Loaded first, so the page is there at once.
  await router.load();
  return render(
    <AuthProvider>
      <RouterProvider router={router as never} />
    </AuthProvider>,
  );
};
const googleButton = () => screen.findByRole("button", { name: "Sign in with Google" });

// In this order: once Google's script has loaded, it stays for the tests after it.
describe("AccountPage", () => {
  it("doesn't ask Google for anything while offline", async () => {
    online = false;
    await show();
    expect(screen.getByRole("status")).toHaveTextContent("You're offline.");
    expect(document.querySelector("script[src*='google']")).toBeNull();
  });

  it("can try again when Google's button doesn't load, then signs in and out", async () => {
    await show();
    const script = await googleScript();
    act(() => void (script.onerror as () => void)());
    await userEvent.click(await screen.findByRole("button", { name: "Try again" }));
    googleLoads(await googleScript());

    await userEvent.click(await googleButton());
    expect(await screen.findByText("asha@gmail.com")).toBeInTheDocument();

    const signOut = screen.getByRole("button", { name: "Sign out" });
    server["sign-out"] = [500, { error: { code: "internal" } }];
    await userEvent.click(signOut);
    expect(await screen.findByRole("alert")).toHaveTextContent("Signing out didn't work.");
    server["sign-out"] = [200, {}];
    await userEvent.click(signOut);
    expect(await googleButton()).toBeInTheDocument();
  });

  it.each([
    ["not_invited", "isn't invited"],
    ["invite_over", "Ask your friend for a new one"],
    ["unconfirmed_email", "Use a Gmail"],
    ["too_many_requests", "Wait a minute"],
    ["sign_in_failed", "Signing in didn't work."],
  ])("explains %s, and is ready for another try", async (code, text) => {
    await show();
    server["google"] = [403, { error: { code } }];
    await userEvent.click(await googleButton());
    expect(await screen.findByRole("alert")).toHaveTextContent(text);
    // A nonce works for one try only.
    await waitFor(() => expect(nonces).toEqual(["n1", "n2"]));
    server["google"] = [200, SIGNED_IN];
    await userEvent.click(await googleButton());
    expect(await screen.findByText("asha@gmail.com")).toBeInTheDocument();
  });

  it("draws a new button before the server stops taking the old one", async () => {
    vi.spyOn(document, "hasFocus").mockReturnValue(true);
    await show();
    await googleButton();
    await waitFor(() => expect(screen.getByRole("status")).toBeEmptyDOMElement());
    expect(nonces).toEqual(["n1"]);
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(nonces).toEqual(["n1"]);
    const later = Date.now() + 9 * 60_000;
    vi.spyOn(Date, "now").mockImplementation(() => later);
    // Google's window is open: a new button would break the sign-in that's under way.
    vi.mocked(document.hasFocus).mockReturnValue(false);
    act(() => void window.dispatchEvent(new Event("focus")));
    expect(nonces).toEqual(["n1"]);
    vi.mocked(document.hasFocus).mockReturnValue(true);
    act(() => void window.dispatchEvent(new Event("focus")));
    await waitFor(() => expect(nonces).toEqual(["n1", "n2"]));
    expect(await googleButton()).toBeInTheDocument();
  });

  it("goes back to the sign-in button when the session has ended", async () => {
    localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
    server["refresh"] = [401, { error: { code: "signed_out" } }];
    await show();
    expect(screen.getByText("asha@gmail.com")).toBeInTheDocument();
    expect(await screen.findByRole("group", { name: "Sign in" })).toBeInTheDocument();
  });

  it("keeps someone signed in when the check fails", async () => {
    localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
    server["refresh"] = [500, { error: { code: "internal" } }];
    await show();
    await waitFor(() => expect(console.error).toHaveBeenCalled());
    expect(await screen.findByText("asha@gmail.com")).toBeInTheDocument();
  });

  it("deletes the account, and keeps this device's data for the next one", async () => {
    localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
    const db = getDb();
    const weights = createRepo(db, "weight_entry");
    const row = await weights.add({ date: "2026-12-25", weight_kg: 73 });
    const gone = await weights.add({ date: "2026-12-24", weight_kg: 74 });
    await weights.remove(gone.id);
    // As after a sync.
    await db.outbox.clear();
    await db.meta.bulkPut([
      { key: "sync-cursor", value: 9 },
      { key: "sync-owner", value: "u1" },
    ]);
    await show();
    server["me"] = [500, { error: { code: "internal" } }];
    await userEvent.click(await screen.findByRole("button", { name: "Delete my account" }));
    await userEvent.click(screen.getByRole("button", { name: "Delete account" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("wasn't deleted");
    expect(await db.meta.get("sync-owner")).toBeDefined();

    server["me"] = [200, {}];
    await userEvent.click(screen.getByRole("button", { name: "Delete account" }));
    expect(await screen.findByRole("group", { name: "Sign in" })).toBeInTheDocument();
    await waitFor(async () =>
      expect((await outboxEntries(db)).map((e) => e.row_id)).toEqual([row.id]),
    );
    expect(await db.meta.count()).toBe(0);
    expect(await weights.list()).toEqual([row]);
  });
});
