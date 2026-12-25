import { act, render, renderHook, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ErrorText, useAction } from "./use-action.tsx";

afterEach(() => void vi.restoreAllMocks());

describe("useAction", () => {
  it("is busy while running, reports a failure and clears it on the next try", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { result } = renderHook(() => useAction());
    let fail!: (e: Error) => void;
    let done!: Promise<boolean>;
    act(() => {
      done = result.current.run(() => new Promise((_, reject) => (fail = reject)), "Not saved.");
    });
    expect(result.current.busy).toBe(true);
    await act(async () => {
      fail(new Error("disk full"));
      expect(await done).toBe(false);
    });
    expect(result.current).toMatchObject({ busy: false, error: "Not saved." });
    expect(log).toHaveBeenCalledOnce();

    await act(async () => {
      expect(await result.current.run(async () => {}, "Not saved.")).toBe(true);
    });
    expect(result.current.error).toBeUndefined();
  });
});

describe("ErrorText", () => {
  it("is an alert, and nothing without an error", () => {
    const { rerender } = render(<ErrorText />);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    rerender(<ErrorText>Not saved.</ErrorText>);
    expect(screen.getByRole("alert")).toHaveTextContent("Not saved.");
  });
});
