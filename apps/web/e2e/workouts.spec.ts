import type { Page } from "@playwright/test";
import { expect, expectNoSeriousA11yViolations, test, waitForServiceWorker } from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";

const BENCH = "Barbell Bench Press";
const heading = (page: Page, name: string | RegExp) =>
  page.getByRole("heading", { level: 1, name });

/** From the Gym page: start a workout and add the bench press. */
async function startWithBench(page: Page) {
  await page.getByRole("button", { name: "Start workout" }).click();
  await expect(heading(page, "Workout")).toBeVisible();
  await page.getByRole("button", { name: "+ Exercise" }).click();
  await page.getByLabel("Search exercises").fill("bench");
  await page
    .getByRole("list", { name: "Exercises to add" })
    .getByRole("button", { name: BENCH })
    .click();
  await expect(page.getByRole("heading", { level: 2, name: BENCH })).toBeVisible();
}

async function logSet(page: Page) {
  await page.getByLabel(`${BENCH} set 1 kg`).fill("60");
  await page.getByLabel(`${BENCH} set 1 reps`).fill("8");
  await page.getByRole("button", { name: `Log ${BENCH} set 1` }).click();
  await expect(page.getByRole("button", { name: "Edit set 1" })).toBeVisible();
  await expect(page.getByRole("cell", { name: "60", exact: true }).first()).toHaveText("60");
}

test("log a workout offline; it survives a reload and lands in history", async ({
  page,
  context,
}) => {
  await page.goto("/gym");
  await waitForServiceWorker(page);
  await expect(page.getByText("No workouts yet.")).toBeVisible();
  await startWithBench(page);

  await context.setOffline(true);
  await page.reload();
  await logSet(page);
  await expect(page.getByRole("timer", { name: "Rest timer" })).toBeVisible();

  await page.reload();
  await expect(heading(page, "Workout")).toBeVisible();
  await expect(page.getByRole("button", { name: "Edit set 1" })).toBeVisible();
  await expect(page.getByLabel(`${BENCH} set 2 kg`)).toHaveValue("60");

  await page.getByLabel("Session notes").fill("Offline session");
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByTestId("workout-summary")).toContainText(/Sets\s*1\s*Lifted\s*480 kg/);
  await page.getByRole("link", { name: "Gym" }).first().click();
  const history = page.getByLabel("Workout history", { exact: true }).getByRole("link");
  await expect(history).toHaveCount(1);

  await history.click();
  await page.getByRole("button", { name: "Do it again" }).click();
  await expect(page.getByLabel(`${BENCH} set 1 kg`)).toHaveValue("60");
});

/** From the "⋯" beside the exercise's name; leaves the sheet open. */
async function typeNote(page: Page) {
  await page.getByRole("button", { name: `More for ${BENCH}` }).click();
  await page.getByRole("button", { name: "Add a note" }).click();
  await page.getByLabel("Note", { exact: true }).fill("Feet flat, ring finger on the line");
}

test("a note on an exercise stays with it, offline too", async ({ page, context }) => {
  await page.goto("/gym");
  await waitForServiceWorker(page);
  await startWithBench(page);
  await context.setOffline(true);
  await typeNote(page);
  await page.getByRole("button", { name: "Save" }).click();
  const note = page.getByRole("button", { name: /Edit note: Feet flat/ });
  await expect(note).toBeVisible();
  await page.getByRole("link", { name: "Gym mode" }).click();
  await expect(note).toBeVisible();
  await page.goto("/gym/exercises/ex:barbell-bench-press");
  await expect(note).toBeVisible();
});

