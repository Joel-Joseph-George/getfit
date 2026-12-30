import { expect, expectNoSeriousA11yViolations, test } from "./fixtures.ts";

const visual = process.platform === "linux";

test("the privacy note is one tap from Friends", async ({ page }) => {
  await page.goto("/friends");
  await page.getByRole("link", { name: "Privacy" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
});

// The note promises this: no trackers, and Google only on the sign-in page.
test("using the app without an account asks nothing of other websites", async ({
  page,
  context,
  baseURL,
}) => {
  const outside: string[] = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    if (url.protocol.startsWith("http") && url.origin !== baseURL) outside.push(request.url());
  });
  for (const path of ["food", "gym", "progress", "friends", "profile", "data", "privacy"]) {
    await page.goto(`/${path}`);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await page.waitForLoadState("networkidle");
  }
  expect(outside).toEqual([]);
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("privacy note is accessible and looks right", async ({ page }) => {
      await page.goto("/privacy");
      await expect(page.getByRole("heading", { level: 1, name: "Privacy" })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      if (!visual) return;
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`privacy-${scheme}.png`, { fullPage: true });
    });
  });
}
