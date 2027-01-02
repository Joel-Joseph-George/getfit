import { act, cleanup, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/auth.tsx";
import { USER_KEY } from "../auth/session.ts";
import { DRAFT_KEY } from "../data/feedback.ts";
import { rememberPage } from "../lib/last-page.ts";
import { renderPage } from "../test/one-page.tsx";
import { FeedbackPage } from "./feedback.tsx";

const ASHA = { id: "u1", name: "Asha", email: "asha@gmail.com" };
const NOTE = {
  id: "n1",
  name: "Meera",
  text: "The plus is hard to reach",
  page: "/food",
  version: "939d45f",
  created_at: Date.UTC(2027, 0, 2, 8) / 1000,
};

/** What the server says to each request: a status and a body. */
let server: Record<string, [number, unknown]>;
let asked: { what: string; body: unknown }[];
let online = true;

function signedIn(canInvite: boolean) {
  localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
  const answer = { access_token: "t", expires_in: 900, user: ASHA, can_invite: canInvite };
  server["POST /api/auth/refresh"] = [200, answer];
}

beforeEach(() => {
  asked = [];
  online = true;
  server = {
    "GET /api/feedback": [200, { notes: [NOTE] }],
    "POST /api/feedback": [200, {}],
    "POST /api/feedback/remove": [200, {}],
  };
  signedIn(false);
  rememberPage("/food/add");
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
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
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const show = () =>
  renderPage(() => (
    <AuthProvider>
      <FeedbackPage />
    </AuthProvider>
  ));
const box = () => screen.findByLabelText("What's wrong, or what would you like?");
const click = async (name: string) => userEvent.click(await screen.findByRole("button", { name }));
const sentNotes = () =>
  asked.filter((a) => a.what === "POST /api/feedback").map((a) => a.body as { id: string });

describe("FeedbackPage", () => {
  it("sends a note with the version and the page, and says so", async () => {
    await show();
    expect(screen.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(screen.getByText(/version \(test\)/)).toHaveTextContent("(/food/add)");
    await userEvent.type(await box(), "Nice app");
    await click("Send");
    expect(await screen.findByText("Sent. Thank you!")).toBeVisible();
    expect(sentNotes()).toEqual([
      {
        id: expect.any(String) as string,
        text: "Nice app",
        page: "/food/add",
        version: "test",
      },
    ]);
    expect(await box()).toHaveValue("");
    expect(localStorage.getItem(DRAFT_KEY)).toBeNull();
    // The next one is another note.
    await userEvent.type(await box(), "One more");
    expect(screen.queryByText("Sent. Thank you!")).toBeNull();
    await click("Send");
    await waitFor(() => expect(sentNotes()).toHaveLength(2));
    expect(sentNotes()[0]!.id).not.toBe(sentNotes()[1]!.id);
    // The others' notes aren't for everyone.
    expect(screen.queryByText("What people sent")).toBeNull();
  });

  it("keeps the note when sending fails, also for the next visit", async () => {
    server["POST /api/feedback"] = [500, {}];
    await show();
    await userEvent.type(await box(), "Keep me");
    await click("Send");
    expect(await screen.findByRole("alert")).toHaveTextContent("Your note wasn't sent.");
    cleanup();
    rememberPage("/progress");
    server["POST /api/feedback"] = [200, {}];
    await show();
    expect(await box()).toHaveValue("Keep me");
    await click("Send");
    expect(await screen.findByText("Sent. Thank you!")).toBeVisible();
    // The same note, still about the page it was written about.
    expect(sentNotes()[1]).toEqual(sentNotes()[0]);
  });

  it("says when it's offline, and can send once it isn't", async () => {
    online = false;
    await show();
    expect(screen.getByRole("status")).toHaveTextContent("You're offline.");
    await userEvent.type(await box(), "Later");
    const send = screen.getByRole("button", { name: "Send" });
    expect(send).toBeDisabled();
    expect(localStorage.getItem(DRAFT_KEY)).toContain("Later");
    online = true;
    act(() => void window.dispatchEvent(new Event("online")));
    expect(send).toBeEnabled();
  });

  it.each(["nonsense", "1", '{"id":1}'])("starts empty when what was kept is %s", async (kept) => {
    localStorage.setItem(DRAFT_KEY, kept);
    await show();
    expect(await box()).toHaveValue("");
  });

  it("works when the browser keeps nothing", async () => {
    await show();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("full");
    });
    await userEvent.type(await box(), "Hi");
    await click("Send");
    await waitFor(() => expect(sentNotes()).toMatchObject([{ text: "Hi" }]));
  });

  it("asks to sign in first", async () => {
    localStorage.clear();
    await show();
    expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/account");
    expect(screen.queryByRole("button", { name: "Send" })).toBeNull();
  });
});

describe("for the people who run Gritleaf", () => {
  const list = async () => within(await screen.findByRole("group", { name: "What people sent" }));
  beforeEach(() => signedIn(true));

  it("shows what people sent, and removes a note after asking", async () => {
    await show();
    expect(await (await list()).findByText(NOTE.text)).toBeVisible();
    expect((await list()).getByText(/Sat,? 2 Jan, version 939d45f/)).toBeVisible();
    await click("Remove the note from Meera");
    await click("Cancel");
    expect(asked.map((a) => a.what)).not.toContain("POST /api/feedback/remove");

    await click("Remove the note from Meera");
    server["POST /api/feedback/remove"] = [500, {}];
    await click("Remove");
    expect(await screen.findByRole("alert")).toHaveTextContent("The note wasn't removed.");
    server["POST /api/feedback/remove"] = [200, {}];
    await click("Remove");
    expect(await screen.findByText("Nothing yet.")).toBeVisible();
    expect(asked.at(-1)).toEqual({ what: "POST /api/feedback/remove", body: { id: "n1" } });
  });

  it("shows their own note once it's sent", async () => {
    server["GET /api/feedback"] = [200, { notes: [] }];
    await show();
    expect(await screen.findByText("Nothing yet.")).toBeVisible();
    server["GET /api/feedback"] = [200, { notes: [{ ...NOTE, name: null, page: null }] }];
    await userEvent.type(await box(), "Mine");
    await click("Send");
    expect(await (await list()).findByText("Someone")).toBeVisible();
  });

  it.each([
    ["an error", [500, {}]],
    ["no list", [200, {}]],
    ["a strange note", [200, { notes: [{ id: 1 }] }]],
    ["an empty note", [200, { notes: [null] }]],
  ] as [string, [number, unknown]][])(
    "says when the answer is %s, and can try again",
    async (_, answer) => {
      server["GET /api/feedback"] = answer;
      await show();
      expect(await screen.findByRole("alert")).toHaveTextContent("The notes didn't load.");
      server["GET /api/feedback"] = [200, { notes: [NOTE] }];
      await click("Try again");
      expect(await screen.findByText(NOTE.text)).toBeVisible();
    },
  );
});
