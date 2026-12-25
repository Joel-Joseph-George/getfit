import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SignedOutError } from "../auth/session.ts";
import { AFTER_CHANGE_MS, createSyncRunner, EVERY_MS, retryDelay } from "./sync-runner.ts";
import { OtherAccountError } from "./sync.ts";

let online = true;
let runner: ReturnType<typeof createSyncRunner>;
const sync = vi.fn<() => Promise<void>>();

beforeEach(() => {
  vi.useFakeTimers();
  online = true;
  vi.spyOn(navigator, "onLine", "get").mockImplementation(() => online);
  vi.spyOn(console, "error").mockImplementation(() => {});
  sync.mockReset().mockResolvedValue();
  runner = createSyncRunner(sync);
});
afterEach(() => {
  runner.stop();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const settle = () => vi.advanceTimersByTimeAsync(0);
const state = () => runner.getStatus().state;

describe("createSyncRunner", () => {
  it("syncs at the start, then at every interval", async () => {
    const seen: string[] = [];
    runner.subscribe(() => seen.push(state()));
    runner.start();
    runner.start();
    await settle();
    expect(seen).toEqual(["syncing", "idle"]);
    expect(runner.getStatus().syncedAt).toEqual(new Date());
    await vi.advanceTimersByTimeAsync(EVERY_MS);
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it("syncs when the app comes back into view, or online", async () => {
    runner.start();
    await settle();
    document.dispatchEvent(new Event("visibilitychange"));
    await settle();
    expect(sync).toHaveBeenCalledTimes(2);
    online = false;
    window.dispatchEvent(new Event("offline"));
    expect(state()).toBe("offline");
    await vi.advanceTimersByTimeAsync(EVERY_MS);
    expect(sync).toHaveBeenCalledTimes(2);
    online = true;
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(sync).toHaveBeenCalledTimes(3);
    expect(state()).toBe("idle");
  });

  it("sends a few quick changes together", async () => {
    runner.start();
    await settle();
    for (let i = 0; i < 3; i++) {
      runner.changed();
      await vi.advanceTimersByTimeAsync(AFTER_CHANGE_MS / 2);
    }
    expect(sync).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(AFTER_CHANGE_MS);
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it("goes again after a change during a sync, never two at once", async () => {
    let finish = () => {};
    sync.mockImplementationOnce(() => new Promise((done) => (finish = done)));
    runner.start();
    await settle();
    runner.changed();
    window.dispatchEvent(new Event("online"));
    await settle();
    expect(sync).toHaveBeenCalledTimes(1);
    finish();
    await settle();
    expect(sync).toHaveBeenCalledTimes(2);
  });

  it("waits longer after each failure, and a change doesn't hurry it", async () => {
    expect([1, 2, 3, 20].map(retryDelay)).toEqual([5_000, 10_000, 20_000, EVERY_MS]);
    sync.mockRejectedValue(new Error("503"));
    runner.start();
    await settle();
    expect(state()).toBe("failed");
    runner.changed();
    await vi.advanceTimersByTimeAsync(4_999);
    expect(sync).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sync).toHaveBeenCalledTimes(2);
    sync.mockResolvedValue();
    await vi.advanceTimersByTimeAsync(10_000);
    expect(state()).toBe("idle");
  });

  it("stops trying when signed out", async () => {
    sync.mockRejectedValue(new SignedOutError());
    runner.start();
    await settle();
    expect(state()).toBe("signed-out");
    await vi.advanceTimersByTimeAsync(EVERY_MS * 3);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("stops trying when this device has another account's data", async () => {
    sync.mockRejectedValue(new OtherAccountError());
    runner.start();
    await settle();
    expect(state()).toBe("other-account");
    await vi.advanceTimersByTimeAsync(EVERY_MS * 3);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("does nothing once stopped", async () => {
    const stopListening = runner.subscribe(() => {
      throw new Error("still listening");
    });
    stopListening();
    runner.start();
    await settle();
    runner.stop();
    window.dispatchEvent(new Event("online"));
    await vi.advanceTimersByTimeAsync(EVERY_MS);
    expect(sync).toHaveBeenCalledTimes(1);
  });

  it("takes turns with other tabs", async () => {
    const request = vi.fn((_name: string, run: () => Promise<void>) => run());
    vi.stubGlobal("navigator", { onLine: true, locks: { request } });
    runner.start();
    await settle();
    expect(request).toHaveBeenCalledWith("gritleaf-sync", expect.any(Function));
    expect(sync).toHaveBeenCalledOnce();
  });
});
