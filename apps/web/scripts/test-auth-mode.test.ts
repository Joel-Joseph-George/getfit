import { describe, expect, it } from "vitest";
import { testAuthEnabled } from "./test-auth-mode.ts";

describe("testAuthEnabled", () => {
  it("is on for dev, unit tests and the e2e build", () => {
    expect(testAuthEnabled("development", {})).toBe(true);
    expect(testAuthEnabled("test", {})).toBe(true);
    expect(testAuthEnabled("e2e", {})).toBe(true);
  });

  it("is off for production and unknown modes", () => {
    expect(testAuthEnabled("production", {})).toBe(false);
    expect(testAuthEnabled("staging", {})).toBe(false);
  });

  it("refuses a bypass build on Cloudflare Pages", () => {
    expect(() => testAuthEnabled("e2e", { CF_PAGES: "1" })).toThrow(/Refusing/);
    expect(testAuthEnabled("production", { CF_PAGES: "1" })).toBe(false);
  });
});
