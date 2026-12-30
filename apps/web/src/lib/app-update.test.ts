import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CHECK_EVERY_MS,
  checkOnReturn,
  reloadOnNewVersion,
  useUpdateOnNewPage,
  watchUse,
  whenNothingIsLost,
} from "./app-update.ts";

let stop: () => void;
beforeEach(() => {
  stop = watchUse();
});
afterEach(() => stop());

const openPage = () =>
  renderHook(({ path }) => useUpdateOnNewPage(path), { initialProps: { path: "/food" } });

describe("when the app may reload", () => {
  it("is at once while the page hasn't been touched", () => {
    const reload = vi.fn();
    whenNothingIsLost(reload);
    expect(reload).toHaveBeenCalledOnce();
  });

  it.each(["pointerdown", "keydown", "input"])("is on the next page after a %s", (type) => {
    const { rerender } = openPage();
    window.dispatchEvent(new Event(type));
    const [first, reload] = [vi.fn(), vi.fn()];
    whenNothingIsLost(first);
    whenNothingIsLost(reload);
    rerender({ path: "/food" });
    expect(reload).not.toHaveBeenCalled();
    rerender({ path: "/gym" });
    expect(reload).toHaveBeenCalledOnce();
    expect(first).not.toHaveBeenCalled();
    rerender({ path: "/progress" });
    expect(reload).toHaveBeenCalledOnce();
  });

  it("is at once again on a new page that hasn't been touched", () => {
    const { rerender } = openPage();
    window.dispatchEvent(new Event("input"));
    rerender({ path: "/gym" });
    const reload = vi.fn();
    whenNothingIsLost(reload);
    expect(reload).toHaveBeenCalledOnce();
  });
});

describe("reloadOnNewVersion", () => {
  function setup(controller: ServiceWorker | null) {
    const container = Object.assign(new EventTarget(), { controller });
    const reload = vi.fn();
    reloadOnNewVersion(container, reload);
    return { reload, takeOver: () => container.dispatchEvent(new Event("controllerchange")) };
  }

  it("ignores the first service worker, then reloads for a new one", () => {
    const { reload, takeOver } = setup(null);
    takeOver();
    expect(reload).not.toHaveBeenCalled();
    takeOver();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("waits when the page is in use", () => {
    const { reload, takeOver } = setup({} as ServiceWorker);
    const { rerender } = openPage();
    window.dispatchEvent(new Event("input"));
    takeOver();
    expect(reload).not.toHaveBeenCalled();
    rerender({ path: "/gym" });
    expect(reload).toHaveBeenCalledOnce();
  });

  it("does nothing in a browser without service workers", () => {
    expect(() => reloadOnNewVersion(undefined)).not.toThrow();
  });
});

describe("checkOnReturn", () => {
  const show = (state: DocumentVisibilityState) => {
    vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
    document.dispatchEvent(new Event("visibilitychange"));
  };
  let stop = () => {};
  afterEach(() => {
    stop();
    vi.restoreAllMocks();
  });

  it("looks for a new version on coming back, at most once an hour", () => {
    let time = 0;
    const update = vi.fn(() => Promise.resolve({} as ServiceWorkerRegistration));
    stop = checkOnReturn({ update }, () => time);
    show("visible"); // Just started: that was a check.
    time = CHECK_EVERY_MS;
    show("hidden");
    expect(update).not.toHaveBeenCalled();
    show("visible");
    show("visible");
    expect(update).toHaveBeenCalledTimes(1);
    time += CHECK_EVERY_MS;
    show("visible");
    expect(update).toHaveBeenCalledTimes(2);
    stop();
    time += CHECK_EVERY_MS;
    show("visible");
    expect(update).toHaveBeenCalledTimes(2);
  });

  it("looks again the next time when there was no connection", async () => {
    const update = vi.fn(() => Promise.reject(new TypeError("Failed to fetch")));
    let time = 0;
    stop = checkOnReturn({ update }, () => time);
    time = CHECK_EVERY_MS;
    show("visible");
    await Promise.resolve();
    await Promise.resolve();
    show("visible");
    expect(update).toHaveBeenCalledTimes(2);
  });
});
