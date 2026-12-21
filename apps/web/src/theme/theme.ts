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

/** Sets data-theme on <html> so the CSS tokens switch. */
export function applyTheme(root: HTMLElement, theme: ResolvedTheme) {
  root.dataset.theme = theme;
}
