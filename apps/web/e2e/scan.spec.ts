import type { Page } from "@playwright/test";
import { pointCameraAt } from "./camera.ts";
import { expect, expectNoSeriousA11yViolations, openPlate, test } from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";

// Open Food Facts is stood in for, which only works without a service worker in between.
test.use({ serviceWorkers: "block" });

const CODE = "3017620422003";

const noCamera = (page: Page) =>
  page.addInitScript(() => {
    Object.defineProperty(navigator, "mediaDevices", {
      value: {
        getUserMedia: () => Promise.reject(new DOMException("No", "NotAllowedError")),
      },
    });
  });

async function standInForOpenFoodFacts(page: Page) {
  const asked: string[] = [];
  await page.route("https://world.openfoodfacts.org/**", async (route) => {
    asked.push(route.request().url());
    await route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      json: {
        product: {
          product_name: "Hazelnut spread",
          serving_quantity: 15,
          serving_quantity_unit: "g",
          nutriments: {
            "energy-kcal_100g": 540,
            proteins_100g: 6.3,
            carbohydrates_100g: 57.5,
            fat_100g: 30.9,
          },
        },
      },
    });
  });
  return asked;
}

test("scan a pack, check its numbers and log it; the next scan needs no internet", async ({
  page,
  baseURL,
}) => {
  const outside: string[] = [];
  page.on("request", (r) => {
    const url = new URL(r.url());
    if (url.protocol.startsWith("http") && url.origin !== baseURL) outside.push(url.host);
  });
  const asked = await standInForOpenFoodFacts(page);
  await pointCameraAt(page, CODE);
  await page.goto("/food/add?meal=Lunch");
  await page.getByRole("button", { name: "Scan" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "New food" })).toBeVisible();
  await expect(page.getByText("Check the numbers against the pack")).toBeVisible();
  await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("Hazelnut spread");
  await expectNoSeriousA11yViolations(page);
  await page.getByRole("button", { name: "Save food" }).click();
  await expect(page.getByTestId("slot-effect")).toContainText("81 on plate");
  await openPlate(page);
  await page.getByRole("button", { name: "Log to Lunch" }).click();
  await expect(page.getByTestId("day-total")).toContainText("81");

  await page.goto("/food/add?meal=Lunch");
  await page.getByRole("button", { name: "Scan" }).click();
  await expect(page.getByRole("dialog", { name: "Hazelnut spread" })).toBeVisible();
  expect(asked).toHaveLength(1);
  expect(asked[0]).toContain(CODE);
  // The reader itself comes from the app, not from another website.
  expect(outside).toEqual(["world.openfoodfacts.org"]);
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("without a camera, the number can be typed", async ({ page }) => {
      await standInForOpenFoodFacts(page);
      await noCamera(page);
      await page.goto("/food/add?meal=Lunch");
      await page.getByRole("button", { name: "Scan" }).click();
      await expect(page.getByText("Gritleaf can't use the camera.")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      if (visual) {
        await page.evaluate(() => document.fonts.ready);
        await expect.soft(page).toHaveScreenshot(`scan-${scheme}.png`);
      }
      await page.getByLabel("Or type the number").fill(CODE);
      await page.getByRole("button", { name: "Find food" }).click();
      await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("Hazelnut spread");
    });
  });
}
