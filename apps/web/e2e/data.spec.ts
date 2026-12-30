import { execFileSync } from "node:child_process";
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

/** The e2e build carries a fixture catalog at /catalog/: scripts/e2e-catalog.ts. */
const status = (page: Page) => page.getByTestId("catalog-status");
const outbox = (page: Page) => page.getByTestId("outbox-count");
const results = (page: Page) => page.getByRole("list", { name: "Search results" });
const backup = (page: Page) => page.getByTestId("backup-status");

async function logWeight(page: Page, kg: string) {
  await page.goto("/progress");
  await page.getByRole("button", { name: "Log weight" }).click();
  await fillFirst(page.getByLabel("Weight (kg)"), kg);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

/** Clicks an export button; returns where the browser saved the file, and its name. */
async function exported(page: Page, button: string) {
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: button }).click(),
  ]);
  return { path: await file.path(), name: file.suggestedFilename() };
}

test("offline: search the library, export, delete everything, restore", async ({
  page,
  context,
}) => {
  await page.goto("/friends");
  // The service worker is in charge from the start, as on a returning phone.
  await waitForServiceWorker(page);
  await page.getByRole("link", { name: "Data on this device" }).click();
  await expect(status(page)).toHaveText("Version 1 · 4 items · up to date");

  await context.setOffline(true);
  await logWeight(page, "73.4");
  await page.goto("/data");
  await expect(status(page)).toHaveText("Version 1 · 4 items · saved on this device");
  await expect(outbox(page)).toHaveText("Changes waiting to sync: 1");
  // Lazy chunk (water) was stored too, so offline search finds it.
  await page.getByLabel("Search foods and exercises").fill("water");
  await expect(results(page).getByText("Water")).toBeVisible();

  const json = await exported(page, "Export backup");
  expect(json.name).toMatch(/^gritleaf-\d{4}-\d\d-\d\d\.json$/);
  await expect(backup(page)).toHaveText("Exported 1 record.");
  // A real unzip tool must be able to read the ZIP.
  const csv = await exported(page, "Export for spreadsheets");
  execFileSync("unzip", ["-tq", csv.path]);
  const sheet = execFileSync("unzip", ["-p", csv.path, "weight_entry.csv"]).toString();
  expect(sheet).toContain("weight_kg");
  expect(sheet).toContain("73.4");

  await page.getByRole("button", { name: "Delete my data" }).click();
  await page.getByRole("button", { name: "Delete everything" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Food" })).toBeVisible();
  await page.goto("/progress");
  await expect(page.getByText(/Log it a few times a week/)).toBeVisible();

  await page.goto("/data");
  await expect(outbox(page)).toHaveText("Changes waiting to sync: 0");
  await page.getByLabel("Backup file").setInputFiles(json.path);
  await expect(backup(page)).toHaveText("Restored 1 record.");
  await page.goto("/progress");
  await expect(
    page
      .getByRole("group", { name: "Body weight", exact: true })
      .getByText("73.4", { exact: true }),
  ).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("data screen is accessible and looks right", async ({ page }) => {
      const check = async (name: string) => {
        await expectNoSeriousA11yViolations(page);
        if (!visual) return;
        await page.evaluate(() => document.fonts.ready);
        await expect.soft(page).toHaveScreenshot(`${name}-${scheme}.png`);
      };
      await page.goto("/data");
      await expect(status(page)).toHaveText(/up to date/);
      await page.getByLabel("Search foods and exercises").fill("rice");
      await expect(results(page).getByText("Rice flour")).toBeVisible();
      await page.getByLabel("Search foods and exercises").blur();
      await page.evaluate(() => window.scrollTo(0, 0));
      await check("data");
      await page.getByRole("button", { name: "Delete my data" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await check("delete-data");
    });
  });
}
