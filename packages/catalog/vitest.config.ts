import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["src/**/*.test.ts"],
    reporters: process.env.GITHUB_ACTIONS ? ["default", "github-actions"] : ["default"],
    coverage: {
      provider: "v8",
      include: ["src/**/*.ts"],
      // cli/ = thin argv/stdout wrappers and index.ts = re-exports; all logic lives in tested modules.
      exclude: ["src/**/*.test.ts", "src/**/cli/**", "src/index.ts"],
      reporter: ["text", "json-summary"],
      // CI fails if coverage drops below these.
      thresholds: { lines: 90, functions: 90, branches: 85, statements: 90 },
    },
  },
});
