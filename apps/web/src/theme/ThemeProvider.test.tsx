import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { THEME_STORAGE_KEY } from "./theme.ts";
import { ThemeProvider, ThemeScope, useTheme } from "./ThemeProvider.tsx";
import { ThemeSwitcher } from "./ThemeSwitcher.tsx";

/** A controllable prefers-color-scheme media query. */
function mockSystem(dark: boolean) {
  const listeners = new Set<(e: MediaQueryListEvent) => void>();
  const query = {
    matches: dark,
    addEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => listeners.add(l),
    removeEventListener: (_: string, l: (e: MediaQueryListEvent) => void) => listeners.delete(l),
  };
  vi.stubGlobal(
    "matchMedia",
    vi.fn(() => query),
  );
  return {
    listeners,
    set(next: boolean) {
      query.matches = next;
      act(() => listeners.forEach((l) => l({ matches: next } as MediaQueryListEvent)));
    },
  };
}

function Shown() {
  const { theme, preference } = useTheme();
  return <p data-testid="shown">{`${preference}:${theme}`}</p>;
}

const renderSwitcher = () =>
  render(
    <ThemeProvider>
      <ThemeSwitcher />
      <Shown />
    </ThemeProvider>,
  );

const html = () => document.documentElement;

describe("ThemeProvider + ThemeSwitcher", () => {
  beforeEach(() => localStorage.clear());
  afterEach(() => {
    vi.unstubAllGlobals();
    delete html().dataset.theme;
  });

  it("follows the system by default", () => {
    const system = mockSystem(true);
    renderSwitcher();
    expect(screen.getByTestId("shown")).toHaveTextContent("system:dark");
    expect(html().dataset.theme).toBe("dark");
    expect(screen.getByRole("radio", { name: "System" })).toHaveAttribute("aria-checked", "true");

    // The phone switches to light: the app follows live.
    system.set(false);
    expect(html().dataset.theme).toBe("light");
  });

  it("saves the choice and restores it on the next visit", async () => {
    mockSystem(false);
    const user = userEvent.setup();
    const { unmount } = renderSwitcher();
    await user.click(screen.getByRole("radio", { name: "Dark" }));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe("dark");
    expect(html().dataset.theme).toBe("dark");
    unmount();

    renderSwitcher();
    expect(screen.getByTestId("shown")).toHaveTextContent("dark:dark");
    expect(screen.getByRole("radio", { name: "Dark" })).toHaveAttribute("aria-checked", "true");
  });

  it("ignores the system once light or dark is picked", async () => {
    const system = mockSystem(false);
    const user = userEvent.setup();
    renderSwitcher();
    await user.click(screen.getByRole("radio", { name: "Light" }));
    system.set(true);
    expect(html().dataset.theme).toBe("light");
    // Pressing the chosen one again keeps it (no empty choice).
    await user.click(screen.getByRole("radio", { name: "Light" }));
    expect(screen.getByTestId("shown")).toHaveTextContent("light:light");
  });

  it("stops listening to the system when unmounted", () => {
    const system = mockSystem(false);
    const { unmount } = renderSwitcher();
    expect(system.listeners.size).toBe(1);
    unmount();
    expect(system.listeners.size).toBe(0);
  });

  it("works without matchMedia (falls back to light)", () => {
    vi.stubGlobal("matchMedia", undefined);
    renderSwitcher();
    expect(html().dataset.theme).toBe("light");
  });

  it("useTheme outside the provider is an error", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Shown />)).toThrow(/ThemeProvider/);
  });
});

describe("ThemeScope", () => {
  it("puts its children in the given theme", () => {
    render(
      <ThemeScope theme="gym" className="p-2">
        <span>set</span>
      </ThemeScope>,
    );
    const scope = screen.getByText("set").parentElement!;
    expect(scope).toHaveAttribute("data-theme", "gym");
    expect(scope).toHaveClass("bg-bg", "text-text", "p-2");
  });
});
