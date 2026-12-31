import { useSyncExternalStore } from "react";
import type { GritleafDB } from "./db.ts";

/**
 * A version with a new table can only open the database once every tab with the old
 * version has let go of it. They do so by themselves, except the ones a phone has put
 * to sleep: then opening waits until the user closes them. Safari doesn't report that
 * (no "blocked" event, as the sleeping tab never answers), so this goes by the time.
 */
export const SLOW_MS = 3000;

let slow = false;
const listeners = new Set<() => void>();
const set = (value: boolean) => {
  slow = value;
  for (const listener of listeners) listener();
};

/** Opens the database, and keeps track of whether that takes too long. */
export async function openAhead(db: GritleafDB, slowAfter = SLOW_MS): Promise<void> {
  const timer = setTimeout(() => set(true), slowAfter);
  try {
    await db.open();
  } catch (cause) {
    // The page that reads from it tells the user.
    console.error("Opening the database failed", cause);
  } finally {
    clearTimeout(timer);
    set(false);
  }
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

export const useSlowDb = (): boolean => useSyncExternalStore(subscribe, () => slow);
