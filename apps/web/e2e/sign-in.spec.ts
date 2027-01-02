import type { Page } from "@playwright/test";
import type { SyncRequest } from "../src/data/sync.ts";
import { fakeSyncServer } from "../src/test/fake-sync-server.ts";
import {
  expect,
  expectNoSeriousA11yViolations,
  fillFirst,
  mainNav,
  test,
  waitForServiceWorker,
} from "./fixtures.ts";

// Baselines are Linux renders; see shell.spec.ts.
const visual = process.platform === "linux";

const ASHA = { id: "u1", name: "Asha", email: "asha@gmail.com" };
const SIGNED_IN = { access_token: "t", expires_in: 900, user: ASHA };

/**
 * Stands in for Google's script: a button that gives a token at once. It's drawn the way
 * the real one is in Safari: first a stand-in, then a light frame below it, and then the
 * stand-in goes on top of the frame.
 */
const GOOGLE = `window.google = { accounts: { id: {
  initialize(o) { this.o = o; },
  renderButton(parent, { width }) {
    const b = document.createElement("button");
    b.textContent = "Sign in with Google";
    b.style.cssText = "display:block;height:40px;width:" + width + "px;padding:0 12px;background:#fff;color:#1f1f1f;border:1px solid #747775";
    b.onclick = () => this.o.callback({ credential: "for " + this.o.nonce });
    const frame = document.createElement("iframe");
    frame.title = "Google's frame";
    frame.tabIndex = -1;
    frame.style.cssText = "display:block;border:0;width:0;height:0";
    parent.append(b, frame);
    setTimeout(() => {
      frame.style.cssText = "display:block;border:0;margin:-2px -10px;height:44px;width:" + (Number(width) + 20) + "px";
      setTimeout(() => { b.style.position = "absolute"; }, 50);
    }, 150);
  },
} } };`;

const CODE = "abcdefghijklmnopqrstuv";
const INVITE = { expires_at: Date.UTC(2027, 0, 9, 8) / 1000, places_left: 10 };
const MEERA = {
  id: "u2",
  name: "Meera",
  email: "meera@gmail.com",
  invited_at: "2027-01-02T08:00:00Z",
};

const NOTE = {
  id: "n1",
  name: "Meera",
  text: "The plus button is hard to reach with one hand.",
  page: "/food",
  version: "939d45f",
  created_at: Date.UTC(2027, 0, 2, 8) / 1000,
};

type Answer = [status: number, body: unknown];

/** Stands in for Google and the API. Change `answers` to change what the API says. */
async function standIns(page: Page, sync = fakeSyncServer()) {
  const answers: Record<string, Answer> = {
    nonce: [200, { client_id: "c", nonce: "n" }],
    google: [200, SIGNED_IN],
    refresh: [200, SIGNED_IN],
    "sign-out": [200, {}],
    "/api/me": [200, {}],
  };
  const asked: string[] = [];
  const bodies: Record<string, unknown> = {};
  await page.route("https://accounts.google.com/**", (route) => {
    asked.push("google's script");
    return route.fulfill({ contentType: "text/javascript", body: GOOGLE });
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/auth/", "");
    asked.push(path);
    if (path === "/api/sync") {
      const answer = sync.answer(route.request().postDataJSON() as SyncRequest);
      return route.fulfill({ json: answer });
    }
    if (route.request().method() !== "GET") bodies[path] = route.request().postDataJSON();
    const [status, json] = answers[`${route.request().method()} ${path}`] ?? answers[path]!;
    return route.fulfill({ status, json });
  });
  return { answers, asked, bodies };
}

const signInButton = (page: Page) => page.getByRole("button", { name: "Sign in with Google" });

test("offline, the app still knows who is signed in", async ({ page, context }) => {
  // With the real service worker and nothing standing in: no server answers here.
  await page.addInitScript(
    (user) => localStorage.setItem("gritleaf-user", user),
    JSON.stringify(ASHA),
  );
  await page.goto("/you");
  await waitForServiceWorker(page);
  await context.setOffline(true);
  await page.goto("/you");
  await expect(page.getByTestId("signed-in-as")).toHaveText("Signed in as Asha");
  await page.getByRole("link", { name: "Account" }).click();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page.getByRole("alert")).toContainText("Signing out didn't work.");
  await expect(page.getByText(ASHA.email)).toBeVisible();
});

