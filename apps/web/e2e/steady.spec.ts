import type { Page } from "@playwright/test";
import { expect, mealBox, test, waitForServiceWorker } from "./fixtures.ts";

/**
 * Pages open in one go (#102): nothing on them moves once it's shown, as a part that comes in
 * late pushes the rest away from under a thumb. Every frame is looked at while a page opens.
 */

const PAGES = [
  "/food",
  "/food/add?meal=Lunch",
  "/food/week",
  "/gym",
  "/gym/workout",
  "/gym/mode",
  "/gym/workouts/done",
  "/gym/workouts/done/edit",
  "/gym/templates/new",
  "/gym/templates/ready",
  "/gym/templates/push",
  "/gym/exercises",
  "/gym/exercises/new",
  "/gym/exercises/ex%3Abarbell-bench-press",
  "/progress",
  "/progress/calendar",
  "/progress/week",
  "/progress/month",
  "/you",
  "/profile",
  "/data",
  "/reminders",
  "/apple-health",
  "/privacy",
  "/invite",
  "/friends",
];

/** Something in every place that loads: an empty page has nothing to push. */
async function seed(page: Page) {
  await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const open = indexedDB.open("gritleaf");
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => reject(open.error!);
    });
    const write = db.transaction([...db.objectStoreNames], "readwrite");
    const put = (store: string, id: string, date: string, row: object) => {
      const at = `${date}T06:00:00.000Z`;
      const base = { id, user_id: "local", created_at: at, updated_at: at, deleted: false };
      write.objectStore(store).put({ ...base, ...row });
    };
    const macros = { kcal: 600, protein_g: 25, carbs_g: 80, fat_g: 20, fibre_g: 6 };
    const bench = "ex:barbell-bench-press";
    put("profile", "p", "2026-12-01", {
      sex: "male",
      birth_date: "1996-05-10",
      height_cm: 175,
      macro_targets: { kcal: 2150, protein_g: 95, carbs_g: 260, fat_g: 62, fibre_g: 26 },
      target_weight_kg: 72,
      water_goal_ml: 2500,
    });
    for (let day = 10; day <= 25; day++) {
      const date = `2026-12-${day}`;
      const food = { date, food_id: "f", name: "Meals", grams: 300, nutrition: macros };
      for (const meal of ["Breakfast", "Lunch"])
        put("food_log", `${meal}${day}`, date, { ...food, meal });
      put("water_log", `water${day}`, date, { date, ml: 750 });
      put("weight_entry", `weight${day}`, date, { date, weight_kg: 78 - day / 10 });
      put("health_day", `health${day}`, date, { date, steps: 8000, active_kcal: 400 });
    }
    const workout = (id: string, started_at: string, ended_at?: string) => {
      const date = started_at.slice(0, 10);
      const ended = ended_at ? { ended_at } : {};
      put("workout_session", id, date, { started_at, ...ended, exercise_ids: [bench] });
      const set = { exercise_id: bench, order: 0, weight_kg: 60, reps: 8, is_warmup: false };
      put("workout_set", `${id} set`, date, { ...set, session_id: id, set_type: "working" });
    };
    workout("done", "2026-12-23T12:00:00.000Z", "2026-12-23T12:52:00.000Z");
    workout("going", "2026-12-25T11:45:00.000Z");
    put("exercise_note", "note", "2026-12-23", { exercise_id: bench, note: "Seat on 4" });
    const exercises = [{ exercise_id: bench, sets: 3, reps: 8 }];
    put("workout_template", "push", "2026-12-23", { name: "Push", exercises });
    put("custom_food", "chammanthi", "2026-12-23", { name: "Chammanthi", per_100g: macros });
    const items = [{ food_id: "f", grams: 100, name: "Puttu", per_100g: macros }];
    put("saved_meal", "usual", "2026-12-23", { name: "Usual breakfast", items });
    await new Promise((done) => (write.oncomplete = done));
    db.close();
  });
}

declare global {
  interface Window {
    /** What moved since the page opened, by what it says. */
    moved: Record<string, string>;
    /** The page's own colour in every frame. */
    colors: string[];
  }
}

/** Runs in the page, from before its first frame. */
function watch() {
  window.moved = {};
  window.colors = [];
  const before = new WeakMap<Element, DOMRect>();
  const look = () => {
    if (document.body) {
      const color = getComputedStyle(document.body).backgroundColor;
      if (!window.colors.includes(color)) window.colors.push(color);
    }
    for (const part of document.querySelectorAll(
      "main :is(h1, h2, h3, p, a, button, input, img, svg, li, section, [role=group])",
    )) {
      const now = part.getBoundingClientRect();
      const last = before.get(part);
      before.set(part, now);
      if (!last?.width || !now.width || Math.min(last.top, now.top) > innerHeight) continue;
      const [x, y] = [Math.round(now.left - last.left), Math.round(now.top - last.top)];
      if (Math.abs(x) <= 1 && Math.abs(y) <= 1) continue;
      const name = part.getAttribute("aria-label") ?? part.textContent?.trim().slice(0, 40);
      window.moved[`${part.tagName} ${name}`] = `${x} across, ${y} down`;
    }
    requestAnimationFrame(look);
  };
  requestAnimationFrame(look);
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-12-25T12:00:00Z"));
  await page.goto("/food");
  await waitForServiceWorker(page);
  await expect(mealBox(page, "Breakfast")).toBeAttached();
});

test("nothing moves while a page opens", async ({ page }) => {
  test.slow();
  await seed(page);
  await page.addInitScript(watch);
  const moved: Record<string, Record<string, string>> = {};
  for (const path of PAGES) {
    await page.goto(path);
    await expect(page.locator("main h1")).toBeAttached();
    await expect(page.getByText(/^(Loading|Checking).*…$/)).toHaveCount(0);
    // Long enough for a part that comes in late.
    await page.waitForTimeout(350);
    const found = await page.evaluate(() => window.moved);
    if (Object.keys(found).length > 0) moved[path] = found;
  }
  expect(moved).toEqual({});
});

for (const [chosen, phone, color] of [
  ["light", "dark", "rgb(246, 245, 240)"],
  ["dark", "light", "rgb(11, 11, 12)"],
] as const)
  test(`someone who chose ${chosen} never sees their ${phone} phone's colour`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: phone });
    await page.evaluate((theme) => localStorage.setItem("gritleaf-theme", theme), chosen);
    await page.addInitScript(watch);
    await page.reload();
    await expect(mealBox(page, "Breakfast")).toBeAttached();
    expect(await page.evaluate(() => window.colors)).toEqual([color]);
  });

test("the diary turns to the new day when the app was left open overnight", async ({ page }) => {
  await seed(page);
  await page.reload();
  await expect(page.getByText("Meals", { exact: false }).first()).toBeVisible();
  await page.clock.setFixedTime(new Date("2026-12-26T06:00:00Z"));
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await expect(page.getByText("Meals", { exact: true })).toHaveCount(0);
  await page.getByRole("link", { name: /^Day before/ }).click();
  await expect(page.getByText("Meals", { exact: false }).first()).toBeVisible();
});
