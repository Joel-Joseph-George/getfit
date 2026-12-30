import { defineConfig, devices } from "@playwright/test";

// The smoke test (#42): the app, the API and the food library on one address, the way
// Cloudflare serves them. Without LIVE_URL it starts the real Worker on this machine
// with a new database (run `pnpm site:build` first); with it, it checks a live address.
const live = process.env["LIVE_URL"];
const LOCAL = "http://localhost:4319";
const wrangler = "pnpm --filter @getfit/api exec wrangler";

export default defineConfig({
  testDir: "e2e-live",
  globalSetup: "./e2e-live/wait-for-version.ts",
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: { ...devices["Desktop Chrome"], baseURL: live ?? LOCAL, trace: "retain-on-failure" },
  ...(live
    ? {}
    : {
        webServer: {
          command:
            `state=$(mktemp -d) && ` +
            `printf 'SESSION_SECRET="only for tests, at least 32 letters"\\nALLOWED_EMAILS=""\\n' > "$state/test.env" && ` +
            `${wrangler} d1 migrations apply DB --local --persist-to "$state" && ` +
            `${wrangler} dev --port 4319 --persist-to "$state" --env-file "$state/test.env"`,
          url: `${LOCAL}/health`,
          env: { CI: "true", WRANGLER_SEND_METRICS: "false" },
          timeout: 240_000,
        },
      }),
});
