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
import { AuthProvider } from "../auth/auth.tsx";
import { USER_KEY } from "../auth/session.ts";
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
          <AuthProvider>
            <InstallHint db={db} platform={platform} />
          </AuthProvider>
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
    expect(screen.getByRole("link", { name: "Show me how" })).toHaveAttribute(
      "href",
      "/data#install",
    );
    expect(hint()).toHaveTextContent("Or sign in, and your account keeps a copy.");
    expect(screen.getByRole("link", { name: "sign in" })).toHaveAttribute("href", "/account");
    await userEvent.setup().click(screen.getByRole("button", { name: "Not now" }));
    expect(hint()).not.toBeInTheDocument();
    expect(localStorage.getItem(HINT_KEY)).toBe("closed");
    cleanup();
    await show();
    expect(hint()).not.toBeInTheDocument();
  });

  it("stays away from someone who is signed in: their account keeps the data", async () => {
    const asha = { id: "u1", name: "Asha", email: "asha@gmail.com" };
    localStorage.setItem(USER_KEY, JSON.stringify(asha));
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false); // No check with the server.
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
    expect(hint()).toHaveTextContent("Sign in here and in Safari and it comes over");
    expect(screen.getByRole("link", { name: "Restore a backup" })).toHaveAttribute("href", "/data");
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
