import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";

// Screenshot baselines are Linux renders (CI). Elsewhere fonts and anti-aliasing differ,
// so visual comparison only runs on Linux; every other check runs everywhere.
const visual = process.platform === "linux";

const levels = (page: import("@playwright/test").Page, muscle: string) =>
  page
    .locator(`path[data-muscle="${muscle}"]`)
    .evaluateAll((ps) => [...new Set(ps.map((p) => p.getAttribute("data-level")))]);

test.beforeEach(async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { name: "Muscle map" })).toBeVisible();
});

test("highlights an exercise's muscles and describes them", async ({ page }) => {
  await expect(
    page.getByRole("img", { name: "Front view. Primary: Chest. Secondary: Shoulders, Triceps." }),
  ).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Back view. Secondary: Shoulders, Triceps." }),
  ).toBeVisible();
  expect(await levels(page, "muscle:chest")).toEqual(["primary"]);
  expect(await levels(page, "muscle:quadriceps")).toEqual(["none"]);
});

test("switching exercise updates the map", async ({ page }) => {
  await page.getByLabel("Show").selectOption({ label: "Pull-up" });
  await expect(
    page.getByRole("img", { name: "Back view. Primary: Lats. Secondary: Middle back." }),
  ).toBeVisible();
  expect(await levels(page, "muscle:lats")).toEqual(["primary"]);
  expect(await levels(page, "muscle:chest")).toEqual(["none"]);

  await page.getByLabel("Show").selectOption({ label: "Hip abduction" });
  expect(await levels(page, "muscle:abductors")).toEqual(["primary"]);
});

test("heat map shades by sets", async ({ page }) => {
  await page.getByLabel("Show").selectOption({ label: "This week (heat map)" });
  expect(await levels(page, "muscle:chest")).toEqual(["heat-4"]);
  expect(await levels(page, "muscle:abdominals")).toEqual(["heat-1"]);
  expect(await levels(page, "muscle:hamstrings")).toEqual(["heat-0"]);
});

test("both maps fit the screen side by side", async ({ page }) => {
  const viewport = page.viewportSize();
  const boxes = await page
    .getByRole("img")
    .evaluateAll((els) => els.map((e) => e.getBoundingClientRect().toJSON() as DOMRect));
  expect(boxes).toHaveLength(2);
  for (const b of boxes) {
    expect(b.width).toBeGreaterThan(100);
    expect(b.right).toBeLessThanOrEqual(viewport?.width ?? Infinity);
  }
});

for (const theme of ["light", "dark"] as const) {
  test(`has no serious accessibility violations (${theme})`, async ({ page }) => {
    if (theme === "dark") await page.getByRole("button", { name: "Dark theme" }).click();
    const { violations } = await new AxeBuilder({ page }).analyze();
    const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    expect(
      serious.map(
        (v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
      ),
    ).toEqual([]);
  });

  test(`looks right (${theme})`, async ({ page }) => {
    test.skip(!visual, "screenshot baselines are Linux renders");
    if (theme === "dark") await page.getByRole("button", { name: "Dark theme" }).click();
    await expect(page.locator(".maps")).toHaveScreenshot(`maps-${theme}.png`);
  });
}

test("is keyboard usable", async ({ page, browserName }) => {
  // WebKit (Safari) skips buttons on Tab unless the OS setting is on.
  test.skip(browserName === "webkit", "Safari tab order excludes buttons by default");
  await page.keyboard.press("Tab");
  await expect(page.getByLabel("Show")).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Dark theme" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
});
