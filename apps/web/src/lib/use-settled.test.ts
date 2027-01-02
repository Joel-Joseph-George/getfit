import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useSettled } from "./use-settled.ts";

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

const wait = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

it("waits until everything is ready", () => {
  const { result, rerender } = renderHook(({ ready }) => useSettled(ready), {
    initialProps: { ready: false },
  });
  wait(400);
  expect(result.current).toBe(false);
  rerender({ ready: true });
  expect(result.current).toBe(true);
});

it("doesn't wait forever for a part that never comes", () => {
  const { result } = renderHook(() => useSettled(false));
  wait(499);
  expect(result.current).toBe(false);
  wait(1);
  expect(result.current).toBe(true);
});
