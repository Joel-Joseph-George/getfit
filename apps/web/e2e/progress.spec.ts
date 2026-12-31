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

/** As if sync had brought the days: the app itself never writes these. */
async function seedHealth(page: Page, withFood = false) {
  await page.evaluate(async (withFood) => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("gritleaf");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error!);
    });
    const stores = ["health_day", "profile", "weight_entry", "food_log"];
    const write = db.transaction(stores, "readwrite");
    const steps = [8420, 6100, 11250, 0, 9300, 12840, 7015, 8800, 10400, 5200, 9650, 3120];
    steps.forEach((count, i) => {
      const date = `2026-12-${14 + i}`;
      const at = `${date}T18:00:00.000Z`;
      const base = { id: date, user_id: "local", created_at: at, updated_at: at, deleted: false };
      const numbers = { steps: count, active_kcal: count / 20, exercise_min: 30, resting_hr: 61 };
      if (count > 0) write.objectStore("health_day").put({ ...base, date, ...numbers });
      const nutrition = { kcal: 1750 + ((i * 370) % 900), protein_g: 80, carbs_g: 250, fat_g: 60 };
      const eaten = { meal: "Lunch", food_id: "f1", name: "Meals", grams: 900, nutrition };
      if (withFood) write.objectStore("food_log").put({ ...base, date, ...eaten });
    });
    if (withFood) {
      const at = "2026-12-14T06:00:00.000Z";
      const base = { user_id: "local", created_at: at, updated_at: at, deleted: false };
      const basics = { sex: "male", birth_date: "1996-05-10", height_cm: 175 };
      const macro_targets = { kcal: 2150, protein_g: 95, carbs_g: 260, fat_g: 62, fibre_g: 26 };
      write.objectStore("profile").put({ ...base, id: "p1", ...basics, macro_targets });
      const weight = { date: "2026-12-14", weight_kg: 77 };
      write.objectStore("weight_entry").put({ ...base, id: "w1", ...weight });
    }
    await new Promise((done) => (write.oncomplete = done));
    db.close();
  }, withFood);
  await page.reload();
}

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

test("set a goal weight, get closer, change it and remove it", async ({ page }) => {
  await page.goto("/progress");
  await log(page, "Log weight", "2026-12-20", { "Weight (kg)": "78" });
  await page.getByRole("button", { name: "Set a goal weight" }).click();
  await page.getByLabel("Goal weight (kg)").fill("75");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(weight(page).getByText("3 kg to go")).toBeVisible();
  await log(page, "Log weight", "2026-12-25", { "Weight (kg)": "76" });
  await page.reload();
  // The average of both days is 77.
  await expect(weight(page).getByText("2 kg to go")).toBeVisible();
  await weight(page).getByRole("button", { name: "Edit goal weight" }).click();
  await page.getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("button", { name: "Set a goal weight" })).toBeVisible();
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

    test("a goal weight is accessible and looks right", async ({ page }) => {
      await page.clock.setFixedTime(new Date("2026-12-01T09:00:00Z"));
      await page.goto("/progress");
      await log(page, "Log weight", "2026-12-01", { "Weight (kg)": "78.4" });
      await page.getByRole("button", { name: "Set a goal weight" }).click();
      await expect(page.getByLabel("Goal weight (kg)")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.getByLabel("Goal weight (kg)").fill("76");
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
      await page.clock.setFixedTime(new Date("2026-12-25T09:00:00Z"));
      await page.reload();
      await log(page, "Log weight", "2026-12-12", { "Weight (kg)": "77.9" });
      await log(page, "Log weight", "2026-12-25", { "Weight (kg)": "77.1" });
      await expect(weight(page).getByText("1.1 kg to go · −1.3 kg since 1 Dec")).toBeVisible();
      await page.mouse.move(0, 0);
      await expectNoSeriousA11yViolations(page);
      if (!visual) return;
      await page.evaluate(() => document.fonts.ready);
      await expect(weight(page)).toHaveScreenshot(`goal-weight-${scheme}.png`);
    });

    test("Apple Health's card is accessible and looks right", async ({ page }) => {
      await page.goto("/progress");
      await expect(weight(page)).toBeVisible();
      await seedHealth(page);
      await page.getByRole("radio", { name: "Month" }).click();
      const health = page.getByRole("group", { name: "Apple Health", exact: true });
      await expect(health.getByText("3,120").first()).toBeVisible();
      await page.mouse.move(0, 0);
      await expectNoSeriousA11yViolations(page);
      await page.evaluate(() => document.fonts.ready);
      // Clear of the phone's tab bar.
      await health.evaluate((card) => card.scrollIntoView({ block: "center" }));
      if (visual) await expect.soft(health).toHaveScreenshot(`health-${scheme}.png`);
      else await health.screenshot({ path: test.info().outputPath("health.png") });
    });

    test("streaks are accessible and look right", async ({ page }) => {
      await page.goto("/progress");
      await expect(weight(page)).toBeVisible();
      await seedHealth(page, true);
      const streaks = page.getByRole("group", { name: "Streaks" });
      await expect(streaks).toContainText("12 days in a row");
      await page.mouse.move(0, 0);
      await expectNoSeriousA11yViolations(page);
      await page.evaluate(() => document.fonts.ready);
      if (visual) await expect.soft(page).toHaveScreenshot(`streaks-${scheme}.png`);
      else await page.screenshot({ path: test.info().outputPath("streaks.png") });
    });

    test("the food trend is accessible and looks right", async ({ page }) => {
      await page.goto("/progress");
      await expect(weight(page)).toBeVisible();
      await seedHealth(page, true);
      await page.getByRole("radio", { name: "Month" }).click();
      const food = page.getByRole("group", { name: "Food", exact: true });
      await expect(food).toContainText("kcal a day · goal 2,150");
      await page.mouse.move(0, 0);
      await expectNoSeriousA11yViolations(page);
      await page.evaluate(() => document.fonts.ready);
      await food.evaluate((card) => card.scrollIntoView({ block: "center" }));
      if (visual) await expect.soft(food).toHaveScreenshot(`food-trend-${scheme}.png`);
      else await food.screenshot({ path: test.info().outputPath("food.png") });
    });

    test("eaten and burned is accessible and looks right", async ({ page }) => {
      await page.goto("/progress");
      await expect(weight(page)).toBeVisible();
      await seedHealth(page, true);
      const energy = page.getByRole("group", { name: "Eaten and burned" });
      await expect(energy.getByRole("row")).toHaveCount(9);
      await expectNoSeriousA11yViolations(page);
      await page.evaluate(() => document.fonts.ready);
      await energy.evaluate((card) => card.scrollIntoView({ block: "center" }));
      if (visual) await expect.soft(energy).toHaveScreenshot(`energy-${scheme}.png`);
      else await energy.screenshot({ path: test.info().outputPath("energy.png") });
    });
  });
}
