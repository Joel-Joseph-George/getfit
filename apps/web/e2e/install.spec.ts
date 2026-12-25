import type { Page } from "@playwright/test";
import {
  expect,
  expectNoSeriousA11yViolations,
  fillFirst,
  test,
  waitForServiceWorker,
} from "./fixtures.ts";

const card = (page: Page) => page.getByRole("group", { name: "Install Gritleaf" });

/** Counts calls to `storage.persist()`, which answers `false`; kept across reloads. */
async function countAsks(page: Page) {
  await page.addInitScript(() => {
    // On the prototype: WebKit remakes `navigator.storage`, losing anything set on it.
    StorageManager.prototype.persisted = () => Promise.resolve(false);
    StorageManager.prototype.persist = () => {
      sessionStorage.setItem("asks", String(Number(sessionStorage.getItem("asks")) + 1));
      return Promise.resolve(false);
    };
  });
  return () => page.evaluate(() => Number(sessionStorage.getItem("asks")));
}

test("asks to keep data once something is logged, also offline", async ({ page, context }) => {
  const asks = await countAsks(page);
  await page.goto("/progress");
  await waitForServiceWorker(page);
  await page.getByRole("button", { name: "Log weight" }).click();
  expect(await asks()).toBe(0);
  await fillFirst(page.getByLabel("Weight (kg)"), "73.4");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);

  await context.setOffline(true);
  await page.reload();
  await expect.poll(asks).toBe(1);
  await page.goto("/data");
  await page.getByRole("button", { name: "Ask it to keep my data" }).click();
  await expect(page.getByTestId("keep-status")).toContainText("It said no for now.");
  await expectNoSeriousA11yViolations(page);
});

test("the install button opens the browser's prompt", async ({ page }) => {
  await page.goto("/data");
  await expect(card(page).getByRole("listitem")).toHaveCount(2);
  // Test browsers never offer this by themselves, so the event is made here.
  await page.evaluate(() => {
    const prompt = () => {
      window.dispatchEvent(new Event("appinstalled"));
      return Promise.resolve();
    };
    window.dispatchEvent(Object.assign(new Event("beforeinstallprompt"), { prompt }));
  });
  const button = card(page).getByRole("button", { name: "Install" });
  await expect(button).toBeVisible();
  await expectNoSeriousA11yViolations(page);
  await button.click();
  await expect(card(page).getByRole("status")).toContainText("Installed.");
});
