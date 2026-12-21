import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import type { ReactNode } from "react";
import {
  DARK_QUERY,
  applyTheme,
  readPreference,
  resolveTheme,
  savePreference,
  systemPrefersDark,
  type ResolvedTheme,
  type ThemeName,
  type ThemePreference,
} from "./theme.ts";

interface ThemeContextValue {
  /** What the user picked: light, dark or system. */
  preference: ThemePreference;
  /** What is showing now (system resolved to light or dark). */
  theme: ResolvedTheme;
  setPreference: (preference: ThemePreference) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

/** Keeps <html data-theme> in step with the saved choice and the system setting. */
export function ThemeProvider({ children }: { children: ReactNode }) {
  const [preference, setPreferenceState] = useState(() => readPreference(window.localStorage));
  const [systemDark, setSystemDark] = useState(() => systemPrefersDark(window));
  const theme = resolveTheme(preference, systemDark);

  // Follow the phone's light/dark setting live (matters only for "system").
  useEffect(() => {
    const query = window.matchMedia?.(DARK_QUERY);
    if (!query) return;
    const onChange = (e: MediaQueryListEvent) => setSystemDark(e.matches);
    query.addEventListener("change", onChange);
    return () => query.removeEventListener("change", onChange);
  }, []);

  useEffect(() => applyTheme(document.documentElement, theme), [theme]);

  const setPreference = useCallback((next: ThemePreference) => {
    setPreferenceState(next);
    savePreference(window.localStorage, next);
  }, []);

  const value = useMemo(
    () => ({ preference, theme, setPreference }),
    [preference, theme, setPreference],
  );
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error("useTheme must be used inside <ThemeProvider>");
  return ctx;
}

/**
 * Puts part of the page in a given theme, whatever the app theme is: Gym mode
 * screens use theme="gym", the dark ring panel on a light page uses theme="dark".
 */
export function ThemeScope({
  theme,
  className,
  children,
}: {
  theme: ThemeName;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div data-theme={theme} className={["bg-bg text-text", className].filter(Boolean).join(" ")}>
      {children}
    </div>
  );
}
