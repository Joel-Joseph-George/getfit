import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { extname, join, resolve, sep } from "node:path";
import type { Page } from "@playwright/test";
import { expect, fillFirst, mainNav, test, waitForServiceWorker } from "./fixtures.ts";

const TYPES: Record<string, string> = {
  ".html": "text/html",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".webmanifest": "application/manifest+json",
};

// Its own copy of the built app on its own server, so a new version can be put
// there without the other tests noticing.
let folder: string;
let server: Server;
let origin: string;

test.beforeEach(async () => {
  folder = mkdtempSync(join(tmpdir(), "gritleaf-update-"));
  cpSync("dist", folder, { recursive: true });
  server = createServer((req, res) => {
    const path = new URL(req.url!, "http://localhost").pathname;
    const file = resolve(folder, `.${path}`);
    const send = (name: string) => {
      const body = readFileSync(name);
      res.setHeader("content-type", TYPES[extname(name)] ?? "application/octet-stream");
      res.end(body);
    };
    if (file.startsWith(folder + sep) && extname(file)) {
      try {
        return send(file);
      } catch {
        res.statusCode = 404;
        return res.end();
      }
    }
    send(join(folder, "index.html"));
  });
  await new Promise<void>((done) => server.listen(0, "localhost", done));
  origin = `http://localhost:${(server.address() as AddressInfo).port}`;
});

test.afterEach(async () => {
  server.closeAllConnections();
  await new Promise((done) => server.close(done));
  rmSync(folder, { recursive: true });
});

/** Version 2 differs only in a mark on <html>; the page then checks for updates. */
async function release(page: Page) {
  const html = join(folder, "index.html");
  writeFileSync(html, readFileSync(html, "utf8").replace("<html ", '<html data-version="2" '));
  const sw = join(folder, "sw.js");
  const text = readFileSync(sw, "utf8");
  const next = text.replace(/(url:"index\.html",revision:")[^"]+/, "$1version-2");
  expect(next).not.toBe(text);
  writeFileSync(sw, next);
  await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready;
    await registration.update();
  });
}

const version2 = (page: Page) => page.locator('html[data-version="2"]');
const updateWaits = (page: Page) =>
  expect
    .poll(() =>
      page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())?.waiting),
    )
    .toBe(true);

async function typeWeight(page: Page) {
  await page.getByRole("button", { name: "Log weight" }).click();
  await fillFirst(page.getByLabel("Weight (kg)"), "73.4");
}

test("a new version waits while a form is open, and arrives with the next page", async ({
  page,
}) => {
  await page.goto(`${origin}/progress`);
  await waitForServiceWorker(page);
  await typeWeight(page);
  await release(page);
  await updateWaits(page);
  await expect(page.getByLabel("Weight (kg)")).toHaveValue("73.4");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(version2(page)).toHaveCount(0);

  await mainNav(page).getByRole("link", { name: "Gym" }).click();
  await expect(version2(page)).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1, name: "Gym" })).toBeVisible();
  await mainNav(page).getByRole("link", { name: "Progress" }).click();
  await expect(page.getByText("73.4", { exact: true }).first()).toBeVisible();
});

test("a new version arrives at once on a page nobody has touched", async ({ page }) => {
  await page.goto(`${origin}/progress`);
  await waitForServiceWorker(page);
  await release(page);
  await expect(version2(page)).toHaveCount(1);
});

test("another tab that updates doesn't wipe this tab's form", async ({ page, context }) => {
  await page.goto(`${origin}/progress`);
  await waitForServiceWorker(page);
  await typeWeight(page);
  const other = await context.newPage();
  await other.goto(`${origin}/gym`);
  await release(other);
  await expect(version2(other)).toHaveCount(1);
  await expect(page.getByLabel("Weight (kg)")).toHaveValue("73.4");
  await expect(version2(page)).toHaveCount(0);
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await mainNav(page).getByRole("link", { name: "Gym" }).click();
  await expect(version2(page)).toHaveCount(1);
});
