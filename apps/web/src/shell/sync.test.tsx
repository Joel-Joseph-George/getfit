import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createMemoryHistory } from "@tanstack/react-router";
import { App } from "../App.tsx";
import { USER_KEY } from "../auth/session.ts";
import type { startSync } from "../data/sync-engine.ts";
import { watchUse } from "../lib/app-update.ts";

type Options = Parameters<typeof startSync>[0];
const engine = vi.hoisted(() => ({ start: vi.fn<(o: unknown) => () => void>() }));
vi.mock("../data/sync-engine.ts", () => ({ startSync: engine.start }));

const ASHA = { id: "u1", name: "Asha", email: "asha@gmail.com" };
const stop = vi.fn();
let stopWatching: () => void;

beforeEach(() => {
  localStorage.setItem(USER_KEY, JSON.stringify(ASHA));
  engine.start.mockReset().mockReturnValue(stop);
  stop.mockReset();
  vi.stubGlobal("fetch", () =>
    Promise.resolve(
      new Response(JSON.stringify({ access_token: "t", expires_in: 900, user: ASHA })),
    ),
  );
  stopWatching = watchUse();
});
afterEach(() => {
  stopWatching();
  localStorage.clear();
  vi.unstubAllGlobals();
});

async function open(path: string) {
  render(<App history={createMemoryHistory({ initialEntries: [path] })} />);
  await vi.waitFor(() => expect(engine.start).toHaveBeenCalled());
  return engine.start.mock.calls[0]![0] as Options;
}
const notice = () => screen.queryByText("New data arrived from your other device.");

describe("SyncProvider", () => {
  it("doesn't start without a signed-in user", async () => {
    localStorage.clear();
    render(<App history={createMemoryHistory({ initialEntries: ["/friends"] })} />);
    await screen.findByText("Not signed in");
    expect(engine.start).not.toHaveBeenCalled();
  });

  it("opens an untouched page again when news arrives", async () => {
    const { userId, onNews } = await open("/friends");
    expect(userId).toBe("u1");
    const before = await screen.findByTestId("signed-in-as");
    act(() => onNews());
    expect(before).not.toBeInTheDocument();
    expect(screen.getByTestId("signed-in-as")).toBeInTheDocument();
    expect(notice()).not.toBeInTheDocument();
  });

  it("asks first on a page in use, and forgets it on the next page", async () => {
    const { onNews } = await open("/friends");
    const before = await screen.findByTestId("signed-in-as");
    act(() => void window.dispatchEvent(new Event("input")));
    act(() => onNews());
    expect(before).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Show it" }));
    expect(before).not.toBeInTheDocument();
    expect(notice()).not.toBeInTheDocument();

    act(() => onNews());
    expect(notice()).toBeInTheDocument();
    await userEvent.click(screen.getByRole("link", { name: "Account" }));
    expect(await screen.findByTestId("sync-status")).toBeInTheDocument();
    expect(notice()).not.toBeInTheDocument();
  });

  it("shows on the account page how sync is doing", async () => {
    const { onStatus } = await open("/account");
    const line = await screen.findByTestId("sync-status");
    expect(line).toHaveTextContent("Not synced yet.");
    for (const [state, text] of [
      ["syncing", "Syncing…"],
      ["offline", "You're offline."],
      ["failed", "tries again by itself"],
      ["other-account", "another account's data"],
      ["signed-out", "Not synced yet."],
      ["idle", "Not synced yet."],
    ] as const) {
      act(() => onStatus({ state }));
      expect(line).toHaveTextContent(text);
    }
    act(() => onStatus({ state: "idle", syncedAt: new Date() }));
    expect(line).toHaveTextContent(/^Synced at \d/);
  });

  it("stops after signing out", async () => {
    await open("/account");
    await userEvent.click(await screen.findByRole("button", { name: "Sign out" }));
    await vi.waitFor(() => expect(stop).toHaveBeenCalled());
  });
});
