import type { Page } from "@playwright/test";
import {
  expect,
  expectNoSeriousA11yViolations,
  fillFirst,
  mealBox,
  openPlate,
  plateIsBeside,
  test,
  waitForServiceWorker,
} from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";

const slot = mealBox;
const review = (page: Page) => page.getByRole("button", { name: /^Review plate/ });

/** A food in the results; on laptops the plate beside them can have it too. */
const searchResult = (page: Page, name: RegExp) =>
  page.getByRole("list", { name: "Search results" }).getByRole("button", { name });

/** From the diary: open Add food for lunch and put rice flour (the fixture's dish) on the plate. */
async function fillPlate(page: Page) {
  await page.getByRole("link", { name: "Add food to Lunch" }).click();
  // The laptop's diary has a search box too.
  await expect(page.getByRole("heading", { level: 1, name: "Add food" })).toBeVisible();
  await fillFirst(page.getByLabel(/Search in English/), "rice");
  await page.getByRole("button", { name: "Rice flour on plate" }).click();
  await expect(page.getByTestId("slot-effect")).toContainText("439 on plate");
}

test("log a meal by its calories alone, in light and dark", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-21T13:00:00Z"));
  await page.goto("/food/add?meal=Lunch");
  await page.getByRole("button", { name: "Quick calories" }).click();
  await page.getByLabel("Calories (kcal)").fill("700");
  await page.getByLabel(/What was it/).fill("Office lunch");
  for (const colorScheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme });
    await expectNoSeriousA11yViolations(page);
    await page.evaluate(() => document.fonts.ready);
    if (visual) await expect.soft(page).toHaveScreenshot(`quick-calories-${colorScheme}.png`);
  }
  // Enter works too: it's a form.
  await page.getByLabel(/What was it/).press("Enter");
  await openPlate(page);
  await page.getByRole("button", { name: "Log to Lunch" }).click();
  await expect(slot(page, "Lunch").getByText("Office lunch")).toBeVisible();
  await expect(slot(page, "Lunch").getByText("Quick entry")).toBeVisible();
  await expect(page.getByTestId("day-total")).toContainText("700 kcal");
});

test("log a meal offline by count; it survives a reload and can be copied and edited", async ({
  page,
  context,
}) => {
  await page.goto("/food/add");
  await waitForServiceWorker(page);
  // Search once online, so the catalog is on the device.
  await fillFirst(page.getByLabel(/Search in English/), "rice");
  await expect(page.getByRole("list", { name: "Search results" })).toBeVisible();
  await context.setOffline(true);
  await page.goto("/food");
  await fillPlate(page);
  await openPlate(page);
  await page.getByRole("button", { name: "Log to Lunch" }).click();
  await expect(slot(page, "Lunch").getByText("1 cup · 120 g")).toBeVisible();
  await page.reload();
  await expect(page.getByTestId("day-total")).toContainText("439 kcal");

  await slot(page, "Lunch")
    .getByRole("button", { name: /Rice flour/ })
    .click();
  await page.getByRole("radio", { name: "0.5", exact: true }).click();
  await page.getByRole("button", { name: "Save" }).click();
  await expect(slot(page, "Lunch").getByText("½ cup · 60 g")).toBeVisible();

  // Logged at the wrong meal: move it, still offline.
  await slot(page, "Lunch")
    .getByRole("button", { name: /Rice flour/ })
    .click();
  await page.getByLabel("Meal", { exact: true }).selectOption("Dinner");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(slot(page, "Dinner").getByText("½ cup · 60 g")).toBeVisible();

  // Next meal: it's in Recent with the amount used last time.
  await page.getByRole("link", { name: "Add food to Evening snack" }).click();
  await expect(page.getByRole("list", { name: "Recent foods" })).toContainText("½ cup · 60 g");
});

/** From Add food: two foods on the plate, saved as "Usual lunch"; ends in the review. */
async function saveMeal(page: Page) {
  await fillFirst(page.getByLabel(/Search in English/), "coconut");
  await page.getByRole("button", { name: "Coconut, grated on plate" }).click();
  await openPlate(page);
  await page.getByRole("button", { name: "Save as a meal" }).click();
  await page.getByLabel("Meal name").fill("Usual lunch");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await expect(page.getByText('Saved as "Usual lunch"')).toBeVisible();
}

