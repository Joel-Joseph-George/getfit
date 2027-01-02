import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react()],
  define: { __TEST_AUTH_BYPASS__: "true", __APP_VERSION__: '"test"' },
  test: {
    include: ["src/**/*.test.{ts,tsx}", "scripts/**/*.test.ts"],
    environment: "jsdom",
    setupFiles: ["src/test/setup.ts"],
    reporters: process.env.GITHUB_ACTIONS ? ["default", "github-actions"] : ["default"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}", "scripts/**/*.ts"],
      exclude: [
        "src/**/*.test.{ts,tsx}",
        "scripts/**/*.test.ts",
        "src/test/**",
        // Entry point: mounts the app and registers the service worker; covered by Playwright.
        "src/main.tsx",
        // Type declarations only.
        "src/**/*.d.ts",
      ],
      reporter: ["text", "json-summary"],
      // CI fails if coverage drops below these.
      thresholds: { lines: 90, functions: 90, branches: 85, statements: 90 },
    },
  },
});
