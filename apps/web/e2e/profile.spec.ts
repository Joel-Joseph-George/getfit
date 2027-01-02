import type { Page } from "@playwright/test";
import { expect, expectNoSeriousA11yViolations, test, waitForServiceWorker } from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";

const targets = (page: Page) => page.getByRole("list", { name: "Daily targets" });
const source = (page: Page) => page.getByTestId("targets-source");

async function onboard(page: Page) {
  await page.getByRole("radio", { name: "Female" }).click();
  await page.getByLabel("Birth date").fill("1994-03-10");
  await page.getByLabel("Height (cm)").fill("162");
  await page.getByLabel("Weight (kg)").fill("58");
  await page.getByRole("radio", { name: "Active", exact: true }).click();
  await page.getByRole("radio", { name: "Lose weight" }).click();
  await page.getByRole("button", { name: "Get my targets" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Profile and targets" })).toBeVisible();
}

test("a new user gets targets and edits them, offline too", async ({ page, context }) => {
  await page.goto("/food");
  await waitForServiceWorker(page);
  await page.getByRole("link", { name: "Your targets" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Set up your targets" })).toBeVisible();
  await page.getByRole("button", { name: "Get my targets" }).click();
  await expect(page.getByRole("alert")).toHaveText("Choose your sex.");

  await onboard(page);
  await expect(source(page)).toHaveText("Suggested from your basics");
  await expect(targets(page).getByText(/kcal$/)).toBeVisible();
  await expect(page.getByRole("list", { name: "Your meals" }).getByRole("listitem")).toHaveCount(5);

  await context.setOffline(true);
  await page.reload();
  await expect(source(page)).toHaveText("Suggested from your basics");

  await page.getByRole("button", { name: "Edit targets" }).click();
  await page.getByLabel("Calories (kcal)").fill("2000");
  await page.getByRole("button", { name: "Save targets" }).click();
  await expect(source(page)).toHaveText("Your own targets");
  await expect(targets(page).getByText("2,000 kcal")).toBeVisible();
  await expect(page.getByRole("list", { name: "Your meals" }).getByText("600 kcal")).toBeVisible();

  await page.reload();
  await expect(targets(page).getByText("2,000 kcal")).toBeVisible();
  await page.getByRole("button", { name: "Use suggested" }).click();
  await expect(source(page)).toHaveText("Suggested from your basics");
});

test("meals can be renamed, removed and evened out, and the diary follows", async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-21T09:00:00Z"));
  await page.goto("/profile");
  await onboard(page);
  // Something logged at lunch, to see it follow the new name.
  await page.goto("/food/add?meal=Lunch");
  await page.getByRole("button", { name: "Quick calories" }).click();
  await page.getByLabel("Calories (kcal)").fill("300");
  await page.getByRole("button", { name: "Add to plate" }).click();
  const review = page.getByRole("button", { name: /^Review plate/ });
  const log = page.getByRole("button", { name: /^Log/ });
  await expect(review.or(log).first()).toBeVisible();
  if (await review.isVisible()) await review.click();
  await log.click();
  await expect(page).toHaveURL(/\/food$/);

  await page.getByRole("link", { name: "Your targets and meals" }).click();
  await page.getByRole("button", { name: "Edit meals" }).click();
  await page.getByLabel("Name of meal 3").fill("Brunch");
  await page.getByRole("button", { name: "Remove Breakfast" }).click();
  await expect(page.getByRole("button", { name: "Save meals" })).toBeDisabled();
  for (const scheme of ["light", "dark"] as const) {
    await page.emulateMedia({ colorScheme: scheme });
    await expectNoSeriousA11yViolations(page);
    if (visual) {
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`meals-${scheme}.png`, { fullPage: true });
    }
  }
  await page.getByRole("button", { name: "Share it out evenly" }).click();
  await page.getByRole("button", { name: "Save meals" }).click();
  const meals = page.getByRole("list", { name: "Your meals" }).getByRole("listitem");
  await expect(meals).toHaveCount(4);
  await expect(meals.nth(1)).toContainText("Brunch");

  await page.goto("/food");
  await expect(page.getByText("Quick entry")).toBeVisible();
  await expect(page.getByText("Brunch", { exact: true }).first()).toBeVisible();
  await expect(page.getByText("Lunch", { exact: true })).toHaveCount(0);
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("profile screens have no serious accessibility violations", async ({ page }) => {
      await page.goto("/profile");
      await page.getByRole("button", { name: "Get my targets" }).click();
      await expect(page.getByRole("alert")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await onboard(page);
      await expectNoSeriousA11yViolations(page);
    });

    test("profile screens look right", async ({ page }) => {
      test.skip(!visual, "screenshot baselines are Linux renders");
      await page.clock.setFixedTime(new Date("2026-12-21T09:00:00Z"));
      await page.goto("/profile");
      await expect(page.getByRole("button", { name: "Get my targets" })).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`onboarding-${scheme}.png`, {
        fullPage: true,
        // WebKit shows the real date of today in an empty box, whatever the page's clock says.
        mask: [page.getByLabel("Birth date")],
      });
      await onboard(page);
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`targets-${scheme}.png`, { fullPage: true });
    });
  });
}

for (const scheme of ["light", "dark"] as const) {
  test.describe(`You, ${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("is accessible and looks right, before and after setting targets", async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-12-21T09:00:00Z"));
      const look = async (name: string) => {
        await expectNoSeriousA11yViolations(page);
        if (!visual) return;
        await page.evaluate(() => document.fonts.ready);
        await expect.soft(page).toHaveScreenshot(`${name}-${scheme}.png`, { fullPage: true });
      };
      await page.goto("/you");
      const setUp = page.getByRole("link", { name: "Set up your targets" });
      await expect(setUp).toBeVisible();
      await look("you-new");
      await setUp.click();
      await onboard(page);
      await page.getByRole("main").getByRole("link", { name: "You" }).click();
      await expect(page.getByText("Lose weight · 58 kg now")).toBeVisible();
      await look("you");
    });
  });
}
