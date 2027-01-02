import { cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/auth.tsx";
import { USER_KEY } from "../auth/session.ts";
import { renderPage } from "../test/one-page.tsx";
import { InvitePage } from "./invite.tsx";

const ASHA = { id: "u1", name: "Asha", email: "asha@gmail.com" };
const MEERA = {
  id: "u2",
  name: "Meera",
  email: "meera@gmail.com",
  invited_at: "2027-01-02T08:00Z",
};
const LINK = { expires_at: Date.UTC(2027, 0, 9, 8) / 1000, places_left: 10 };
const CODE = "abcdefghijklmnopqrstuv";

/** What the server says to each request: a status and a body. */
let server: Record<string, [number, unknown]>;
let asked: { what: string; body: unknown }[];

beforeEach(() => {
  localStorage.setItem(USER_KEY, JSON.stringify({ ...ASHA, canInvite: true }));
  asked = [];
  server = {
    "POST /api/auth/refresh": [
      200,
      { access_token: "t", expires_in: 900, user: ASHA, can_invite: true },
    ],
    "GET /api/invites": [200, { link: null, friends: [MEERA] }],
    "POST /api/invites": [200, { code: CODE, ...LINK }],
    "DELETE /api/invites": [200, {}],
    "POST /api/invites/remove": [200, {}],
  };
  vi.stubGlobal("fetch", (url: string, { method, body }: RequestInit) => {
    const what = `${method} ${url}`;
    asked.push({ what, body: body ? JSON.parse(body as string) : undefined });
    const [status, answer] = server[what]!;
    return Promise.resolve(new Response(JSON.stringify(answer), { status }));
  });
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => {
  cleanup();
  localStorage.clear();
  Reflect.deleteProperty(navigator, "share");
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const show = () =>
  renderPage(() => (
    <AuthProvider>
      <InvitePage />
    </AuthProvider>
  ));
const button = (name: string) => screen.findByRole("button", { name });
const click = async (name: string) => userEvent.click(await button(name));
const status = () => screen.findByRole("status");

describe("InvitePage", () => {
  it("makes a link, shares it and stops it", async () => {
    const share = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
    await show();
    expect(await status()).toHaveTextContent("No link works now.");
    await click("Make a link");
    const url = `${location.origin}/join#${CODE}`;
    expect(await screen.findByLabelText("Your link")).toHaveValue(url);
    expect(await status()).toHaveTextContent(/Works until Sat,? 9 Jan, for 10 more people\./);
    await click("Share link");
    expect(share).toHaveBeenCalledWith({ title: "Join me on Gritleaf", url });

    await click("Stop this link");
    await waitFor(async () => expect(await status()).toHaveTextContent("No link works now."));
    expect(screen.queryByLabelText("Your link")).toBeNull();
  });

  it("copies the link where there's no share sheet", async () => {
    userEvent.setup(); // Gives the page a clipboard.
    await show();
    await click("Make a link");
    await click("Share link");
    expect(await button("Copied")).toBeVisible();
    expect(await navigator.clipboard.readText()).toContain(CODE);
  });

  it("says that an earlier link can't be shown again", async () => {
    server["GET /api/invites"] = [200, { link: { ...LINK, places_left: 1 }, friends: [] }];
    await show();
    expect(await status()).toHaveTextContent("for 1 more person. Gritleaf can't show it again");
    expect(screen.getByText("Nobody yet.")).toBeVisible();
    await click("Make a new link");
    expect(await screen.findByLabelText("Your link")).toBeVisible();
  });

  it("removes a friend after asking, and then no link works", async () => {
    server["GET /api/invites"] = [200, { link: LINK, friends: [MEERA] }];
    await show();
    const friends = within(await screen.findByRole("group", { name: "Who joined" }));
    expect(friends.getByText("meera@gmail.com")).toBeVisible();
    await click("Remove Meera");
    await click("Cancel");
    expect(asked.map((a) => a.what)).not.toContain("POST /api/invites/remove");

    await click("Remove Meera");
    server["POST /api/invites/remove"] = [500, {}];
    await click("Remove");
    expect(await screen.findByRole("alert")).toHaveTextContent("Meera wasn't removed.");
    server["POST /api/invites/remove"] = [200, {}];
    await click("Remove");
    expect(await screen.findByText("Nobody yet.")).toBeVisible();
    expect(asked.at(-1)).toEqual({ what: "POST /api/invites/remove", body: { id: "u2" } });
    expect(await status()).toHaveTextContent("No link works now.");
  });

  it("says when something fails, and can try again", async () => {
    server["GET /api/invites"] = [500, {}];
    await show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Your invites didn't load.");
    server["GET /api/invites"] = [200, { link: null, friends: [] }];
    await click("Try again");
    server["POST /api/invites"] = [500, {}];
    await click("Make a link");
    expect(await screen.findByRole("alert")).toHaveTextContent("The link wasn't made.");
  });

  it.each([
    ["no list", { link: null }],
    ["a strange link", { link: {}, friends: [] }],
    ["a strange friend", { link: null, friends: [{ id: 1 }] }],
    ["nothing", null],
  ])("doesn't trust an answer with %s", async (_, body) => {
    server["GET /api/invites"] = [200, body];
    await show();
    expect(await screen.findByRole("alert")).toHaveTextContent("didn't load");
  });

  it("is only for the friend who runs Gritleaf", async () => {
    localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
    server["POST /api/auth/refresh"] = [200, { access_token: "t", expires_in: 900, user: ASHA }];
    await show();
    expect(screen.getByText(/Only the friend who runs Gritleaf/)).toBeVisible();
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
    cleanup();
    localStorage.clear();
    await show();
    expect(screen.getByRole("link", { name: "Sign in" })).toBeVisible();
  });
});
