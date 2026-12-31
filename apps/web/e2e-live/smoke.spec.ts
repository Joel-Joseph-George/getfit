import type { Page } from "@playwright/test";
import { pointCameraAt } from "../e2e/camera.ts";
import { expect, fillFirst, test, waitForServiceWorker } from "../e2e/fixtures.ts";

/** Everything the page's security policy has blocked. */
async function watchBlocked(page: Page) {
  const blocked: string[] = [];
  await page.exposeFunction("reportBlocked", (what: string) => blocked.push(what));
  await page.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (e) => {
      void (window as unknown as { reportBlocked: (s: string) => void }).reportBlocked(
        `${e.violatedDirective} ${e.blockedURI}`,
      );
    });
  });
  return blocked;
}

test("serves the app, the API and the food library from one address", async ({ request }) => {
  const health = await request.get("/health");
  expect(await health.json()).toMatchObject({ status: "ok" });
  for (const path of ["/api/me", "/api/nothing-here"]) {
    const res = await request.get(path);
    expect([401, 404]).toContain(res.status());
    expect(await res.json()).toHaveProperty("error.code");
  }

  const page = await request.get("/gym/workouts/some-id");
  expect(page.status()).toBe(200);
  const headers = page.headers();
  expect(headers["content-security-policy"]).toContain("default-src 'none'");
  expect(headers["x-content-type-options"]).toBe("nosniff");
  // Always checked again, or an update would never arrive.
  expect(headers["cache-control"]).toContain("max-age=0");
  const script = /\/assets\/[^"]+\.js/.exec(await page.text())![0];
  expect((await request.get(script)).headers()["cache-control"]).toContain("immutable");
  // A file that's gone must not come back as a web page, least of all one to keep.
  for (const path of [
    "/assets/gone.js",
    "/catalog/catalog-v0-core.json",
    "/exercise-photos/0/a/0.webp",
  ]) {
    const gone = await request.get(path);
    expect(gone.status()).toBe(404);
    expect(gone.headers()["cache-control"]).toBe("no-store");
  }

  const shortcut = await request.get("/Gritleaf%20Health.shortcut");
  expect((await shortcut.body()).subarray(0, 4).toString()).toBe("AEA1");

  const manifest = await request.get("/catalog/manifest.json");
  expect(manifest.headers()["cache-control"]).toContain("max-age=0");
  expect(await manifest.json()).toHaveProperty("version");
});

test("finds food in the real library, also offline", async ({ page, context }) => {
  // More than its waits together, so one slow moment on the way to the site is fine.
  test.setTimeout(90_000);
  const blocked = await watchBlocked(page);
  await page.goto("/food/add?meal=Breakfast");
  await waitForServiceWorker(page);
  const results = page.getByRole("list", { name: "Search results" });
  await fillFirst(page.getByLabel(/Search in English/), "puttu");
  await expect(results.getByRole("listitem").first()).toBeVisible({ timeout: 30_000 });
  await context.setOffline(true);
  await page.goto("/food/add?meal=Breakfast");
  await fillFirst(page.getByLabel(/Search in English/), "puttu");
  await expect(results.getByRole("listitem").first()).toBeVisible({ timeout: 15_000 });
  expect(blocked).toEqual([]);
});

test("exercise photos come from this site, and the security policy lets Google's button through", async ({
  page,
  request,
}) => {
  const blocked = await watchBlocked(page);
  await page.goto("/gym/exercises");
  await page.locator('a[href*="/gym/exercises/ex"]').first().click();
  const photo = page.getByRole("img", { name: /position 1$/ });
  await photo.scrollIntoViewIfNeeded();
  await expect
    .poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth), { timeout: 15_000 })
    .toBeGreaterThan(0);
  const src = new URL((await photo.getAttribute("src"))!, page.url());
  expect(src.origin).toBe(new URL(page.url()).origin);
  const { "cache-control": keep, "content-type": type } = (await request.get(src.href)).headers();
  expect(keep).toContain("immutable");
  expect(type).toBe("image/webp");
  await page.goto("/account");
  await expect(page.locator('iframe[src^="https://accounts.google.com/gsi/"]')).toBeAttached({
    timeout: 15_000,
  });
  expect(blocked).toEqual([]);
});

test.describe("scanning", () => {
  // Open Food Facts is stood in for, which only works without a service worker in between.
  test.use({ serviceWorkers: "block" });

  test("the security policy lets the barcode reader and its lookup through", async ({ page }) => {
    const blocked = await watchBlocked(page);
    await page.route("https://world.openfoodfacts.org/**", (route) =>
      route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        json: { product: { product_name: "Hazelnut spread" } },
      }),
    );
    await pointCameraAt(page, "3017620422003");
    await page.goto("/food/add");
    await page.getByRole("button", { name: "Scan" }).click();
    await expect(page.getByRole("textbox", { name: "Name" })).toHaveValue("Hazelnut spread");
    expect(blocked).toEqual([]);
  });
});
