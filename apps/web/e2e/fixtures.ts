import AxeBuilder from "@axe-core/playwright";
import { expect, test as base, type Locator, type Page } from "@playwright/test";

export const TEST_USER = { id: "test-user", name: "Test User", email: "test@example.test" };

/** localStorage key read by the test-only auth bypass (src/auth/auth.tsx). */
const TEST_AUTH_KEY = "gritleaf-test-auth-bypass";

/**
 * `signedIn` puts the fake user in localStorage before the app loads, so pages see
 * a signed-in user without real Google sign-in. Only e2e/dev builds honour it.
 */
export const test = base.extend<{ signedIn: Page }>({
  signedIn: async ({ page }, use) => {
    await page.addInitScript(([key, user]) => localStorage.setItem(key, JSON.stringify(user)), [
      TEST_AUTH_KEY,
      TEST_USER,
    ] as const);
    await use(page);
  },
});

export { expect };

/** Fails with a readable list if axe finds any serious or critical violation. */
export async function expectNoSeriousA11yViolations(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  const serious = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
  expect(
    serious.map((v) => `${v.id}: ${v.help} — ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
  ).toEqual([]);
}

/** The nav visible at this screen size: bottom tabs on phone, the rail otherwise. */
export const mainNav = (page: Page) =>
  page.getByRole("navigation", { name: "Main" }).filter({ visible: true });

/** Waits until the service worker has installed and controls the page. */
export async function waitForServiceWorker(page: Page) {
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((resolve) =>
        navigator.serviceWorker.addEventListener("controllerchange", () => resolve(), {
          once: true,
        }),
      );
    }
  });
}

/**
 * Fills the first field of a page that has just opened. Playwright's WebKit can
 * drop text sent within ~25 ms of the field appearing (its trace shows the value
 * never changing), so this checks that the text landed.
 */
export async function fillFirst(field: Locator, text: string) {
  await expect(async () => {
    await field.fill(text);
    await expect(field).toHaveValue(text, { timeout: 500 });
  }).toPass({ timeout: 5000 });
}

/** One meal of the diary: a card on phones and tablets, a part of the table on laptops. */
export const mealBox = (page: Page, name: string) =>
  page
    .getByRole("group", { name, exact: true })
    .or(page.getByRole("rowgroup", { name, exact: true }));

/** Add food on a laptop: the plate is always beside the list, so there's nothing to open. */
export const plateIsBeside = (page: Page) => (page.viewportSize()?.width ?? 0) >= 1024;

/** Shows what's on the plate, with its Log button: opens the review where there is one. */
export async function openPlate(page: Page) {
  if (plateIsBeside(page))
    await expect(page.getByRole("complementary", { name: "Your plate" })).toBeVisible();
  else await page.getByRole("button", { name: /^Review plate/ }).click();
}

/** For pictures with a striped ring: WebKit draws the stripes a little differently each time. */
export const STRIPED_RING = { maxDiffPixels: 300 };
