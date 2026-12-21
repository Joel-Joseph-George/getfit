import { act, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { useWakeLock } from "./wake-lock.ts";

function Probe({ nav, doc }: { nav: object; doc: Document }) {
  return <p>{useWakeLock(nav, doc)}</p>;
}

/** A fake wake lock: hands out sentinels that can be released from outside. */
function fakeWakeLock(fail = false) {
  const sentinels: { release: ReturnType<typeof vi.fn>; fire: () => void }[] = [];
  const request = vi.fn(async () => {
    if (fail) throw new Error("NotAllowedError");
    let onRelease = () => {};
    const s = {
      release: vi.fn(async () => {}),
      addEventListener: (_: string, fn: () => void) => void (onRelease = fn),
      fire: () => onRelease(),
    };
    sentinels.push(s);
    return s;
  });
  return { nav: { wakeLock: { request } }, request, sentinels };
}

describe("useWakeLock", () => {
  it("says when the browser has no wake lock", () => {
    render(<Probe nav={{}} doc={document} />);
    expect(screen.getByText("unsupported")).toBeInTheDocument();
  });

  it("keeps the screen on, asks again when the page shows, and releases on unmount", async () => {
    const { nav, request, sentinels } = fakeWakeLock();
    const view = render(<Probe nav={nav} doc={document} />);
    expect(await screen.findByText("on")).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith("screen");

    // The browser drops the lock (tab hidden), then the page shows again.
    act(() => sentinels[0]!.fire());
    expect(await screen.findByText("off")).toBeInTheDocument();
    await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
    expect(await screen.findByText("on")).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(2);

    view.unmount();
    expect(sentinels[1]!.release).toHaveBeenCalled();
  });

  it("is off when the request is refused, and skips hidden pages", async () => {
    const refused = fakeWakeLock(true);
    render(<Probe nav={refused.nav} doc={document} />);
    expect(await screen.findByText("off")).toBeInTheDocument();

    const hidden = fakeWakeLock();
    const doc = { visibilityState: "hidden", addEventListener() {}, removeEventListener() {} };
    render(<Probe nav={hidden.nav} doc={doc as unknown as Document} />);
    expect(hidden.request).not.toHaveBeenCalled();
  });

  it("lets go of a lock granted after unmount", async () => {
    const { nav, sentinels } = fakeWakeLock();
    const view = render(<Probe nav={nav} doc={document} />);
    view.unmount();
    await act(async () => {});
    expect(sentinels[0]!.release).toHaveBeenCalled();
  });
});
