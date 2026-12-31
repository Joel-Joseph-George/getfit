import {
  TEST_USER,
  expect,
  expectNoSeriousA11yViolations,
  mainNav,
  test,
  waitForServiceWorker,
} from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI). Elsewhere fonts and anti-aliasing differ,
// so visual comparison only runs on Linux; every other check runs everywhere.
const visual = process.platform === "linux";

const SECTIONS = ["Food", "Gym", "Progress", "Friends"] as const;

test("opens on Food with the Gritleaf title", async ({ page }) => {
  await page.goto("/");
  await expect(page).toHaveURL(/\/food$/);
  await expect(page).toHaveTitle("Gritleaf");
  await expect(page.getByRole("heading", { level: 1, name: "Food" })).toBeVisible();
});

test("shows bottom tabs on phone and a rail on larger screens", async ({ page }, info) => {
  await page.goto("/food");
  const nav = mainNav(page);
  await expect(nav).toHaveCount(1);
  await expect(nav.getByRole("link")).toHaveText([...SECTIONS]);

  const box = (await nav.boundingBox())!;
  const viewport = page.viewportSize()!;
  if (info.project.name.endsWith("-phone")) {
    // Pinned to the bottom, full width.
    expect(box.y + box.height).toBeCloseTo(viewport.height, 0);
    expect(box.width).toBe(viewport.width);
    await expect(page.getByRole("img", { name: "Gritleaf" })).toBeVisible();
  } else {
    // Full-height rail on the left with the lockup.
    expect(box.x).toBe(0);
    expect(box.height).toBe(viewport.height);
    await expect(nav.getByAltText("Gritleaf")).toBeVisible();
  }
});

test("navigates between the four sections", async ({ page }) => {
  await page.goto("/food");
  for (const name of [...SECTIONS.slice(1), "Food"] as const) {
    await mainNav(page).getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`/${name.toLowerCase()}$`));
    await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
    await expect(mainNav(page).getByRole("link", { name })).toHaveAttribute("aria-current", "page");
  }
});

test("is keyboard usable", async ({ page, browserName }) => {
  // WebKit (Safari) skips links on Tab unless the OS setting is on; Alt+Tab always works.
  const tab = browserName === "webkit" ? "Alt+Tab" : "Tab";
  const loaded = () => expect(page.getByTestId("day-total")).toBeVisible();
  await page.goto("/food");
  await loaded();
  await page.keyboard.press(tab);
  await expect(page.getByRole("link", { name: "Skip to content" })).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.locator("#main")).toBeFocused();

  // Tab from the top reaches the Gym link and Enter opens it.
  await page.goto("/food");
  await loaded();
  const gym = mainNav(page).getByRole("link", { name: "Gym" });
  for (let i = 0; i < 40 && !(await gym.evaluate((el) => el === document.activeElement)); i++) {
    await page.keyboard.press(tab);
  }
  await expect(gym).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 1, name: "Gym" })).toBeVisible();
});

test("test auth bypass signs in a fake user", async ({ signedIn: page }) => {
  await page.goto("/friends");
  await expect(page.getByTestId("signed-in-as")).toHaveText(`Signed in as ${TEST_USER.name}`);
});

test("is signed out without the bypass", async ({ page }) => {
  await page.goto("/friends");
  await expect(page.getByTestId("signed-in-as")).toHaveText("Not signed in");
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    for (const name of SECTIONS) {
      test(`${name} has no serious accessibility violations`, async ({ page }) => {
        await page.goto(`/${name.toLowerCase()}`);
        await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
        await expectNoSeriousA11yViolations(page);
      });
    }

    test("looks right", async ({ page }) => {
      test.skip(!visual, "screenshot baselines are Linux renders");
      // The laptop page shows the date, which mustn't change from day to day.
      await page.clock.setFixedTime(new Date("2026-12-25T09:00:00Z"));
      await page.goto("/food");
      await expect(page.getByRole("heading", { level: 1, name: "Food" })).toBeVisible();
      await expect(page.getByTestId("day-total")).toBeVisible();
      await expect(page.getByTestId("water-total")).toBeVisible(); // Its card loads later.
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`shell-${scheme}.png`);
    });
  });
}

test.describe("PWA", () => {
  // Service-worker control and CDP installability checks are Chromium-only in Playwright.
  test.skip(({ browserName }) => browserName !== "chromium", "service workers: Chromium only");

  test("has a valid Gritleaf manifest and is installable", async ({ page, request }) => {
    await page.goto("/food");
    const href = await page.locator('link[rel="manifest"]').getAttribute("href");
    const manifest = await (await request.get(href!)).json();
    expect(manifest).toMatchObject({
      name: "Gritleaf",
      short_name: "Gritleaf",
      display: "standalone",
      start_url: "/",
      theme_color: "#111113",
    });
    for (const icon of manifest.icons as { src: string }[]) {
      expect((await request.get(icon.src)).ok()).toBe(true);
    }

    await waitForServiceWorker(page);
    const cdp = await page.context().newCDPSession(page);
    const { installabilityErrors } = await cdp.send("Page.getInstallabilityErrors");
    expect(installabilityErrors).toEqual([]);
  });

  test("opens offline showing the shell", async ({ page, context }) => {
    await page.goto("/food");
    await waitForServiceWorker(page);

    await context.setOffline(true);
    await page.reload();
    await expect(page.getByRole("heading", { level: 1, name: "Food" })).toBeVisible();
    await expect(page.getByTestId("offline-badge").filter({ visible: true })).toHaveText("Offline");
    // The notice doesn't cover the page's own buttons.
    await page.getByRole("link", { name: "Day before" }).click();
    await expect(page).toHaveURL(/date=/);

    // A deep link that was never visited still opens from the app-shell cache.
    await page.goto("/progress");
    await expect(page.getByRole("heading", { level: 1, name: "Progress" })).toBeVisible();
    await mainNav(page).getByRole("link", { name: "Gym" }).click();
    await expect(page.getByRole("heading", { level: 1, name: "Gym" })).toBeVisible();

    await context.setOffline(false);
    await expect(page.getByTestId("offline-badge").filter({ visible: true })).toHaveCount(0);
  });
});

test("the largest text size makes no screen wider than the phone", async ({ page }) => {
  for (const path of [
    "/food",
    "/food/add",
    "/gym",
    "/gym/workout",
    "/progress",
    "/friends",
    "/data",
  ]) {
    await page.goto(path);
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    // LARGEST in src/lib/text-size.ts.
    await page.evaluate(() => document.documentElement.style.setProperty("--text-scale", "1.4"));
    const size = await page.evaluate(() => ({
      body: getComputedStyle(document.body).fontSize,
      extra: document.documentElement.scrollWidth - window.innerWidth,
    }));
    expect(size.body, path).toBe("22.4px");
    expect(size.extra, path).toBeLessThanOrEqual(0);
  }
});
