import { expect, mealBox, test } from "./fixtures.ts";
import { openApp, pageIsShown, PAGES, seed, watch } from "./pages.ts";

/**
 * Pages open in one go (#102): nothing on them moves once it's shown, as a part that comes in
 * late pushes the rest away from under a thumb. Every frame is looked at while a page opens.
 */

test.beforeEach(({ page }) => openApp(page));

test("nothing moves while a page opens", async ({ page }) => {
  test.slow();
  await seed(page);
  await page.addInitScript(watch);
  const moved: Record<string, Record<string, string>> = {};
  for (const path of PAGES) {
    await page.goto(path);
    await pageIsShown(page);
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
