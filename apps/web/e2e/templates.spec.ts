import type { Page } from "@playwright/test";
import {
  expect,
  expectNoSeriousA11yViolations,
  fillFirst,
  test,
  waitForServiceWorker,
} from "./fixtures.ts";

// Screenshot baselines are Linux renders (CI); see shell.spec.ts.
const visual = process.platform === "linux";
const BENCH = "Barbell Bench Press";

/** From the Gym page: make "Push day" with the bench press, up to (not including) Save. */
async function fillTemplate(page: Page) {
  await page.getByRole("link", { name: "New template" }).click();
  await fillFirst(page.getByLabel("Name", { exact: true }), "Push day");
  await page.getByRole("button", { name: "+ Exercise" }).click();
  await page.getByLabel("Search exercises").fill("bench");
  await page
    .getByRole("list", { name: "Exercises to add" })
    .getByRole("button", { name: BENCH })
    .click();
  await expect(page.getByLabel(`sets for ${BENCH}`)).toHaveValue("3");
  // The closed sheet gives focus back in a timer; typing before that would lose it again.
  await page.evaluate(() => new Promise((done) => setTimeout(done)));
  await page.getByLabel(`reps for ${BENCH}`).fill("8");
  await expect(page.getByLabel(`reps for ${BENCH}`)).toBeFocused();
}
const save = (page: Page) => page.getByRole("button", { name: "Save template" }).click();
/** Cards on phones and tablets, a table on laptops. */
const templates = (page: Page) =>
  page.getByRole("list", { name: "Templates" }).or(page.getByRole("table", { name: "Templates" }));
const startButtons = (page: Page) => templates(page).getByRole("button", { name: /^Start / });

test("offline: make a template, start from it, and save the workout as another", async ({
  page,
  context,
}) => {
  await page.goto("/gym");
  await waitForServiceWorker(page);
  // Open the exercise list once online, so the catalog is on the device.
  await page.getByRole("link", { name: "Exercise library" }).click();
  await expect(page.getByRole("link", { name: BENCH })).toBeVisible();
  await context.setOffline(true);
  await page.goto("/gym");
  await fillTemplate(page);
  await save(page);
  await expect(templates(page)).toBeVisible(); // Saved.
  await page.reload();
  await expect(templates(page)).toContainText(
    /1 exercise · 3 sets|Push day\s*Barbell bench press\s*1\s*3/,
  );

  await page.getByRole("button", { name: "Start Push day" }).click();
  await expect(page.getByText("Target: 3 sets of 8")).toBeVisible();
  await expect(page.getByLabel(`${BENCH} set 1 reps`)).toHaveValue("8");
  await page.getByLabel(`${BENCH} set 1 kg`).fill("60");
  await page.getByRole("button", { name: `Log ${BENCH} set 1` }).click();
  await expect(page.getByRole("button", { name: "Edit set 1" })).toBeVisible();
  await page.getByRole("button", { name: "Finish" }).click();

  await page.getByRole("button", { name: "Save as template" }).click();
  await page.getByLabel("Template name").fill("Quick bench");
  await save(page);
  await expect(page.getByRole("heading", { level: 1, name: "Edit template" })).toBeVisible();
  await expect(page.getByLabel(`sets for ${BENCH}`)).toHaveValue("1");
  await page.getByRole("link", { name: "Gym" }).first().click();
  await expect(startButtons(page)).toHaveCount(2);
});

/** Makes "Push day", shares it and gives back the link, as in a browser without a share sheet. */
async function shareTemplate(page: Page): Promise<string> {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "share", { value: undefined });
    navigator.clipboard.writeText = async (text) => void sessionStorage.setItem("copied", text);
  });
  await page.goto("/gym");
  await fillTemplate(page);
  await save(page);
  await templates(page).getByRole("link", { name: "Push day" }).click();
  await page.getByRole("button", { name: "Share" }).click();
  await expect(page.getByText("Link copied. Send it to your friend.")).toBeVisible();
  return (await page.evaluate(() => sessionStorage.getItem("copied")))!;
}

test("share a template, and add it on a friend's device", async ({ page, browser }) => {
  const link = await shareTemplate(page);
  const friend = await (await browser.newContext()).newPage();
  const asked: string[] = [];
  friend.on("request", (r) => asked.push(r.url()));
  await friend.goto(link);
  const card = friend.getByRole("group", { name: "Push day" });
  await expect(card.getByRole("listitem")).toHaveText(`${BENCH}3 × 8`);
  await card.getByRole("button", { name: "Add to my templates" }).click();
  await expect(friend.getByRole("button", { name: "Start Push day" })).toBeVisible();
  // The template never went to a server.
  const code = link.split("#t=")[1]!;
  expect(asked.filter((url) => url.split("#")[0]!.includes(code))).toEqual([]);
  await friend.context().close();
});

for (const scheme of ["light", "dark"] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme });

    test("template screens have no serious accessibility violations", async ({ page }) => {
      await page.goto("/gym");
      await fillTemplate(page);
      await expectNoSeriousA11yViolations(page);
      await save(page);
      await expect(templates(page)).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await templates(page).getByRole("link").click();
      await page.getByRole("button", { name: "Delete template" }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
    });

    test("a shared template is accessible and looks right", async ({ page }) => {
      await page.goto(await shareTemplate(page));
      await expect(page.getByText(BENCH)).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      await page.evaluate(() => document.fonts.ready);
      if (visual) await expect.soft(page).toHaveScreenshot(`template-shared-${scheme}.png`);
      else await page.screenshot({ path: test.info().outputPath("shared.png") });
      await page.goto("/gym/templates/shared");
      await expect(page.getByLabel("Link from a friend")).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      if (visual) await expect.soft(page).toHaveScreenshot(`template-paste-${scheme}.png`);
      else await page.screenshot({ path: test.info().outputPath("paste.png") });
    });

    test("ready-made templates are accessible and look right", async ({ page }) => {
      await page.goto("/gym");
      const ready = page.getByRole("link", { name: "Ready-made templates" });
      await expect(ready).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      if (visual)
        await expect.soft(page).toHaveScreenshot(`gym-empty-${scheme}.png`, { fullPage: true });
      await ready.click();
      const push = page.getByRole("group", { name: "Push", exact: true });
      await push.getByRole("button", { name: "Add to my templates" }).click();
      await expect(push.getByRole("button", { name: "In your templates" })).toBeVisible();
      await expectNoSeriousA11yViolations(page);
      if (visual)
        await expect
          .soft(page)
          .toHaveScreenshot(`templates-ready-${scheme}.png`, { fullPage: true });
      await page.getByRole("link", { name: "Gym" }).first().click();
      await expect(startButtons(page)).toHaveCount(1);
      await expectNoSeriousA11yViolations(page);
    });

    test("template screens look right", async ({ page }) => {
      test.skip(!visual, "screenshot baselines are Linux renders");
      await page.goto("/gym");
      await fillTemplate(page);
      await page.evaluate(() => document.fonts.ready);
      await expect.soft(page).toHaveScreenshot(`template-editor-${scheme}.png`, { fullPage: true });
      await save(page);
      await expect(templates(page)).toBeVisible();
      await expect.soft(page).toHaveScreenshot(`gym-home-${scheme}.png`, { fullPage: true });
    });
  });
}
