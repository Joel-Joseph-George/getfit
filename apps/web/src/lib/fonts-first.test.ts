import { afterEach, expect, it, vi } from "vitest";
import { fontsFirst } from "./fonts-first.ts";

afterEach(() => void vi.useRealTimers());

it("gets every font the first screen uses, when the app is saved on the device", async () => {
  const load = vi.fn(() => Promise.resolve([]));
  await fontsFirst({ load }, true);
  expect(load).toHaveBeenCalledTimes(3);
});

it("doesn't hold up a first visit, or a browser without the feature", async () => {
  const load = vi.fn(() => Promise.resolve([]));
  await fontsFirst({ load }, false);
  expect(load).not.toHaveBeenCalled();
  await fontsFirst(undefined, true);
});

it("goes on without a font that fails or takes too long", async () => {
  await fontsFirst({ load: () => Promise.reject(new Error("gone")) }, true);
  vi.useFakeTimers();
  const started = fontsFirst({ load: () => new Promise(() => {}) }, true);
  await vi.advanceTimersByTimeAsync(200);
  await started;
});
