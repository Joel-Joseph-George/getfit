import type { Page } from "@playwright/test";
import {
  expect,
  expectNoSeriousA11yViolations,
  fillFirst,
  test,
  waitForServiceWorker,
} from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";
const BENCH = "Barbell Bench Press";

async function startWithBench(page: Page) {
  await page.goto("/gym");
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: "+ Exercise" }).click();
  await fillFirst(page.getByLabel("Search exercises"), "bench");
  await page
    .getByRole("list", { name: "Exercises to add" })
    .getByRole("button", { name: BENCH })
    .click();
  await expect(page.getByRole("heading", { level: 2, name: BENCH })).toBeVisible();
}

/** A finished workout with 60 kg × 12, then a new one with the same exercise. */
async function repeatBench(page: Page) {
  await startWithBench(page);
  await expect(page.getByTestId("suggestion")).toHaveCount(0);
  await fillFirst(page.getByLabel(`${BENCH} set 1 kg`), "60");
  await page.getByLabel(`${BENCH} set 1 reps`).fill("12");
  await page.getByRole("button", { name: `Log ${BENCH} set 1` }).click();
  await expect(page.getByRole("button", { name: "Edit set 1" })).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByTestId("workout-summary")).toBeVisible();
  await startWithBench(page);
}

test("offline: a repeated exercise suggests the next step, in the list and in Gym mode", async ({
  page,
  context,
}) => {
  await page.goto("/gym");
  await waitForServiceWorker(page);
  await repeatBench(page);
  await context.setOffline(true);
  await page.reload();
  await expect(page.getByTestId("suggestion")).toHaveText(
    "Try 62.5 kg × 8. You did 12 reps in every set last time.",
  );

  await page.getByRole("link", { name: "Gym mode" }).click();
  await page.getByRole("button", { name: "Use 62.5 kg × 8" }).click();
  await expect(page.getByRole("group", { name: "kg" })).toContainText("62.5");
  await page.getByRole("button", { name: /^Done · set 1/ }).click();
  await expect(page.getByRole("button", { name: /^Done · set 2/ })).toBeVisible();
  await expect(page.getByTestId("suggestion")).toHaveCount(0);

  // The next set follows the new weight, after a reload too.
  await page.getByRole("link", { name: "List" }).click();
  await page.reload();
  await expect(page.getByLabel(`${BENCH} set 2 kg`)).toHaveValue("62.5");
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("suggestions are accessible and look right", async ({ page }) => {
      const check = async (name: string) => {
        await expectNoSeriousA11yViolations(page);
        if (!visual) return;
        await page.evaluate(() => document.fonts.ready);
        await expect(page).toHaveScreenshot(`${name}-${scheme}.png`, { fullPage: true });
      };
      await page.clock.setFixedTime(new Date("2026-12-21T07:00:00Z"));
      await repeatBench(page);
      await expect(page.getByTestId("suggestion")).toBeVisible();
      await check("suggestion");
      await page.getByRole("link", { name: "Gym mode" }).click();
      await expect(page.getByRole("button", { name: "Use 62.5 kg × 8" })).toBeVisible();
      const done = await page.getByRole("button", { name: /^Done · set 1/ }).boundingBox();
      const nav = await page
        .getByRole("navigation", { name: "Main" })
        .filter({ visible: true })
        .boundingBox();
      // On a phone the menu is a bar at the bottom: DONE must sit above it.
      if (nav!.y > 0) expect(done!.y + done!.height).toBeLessThanOrEqual(nav!.y);
      await check("suggestion-gym-mode");
    });
  });
}
