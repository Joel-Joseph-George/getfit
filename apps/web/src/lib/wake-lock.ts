import { useEffect, useState } from "react";

/** "on" while the screen is kept awake, "off" if the browser refused, "unsupported" if it can't. */
export type WakeLockState = "on" | "off" | "unsupported";

interface Sentinel {
  release(): Promise<void>;
  addEventListener(type: "release", listener: () => void): void;
}
interface WakeLockNavigator {
  wakeLock?: { request(type: "screen"): Promise<Sentinel> };
}

/**
 * Keeps the screen on while mounted (Screen Wake Lock API). Browsers drop the
 * lock when the tab is hidden, so it's asked for again when the page shows.
 */
export function useWakeLock(
  nav: WakeLockNavigator = globalThis.navigator as WakeLockNavigator,
  doc: Document = globalThis.document,
): WakeLockState {
  const supported = !!nav?.wakeLock;
  const [state, setState] = useState<WakeLockState>(supported ? "off" : "unsupported");

  useEffect(() => {
    const api = nav?.wakeLock;
    if (!api) return;
    let live = true;
    let sentinel: Sentinel | undefined;

    async function acquire() {
      if (doc.visibilityState !== "visible") return;
      try {
        const s = await api!.request("screen");
        if (!live) return void s.release();
        sentinel = s;
        setState("on");
        s.addEventListener("release", () => live && setState("off"));
      } catch {
        // Refused (battery saver, not allowed): the screen may sleep.
        if (live) setState("off");
      }
    }
    const onVisible = () => void acquire();

    void acquire();
    doc.addEventListener("visibilitychange", onVisible);
    return () => {
      live = false;
      doc.removeEventListener("visibilitychange", onVisible);
      void sentinel?.release();
    };
  }, [nav, doc]);

  return state;
}
