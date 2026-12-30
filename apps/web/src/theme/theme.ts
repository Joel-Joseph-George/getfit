/**
 * Theme choice: the user picks light, dark or "system" (follow the phone's setting).
 * The choice is saved in localStorage and applied as <html data-theme="light|dark">.
 * Gym mode is not a choice here: it is a theme a screen turns on for itself
 * (see ThemeScope), whatever the user picked.
 */

export const THEME_PREFERENCES = ["light", "dark", "system"] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type ResolvedTheme = "light" | "dark";
/** Every theme the tokens define, Gym mode included. */
export type ThemeName = ResolvedTheme | "gym";

export const THEME_STORAGE_KEY = "gritleaf-theme";
export const DARK_QUERY = "(prefers-color-scheme: dark)";

export function isThemePreference(value: unknown): value is ThemePreference {
  return typeof value === "string" && (THEME_PREFERENCES as readonly string[]).includes(value);
}

/** The saved choice, or "system" when nothing (or something unknown) is saved. */
export function readPreference(storage: Pick<Storage, "getItem"> | undefined): ThemePreference {
  try {
    const saved = storage?.getItem(THEME_STORAGE_KEY);
    return isThemePreference(saved) ? saved : "system";
  } catch {
    // Storage can throw (private mode, blocked cookies): fall back to the system.
    return "system";
  }
}

/** Saves the choice. Returns false if storage refused it (the theme still applies). */
export function savePreference(
  storage: Pick<Storage, "setItem"> | undefined,
  preference: ThemePreference,
): boolean {
  try {
    storage?.setItem(THEME_STORAGE_KEY, preference);
    return !!storage;
  } catch {
    return false;
  }
}

export function resolveTheme(preference: ThemePreference, systemDark: boolean): ResolvedTheme {
  if (preference === "system") return systemDark ? "dark" : "light";
  return preference;
}

export function systemPrefersDark(win: Pick<Window, "matchMedia"> | undefined): boolean {
  return !!win?.matchMedia?.(DARK_QUERY).matches;
}

/** The page background of each theme (--gl-bg in styles.css). */
const BAR_COLOR: Record<ResolvedTheme, string> = { light: "#f6f5f0", dark: "#0b0b0c" };

/** Gives the phone's status bar and the browser's address bar the colour of the page. */
export function setBarColor(doc: Document, theme: ResolvedTheme) {
  doc.querySelector('meta[name="theme-color"]')?.setAttribute("content", BAR_COLOR[theme]);
}

/** Sets data-theme on <html> so the CSS tokens switch, and the bars around the page with it. */
export function applyTheme(root: HTMLElement, theme: ResolvedTheme) {
  root.dataset.theme = theme;
  setBarColor(root.ownerDocument, theme);
}
