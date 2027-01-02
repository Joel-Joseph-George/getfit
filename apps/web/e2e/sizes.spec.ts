import { expect, test } from "./fixtures.ts";
import { openApp, pageIsShown, PAGES, seed, watch } from "./pages.ts";

/**
 * Every page on the screens people have (#102), not only the three the other tests use: nothing
 * past the edge, cut off, on top of something else, or moving while it opens.
 * Apple's sizes run in Safari's engine, the others in Chrome's.
 */

const SIZES = {
  webkit: {
    "iPhone SE (1st)": [320, 568],
    "iPhone SE in Safari": [375, 553],
    "iPhone in Safari": [393, 660],
    "iPhone Pro Max": [440, 956],
    "iPhone SE sideways": [667, 375],
    "iPhone sideways": [874, 402],
    "iPad mini": [744, 1133],
    "iPad sideways": [1194, 834],
  },
  chromium: {
    "small Android": [360, 640],
    Android: [412, 915],
    "foldable, closed": [344, 882],
    "foldable, open": [673, 841],
    "Android sideways": [915, 412],
    "Android tablet": [800, 1280],
    laptop: [1366, 768],
    monitor: [1920, 1080],
  },
} as const;

/** Runs in the page: what's wrong with how it fits. */
function misfits(): string[] {
  const found: string[] = [];
  const width = document.documentElement.clientWidth;
  const name = (e: Element) =>
    `${e.tagName} "${(e.getAttribute("aria-label") ?? e.textContent ?? "").trim().slice(0, 40)}"`;
  if (document.documentElement.scrollWidth > width) found.push("the page scrolls sideways");

  const controls: Element[] = [];
  const sticks = (e: Element | null): boolean =>
    !!e && (getComputedStyle(e).position === "sticky" || sticks(e.parentElement));
  for (const e of document.querySelectorAll<HTMLElement>("#root *")) {
    const box = e.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) continue;
    if (!e.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
    if (e.closest(".sr-only, .page-title-quiet, svg *")) continue;
    const scrolls = e.parentElement?.closest("[class*=overflow-x], [class*=overflow-auto]");
    if (!scrolls && (box.right > width + 1 || box.left < -1))
      found.push(`${name(e)} is off screen`);
    const number = e.matches("input[inputmode]");
    if (number && e.scrollWidth > e.clientWidth + 1) found.push(`${name(e)} cuts its number off`);
    if (e.matches("main :is(a, button, input, select, textarea)")) controls.push(e);
  }
  controls.forEach((one, i) => {
    for (const other of controls.slice(i + 1)) {
      if (one.contains(other) || other.contains(one)) continue;
      // What stays at the bottom while the rest scrolls under it; see the Gym mode test below.
      if (sticks(one) !== sticks(other)) continue;
      const [a, b] = [one.getBoundingClientRect(), other.getBoundingClientRect()];
      const across = Math.min(a.right, b.right) - Math.max(a.left, b.left);
      const down = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
      if (across > 6 && down > 6) found.push(`${name(one)} and ${name(other)} overlap`);
    }
  });
  return found;
}

for (const [engine, sizes] of Object.entries(SIZES))
  for (const [device, [width, height]] of Object.entries(sizes))
    test(`every page fits: ${device}, ${width} × ${height}`, async ({ page }, info) => {
      test.skip(info.project.name !== `${engine}-phone`, "once, in the engine of that device");
      test.slow();
      await page.setViewportSize({ width, height });
      await openApp(page);
      await seed(page);
      await page.addInitScript(watch);
      const wrong: Record<string, unknown> = {};
      for (const path of PAGES) {
        await page.goto(path);
        await pageIsShown(page);
        if (path === "/gym/workout") await page.getByLabel(/ set 2 kg$/).fill("102.5");
        await page.waitForTimeout(250);
        const fit = await page.evaluate(misfits);
        const moved = await page.evaluate(() => window.moved);
        if (fit.length > 0) wrong[path] = fit;
        if (Object.keys(moved).length > 0) wrong[`${path} moved`] = moved;
      }
      expect(wrong).toEqual({});
    });

for (const [width, height] of [
  [375, 553],
  [393, 660],
  [667, 375],
  [874, 402],
] as const)
  test(`Gym mode shows the whole set on a short screen, ${width} × ${height}`, async ({
    page,
  }, info) => {
    test.skip(!info.project.name.endsWith("-phone"), "sets its own size");
    await page.setViewportSize({ width, height });
    await openApp(page);
    await seed(page);
    await page.goto("/gym/mode");
    for (const button of [/^Less kg/, /^More reps/, /^Done · set 2/])
      await expect(page.getByRole("button", { name: button })).toBeInViewport({ ratio: 1 });
  });
