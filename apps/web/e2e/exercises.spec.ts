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

const exercises = (page: Page) => page.getByRole("list", { name: "Exercises" });
const heading = (page: Page, name: string) => page.getByRole("heading", { level: 1, name });

test("find and view an exercise, offline too, and add your own", async ({ page, context }) => {
  await page.goto("/gym");
  await waitForServiceWorker(page);
  await page.getByRole("link", { name: "Exercise library" }).click();
  await expect(heading(page, "Exercises")).toBeVisible();
  await page.getByLabel("Search exercises").fill("flat bench");
  await exercises(page)
    .getByRole("link", { name: /Barbell Bench Press/ })
    .click();
  await expect(heading(page, "Barbell Bench Press")).toBeVisible();
  await expect(page.getByRole("list", { name: "Works" })).toHaveText("Pectorals");
  await expect(page.getByRole("list", { name: "Steps" }).getByRole("listitem")).toHaveCount(3);

  await context.setOffline(true);
  await page.reload();
  await expect(heading(page, "Barbell Bench Press")).toBeVisible();
  await expect(page.getByRole("list", { name: "Helpers" })).toContainText("Triceps");

  await page.getByRole("link", { name: "Exercises" }).click();
  await page.getByLabel("Muscle").selectOption("chest");
  await expect(exercises(page).getByRole("listitem")).toHaveCount(1);
  await page.getByRole("link", { name: "New exercise" }).click();
  await page.getByLabel("Name").fill("Bench dips");
  await page.getByLabel("Main muscle").selectOption({ label: "Triceps" });
  await page.getByRole("button", { name: "Save exercise" }).click();
  await expect(heading(page, "Bench dips")).toBeVisible();
  await page.getByRole("link", { name: "Exercises" }).click();
  await expect(exercises(page).getByRole("link", { name: /Bench dips/ })).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("exercise screens have no serious accessibility violations", async ({ page }) => {
      await page.goto("/gym/exercises");
      await expect(exercises(page).getByRole("listitem")).toHaveCount(1);
      await expectNoSeriousA11yViolations(page);
      await page.goto("/gym/exercises/ex:barbell-bench-press");
      await expect(heading(page, "Barbell Bench Press")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.goto("/gym/exercises/new");
      await page.getByRole("button", { name: "Save exercise" }).click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    });

    test("exercise screens look right", async ({ page }) => {
      test.skip(!visual, "screenshot baselines are Linux renders");
      await page.goto("/gym/exercises");
      await expect(exercises(page).getByRole("listitem")).toHaveCount(1);
      await page.evaluate(() => document.fonts.ready);
      await expect
        .soft(page)
        .toHaveScreenshot(`exercise-library-${scheme}.png`, { fullPage: true });
      await page.goto("/gym/exercises/ex:barbell-bench-press");
      await expect(heading(page, "Barbell Bench Press")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`exercise-detail-${scheme}.png`, { fullPage: true });
    });
  });
}

test("on a laptop, the Gym page's search opens the library with the results", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1024, "phones and tablets have a link instead");
  await page.goto("/gym");
  await fillFirst(page.getByLabel("Search exercises"), "bench");
  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/\/gym\/exercises\?q=bench$/);
  await expect(page.getByLabel("Search exercises")).toHaveValue("bench");
  await expect(page.getByRole("link", { name: "Barbell Bench Press" })).toBeVisible();
});
