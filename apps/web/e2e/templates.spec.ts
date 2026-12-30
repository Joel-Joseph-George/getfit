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

/** From the Gym page: make "Push day" with the bench press, up to (not including) Save. */
async function fillTemplate(page: Page) {
  await page.getByRole("link", { name: "New template" }).click();
  await fillFirst(page.getByLabel("Name", { exact: true }), "Push day");
  await page.getByRole("button", { name: "+ Exercise" }).click();
  await page.getByLabel("Search exercises").fill("bench");
  await page
    .getByRole("list", { name: "Exercises to add" })
    .getByRole("button", { name: BENCH })
    .click();
  await expect(page.getByLabel(`sets for ${BENCH}`)).toHaveValue("3");
  await page.getByLabel(`reps for ${BENCH}`).fill("8");
}
const save = (page: Page) => page.getByRole("button", { name: "Save template" }).click();
/** Cards on phones and tablets, a table on laptops. */
const templates = (page: Page) =>
  page.getByRole("list", { name: "Templates" }).or(page.getByRole("table", { name: "Templates" }));
const startButtons = (page: Page) => templates(page).getByRole("button", { name: /^Start / });

test("offline: make a template, start from it, and save the workout as another", async ({
  page,
  context,
}) => {
  await page.goto("/gym");
  await waitForServiceWorker(page);
  // Open the exercise list once online, so the catalog is on the device.
  await page.getByRole("link", { name: "Exercise library" }).click();
  await expect(page.getByRole("link", { name: BENCH })).toBeVisible();
  await context.setOffline(true);
  await page.goto("/gym");
  await fillTemplate(page);
  await save(page);
  await expect(templates(page)).toBeVisible(); // Saved.
  await page.reload();
  await expect(templates(page)).toContainText(/1 exercise · 3 sets|Push day\s*1\s*3/);

  await page.getByRole("button", { name: "Start Push day" }).click();
  await expect(page.getByText("Target: 3 sets of 8")).toBeVisible();
  await expect(page.getByLabel(`${BENCH} set 1 reps`)).toHaveValue("8");
  await page.getByLabel(`${BENCH} set 1 kg`).fill("60");
  await page.getByRole("button", { name: `Log ${BENCH} set 1` }).click();
  await expect(page.getByRole("button", { name: "Edit set 1" })).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();

  await page.getByRole("button", { name: "Save as template" }).click();
  await page.getByLabel("Template name").fill("Quick bench");
  await save(page);
  await expect(page.getByRole("heading", { level: 1, name: "Edit template" })).toBeVisible();
  await expect(page.getByLabel(`sets for ${BENCH}`)).toHaveValue("1");
  await page.getByRole("link", { name: "Gym" }).first().click();
  await expect(startButtons(page)).toHaveCount(2);
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("template screens have no serious accessibility violations", async ({ page }) => {
      await page.goto("/gym");
      await fillTemplate(page);
      await expectNoSeriousA11yViolations(page);
      await save(page);
      await expect(templates(page)).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await templates(page).getByRole("link").click();
      await page.getByRole("button", { name: "Delete template" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    });

    test("template screens look right", async ({ page }) => {
      test.skip(!visual, "screenshot baselines are Linux renders");
      await page.goto("/gym");
      await fillTemplate(page);
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`template-editor-${scheme}.png`, { fullPage: true });
      await save(page);
      await expect(templates(page)).toBeVisible();
      await expect.soft(page).toHaveScreenshot(`gym-home-${scheme}.png`, { fullPage: true });
    });
  });
}
