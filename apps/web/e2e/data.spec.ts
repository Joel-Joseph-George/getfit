import type { Page } from "@playwright/test";
import { expect, expectNoSeriousA11yViolations, test, waitForServiceWorker } from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";

/** The e2e build carries a fixture catalog at /catalog/: scripts/e2e-catalog.ts. */
const status = (page: Page) => page.getByTestId("catalog-status");
const outbox = (page: Page) => page.getByTestId("outbox-count");
const entries = (page: Page) => page.getByRole("list", { name: "Weight entries" });
const results = (page: Page) => page.getByRole("list", { name: "Search results" });

async function addWeight(page: Page, date: string, kg: string) {
  await page.getByLabel("Date").fill(date);
  await page.getByLabel("Weight (kg)").fill(kg);
  await page.getByRole("button", { name: "Add" }).click();
  await expect(entries(page).getByText(`${date} · ${kg} kg`)).toBeVisible();
}

async function search(page: Page, query: string) {
  await page.getByLabel("Search foods and exercises").fill(query);
}

test("CRUD and catalog search keep working offline", async ({ page, context }) => {
  await page.goto("/friends");
  // The service worker is in charge from the start, as on a returning phone.
  await waitForServiceWorker(page);
  await page.getByRole("link", { name: "Data on this device" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Data on this device" })).toBeVisible();
  await expect(status(page)).toHaveText("Version 1 · 4 items · up to date");

  await addWeight(page, "2026-12-20", "73");
  await expect(outbox(page)).toHaveText("Changes waiting to sync: 1");
  await search(page, "rice");
  await expect(results(page).getByText("Rice flour")).toBeVisible();

  await context.setOffline(true);
  await page.reload();
  await expect(status(page)).toHaveText("Version 1 · 4 items · saved on this device");
  await expect(entries(page).getByText("2026-12-20 · 73 kg")).toBeVisible();
  await expect(outbox(page)).toHaveText("Changes waiting to sync: 1");

  // Lazy chunk (water) was stored too, so offline search finds it.
  await search(page, "water");
  await expect(results(page).getByText("Water")).toBeVisible();

  await addWeight(page, "2026-12-21", "72.5");
  await page.getByRole("button", { name: "Edit 2026-12-20" }).click();
  await page.getByLabel("Weight (kg)").fill("72.8");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(entries(page).getByText("2026-12-20 · 72.8 kg")).toBeVisible();
  await page.getByRole("button", { name: "Delete 2026-12-21" }).click();
  await expect(entries(page).getByText(/2026-12-21/)).toHaveCount(0);
  await expect(outbox(page)).toHaveText("Changes waiting to sync: 4");
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("data screen has no serious accessibility violations", async ({ page }) => {
      await page.goto("/data");
      await expect(status(page)).toHaveText(/up to date/);
      await addWeight(page, "2026-12-20", "73");
      await search(page, "rice");
      await expectNoSeriousA11yViolations(page);
    });

    test("data screen looks right", async ({ page }) => {
      test.skip(!visual, "screenshot baselines are Linux renders");
      await page.clock.setFixedTime(new Date("2026-12-21T09:00:00Z"));
      await page.goto("/data");
      await expect(status(page)).toHaveText(/up to date/);
      await addWeight(page, "2026-12-20", "73");
      await search(page, "rice");
      await expect(results(page).getByText("Rice flour")).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`data-${scheme}.png`, { fullPage: true });
    });
  });
}
