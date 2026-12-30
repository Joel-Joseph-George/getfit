import "fake-indexeddb/auto";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import type { Platform } from "../lib/install.ts";
import { HINT_KEY, InstallHint } from "./install-hint.tsx";

let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`install-hint-test-${n++}`);
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  localStorage.clear();
  await db.delete();
});

async function show(platform: Platform = "ios") {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => (
        <>
          <h1>Food</h1>
          <InstallHint db={db} platform={platform} />
        </>
      ),
    }),
    history: createMemoryHistory(),
  });
  render(<RouterProvider router={router as never} />);
  await screen.findByRole("heading", { name: "Food" });
}

/** As if opened from the Home Screen. */
const inApp = () =>
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: query.includes("standalone") }));

const hint = () => screen.queryByRole("complementary", { name: "Keep your data" });

describe("InstallHint", () => {
  it("asks iPhone users in Safari to install, until they say no", async () => {
    await show();
    expect(hint()).toHaveTextContent("Safari deletes what you've logged after 7 days");
    expect(screen.getByRole("link", { name: "Show me how" })).toHaveAttribute("href", "/data");
    await userEvent.setup().click(screen.getByRole("button", { name: "Not now" }));
    expect(hint()).not.toBeInTheDocument();
    expect(localStorage.getItem(HINT_KEY)).toBe("closed");
    cleanup();
    await show();
    expect(hint()).not.toBeInTheDocument();
  });

  it("stays away on other devices", async () => {
    await show("other");
    expect(hint()).not.toBeInTheDocument();
  });

  it("says where earlier entries are when the installed app is empty", async () => {
    inApp();
    await show();
    await waitFor(() => expect(hint()).toHaveTextContent("Logged something in Safari?"));
    expect(screen.getByRole("link", { name: "Restore a backup" })).toBeInTheDocument();
  });

  it("says nothing in an installed app that's in use", async () => {
    inApp();
    await createRepo(db, "weight_entry").add({ date: "2026-12-25", weight_kg: 70 });
    const count = vi.spyOn(db.outbox, "count");
    await show();
    await waitFor(() => expect(count).toHaveBeenCalled());
    await count.mock.results[0]!.value;
    expect(hint()).not.toBeInTheDocument();
  });

  it("works when the browser blocks storage", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    await show();
    await userEvent.setup().click(screen.getByRole("button", { name: "Not now" }));
    expect(hint()).not.toBeInTheDocument();
  });
});
