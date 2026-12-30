import type { BrowserContext, Page } from "@playwright/test";
import { expect, expectNoSeriousA11yViolations, test, waitForServiceWorker } from "./fixtures.ts";

// Baselines are Linux renders; see shell.spec.ts.
const visual = process.platform === "linux";

const ASHA = { id: "u1", name: "Asha", email: "asha@gmail.com" };

/** Someone signed in, in a browser that can get pushes: test browsers can't reach a push service. */
async function canRemind(page: Page) {
  await page.addInitScript((user) => {
    localStorage.setItem("gritleaf-user", user);
    let subscription: object | null = null;
    const pushManager = {
      getSubscription: () => Promise.resolve(subscription),
      subscribe: () =>
        Promise.resolve(
          (subscription = {
            endpoint: "https://push.example/1",
            options: { applicationServerKey: Uint8Array.of(1, 2, 3).buffer },
            unsubscribe: () => Promise.resolve(((subscription = null), true)),
          }),
        ),
    };
    const registration = { pushManager };
    const container = {
      ready: Promise.resolve(registration),
      getRegistration: () => Promise.resolve(registration),
      register: () => new Promise(() => {}),
      addEventListener: () => {},
    };
    Object.defineProperty(Navigator.prototype, "serviceWorker", { get: () => container });
    Object.assign(window, {
      PushManager: class {},
      Notification: {
        permission: "default",
        requestPermission() {
          this.permission = "granted";
          return Promise.resolve("granted");
        },
      },
    });
  }, JSON.stringify(ASHA));
  const sent: { method: string; body: unknown }[] = [];
  await page.route("**/api/**", (route) => {
    const request = route.request();
    const path = new URL(request.url()).pathname;
    if (path === "/api/auth/refresh")
      return route.fulfill({ json: { access_token: "t", expires_in: 900, user: ASHA } });
    if (path !== "/api/push")
      return route.fulfill({ json: { cursor: 0, changes: [], refused: [] } });
    if (request.method() === "GET") return route.fulfill({ json: { key: "AQID" } });
    sent.push({ method: request.method(), body: request.postDataJSON() });
    return route.fulfill({ json: {} });
  });
  return sent;
}

const food = (page: Page) => page.getByRole("group", { name: "Food" });
const save = (page: Page) => page.getByRole("button", { name: "Save reminders" }).click();

test.describe("settings", () => {
  // In WebKit, requests from a page with a service worker don't reach `page.route`.
  test.use({ serviceWorkers: "block" });

  test("turn on, change and turn off", async ({ page }) => {
    const sent = await canRemind(page);
    await page.goto("/friends");
    await page.getByRole("link", { name: "Reminders" }).click();
    await food(page).getByRole("switch").click();
    await food(page).getByLabel("Time 1").fill("13:15");
    await save(page);
    await expect(page.getByRole("region", { name: "Reminders" }).getByRole("status")).toHaveText(
      "Saved. This device will remind you.",
    );
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({ method: "PUT", body: { endpoint: "https://push.example/1" } });

    await page.goto("/reminders");
    await expect(food(page).getByLabel("Time 1")).toHaveValue("13:15");
    await food(page).getByRole("switch").click();
    await save(page);
    await expect(page.getByRole("region", { name: "Reminders" }).getByRole("status")).toHaveText(
      "Saved. Reminders are off here.",
    );
    expect(sent.at(-1)).toMatchObject({ method: "DELETE" });
  });

  for (const scheme of ["light", "dark"] as const) {
    test.describe(`${scheme} theme`, () => {
      test.use({ colorScheme: scheme });

      test("are accessible and look right", async ({ page }) => {
        await canRemind(page);
        await page.goto("/reminders");
        await food(page).getByRole("switch").click();
        await page.getByRole("group", { name: "Workouts" }).getByRole("switch").click();
        await expect(page.getByLabel("Time", { exact: true })).toHaveValue("18:00");
        await expectNoSeriousA11yViolations(page);
        if (!visual) return;
        await page.evaluate(() => document.fonts.ready);
        await expect.soft(page).toHaveScreenshot(`reminders-${scheme}.png`, { fullPage: true });
      });
    });
  }
});

/** Sends an empty push to the real service worker, as the browser would when one arrives. */
async function push(page: Page, context: BrowserContext, origin: string) {
  const cdp = await context.newCDPSession(page);
  const registrationId = new Promise<string>((resolve) =>
    cdp.on("ServiceWorker.workerRegistrationUpdated", ({ registrations }) => {
      if (registrations[0]) resolve(registrations[0].registrationId);
    }),
  );
  await cdp.send("ServiceWorker.enable");
  await cdp.send("ServiceWorker.deliverPushMessage", {
    origin,
    registrationId: await registrationId,
    data: "",
  });
}

test("a push shows a notification, written on this device", async ({
  page,
  context,
  baseURL,
  browserName,
}) => {
  test.skip(browserName !== "chromium", "Only Chromium lets a test send a push.");
  await page.goto("/food");
  await waitForServiceWorker(page);
  // Food, due this minute.
  await page.evaluate(
    () =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open("gritleaf");
        open.onerror = () => reject(open.error!);
        open.onsuccess = () => {
          const now = new Date();
          const time = [now.getHours(), now.getMinutes()]
            .map((n) => String(n).padStart(2, "0"))
            .join(":");
          const off = { on: false, times: [], days: [] };
          const food = { on: true, times: [time], days: [0, 1, 2, 3, 4, 5, 6] };
          const write = open.result.transaction("meta", "readwrite");
          write
            .objectStore("meta")
            .put({ key: "reminders", value: { reminders: { food, weight: off, workout: off } } });
          write.oncomplete = () => {
            open.result.close();
            resolve();
          };
        };
      }),
  );
  // The small Chromium that tests run in never allows notifications, so this notes them.
  const [worker] = context.serviceWorkers();
  await worker!.evaluate(() => {
    const scope = self as unknown as { registration: ServiceWorkerRegistration; shown: string[][] };
    scope.shown = [];
    scope.registration.showNotification = (title, options) =>
      Promise.resolve(void scope.shown.push([title, options!.body!]));
  });
  await push(page, context, baseURL!);
  await expect
    .poll(() => worker!.evaluate(() => (self as unknown as { shown: string[][] }).shown))
    .toEqual([["Log your food", "Nothing logged yet today."]]);
});
