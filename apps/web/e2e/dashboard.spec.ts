import type { Page } from "@playwright/test";
import {
  expect,
  expectNoSeriousA11yViolations,
  fillFirst,
  mealBox,
  openPlate,
  STRIPED_RING,
  test,
  waitForServiceWorker,
} from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";

/** Sets a 2,000 kcal goal through the profile screen. */
async function setGoal(page: Page) {
  await page.goto("/profile");
  await page.getByRole("radio", { name: "Female" }).click();
  await page.getByLabel("Birth date").fill("1994-03-10");
  await page.getByLabel("Height (cm)").fill("162");
  await page.getByLabel("Weight (kg)").fill("58");
  await page.getByRole("radio", { name: "Active", exact: true }).click();
  await page.getByRole("radio", { name: "Lose weight" }).click();
  await page.getByRole("button", { name: "Get my targets" }).click();
  await page.getByRole("button", { name: "Edit targets" }).click();
  await page.getByLabel("Calories (kcal)").fill("2000");
  await page.getByRole("button", { name: "Save targets" }).click();
  await expect(page.getByTestId("targets-source")).toHaveText("Your own targets");
}

/** Logs cups of rice flour (439 kcal each) to a day's lunch; ends on that day's diary. */
async function logCups(page: Page, date: string, cups: string) {
  await page.goto(`/food/add?date=${date}&meal=Lunch`);
  await fillFirst(page.getByLabel(/Search in English/), "rice");
  await page.getByRole("button", { name: /^Rice flour.*g$/ }).click();
  await page.getByLabel("How much").fill(cups);
  await page.getByRole("button", { name: "Add to plate" }).click();
  await openPlate(page);
  await page.getByRole("button", { name: "Log to Lunch" }).click();
  await expect(mealBox(page, "Lunch").getByText("Rice flour")).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  // A Friday, so the week has days before and after today.
  await page.clock.setFixedTime(new Date("2026-12-25T09:00:00Z"));
});

test("offline: the ring counts down to the goal and the week adds up", async ({
  page,
  context,
}) => {
  await setGoal(page);
  await waitForServiceWorker(page);
  await logCups(page, "2026-12-23", "4"); // Online once, so the catalog is on the device.
  await context.setOffline(true);
  await logCups(page, "2026-12-25", "2");
  const panel = page.getByTestId("day-total");
  await expect(panel.getByRole("img", { name: "878 of 2,000 kcal" })).toBeVisible();
  await expect(panel).toContainText("1,122 kcal left");
  // A skipped meal lowers this day's goal, until it's undone.
  await page.getByRole("button", { name: "Skip Dinner" }).click();
  await expect(panel).toContainText("622 kcal left");
  await page.reload();
  await expect(mealBox(page, "Dinner").getByText("Skipped")).toBeVisible();
  await page.getByRole("button", { name: "Undo skipping Dinner" }).click();
  await expect(panel).toContainText("1,122 kcal left");

  await page.getByRole("button", { name: "+250 ml of water" }).click();
  await expect(page.getByTestId("water-total")).toHaveText("250 ml");
  await page.reload();
  await expect(page.getByTestId("water-total")).toHaveText("250 ml");

  await page.getByRole("link", { name: "Week view" }).click();
  await expect(page.getByTestId("week-average")).toContainText("1,757 kcal a day");
  await page.reload();
  await page
    .getByRole("list", { name: "Days" })
    .getByRole("link", { name: /Wed 23/ })
    .click();
  await expect(panel).toContainText("1,757 of 2,000 kcal");
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("the dashboard is accessible and looks right", async ({ page }) => {
      const check = async (name: string) => {
        await expectNoSeriousA11yViolations(page);
        if (!visual) return;
        await page.evaluate(() => document.fonts.ready);
        await expect
          .soft(page)
          .toHaveScreenshot(`${name}-${scheme}.png`, name === "day-over" ? STRIPED_RING : {});
      };
      await setGoal(page);
      await logCups(page, "2026-12-22", "4");
      await logCups(page, "2026-12-23", "5");
      await expect(page.getByTestId("water-total")).toBeVisible(); // Its card loads later.
      await check("day-over");
      await logCups(page, "2026-12-25", "2");
      await page.getByRole("button", { name: "Skip Mid-morning snack" }).click();
      await expect(mealBox(page, "Mid-morning snack").getByText("Skipped")).toBeVisible();
      await expect(page.getByTestId("water-total")).toBeVisible();
      await check("day");
      await page.getByRole("link", { name: "Week view" }).click();
      await expect(page.getByTestId("week-average")).toContainText("kcal a day");
      await check("week");

      await page.goto("/food");
      await page.getByRole("button", { name: "Amounts and goal" }).click();
      const sheet = page.getByRole("dialog");
      await sheet.getByLabel("Goal for a day").fill("2500");
      await sheet.getByLabel("Add (ml)").fill("500");
      await page.keyboard.press("Enter");
      await expect(page.getByTestId("water-total")).toHaveText("500 / 2,500 ml");
      await page.getByRole("button", { name: "+500 ml of water" }).click();
      await page.getByRole("button", { name: "Change", exact: true }).click();
      await expect(sheet.getByText("1,000 ml of 2,500 ml.")).toBeVisible();
      await check("water");
      await sheet.getByRole("button", { name: "Close" }).click();
      await page.getByRole("group", { name: "Water" }).scrollIntoViewIfNeeded();
      await check("water-card");
    });
  });
}
