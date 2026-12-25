import { SignedOutError } from "../auth/session.ts";
import { OtherAccountError } from "./sync.ts";

/**
 * When to sync (#39): at the start, when the app comes back into view or online,
 * shortly after a change, and every few minutes. After a failure it waits longer
 * each time. Knows nothing about what a sync does.
 */

export type SyncState = "idle" | "syncing" | "offline" | "failed" | "signed-out" | "other-account";
export interface SyncStatus {
  state: SyncState;
  /** When the last sync finished. */
  syncedAt?: Date;
}

export const EVERY_MS = 5 * 60_000;
/** Lets a few quick changes go out together. */
export const AFTER_CHANGE_MS = 2_000;
const FIRST_RETRY_MS = 5_000;

/** 5 s, 10 s, 20 s… up to the normal interval. */
export const retryDelay = (failures: number): number =>
  Math.min(EVERY_MS, FIRST_RETRY_MS * 2 ** (failures - 1));

/** One tab at a time, where the browser can arrange that: waits for a running sync to end. */
export function alone(run: () => Promise<void>): Promise<void> {
  const locks = globalThis.navigator?.locks as LockManager | undefined;
  return locks ? locks.request("gritleaf-sync", run) : run();
}

export function createSyncRunner(sync: () => Promise<void>, now = () => new Date()) {
  let status: SyncStatus = { state: "idle" };
  let failures = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let running = false;
  /** Asked for while a sync was running: what it already read may be out of date. */
  let again = false;
  let started = false;
  const listeners = new Set<() => void>();

  function setStatus(state: SyncState, syncedAt = status.syncedAt) {
    status = { state, ...(syncedAt ? { syncedAt } : {}) };
    listeners.forEach((listener) => listener());
  }

  function schedule(ms: number) {
    clearTimeout(timer);
    if (started) timer = setTimeout(() => void run(), ms);
  }

  async function run(): Promise<void> {
    if (!started) return;
    if (running) {
      again = true;
      return;
    }
    clearTimeout(timer);
    // Coming back online starts it again.
    if (!navigator.onLine) return setStatus("offline");
    running = true;
    again = false;
    setStatus("syncing");
    let next: number | undefined = EVERY_MS;
    try {
      await alone(sync);
      failures = 0;
      setStatus("idle", now());
      if (again) next = 0;
    } catch (cause) {
      if (cause instanceof SignedOutError || cause instanceof OtherAccountError) {
        // Only the user can change this.
        next = undefined;
        setStatus(cause instanceof SignedOutError ? "signed-out" : "other-account");
      } else {
        console.error("Sync failed", cause);
        failures += 1;
        next = retryDelay(failures);
        setStatus(navigator.onLine ? "failed" : "offline");
      }
    } finally {
      running = false;
    }
    if (next !== undefined) schedule(next);
  }

  const onVisible = () => {
    if (document.visibilityState === "visible") void run();
  };
  const onOnline = () => void run();
  const onOffline = () => setStatus("offline");

  return {
    start() {
      if (started) return;
      started = true;
      document.addEventListener("visibilitychange", onVisible);
      window.addEventListener("online", onOnline);
      window.addEventListener("offline", onOffline);
      void run();
    },
    stop() {
      started = false;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    },
    /** Something was logged. While syncs are failing, the next try is already planned. */
    changed() {
      if (running) again = true;
      else if (failures === 0 && status.state === "idle") schedule(AFTER_CHANGE_MS);
    },
    /** For `useSyncExternalStore`. */
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    getStatus: () => status,
  };
}
