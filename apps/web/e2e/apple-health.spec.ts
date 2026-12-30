import type { Page } from "@playwright/test";
import { expect, expectNoSeriousA11yViolations, test } from "./fixtures.ts";

// Baselines are Linux renders; see shell.spec.ts.
const visual = process.platform === "linux";

const ASHA = { id: "u1", name: "Asha", email: "asha@gmail.com" };

/** Someone signed in, and a server that makes a key. */
async function signedIn(page: Page) {
  await page.addInitScript(
    (user) => localStorage.setItem("gritleaf-user", user),
    JSON.stringify(ASHA),
  );
  let connected = false;
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/auth/refresh")
      return route.fulfill({ json: { access_token: "t", expires_in: 900, user: ASHA } });
    if (path !== "/api/health-data")
      return route.fulfill({ json: { cursor: 0, changes: [], refused: [] } });
    if (request.method() === "GET")
      return route.fulfill({ json: { connected, received_at: null } });
    connected = request.method() === "PUT";
    return route.fulfill({ json: connected ? { key: `gritleaf_health_${"k7".repeat(21)}` } : {} });
  });
}

// In WebKit, requests from a page with a service worker don't reach `page.route`.
test.use({ serviceWorkers: "block" });

test("connect and disconnect", async ({ page }) => {
  await signedIn(page);
  await page.goto("/friends");
  await page.getByRole("link", { name: "Apple Health" }).click();
  await page.getByRole("button", { name: "Make a key" }).click();
  await expect(page.getByLabel("Your key")).toHaveValue(/^gritleaf_health_/);

  await page.reload();
  const status = page.getByRole("group", { name: "Connection" }).getByRole("status");
  await expect(status).toHaveText("Key made. No numbers have come with it yet.");
  await expect(page.getByLabel("Your key")).toHaveCount(0);
  await page.getByRole("button", { name: "Disconnect" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Disconnect" }).click();
  await expect(status).toHaveText("Not connected.");
});

test("the shortcut's file is there, as a download", async ({ request }) => {
  const file = await request.get("/Gritleaf%20Health.shortcut");
  expect(file.ok()).toBe(true);
  // Every signed shortcut starts like this; the app's own page would not.
  expect((await file.body()).subarray(0, 4).toString()).toBe("AEA1");
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("is accessible and looks right", async ({ page }) => {
      await signedIn(page);
      await page.goto("/apple-health");
      await page.getByRole("button", { name: "Make a key" }).click();
      await expect(page.getByLabel("Your key")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.evaluate(() => document.fonts.ready);
      if (visual)
        await expect.soft(page).toHaveScreenshot(`apple-health-${scheme}.png`, { fullPage: true });
      else await page.screenshot({ path: test.info().outputPath("page.png") });
    });
  });
}
