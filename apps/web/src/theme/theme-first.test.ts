import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyTheme, readPreference, resolveTheme, THEME_STORAGE_KEY } from "./theme.ts";

/** public/theme.js runs before the app and repeats a little of theme.ts: they must agree. */
const script = readFileSync("public/theme.js", "utf8");
const meta = document.createElement("meta");
meta.name = "theme-color";

beforeEach(() => document.head.append(meta));
afterEach(() => {
  meta.remove();
  localStorage.clear();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete document.documentElement.dataset.theme;
});

const shown = () => [document.documentElement.dataset.theme, meta.content];

describe("the theme before the app has loaded", () => {
  for (const saved of ["light", "dark", "system", "nonsense", null])
    for (const phoneIsDark of [true, false])
      it(`is the app's own: ${saved} on a ${phoneIsDark ? "dark" : "light"} phone`, () => {
        if (saved) localStorage.setItem(THEME_STORAGE_KEY, saved);
        vi.stubGlobal("matchMedia", () => ({ matches: phoneIsDark }));
        new Function(script)();
        const first = shown();
        applyTheme(
          document.documentElement,
          resolveTheme(readPreference(localStorage), phoneIsDark),
        );
        expect(first).toEqual(shown());
      });

  it("follows the phone when storage is blocked", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    new Function(script)();
    expect(shown()).toEqual(["dark", "#0b0b0c"]);
  });
});
