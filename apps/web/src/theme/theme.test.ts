import { describe, expect, it, vi } from "vitest";
import {
  THEME_STORAGE_KEY,
  applyTheme,
  isThemePreference,
  readPreference,
  resolveTheme,
  savePreference,
  systemPrefersDark,
} from "./theme.ts";

describe("theme preference", () => {
  it("recognises only light, dark and system", () => {
    expect(["light", "dark", "system"].every(isThemePreference)).toBe(true);
    for (const v of ["gym", "", null, undefined, 1, "Dark"])
      expect(isThemePreference(v)).toBe(false);
  });

  it("reads the saved choice, defaulting to system", () => {
    const store = (value: string | null) => ({ getItem: vi.fn(() => value) });
    expect(readPreference(store("dark"))).toBe("dark");
    expect(readPreference(store("light"))).toBe("light");
    expect(readPreference(store(null))).toBe("system");
    expect(readPreference(store("purple"))).toBe("system");
    expect(readPreference(undefined)).toBe("system");
    const getItem = vi.fn(() => {
      throw new Error("blocked");
    });
    expect(readPreference({ getItem })).toBe("system");
    expect(store("dark").getItem).not.toHaveBeenCalledWith("other");
  });

  it("saves the choice under its key and survives a storage that throws", () => {
    const setItem = vi.fn();
    expect(savePreference({ setItem }, "dark")).toBe(true);
    expect(setItem).toHaveBeenCalledWith(THEME_STORAGE_KEY, "dark");
    expect(
      savePreference(
        {
          setItem: () => {
            throw new Error("quota");
          },
        },
        "light",
      ),
    ).toBe(false);
    expect(savePreference(undefined, "light")).toBe(false);
  });

  it("resolves system from the OS setting", () => {
    expect(resolveTheme("system", true)).toBe("dark");
    expect(resolveTheme("system", false)).toBe("light");
    expect(resolveTheme("light", true)).toBe("light");
    expect(resolveTheme("dark", false)).toBe("dark");
  });

  it("reads the OS setting, false when matchMedia is missing", () => {
    const matchMedia = vi.fn(() => ({ matches: true }) as MediaQueryList);
    expect(systemPrefersDark({ matchMedia })).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith("(prefers-color-scheme: dark)");
    expect(systemPrefersDark({} as Window)).toBe(false);
    expect(systemPrefersDark(undefined)).toBe(false);
  });

  it("applies the theme as data-theme", () => {
    const el = document.createElement("html");
    applyTheme(el, "dark");
    expect(el.dataset.theme).toBe("dark");
  });

  it("colours the bars around the page like the page", () => {
    const bar = document.head.appendChild(document.createElement("meta"));
    bar.name = "theme-color";
    applyTheme(document.documentElement, "dark");
    expect(bar.content).toBe("#0b0b0c");
    applyTheme(document.documentElement, "light");
    expect(bar.content).toBe("#f6f5f0");
    bar.remove();
  });
});
