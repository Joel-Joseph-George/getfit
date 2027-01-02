import { renderHook, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { usePart } from "./use-part.ts";

const Part = () => "a component";

it("gives the part once it's loaded, and loads nothing that isn't needed", async () => {
  const load = vi.fn(() => Promise.resolve(Part));
  const { result, rerender } = renderHook(({ on }) => usePart(on ? load : undefined), {
    initialProps: { on: false },
  });
  expect(load).not.toHaveBeenCalled();
  rerender({ on: true });
  expect(result.current).toBeUndefined();
  await waitFor(() => expect(result.current).toBe(Part));
  rerender({ on: true });
  expect(load).toHaveBeenCalledTimes(1);
});

it("hands a failed download to the page's error screen", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  const load = () => Promise.reject(new Error("offline"));
  let problem: unknown;
  renderHook(() => {
    try {
      return usePart(load);
    } catch (cause) {
      problem = cause;
    }
  });
  await waitFor(() => expect(problem).toEqual(new Error("offline")));
  vi.restoreAllMocks();
});
