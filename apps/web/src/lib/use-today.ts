import { useSyncExternalStore } from "react";
import { isoDate } from "./dates.ts";

const CHECK_MS = 60_000;

/** Midnight passes while the app is open, or while a phone keeps it asleep for days. */
function subscribe(onChange: () => void) {
  const timer = setInterval(onChange, CHECK_MS);
  document.addEventListener("visibilitychange", onChange);
  window.addEventListener("pageshow", onChange);
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onChange);
    window.removeEventListener("pageshow", onChange);
  };
}

/** Today's date, which changes by itself when the day does. */
export const useToday = (now: () => Date = () => new Date()): string =>
  useSyncExternalStore(subscribe, () => isoDate(now()));
