import { useSyncExternalStore } from "react";

/**
 * Installing the app (#41). Chrome and Edge announce that it's possible with
 * `beforeinstallprompt`, often before any page has rendered, so `watchInstall`
 * runs at startup and keeps the event for the install button. Safari and Firefox
 * have no such event: there the user follows steps in the browser's own menus.
 */

/** Not in TypeScript's DOM types: Chromium only. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

export type InstallState =
  /** Running as an installed app. */
  | "app"
  /** Installed just now from this browser tab. */
  | "installed"
  /** The browser can ask: `askToInstall` works. */
  | "ready"
  /** Only by hand, from the browser's menus. */
  | "manual";

let promptEvent: InstallPromptEvent | undefined;
let installed = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((listener) => listener());

/** Starts listening; returns a function that stops and forgets. */
export function watchInstall(): () => void {
  const onPrompt = (e: Event) => {
    // Keeps the browser from showing its own banner at a random moment.
    e.preventDefault();
    promptEvent = e as InstallPromptEvent;
    // Chrome only offers this while the app isn't installed (it may have been removed).
    installed = false;
    changed();
  };
  const onInstalled = () => {
    promptEvent = undefined;
    installed = true;
    changed();
  };
  window.addEventListener("beforeinstallprompt", onPrompt);
  window.addEventListener("appinstalled", onInstalled);
  return () => {
    window.removeEventListener("beforeinstallprompt", onPrompt);
    window.removeEventListener("appinstalled", onInstalled);
    promptEvent = undefined;
    installed = false;
  };
}

function isApp(): boolean {
  // iOS has its own flag as well as the standard media query.
  const ios = (navigator as { standalone?: boolean }).standalone === true;
  return ios || !!window.matchMedia?.("(display-mode: standalone)").matches;
}

function current(): InstallState {
  if (isApp()) return "app";
  if (installed) return "installed";
  return promptEvent ? "ready" : "manual";
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export const useInstall = (): InstallState => useSyncExternalStore(subscribe, current);

/** Opens the browser's install dialog. Each event can only be used once. */
export async function askToInstall(): Promise<void> {
  const event = promptEvent;
  promptEvent = undefined;
  try {
    await event?.prompt();
  } finally {
    changed();
  }
}

export type Platform = "ios" | "mac-safari" | "other";

type Device = Pick<Navigator, "userAgent" | "maxTouchPoints">;

/** Which steps to show. */
export function platformOf({ userAgent, maxTouchPoints }: Device = navigator): Platform {
  if (/iPhone|iPad|iPod/.test(userAgent)) return "ios";
  if (!userAgent.includes("Macintosh")) return "other";
  // iPads say they're a Mac; only they have a touch screen.
  if (maxTouchPoints > 1) return "ios";
  return /Safari/.test(userAgent) && !/Chrome|Firefox/.test(userAgent) ? "mac-safari" : "other";
}
