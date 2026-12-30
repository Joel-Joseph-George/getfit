import { useEffect, useRef } from "react";

/**
 * When to switch to a new version of the app. Switching reloads the page, which
 * would wipe a half-filled form, so it waits for a moment when there's nothing to
 * lose: at once if the page hasn't been touched, else when the user opens another
 * page. Until then the old version keeps working, offline too.
 */

let touched = false;
let waiting: (() => void) | undefined;

const TOUCHES = ["pointerdown", "keydown", "input"] as const;
const touch = () => {
  touched = true;
};

/** Starts noticing whether the page is in use; returns a function that stops and forgets. */
export function watchUse(): () => void {
  for (const type of TOUCHES) window.addEventListener(type, touch, true);
  return () => {
    for (const type of TOUCHES) window.removeEventListener(type, touch, true);
    touched = false;
    waiting = undefined;
  };
}

/** Has the user touched the page on screen? Then it may hold something half typed. */
export const isInUse = (): boolean => touched;

/** Runs `reload` at the next moment when nothing is lost. The last one asked for counts. */
export function whenNothingIsLost(reload: () => void): void {
  if (touched) waiting = reload;
  else reload();
}

/** Tells this module that another page opened: what was typed on the last one is done with. */
export function useUpdateOnNewPage(path: string): void {
  const last = useRef(path);
  useEffect(() => {
    if (last.current === path) return;
    last.current = path;
    touched = false;
    const reload = waiting;
    waiting = undefined;
    reload?.();
  }, [path]);
}

/**
 * Reloads once a new version has taken over, because this page asked for it or
 * because another tab did. The very first service worker taking over is no update.
 */
export function reloadOnNewVersion(
  container:
    | Pick<ServiceWorkerContainer, "controller" | "addEventListener">
    | undefined = navigator.serviceWorker,
  reload: () => void = () => window.location.reload(),
): void {
  if (!container) return;
  let hadOne = !!container.controller;
  container.addEventListener("controllerchange", () => {
    if (hadOne) whenNothingIsLost(reload);
    hadOne = true;
  });
}

export const CHECK_EVERY_MS = 60 * 60_000;

/**
 * Looks for a new version when the app comes back into view, at most once an hour.
 * The browser itself only looks when the app starts, and a phone can keep it open in
 * the background for days. Returns a function that stops.
 */
export function checkOnReturn(
  registration: Pick<ServiceWorkerRegistration, "update">,
  now: () => number = Date.now,
): () => void {
  let last = now(); // The start was a check.
  const check = () => {
    if (document.visibilityState !== "visible" || now() - last < CHECK_EVERY_MS) return;
    const before = last;
    last = now();
    registration.update().catch(() => {
      last = before; // No connection, most likely: look again next time.
    });
  };
  document.addEventListener("visibilitychange", check);
  return () => document.removeEventListener("visibilitychange", check);
}
