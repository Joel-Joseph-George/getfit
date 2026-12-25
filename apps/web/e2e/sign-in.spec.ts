import type { Page } from "@playwright/test";
import {
  expect,
  expectNoSeriousA11yViolations,
  mainNav,
  test,
  waitForServiceWorker,
} from "./fixtures.ts";

// Baselines are Linux renders; see shell.spec.ts.
const visual = process.platform === "linux";

const ASHA = { id: "u1", name: "Asha", email: "asha@gmail.com" };
const SIGNED_IN = { access_token: "t", expires_in: 900, user: ASHA };

/** Stands in for Google's script: a button that gives a token at once. */
const GOOGLE = `window.google = { accounts: { id: {
  initialize(o) { this.o = o; },
  renderButton(parent) {
    const b = document.createElement("button");
    b.textContent = "Sign in with Google";
    b.style.cssText = "height:40px;padding:0 12px;background:#fff;color:#1f1f1f;border:1px solid #747775";
    b.onclick = () => this.o.callback({ credential: "for " + this.o.nonce });
    parent.append(b);
  },
} } };`;

type Answer = [status: number, body: unknown];

/** Stands in for Google and the API. Change `answers` to change what the API says. */
async function standIns(page: Page) {
  const answers: Record<string, Answer> = {
    nonce: [200, { client_id: "c", nonce: "n" }],
    google: [200, SIGNED_IN],
    refresh: [200, SIGNED_IN],
    "sign-out": [200, {}],
  };
  const asked: string[] = [];
  await page.route("https://accounts.google.com/**", (route) => {
    asked.push("google's script");
    return route.fulfill({ contentType: "text/javascript", body: GOOGLE });
  });
  await page.route("**/api/**", (route) => {
    const path = new URL(route.request().url()).pathname.replace("/api/auth/", "");
    asked.push(path);
    const [status, json] = answers[path]!;
    return route.fulfill({ status, json });
  });
  return { answers, asked };
}

const signInButton = (page: Page) => page.getByRole("button", { name: "Sign in with Google" });

test("offline, the app still knows who is signed in", async ({ page, context }) => {
  // With the real service worker and nothing standing in: no server answers here.
  await page.addInitScript(
    (user) => localStorage.setItem("gritleaf-user", user),
    JSON.stringify(ASHA),
  );
  await page.goto("/friends");
  await waitForServiceWorker(page);
  await context.setOffline(true);
  await page.goto("/friends");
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
    await page.goto("/friends");
    await expect(page.getByTestId("signed-in-as")).toHaveText("Not signed in");
    // Using the app without an account contacts nobody.
    expect(asked).toEqual([]);
    await page.getByRole("link", { name: "Sign in" }).click();
    await signInButton(page).click();
    await expect(page.getByText(ASHA.email)).toBeVisible();

    await page.goto("/friends");
    await expect(page.getByTestId("signed-in-as")).toHaveText("Signed in as Asha");
    await expect.poll(() => asked).toContain("refresh");
    await page.getByRole("link", { name: "Account" }).click();
    await page.getByRole("button", { name: "Sign out" }).click();
    await expect(signInButton(page)).toBeVisible();
    await mainNav(page).getByRole("link", { name: "Friends" }).click();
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
          await expect(page).toHaveScreenshot(`${name}-${scheme}.png`);
        };
        await standIns(page);
        await page.goto("/account");
        await expect(signInButton(page)).toBeVisible();
        await check("signed-out");
        await signInButton(page).click();
        await expect(page.getByText(ASHA.email)).toBeVisible();
        await check("signed-in");
      });
    });
  }
});
