import { vi } from "vitest";

/**
 * Pretends the window is a laptop's. Returns a function that makes it narrow or wide
 * again. Undo with `vi.unstubAllGlobals()`.
 */
export function stubWideWindow(): (wide: boolean) => void {
  let wide = true;
  const listeners = new Set<() => void>();
  vi.stubGlobal("matchMedia", (query: string) => ({
    get matches() {
      return query === "(min-width: 1024px)" && wide;
    },
    addEventListener: (_: string, f: () => void) => listeners.add(f),
    removeEventListener: (_: string, f: () => void) => listeners.delete(f),
  }));
  return (next) => {
    wide = next;
    listeners.forEach((f) => f());
  };
}
