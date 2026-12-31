import type { Page } from "@playwright/test";
import { expect, expectNoSeriousA11yViolations, test } from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";

/** Three weeks of food, workouts and weight, as if they had been logged on their days. */
async function seed(page: Page) {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("gritleaf");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error!);
    });
    const stores = ["profile", "food_log", "weight_entry", "workout_session", "workout_set"];
    const write = db.transaction(stores, "readwrite");
    const put = (store: string, id: string, day: number, row: object) => {
      const at = `2026-12-${String(day).padStart(2, "0")}T12:00:00.000Z`;
      const base = { id, user_id: "local", created_at: at, updated_at: at, deleted: false };
      write.objectStore(store).put({ ...base, ...row });
    };
    const macro_targets = { kcal: 2150, protein_g: 95, carbs_g: 260, fat_g: 62, fibre_g: 26 };
    put("profile", "p1", 1, { macro_targets });
    for (let day = 3; day <= 24; day++) {
      const date = `2026-12-${String(day).padStart(2, "0")}`;
      if (day % 6 !== 0) {
        const nutrition = {
          kcal: 700 + ((day * 370) % 1700),
          protein_g: 80,
          carbs_g: 250,
          fat_g: 60,
        };
        const food = { date, meal: "Lunch", food_id: "f1", name: "Meals", grams: 900, nutrition };
        put("food_log", `f${day}`, day, food);
      }
      if (day % 7 === 0 || day % 7 === 2 || day % 7 === 4) {
        const exercise_ids = ["ex:barbell-bench-press"];
        const times = { started_at: `${date}T12:00:00.000Z`, ended_at: `${date}T12:52:00.000Z` };
        put("workout_session", `s${day}`, day, { ...times, exercise_ids });
        const set = { weight_kg: 60, reps: 8, is_warmup: false, set_type: "working", order: 0 };
        put("workout_set", `t${day}`, day, {
          ...set,
          session_id: `s${day}`,
          exercise_id: exercise_ids[0],
        });
      }
    }
    put("weight_entry", "w0", 16, { date: "2026-12-16", weight_kg: 77.5 });
    put("weight_entry", "w1", 23, { date: "2026-12-23", weight_kg: 77.1 });
    await new Promise((done) => (write.oncomplete = done));
    db.close();
  });
  await page.reload();
}

const day = (page: Page) => page.getByRole("group", { name: "Chosen day" });

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-25T12:00:00Z"));
});

test("from Progress to a day, its workout, and back to the same day", async ({ page }) => {
  await page.goto("/progress");
  await expect(page.getByRole("group", { name: "Body weight", exact: true })).toBeVisible();
  await seed(page);
  await page.getByRole("link", { name: "Calendar" }).click();
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();
  await page.getByRole("link", { name: /Wednesday 23 December, 1 workout/ }).click();
  await expect(day(page).getByText("77.1 kg")).toBeVisible();
  await day(page)
    .getByRole("link", { name: /Workout/ })
    .click();
  await expect(page).toHaveURL(/\/gym\/workouts\/s23$/);
  await page.goBack();
  await expect(day(page).getByText("77.1 kg")).toBeVisible();
  // Moving between days doesn't fill the history: one step back is Progress again.
  await page.goBack();
  await expect(page).toHaveURL(/\/progress$/);
});

test("from Progress to this week, the week before, and back", async ({ page }) => {
  await page.goto("/progress");
  await expect(page.getByRole("group", { name: "Body weight", exact: true })).toBeVisible();
  await seed(page);
  await page.getByRole("link", { name: "This week" }).click();
  await expect(page.getByRole("heading", { name: "This week" })).toBeVisible();
  await page.getByRole("link", { name: "Week before" }).click();
  await expect(page.getByRole("heading", { name: "Last week" })).toBeVisible();
  // The month around that week; "back" still leaves the summaries.
  await page.getByRole("link", { name: "Month", exact: true }).click();
  await expect(page.getByRole("heading", { name: "December 2026" })).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/progress$/);
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("the calendar is accessible and looks right", async ({ page }) => {
      await page.goto("/progress/calendar");
      await expect(page.getByText("0 workouts · food logged on 0 days")).toBeVisible();
      await seed(page);
      await page.getByRole("link", { name: /Wednesday 23 December/ }).click();
      await expect(day(page).getByText("77.1 kg")).toBeVisible();
      await page.mouse.move(0, 0);
      await expectNoSeriousA11yViolations(page);
      if (!visual) return;
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`calendar-${scheme}.png`);
    });

    test("the weekly summary is accessible and looks right", async ({ page }) => {
      await page.goto("/progress/week");
      await expect(page.getByTestId("week-average")).toBeVisible();
      await seed(page);
      await expect(page.getByText(/^Week before:/)).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      if (!visual) return;
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`week-summary-${scheme}.png`);
    });

    test("the monthly summary is accessible and looks right", async ({ page }) => {
      await page.goto("/progress/month");
      await expect(page.getByTestId("week-average")).toBeVisible();
      await seed(page);
      await expect(page.getByText(/kcal a day/)).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      if (!visual) return;
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`month-summary-${scheme}.png`);
    });
  });
}
