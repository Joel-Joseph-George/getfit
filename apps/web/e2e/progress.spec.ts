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

const weight = (page: Page) => page.getByRole("group", { name: "Body weight", exact: true });
const measurements = (page: Page) => page.getByRole("group", { name: "Measurements" });

async function log(page: Page, button: string, date: string, values: Record<string, string>) {
  await page.getByRole("button", { name: button }).click();
  await fillFirst(page.getByLabel("Date"), date);
  for (const [label, value] of Object.entries(values)) await page.getByLabel(label).fill(value);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-25T09:00:00Z"));
});

test("offline: log weight and measurements, read the charts, reload", async ({ page, context }) => {
  await page.goto("/progress");
  await waitForServiceWorker(page);
  await context.setOffline(true);
  await page.reload();
  await log(page, "Log weight", "2026-12-01", { "Weight (kg)": "78.4" });
  await log(page, "Log weight", "2026-12-12", { "Weight (kg)": "77.9" });
  await log(page, "Log weight", "2026-12-25", { "Weight (kg)": "77.1" });
  await log(page, "Log measurements", "2026-12-25", { "Waist (cm)": "82", "Body fat (%)": "18" });
  await page.reload();
  await expect(weight(page).getByText("−1.3 kg since 1 Dec, by 7-day average")).toBeVisible();
  await expect(measurements(page).getByText("Logged 25 Dec")).toBeVisible();

  const chart = weight(page).getByRole("slider");
  const readout = weight(page).getByTestId("chart-readout");
  await expect(readout).toContainText("25 Dec 77.1 kg");
  await chart.focus();
  await page.keyboard.press("ArrowLeft");
  await expect(readout).toContainText("12 Dec 77.9 kg");
  await chart.blur();
  await chart.hover({ position: { x: 1, y: 40 } });
  await expect(readout).toContainText("1 Dec 78.4 kg");

  await page.getByRole("radio", { name: "Month" }).click();
  await weight(page).getByText("Entries (3)").click();
  await weight(page)
    .getByRole("button", { name: /12 Dec/ })
    .click();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(weight(page).getByText("Entries (2)")).toBeVisible();
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("progress is accessible and looks right", async ({ page }) => {
      const check = async (name: string) => {
        await expectNoSeriousA11yViolations(page);
        if (!visual) return;
        await page.evaluate(() => document.fonts.ready);
        await expect.soft(page).toHaveScreenshot(`${name}-${scheme}.png`);
      };
      await page.goto("/progress");
      await expect(weight(page)).toBeVisible();
      await check("progress-empty");
      const days = [
        ["2026-11-29", "78.6"],
        ["2026-12-02", "78.1"],
        ["2026-12-05", "78.5"],
        ["2026-12-09", "77.6"],
        ["2026-12-14", "77.9"],
        ["2026-12-19", "77.0"],
        ["2026-12-24", "77.1"],
      ] as const;
      for (const [date, kg] of days) await log(page, "Log weight", date, { "Weight (kg)": kg });
      await log(page, "Log measurements", "2026-12-01", { "Waist (cm)": "84" });
      await log(page, "Log measurements", "2026-12-24", {
        "Waist (cm)": "82.5",
        "Chest (cm)": "101",
      });
      await page.getByRole("radio", { name: "Month" }).click();
      await page.mouse.move(0, 0);
      await check("progress");
      await page.getByRole("button", { name: "Log measurements" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await check("log-measurements");
    });
  });
}
