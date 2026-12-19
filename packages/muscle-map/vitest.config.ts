import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "jsdom",
    reporters: process.env.GITHUB_ACTIONS ? ["default", "github-actions"] : ["default"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}"],
      // index.ts = re-exports; body-data.ts = generated shape data.
      exclude: ["src/**/*.test.{ts,tsx}", "src/index.ts", "src/body-data.ts"],
      reporter: ["text", "json-summary"],
      // CI fails if coverage drops below these.
      thresholds: { lines: 90, functions: 90, branches: 85, statements: 90 },
    },
  },
});
