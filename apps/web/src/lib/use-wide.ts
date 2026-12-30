import { useSyncExternalStore } from "react";

/** From here on there's room for the laptop layout (#105). */
const WIDE = "(min-width: 1024px)";

function subscribe(onChange: () => void) {
  const query = window.matchMedia?.(WIDE);
  query?.addEventListener("change", onChange);
  return () => query?.removeEventListener("change", onChange);
}

/** Is the window wide enough for the laptop layout? Follows resizing. */
export const useWide = () =>
  useSyncExternalStore(subscribe, () => !!window.matchMedia?.(WIDE).matches);
