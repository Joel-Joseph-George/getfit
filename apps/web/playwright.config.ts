import { defineConfig, devices } from "@playwright/test";

// The three screen sizes every UI feature is checked at (docs/TESTING.md).
export const VIEWPORTS = {
  phone: { width: 390, height: 844 },
  tablet: { width: 820, height: 1180 },
  desktop: { width: 1440, height: 900 },
} as const;

const browsers = [
  { name: "chromium", device: devices["Desktop Chrome"] },
  { name: "webkit", device: devices["Desktop Safari"] },
] as const;

// Runs against the built app (`vite build --mode e2e`) served by `vite preview`, so the
// service worker and app-shell cache are the real ones. The e2e build includes the
// test-only auth bypass and a fixture catalog at /catalog/; production builds don't
// (see scripts/test-auth-mode.ts and scripts/e2e-catalog.ts).
export default defineConfig({
  testDir: "e2e",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  // Baselines are rendered on Linux in CI; no platform in the name keeps one set.
  snapshotPathTemplate: "{testDir}/__screenshots__/{testFileName}/{arg}-{projectName}{ext}",
  expect: {
    toHaveScreenshot: {
      // A count, not a share of the page: 0.1% of a laptop's page let a whole new link through,
      // and changed numbers on a chart.
      maxDiffPixels: 20,
      // The default (0.2) can't tell a card from the page behind it, and nor can 0.05: a card
      // that changed its width went through.
      threshold: 0.02,
      animations: "disabled",
    },
  },
  use: { baseURL: "http://localhost:4318", trace: "retain-on-failure" },
  projects: browsers.flatMap(({ name, device }) =>
    Object.entries(VIEWPORTS).map(([size, viewport]) => ({
      name: `${name}-${size}`,
      use: {
        ...device,
        viewport,
        deviceScaleFactor: 1,
        ...(size === "phone" ? { isMobile: name === "chromium", hasTouch: true } : {}),
      },
    })),
  ),
  webServer: {
    command: "pnpm build:e2e && pnpm exec vite preview",
    url: "http://localhost:4318",
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