test.describe("with stand-ins", () => {
  // In WebKit, requests from a page with a service worker don't reach `page.route`.
  test.use({ serviceWorkers: "block" });

  test("sign in, stay signed in, sign out", async ({ page }) => {
    const { asked } = await standIns(page);
    await page.goto("/you");
    await expect(page.getByTestId("signed-in-as")).toHaveText("Not signed in");
    // Using the app without an account contacts nobody.
    expect(asked).toEqual([]);
    await page.getByRole("link", { name: "Sign in" }).click();
    await signInButton(page).click();
    await expect(page.getByText(ASHA.email)).toBeVisible();

    await page.goto("/you");
    await expect(page.getByTestId("signed-in-as")).toHaveText("Signed in as Asha");
    await expect.poll(() => asked).toContain("refresh");
    await page.getByRole("link", { name: "Account" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(signInButton(page)).toBeVisible();
    await mainNav(page).getByRole("link", { name: "You" }).click();
    await expect(page.getByTestId("signed-in-as")).toHaveText("Not signed in");
  });

  test("what's logged on the phone appears on the laptop, also after being offline", async ({
    page: phone,
    browser,
  }) => {
    const sync = fakeSyncServer();
    const context = await browser.newContext({ serviceWorkers: "block" });
    const laptop = await context.newPage();
    for (const page of [phone, laptop]) await standIns(page, sync);

    const synced = (page: Page) =>
      expect(page.getByTestId("sync-status")).toHaveText(/^Synced at/, { timeout: 15_000 });
    const signIn = async (page: Page) => {
      await page.goto("/account");
      await signInButton(page).click();
      await synced(page);
    };
    const log = async (page: Page, kg: string) => {
      await page.getByRole("button", { name: "Log weight" }).click();
      await fillFirst(page.getByLabel("Weight (kg)"), kg);
      await page.getByRole("button", { name: "Save" }).click();
      await expect(page.getByRole("dialog")).toHaveCount(0);
    };
    const shows = (page: Page, kg: string) =>
      expect(page.getByText(kg, { exact: true }).first()).toBeVisible({ timeout: 15_000 });

    // Logged before there was an account.
    await phone.goto("/progress");
    await log(phone, "73.4");
    await signIn(phone);
    await expect.poll(() => sync.rows.size).toBe(1);
    await signIn(laptop);
    await mainNav(laptop).getByRole("link", { name: "Progress" }).click();
    await shows(laptop, "73.4");

    // Offline on the phone, then back. (No service worker here, so the page opens first.)
    await mainNav(phone).getByRole("link", { name: "Progress" }).click();
    await shows(phone, "73.4");
    await phone.context().setOffline(true);
    await log(phone, "72.9");
    await phone.context().setOffline(false);
    // The same day, so it's an edit of the same row.
    await expect
      .poll(() => [...sync.rows.values()].map(({ row }) => row), { timeout: 15_000 })
      .toEqual([expect.objectContaining({ weight_kg: 72.9 })]);

    // The laptop looks for news when it comes back online; its page is in use, so it asks.
    await laptop.getByRole("heading", { level: 1 }).click();
    await laptop.evaluate(() => window.dispatchEvent(new Event("online")));
    await expect(laptop.getByRole("button", { name: "Show it" })).toBeVisible();
    await expectNoSeriousA11yViolations(laptop);
    await laptop.getByRole("button", { name: "Show it" }).click();
    await shows(laptop, "72.9");
    await context.close();
  });

  test("delete the account, but not what's on the device", async ({ page }) => {
    const { asked } = await standIns(page);
    await page.goto("/account");
    await signInButton(page).click();
    await page.getByRole("button", { name: "Delete my account" }).click();
    await expectNoSeriousA11yViolations(page);
    await page.getByRole("button", { name: "Delete account" }).click();
    await expect(signInButton(page)).toBeVisible();
    expect(asked).toContain("/api/me");
    await page.goto("/you");
    await expect(page.getByTestId("signed-in-as")).toHaveText("Not signed in");
  });

  test("someone who isn't invited is told so", async ({ page }) => {
    const { answers } = await standIns(page);
    answers["google"] = [403, { error: { code: "not_invited" } }];
    await page.goto("/account");
    await signInButton(page).click();
    await expect(page.getByRole("alert")).toContainText("isn't invited");
    await expect(signInButton(page)).toBeVisible();
  });

  test("Google's button never shows half drawn, and fits when the phone is turned", async ({
    page,
  }) => {
    await standIns(page);
    await page.goto("/you");
    // Looks at every frame from before the button is there until after it's done.
    const sizes = page.evaluate(async () => {
      const shown = new Set<string>();
      for (const end = Date.now() + 2000; Date.now() < end;) {
        const box = document.querySelector("iframe[title^=Google]")?.parentElement;
        if (box && getComputedStyle(box).visibility === "visible")
          shown.add(`${box.scrollHeight} high, ${getComputedStyle(box).colorScheme}`);
        await new Promise(requestAnimationFrame);
      }
      return [...shown];
    });
    await page.getByRole("link", { name: "Sign in" }).click();
    expect(await sizes).toEqual(["44 high, light"]);

    const { width, height } = page.viewportSize()!;
    const fits = async () => {
      await expect(signInButton(page)).toBeVisible();
      const [button, card] = await Promise.all([
        signInButton(page).boundingBox(),
        page.getByRole("group", { name: "Sign in" }).boundingBox(),
      ]);
      // Neither is there for a moment while it's drawn again.
      return !!button && !!card && button.x + button.width < card.x + card.width;
    };
    await page.setViewportSize({ width: 740, height });
    await expect.poll(fits).toBe(true);
    await page.setViewportSize({ width: 340, height });
    await expect.poll(fits).toBe(true);
    await page.setViewportSize({ width, height });
    await signInButton(page).click();
    await expect(page.getByText(ASHA.email)).toBeVisible();
  });

  test("a friend joins with an invite link", async ({ page }) => {
    const { answers, bodies } = await standIns(page);
    answers["google"] = [403, { error: { code: "invite_over" } }];
    await page.goto(`/join#${CODE}`);
    await signInButton(page).click();
    await expect(page.getByRole("alert")).toContainText("Ask your friend for a new one");
    answers["google"] = [200, SIGNED_IN];
    await signInButton(page).click();
    await expect(page.getByText("Signed in as Asha.")).toBeVisible();
    expect(bodies["google"]).toMatchObject({ invite: CODE });
    await page.getByRole("link", { name: "Show me how" }).click();
    await expect(page.locator("main h3").first()).toHaveText("Install Gritleaf");
    await page.goBack();
    await page.getByRole("link", { name: "Start logging" }).click();
    await expect(page).toHaveURL(/\/food/);
  });

  test("a session that has ended shows the sign-in button after a restart", async ({ page }) => {
    const { answers } = await standIns(page);
    await page.goto("/account");
    await signInButton(page).click();
    await expect(page.getByText(ASHA.email)).toBeVisible();
    answers["refresh"] = [401, { error: { code: "signed_out" } }];
    await page.reload();
    await expect(signInButton(page)).toBeVisible();
  });

  for (const scheme of ["light", "dark"] as const) {
    test.describe(`${scheme} theme`, () => {
      test.use({ colorScheme: scheme });

      test("account screen is accessible and looks right", async ({ page }) => {
        const check = async (name: string) => {
          await expectNoSeriousA11yViolations(page);
          if (!visual) return;
          await page.evaluate(() => document.fonts.ready);
          await expect.soft(page).toHaveScreenshot(`${name}-${scheme}.png`);
        };
        await standIns(page);
        await page.goto("/account");
        await expect(signInButton(page)).toBeVisible();
        await check("signed-out");
        await signInButton(page).click();
        await expect(page.getByTestId("sync-status")).toHaveText(/^Synced at/);
        // The time differs on every run.
        await page
          .getByTestId("sync-status")
          .evaluate((line) => (line.textContent = "Synced at 12:00."));
        await check("signed-in");
      });

      test("inviting and joining are accessible and look right", async ({ page }) => {
        const check = async (name: string) => {
          await expectNoSeriousA11yViolations(page);
          if (!visual) return;
          await page.evaluate(() => document.fonts.ready);
          await expect.soft(page).toHaveScreenshot(`${name}-${scheme}.png`);
        };
        const { answers } = await standIns(page);
        await page.goto(`/join#${CODE}`);
        await expect(signInButton(page)).toBeVisible();
        await check("join");
        answers["google"] = answers["refresh"] = [200, { ...SIGNED_IN, can_invite: true }];
        await signInButton(page).click();
        await expect(page.getByText("You're in")).toBeVisible();
        await check("joined");

        answers["GET /api/invites"] = [200, { link: null, friends: [MEERA] }];
        answers["POST /api/invites"] = [200, { code: CODE, ...INVITE }];
        await mainNav(page).getByRole("link", { name: "You" }).click();
        await page.getByRole("link", { name: "Invite friends" }).click();
        await page.getByRole("button", { name: "Make a link" }).click();
        // The address is another one on each machine.
        await page
          .getByLabel("Your link")
          .evaluate((box: HTMLInputElement) => (box.value = "https://gritleaf.example/join#abc"));
        await page.getByRole("heading", { level: 1 }).click();
        await check("invite");
        await page.getByRole("button", { name: "Remove Meera" }).click();
        await expect(page.getByRole("dialog")).toBeVisible();
        await check("invite-remove");
      });

      test("sending feedback is accessible and looks right", async ({ page }) => {
        const { answers, bodies } = await standIns(page);
        answers["refresh"] = [200, { ...SIGNED_IN, can_invite: true }];
        answers["GET /api/feedback"] = [200, { notes: [NOTE] }];
        answers["POST /api/feedback"] = [200, {}];
        await page.addInitScript(
          (user) => localStorage.setItem("gritleaf-user", user),
          JSON.stringify({ ...ASHA, canInvite: true }),
        );
        await page.goto("/gym/exercises/new");
        await mainNav(page).getByRole("link", { name: "You" }).click();
        await page.getByRole("link", { name: "Send feedback" }).click();
        await expect(page.getByText(NOTE.text)).toBeVisible();
        const box = page.getByLabel("What's wrong, or what would you like?");
        await box.fill("The rest timer is too quiet.");
        // No blinking cursor in the picture.
        await page.getByRole("heading", { level: 1 }).click();
        await expectNoSeriousA11yViolations(page);
        if (visual) {
          await page.evaluate(() => document.fonts.ready);
          await expect.soft(page).toHaveScreenshot(`feedback-${scheme}.png`);
        }
        await page.getByRole("button", { name: "Send" }).click();
        await expect(page.getByText("Sent. Thank you!")).toBeVisible();
        expect(bodies["/api/feedback"]).toMatchObject({
          text: "The rest timer is too quiet.",
          page: "/gym/exercises/new",
        });
      });
    });
  }
});
