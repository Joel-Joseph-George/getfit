import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["test/**/*.test.ts"],
    globalSetup: ["test/global-setup.ts"],
    // They share one Worker and its database, which push.test.ts also writes to from another
    // process: at the same time as other tests, either one can find it busy.
    fileParallelism: false,
    reporters: process.env.GITHUB_ACTIONS ? ["default", "github-actions"] : ["default"],
    testTimeout: 30_000,
    hookTimeout: 300_000,
  },
});
