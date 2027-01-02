import { cleanup, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthProvider } from "../auth/auth.tsx";
import { USER_KEY } from "../auth/session.ts";
import { createBody } from "../data/body.ts";
import { openDb, type GritleafDB, type Profile } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import { ThemeProvider } from "../theme/ThemeProvider.tsx";
import { renderPage } from "../test/one-page.tsx";
import { YouPage } from "./you.tsx";

let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`you-test-${n++}`);
});
afterEach(async () => {
  cleanup();
  vi.restoreAllMocks();
  await db.delete();
});

const show = () =>
  renderPage(() => (
    <ThemeProvider>
      <YouPage db={db} />
    </ThemeProvider>
  ));
const macro_targets = { kcal: 2200, protein_g: 120, carbs_g: 275, fat_g: 69 };
const addProfile = (more: Partial<Profile> = {}) =>
  createRepo(db, "profile").add({ macro_targets, ...more });
const targets = () => screen.findByRole("region", { name: "Daily targets" });

describe("YouPage", () => {
  it("offers to set up targets, and links to every setting", async () => {
    await show();
    expect(await screen.findByRole("link", { name: "Set up your targets" })).toHaveAttribute(
      "href",
      "/profile",
    );
    const settings = within(screen.getByRole("region", { name: "Settings" }));
    expect(settings.getAllByRole("link").map((l) => l.getAttribute("href"))).toEqual([
      "/account",
      "/reminders",
      "/apple-health",
      "/data",
      "/feedback",
      "/privacy",
    ]);
  });

  it("shows the targets, the goal and the weight", async () => {
    await addProfile({ goal: "lose", target_weight_kg: 70 });
    await createBody(db).setWeight("2026-12-24", 74.6);
    await show();
    expect(await screen.findByText("2,200")).toBeVisible();
    expect(await targets()).toHaveTextContent("Protein120 gCarbs275 gFat69 g");
    expect(screen.queryByText("Fibre")).not.toBeInTheDocument();
    expect(screen.getByText("Lose weight · 74.6 kg now, goal 70 kg")).toBeVisible();
    expect(screen.getByRole("link", { name: "Profile and targets" })).toBeVisible();
  });

  it("leaves out what isn't known, and uses the person's units", async () => {
    await addProfile({ units: "imperial", target_weight_kg: 70 });
    await show();
    expect(await screen.findByText("goal 154.3 lb")).toBeVisible();
  });

  it("offers inviting friends only to those who can", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false); // No check with the server.
    for (const canInvite of [true, undefined]) {
      localStorage.setItem(
        USER_KEY,
        JSON.stringify({ id: "u1", name: "Asha", email: "asha@gmail.com", canInvite }),
      );
      await renderPage(() => (
        <ThemeProvider>
          <AuthProvider>
            <YouPage db={db} />
          </AuthProvider>
        </ThemeProvider>
      ));
      expect(await screen.findByText("Signed in as Asha")).toBeVisible();
      expect(screen.queryAllByRole("link", { name: "Invite friends" })).toHaveLength(
        canInvite ? 1 : 0,
      );
      cleanup();
    }
    localStorage.clear();
  });

  it("says when the targets can't be read, and still has the settings", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.close(); // Every read now fails.
    await show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your targets.");
    expect(screen.getByRole("link", { name: "Reminders" })).toBeVisible();
  });
});