test("a saved meal is on the plate in one tap, also after a reload", async ({ page }) => {
  await page.goto("/food");
  await fillPlate(page);
  await saveMeal(page);
  await page.goto("/food/add");
  await page.getByRole("button", { name: "Usual lunch on plate" }).click();
  await openPlate(page);
  await expect(page.getByRole("heading", { name: "2 items" })).toBeVisible();
  await page.getByRole("button", { name: "Log to Breakfast" }).click();
  await expect(page.getByTestId("day-total")).toBeVisible();
  await expect(slot(page, "Breakfast")).toContainText("Coconut, grated");
});

test("on a laptop, the diary's search opens Add food with the results", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) < 1024, "phones and tablets search in Add food");
  await page.goto("/food");
  const search = page.getByLabel(/Search in English/);
  await search.fill("rice");
  await search.press("Enter");
  await expect(page.getByRole("list", { name: "Search results" })).toContainText("Rice flour");
  // By keyboard too: the first food's button puts it on the plate.
  await page.getByRole("button", { name: "Rice flour on plate" }).press("Enter");
  const plate = page.getByRole("complementary", { name: "Your plate" });
  await plate.getByRole("button", { name: /^Rice flour/ }).press("Enter");
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(plate.getByRole("button", { name: /^Rice flour/ })).toBeFocused();
  // In view without scrolling, and it needs no review first.
  const log = plate.getByRole("button", { name: /^Log to/ });
  await expect(log).toBeInViewport({ ratio: 1 });
  await log.press("Enter");
  await expect(page.getByTestId("day-total")).toContainText("439 kcal");
});

test("on a phone, typing brings the search to the top, above the keyboard", async ({ page }) => {
  test.skip((page.viewportSize()?.width ?? 0) >= 768, "larger screens have room for both");
  await page.goto("/food/add");
  const search = page.getByLabel(/Search in English/);
  await fillFirst(search, "rice");
  await expect(page.getByRole("list", { name: "Search results" })).toBeVisible();
  await expect.poll(async () => (await search.boundingBox())!.y).toBeLessThan(60);
});

test("the review button stays clear of the phone's bottom tabs", async ({ page }) => {
  test.skip(plateIsBeside(page), "laptops show the plate beside the list");
  await page.goto("/food");
  await fillPlate(page);
  await review(page).click(); // Playwright fails if anything covers it.
  await expect(page.getByRole("dialog")).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("food screens have no serious accessibility violations", async ({ page }) => {
      await page.goto("/food");
      await fillPlate(page);
      await expectNoSeriousA11yViolations(page);
      await searchResult(page, /^Rice flour.*120 g/).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.getByRole("button", { name: "Close" }).click();
      await openPlate(page);
      if (!plateIsBeside(page)) await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.getByRole("button", { name: "Log to Lunch" }).click();
      await expect(slot(page, "Lunch").getByRole("button")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await slot(page, "Lunch").getByRole("button").click();
      await expect(page.getByRole("dialog").getByLabel("Day")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    });

    test("saved meals are accessible and look right", async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-12-25T09:00:00Z"));
      await page.goto("/food");
      await fillPlate(page);
      await saveMeal(page);
      await expectNoSeriousA11yViolations(page);
      await page.goto("/food/add");
      const meal = page.getByRole("button", { name: /^Usual lunch.*Rice/ });
      await expect(meal).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.evaluate(() => document.fonts.ready);
      if (visual) await expect.soft(page).toHaveScreenshot(`saved-meals-${scheme}.png`);
      await meal.click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      if (visual) await expect.soft(page).toHaveScreenshot(`saved-meal-${scheme}.png`);
    });

    test("food screens look right", async ({ page }) => {
      test.skip(!visual, "screenshot baselines are Linux renders");
      // The laptop page shows the date, which mustn't change from day to day.
      await page.clock.setFixedTime(new Date("2026-12-25T09:00:00Z"));
      await page.goto("/food");
      await fillPlate(page);
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`add-food-${scheme}.png`);
      await searchResult(page, /^Rice flour.*120 g/).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect.soft(page).toHaveScreenshot(`serving-${scheme}.png`);
      await page.getByRole("button", { name: "Update plate" }).click();
      await openPlate(page);
      await page.getByRole("button", { name: "Log to Lunch" }).click();
      await expect(slot(page, "Lunch").getByRole("button")).toBeVisible();
      await expect(page.getByTestId("water-total")).toBeVisible(); // Its card loads later.
      await expect.soft(page).toHaveScreenshot(`diary-${scheme}.png`, { fullPage: true });
      await slot(page, "Lunch").getByRole("button").click();
      await expect(page.getByRole("dialog").getByLabel("Day")).toBeVisible();
      await expect.soft(page).toHaveScreenshot(`edit-entry-${scheme}.png`);
    });
  });
}
