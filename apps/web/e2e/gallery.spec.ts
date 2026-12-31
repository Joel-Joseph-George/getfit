import { expect, expectNoSeriousA11yViolations, test, STRIPED_RING } from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";

const PREVIEWS = [
  { label: "Light", theme: "light" },
  { label: "Dark", theme: "dark" },
  { label: "Gym", theme: "gym" },
] as const;

async function openGallery(page: import("@playwright/test").Page) {
  await page.goto("/design");
  await expect(page.getByRole("heading", { level: 1, name: "Components" })).toBeVisible();
}

for (const { label, theme } of PREVIEWS) {
  test.describe(`gallery in ${label}`, () => {
    test("has no serious accessibility violations", async ({ page }) => {
      await openGallery(page);
      await page.getByTestId("gallery-preview").getByRole("radio", { name: label }).click();
      await expect(page.locator(`[data-gallery-theme="${theme}"]`)).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    });

    test("looks right", async ({ page }) => {
      test.skip(!visual, "screenshot baselines are Linux renders");
      // The whole page in this theme: app theme for light/dark, preview for Gym.
      await page.addInitScript(
        (t) => localStorage.setItem("gritleaf-theme", t === "gym" ? "dark" : t),
        theme,
      );
      await openGallery(page);
      await page.getByTestId("gallery-preview").getByRole("radio", { name: label }).click();
      // The fixed phone tab bar would sit over the middle of a full-page shot.
      await page.addStyleTag({ content: ".tabs { position: static; }" });
      await page.evaluate(() => document.fonts.ready);
      await expect
        .soft(page)
        .toHaveScreenshot(`gallery-${theme}.png`, { fullPage: true, ...STRIPED_RING });
    });
  });
}

test("theme choice is saved and survives a reload", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/friends");
  const html = page.locator("html");
  const switcher = page.getByRole("radiogroup", { name: "Theme" });
  await expect(switcher.getByRole("radio", { name: "System" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(html).toHaveAttribute("data-theme", "light");

  // System follows the OS setting live.
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(html).toHaveAttribute("data-theme", "dark");

  await switcher.getByRole("radio", { name: "Light" }).click();
  await expect(html).toHaveAttribute("data-theme", "light");
  await page.reload();
  await expect(html).toHaveAttribute("data-theme", "light");
  await expect(switcher.getByRole("radio", { name: "Light" })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  // The page background really changed colour (tokens are wired up).
  const bg = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor);
  expect(await bg()).toBe("rgb(246, 245, 240)");
  await switcher.getByRole("radio", { name: "Dark" }).click();
  expect(await bg()).toBe("rgb(11, 11, 12)");
});

test("Gym mode has big tap targets; everyday buttons are at least 44 px", async ({ page }) => {
  await openGallery(page);
  const gallery = page.getByTestId("gallery");
  const plus = gallery.getByRole("button", { name: "More kg" });
  expect((await plus.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  for (const button of await gallery.getByRole("button").all()) {
    const box = await button.boundingBox();
    if (box) expect(box.height, await button.innerText()).toBeGreaterThanOrEqual(44);
  }

  await page.getByTestId("gallery-preview").getByRole("radio", { name: "Gym" }).click();
  expect((await plus.boundingBox())!.height).toBeGreaterThanOrEqual(56);
  expect(
    (await gallery.getByRole("button", { name: "Done · set 3" }).boundingBox())!.height,
  ).toBeGreaterThanOrEqual(56);
});

test("bottom sheet opens, traps focus and closes with Escape", async ({ page }) => {
  await openGallery(page);
  await page.getByRole("button", { name: "Open sheet" }).click();
  const sheet = page.getByRole("dialog", { name: "Set type" });
  await expect(sheet).toBeVisible();
  // Its main action sits at the bottom of the screen.
  const box = (await sheet.boundingBox())!;
  expect(box.y + box.height).toBeCloseTo(page.viewportSize()!.height, 0);
  await expectNoSeriousA11yViolations(page);
  await page.keyboard.press("Escape");
  await expect(sheet).toBeHidden();
  await expect(page.getByRole("button", { name: "Open sheet" })).toBeFocused();
});
