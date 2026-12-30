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

/** Logs a finished bench workout on a day in December 2026. */
async function workout(page: Page, day: number, sets: [kg: string, reps: string][]) {
  await page.clock.setFixedTime(new Date(2026, 11, day, 9));
  await page.goto("/gym");
  await page.getByRole("button", { name: "Start workout" }).click();
  await page.getByRole("button", { name: "+ Exercise" }).click();
  await fillFirst(page.getByLabel("Search exercises"), "bench");
  await page
    .getByRole("list", { name: "Exercises to add" })
    .getByRole("button", { name: BENCH })
    .click();
  for (const [i, [kg, reps]] of sets.entries()) {
    const n = i + 1;
    await fillFirst(page.getByLabel(`${BENCH} set ${n} kg`), kg);
    await page.getByLabel(`${BENCH} set ${n} reps`).fill(reps);
    await page.getByRole("button", { name: `Log ${BENCH} set ${n}` }).click();
    await expect(page.getByRole("button", { name: `Edit set ${n}` })).toBeVisible();
  }
  await page.getByRole("button", { name: "Finish" }).click();
  await expect(page.getByTestId("workout-summary")).toBeVisible();
}

const muscles = (page: Page) => page.getByRole("list", { name: "Sets by muscle" });
const best = (page: Page) => page.getByRole("list", { name: "Best sets" });

async function openBench(page: Page) {
  await best(page).getByRole("link", { name: BENCH }).click();
  // Off the chart that appears under the mouse: it would read out that point.
  await page.mouse.move(0, 0);
}

test("offline: workouts turn into sets per muscle, best sets and a 1RM chart", async ({
  page,
  context,
}) => {
  await page.goto("/gym");
  await waitForServiceWorker(page);
  await workout(page, 8, [
    ["60", "8"],
    ["60", "8"],
  ]);
  await context.setOffline(true);
  await workout(page, 22, [["70", "6"]]);
  await expect(page.getByRole("list", { name: "New bests" })).toContainText("70 kg × 6");
  await expect(muscles(page)).toContainText("Pectorals 1");
  await page.clock.setFixedTime(new Date(2026, 11, 25, 9));
  await page.goto("/progress");
  await page.getByRole("radio", { name: "Week" }).click();
  await expect(muscles(page)).toContainText("Pectorals 1");
  await expect(page.getByRole("img", { name: /^Front view\. Pectorals: 1/ })).toBeVisible();
  await page.getByRole("radio", { name: "Month" }).click();
  await expect(best(page)).toContainText("70 kg × 6");

  await openBench(page);
  const progress = page.getByRole("region", { name: "Your progress" });
  await expect(progress.getByRole("definition").filter({ hasText: "84 kg" })).toBeVisible();
  await expect(progress.getByTestId("chart-readout")).toContainText("22 Dec 84 kg");
  await progress.getByRole("radio", { name: "Volume" }).click();
  await expect(progress.getByTestId("chart-readout")).toContainText("22 Dec 420 kg");
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("training stats are accessible and look right", async ({ page }) => {
      const check = async (name: string) => {
        await expectNoSeriousA11yViolations(page);
        if (!visual) return;
        await page.evaluate(() => document.fonts.ready);
        await expect.soft(page).toHaveScreenshot(`${name}-${scheme}.png`, { fullPage: true });
      };
      await workout(page, 8, [
        ["60", "8"],
        ["60", "8"],
      ]);
      await workout(page, 15, [["65", "8"]]);
      await workout(page, 22, [["70", "6"]]);
      await expect(muscles(page)).toBeVisible();
      await check("workout-done");
      await page.goto("/progress");
      await expect(muscles(page)).toBeVisible();
      // The drawings sit beside the list, never over it.
      const back = await page.getByRole("img", { name: /^Back view/ }).boundingBox();
      const list = await muscles(page).boundingBox();
      expect(back!.x + back!.width).toBeLessThanOrEqual(list!.x);
      await check("training");
      await openBench(page);
      await expect(page.getByRole("region", { name: "Your progress" })).toBeVisible();
      await check("exercise-progress");
    });
  });
}
