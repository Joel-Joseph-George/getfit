import type { Page } from "@playwright/test";
import {
  expect,
  expectNoSeriousA11yViolations,
  fillFirst,
  mealBox,
  openPlate,
  test,
  waitForServiceWorker,
} from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";

const box = (page: Page, name: string | RegExp) => page.getByRole("textbox", { name });

async function fillFood(page: Page) {
  await page.getByRole("link", { name: "Create a food" }).click();
  await fillFirst(box(page, "Name"), "Banana chips");
  await box(page, "Called").fill("packet");
  await box(page, "Weight of one (g)").fill("30");
  await page.getByRole("radio", { name: "1 packet" }).click();
  await box(page, "Calories (kcal)").fill("150");
  await box(page, "Protein (g)").fill("1");
  await box(page, "Carbs (g)").fill("17");
  await box(page, "Fat (g)").fill("9");
}

async function addIngredient(page: Page, name: string, button: RegExp) {
  await page.getByRole("button", { name: "+ Ingredient" }).click();
  await fillFirst(page.getByLabel("Search ingredients"), name);
  await page
    .getByRole("list", { name: "Ingredients to add" })
    .getByRole("button", { name: button })
    .click();
  await page.getByRole("button", { name: "Add to recipe" }).click();
}

async function fillRecipe(page: Page) {
  await page.getByRole("link", { name: "Create a recipe" }).click();
  await fillFirst(box(page, "Name"), "Festive mix");
  await addIngredient(page, "rice", /^Rice flour/);
  await addIngredient(page, "banana", /^Banana chips/);
  await box(page, "Servings it makes").fill("2");
  // (1 cup of rice flour, 439 kcal, + 1 packet, 150 kcal) ÷ 2
  await expect(page.getByTestId("recipe-nutrition")).toContainText("295");
}

test("offline: make a food and a recipe from it, log both, and find them after a reload", async ({
  page,
  context,
}) => {
  await page.goto("/food/add?meal=Lunch");
  await waitForServiceWorker(page);
  await fillFirst(page.getByLabel(/Search in English/), "rice"); // Puts the catalog on the device.
  await expect(page.getByRole("list", { name: "Search results" })).toBeVisible();
  await context.setOffline(true);
  await page.goto("/food/add?meal=Lunch");
  await fillFood(page);
  await page.getByRole("button", { name: "Save food" }).click();
  await expect(page.getByTestId("slot-effect")).toContainText("150 on plate");

  // Leaving the recipe with the browser's Back keeps the plate.
  await page.getByRole("link", { name: "Create a recipe" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New recipe" })).toBeVisible();
  await page.goBack();
  await expect(page.getByTestId("slot-effect")).toContainText("150 on plate");

  await fillRecipe(page);
  await page.getByRole("button", { name: "Save recipe" }).click();
  await openPlate(page);
  await expect(page.getByRole("heading", { name: "2 items" })).toBeVisible();
  await page.getByRole("button", { name: "Log to Lunch" }).click();
  const lunch = mealBox(page, "Lunch");
  await expect(lunch.getByText("1 serving · 75 g")).toBeVisible();
  await page.goto("/food/add");
  await page.getByRole("tab", { name: "My foods" }).click();
  await expect(page.getByRole("list", { name: "My foods" }).getByRole("listitem")).toHaveCount(2);
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("my-food screens are accessible and look right", async ({ page }) => {
      const check = async (name: string) => {
        await expectNoSeriousA11yViolations(page);
        if (!visual) return;
        await page.evaluate(() => document.fonts.ready);
        await expect.soft(page).toHaveScreenshot(`${name}-${scheme}.png`, { fullPage: true });
      };
      await page.goto("/food/add");
      await fillFood(page);
      await check("food-editor");
      await page.getByRole("button", { name: "Save food" }).click();
      await fillRecipe(page);
      await check("recipe-editor");
      await page.getByRole("button", { name: "Save recipe" }).click();
      await expect(page.getByRole("list", { name: "My foods" })).toBeVisible();
      await check("my-foods");
    });
  });
}
