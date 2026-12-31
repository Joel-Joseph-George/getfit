import type { Locator, Page } from "@playwright/test";
import { expect, expectNoSeriousA11yViolations, test, waitForServiceWorker } from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";

const BENCH = "Barbell Bench Press";

/** From the Gym page with "Start in Gym mode" on: start, add the bench press, open Gym mode. */
async function startInGymMode(page: Page) {
  await page.getByRole("checkbox", { name: "Start in Gym mode" }).check();
  await page.getByRole("button", { name: "Start workout" }).click();
  await expect(page.getByText("Add an exercise to your workout first.")).toBeVisible();
  await page.getByRole("link", { name: "Add exercises" }).click();
  await page.getByRole("button", { name: "+ Exercise" }).click();
  await page.getByLabel("Search exercises").fill("bench");
  await page
    .getByRole("list", { name: "Exercises to add" })
    .getByRole("button", { name: BENCH })
    .click();
  await expect(page.getByRole("heading", { level: 2, name: BENCH })).toBeVisible();
  await page.getByRole("link", { name: "Gym mode" }).click();
  await expect(page.getByRole("heading", { level: 1, name: BENCH })).toBeVisible();
}

/** 0 kg / 0 reps with no history: step up to 5 kg × 3 and tap DONE. */
async function logSet(page: Page) {
  await page.getByRole("button", { name: "More kg" }).click();
  await page.getByRole("button", { name: "More kg" }).click();
  for (let i = 0; i < 3; i++) await page.getByRole("button", { name: "More reps" }).click();
  await page.getByRole("button", { name: /^Done · set 1/ }).click();
  await expect(page.getByRole("timer", { name: "Rest timer" })).toBeVisible();
}

test("a set logged in Gym mode offline survives a reload", async ({ page, context }) => {
  await page.goto("/gym");
  await waitForServiceWorker(page);
  await startInGymMode(page);
  await expect(page.locator('[data-theme="gym"]')).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: BENCH })).toBeVisible();
  await logSet(page);

  await page.reload();
  await expect(page.getByRole("heading", { level: 1, name: BENCH })).toBeVisible();
  await expect(page.getByRole("list", { name: `${BENCH} sets` })).toContainText("5×3");
  // The next set is prefilled from the one just logged.
  await expect(page.getByRole("group", { name: "kg" })).toContainText("5");
  await expect(page.getByRole("button", { name: /^Done · set 2/ })).toBeEnabled();

  await page.getByRole("link", { name: "List" }).click();
  await expect(page.getByRole("button", { name: "Edit set 1" })).toBeVisible();
});

for (const scheme of ["light", "dark"] as const)
  test(`the rest is chosen once, and goes on after a reload (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.clock.setFixedTime(new Date("2026-12-21T07:00:00Z"));
    await page.goto("/gym");
    await startInGymMode(page);
    await page.getByRole("button", { name: `Rest 1:30 after ${BENCH}` }).click();
    await page.getByRole("radio", { name: "3:00" }).click();
    await expectNoSeriousA11yViolations(page);
    if (visual) {
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`rest-choice-${scheme}.png`);
    }
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await logSet(page);
    await page.clock.setFixedTime(new Date("2026-12-21T07:01:00Z"));
    await page.reload();
    await expect(page.getByRole("timer", { name: "Rest timer" })).toHaveText("2:00");
    // The list has the same rest.
    await page.getByRole("link", { name: "List" }).click();
    await expect(page.getByRole("button", { name: "Edit set 1" })).toBeVisible();
    await expect(page.getByRole("timer", { name: "Rest timer" })).toHaveText("2:00");
  });

for (const scheme of ["light", "dark"] as const)
  test(`says which plates to load (${scheme})`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: scheme });
    await page.clock.setFixedTime(new Date("2026-12-21T07:00:00Z"));
    await page.goto("/gym");
    await startInGymMode(page);
    for (let i = 0; i < 18; i++) await page.getByRole("button", { name: "More kg" }).click();
    await page.getByRole("button", { name: "Plates each side: 10 + 2.5" }).click();
    await page.getByRole("radio", { name: "15" }).click();
    await expect(page.getByRole("dialog")).toContainText("Plates each side: 15");
    await expectNoSeriousA11yViolations(page);
    if (visual) {
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`plates-${scheme}.png`);
    }
    await page.getByRole("button", { name: "Done", exact: true }).click();
    await page.reload();
    // Still this gym's bar.
    await page.getByRole("button", { name: "More kg" }).click();
    await expect(page.getByRole("button", { name: "Less than the 15 kg bar" })).toBeVisible();
  });

test("DONE doesn't cover the numbers it logs, also while resting", async ({ page }) => {
  await page.goto("/gym");
  await startInGymMode(page);
  await logSet(page);
  await page.evaluate(() => window.scrollTo(0, 0));
  const top = async (box: Locator) => (await box.boundingBox())!.y;
  const reps = (await page.getByRole("group", { name: "reps" }).boundingBox())!;
  expect(await top(page.getByRole("button", { name: /^Done/ }))).toBeGreaterThanOrEqual(
    reps.y + reps.height,
  );
});

test("the browser's bar is dark in Gym mode and light again after it", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/gym");
  const bar = page.locator('meta[name="theme-color"]');
  await expect(bar).toHaveAttribute("content", "#f6f5f0");
  await startInGymMode(page);
  await expect(bar).toHaveAttribute("content", "#0b0b0c");
  await page.getByRole("link", { name: "List" }).click();
  await expect(bar).toHaveAttribute("content", "#f6f5f0");
});

test("Gym mode has no serious accessibility violations", async ({ page }) => {
  await page.goto("/gym");
  await startInGymMode(page);
  await expectNoSeriousA11yViolations(page);
  await logSet(page);
  await expectNoSeriousA11yViolations(page);
});

test("Gym mode looks right", async ({ page }) => {
  test.skip(!visual, "screenshot baselines are Linux renders");
  // A frozen clock keeps the session, exercise and rest timers still.
  await page.clock.setFixedTime(new Date("2026-12-21T07:00:00Z"));
  await page.goto("/gym");
  await startInGymMode(page);
  await page.evaluate(() => document.fonts.ready);
  await expect.soft(page).toHaveScreenshot("gym-mode.png", { fullPage: true });
  await logSet(page);
  await page.evaluate(() => document.fonts.ready);
  await expect.soft(page).toHaveScreenshot("gym-mode-rest.png", { fullPage: true });
});