test("correct a finished workout, then delete it", async ({ page }) => {
  await page.goto("/gym");
  await startWithBench(page);
  await logSet(page);
  await page.getByRole("button", { name: "Finish" }).click();
  await page.getByRole("link", { name: "Edit workout" }).click();
  await expect(heading(page, "Edit workout")).toBeVisible();
  await page.getByRole("button", { name: "Edit set 1" }).click();
  await page.getByLabel("kg", { exact: true }).fill("62.5");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("cell", { name: "62.5", exact: true })).toBeVisible();
  // Straight from the notes to Done.
  await page.getByLabel("Session notes").fill("Belt on");
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.getByTestId("workout-summary")).toContainText(/Lifted\s*500 kg/);
  await expect(page.getByText("Belt on")).toBeVisible();
  await page.getByRole("button", { name: "Delete workout" }).click();
  await page.getByRole("button", { name: "Delete", exact: true }).click();
  await expect(page.getByText("No workouts yet.")).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("workout screens have no serious accessibility violations", async ({ page }) => {
      await page.goto("/gym");
      await expect(page.getByText("No workouts yet.")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await startWithBench(page);
      await logSet(page);
      await expectNoSeriousA11yViolations(page);
      await page.getByRole("button", { name: "Edit set 1" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.getByRole("button", { name: "Close" }).click();
      await page.getByRole("button", { name: `More for ${BENCH}` }).click();
      await expect(page.getByText("Exercise 1 of 1")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.getByRole("button", { name: "Close" }).click();
      await typeNote(page);
      await expectNoSeriousA11yViolations(page);
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("button", { name: /Edit note/ })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.getByRole("button", { name: "Finish" }).click();
      await expect(page.getByTestId("workout-summary")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.getByRole("link", { name: "Edit workout" }).click();
      await expect(page.getByRole("button", { name: "Edit set 1" })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.getByRole("button", { name: "Change time" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    });

    test("swap an exercise whose machine is taken", async ({ page }) => {
      // A frozen clock keeps the session timer still.
      await page.clock.setFixedTime(new Date("2026-12-21T07:00:00Z"));
      await page.goto("/gym/exercises/new");
      await page.getByLabel("Name").fill("Machine press");
      await page.getByLabel("Main muscle").selectOption({ label: "Pectorals" });
      await page.getByRole("button", { name: "Save exercise" }).click();
      await expect(heading(page, "Machine press")).toBeVisible();
      await page.goto("/gym");
      await startWithBench(page);
      await page.getByRole("button", { name: `More for ${BENCH}` }).click();
      await page.getByRole("button", { name: "Swap exercise" }).click();
      await expect(page.getByText(`In place of ${BENCH}`)).toBeVisible();
      await expect(page.getByRole("radio", { name: "Chest" })).toBeChecked();
      const others = page.getByRole("list", { name: "Exercises to add" }).getByRole("button");
      await expect(others).toHaveText(/^Machine press/);
      await expectNoSeriousA11yViolations(page);
      if (visual) await expect.soft(page).toHaveScreenshot(`exercise-swap-${scheme}.png`);
      await others.click();
      await expect(page.getByRole("heading", { level: 2 })).toHaveText(["Machine press"]);
    });

    test("workout screens look right", async ({ page }) => {
      test.skip(!visual, "screenshot baselines are Linux renders");
      // A frozen clock keeps the session and rest timers still.
      await page.clock.setFixedTime(new Date("2026-12-21T07:00:00Z"));
      await page.goto("/gym");
      await startWithBench(page);
      await logSet(page);
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`workout-logger-${scheme}.png`, { fullPage: true });
      await page.getByRole("button", { name: `More for ${BENCH}` }).click();
      await expect(page.getByText("Exercise 1 of 1")).toBeVisible();
      await expect.soft(page).toHaveScreenshot(`exercise-menu-${scheme}.png`);
      await page.getByRole("button", { name: "Done", exact: true }).click();
      await typeNote(page);
      await expect.soft(page).toHaveScreenshot(`exercise-note-sheet-${scheme}.png`);
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("button", { name: /Edit note/ })).toBeVisible();
      await expect.soft(page).toHaveScreenshot(`exercise-note-${scheme}.png`, { fullPage: true });
      await page.getByRole("button", { name: "Finish" }).click();
      await expect(page.getByTestId("workout-summary")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`workout-detail-${scheme}.png`, { fullPage: true });
      await page.getByRole("link", { name: "Edit workout" }).click();
      await expect(page.getByRole("button", { name: "Edit set 1" })).toBeVisible();
      await expect.soft(page).toHaveScreenshot(`workout-edit-${scheme}.png`, { fullPage: true });
    });
  });
}
