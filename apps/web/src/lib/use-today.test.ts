import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useToday } from "./use-today.ts";

beforeEach(() => void vi.useFakeTimers({ now: new Date(2026, 11, 25, 23, 59, 30) }));
afterEach(() => void vi.useRealTimers());

it("turns to the next day at midnight, while the app is open", () => {
  const { result } = renderHook(() => useToday());
  expect(result.current).toBe("2026-12-25");
  act(() => void vi.advanceTimersByTime(60_000));
  expect(result.current).toBe("2026-12-26");
});

it("is right as soon as a phone wakes the app up, and stops when the page closes", () => {
  const { result, unmount } = renderHook(() => useToday());
  // Asleep: the time went on, but no timer ran.
  vi.setSystemTime(new Date(2026, 11, 28, 8));
  expect(result.current).toBe("2026-12-25");
  act(() => void document.dispatchEvent(new Event("visibilitychange")));
  expect(result.current).toBe("2026-12-28");
  unmount();
  expect(vi.getTimerCount()).toBe(0);
});
