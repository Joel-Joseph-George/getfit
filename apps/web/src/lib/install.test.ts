import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { askToInstall, platformOf, useInstall, watchInstall } from "./install.ts";

let stop: () => void;
beforeEach(() => {
  stop = watchInstall();
});
afterEach(() => {
  stop();
  vi.unstubAllGlobals();
});

function offer(prompt = vi.fn(() => Promise.resolve())) {
  const event = Object.assign(new Event("beforeinstallprompt", { cancelable: true }), { prompt });
  act(() => void window.dispatchEvent(event));
  return { event, prompt };
}

describe("useInstall", () => {
  it("offers the browser's prompt once, then waits for a new one", async () => {
    const { result } = renderHook(() => useInstall());
    expect(result.current).toBe("manual");
    const { event, prompt } = offer();
    expect(event.defaultPrevented).toBe(true);
    expect(result.current).toBe("ready");
    await act(askToInstall);
    expect(prompt).toHaveBeenCalledOnce();
    expect(result.current).toBe("manual");
    await askToInstall(); // nothing to ask: no error
    expect(prompt).toHaveBeenCalledOnce();
  });

  it("knows when it has been installed, and removed again", () => {
    const { result } = renderHook(() => useInstall());
    offer();
    act(() => void window.dispatchEvent(new Event("appinstalled")));
    expect(result.current).toBe("installed");
    offer();
    expect(result.current).toBe("ready");
  });

  it("goes back to the steps when the prompt fails", async () => {
    const { result } = renderHook(() => useInstall());
    offer(vi.fn(() => Promise.reject(new Error("no"))));
    await act(() => expect(askToInstall()).rejects.toThrow("no"));
    expect(result.current).toBe("manual");
  });

  it("knows when it runs as the installed app", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    expect(renderHook(() => useInstall()).result.current).toBe("app");
  });
});

describe("platformOf", () => {
  const of = (userAgent: string, maxTouchPoints = 0) => platformOf({ userAgent, maxTouchPoints });
  const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15";
  it("tells iPhone, iPad, Safari on a Mac and the rest apart", () => {
    expect(of("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1", 5)).toBe(
      "ios",
    );
    expect(of(`${MAC} Version/18.0 Safari/605.1.15`, 5)).toBe("ios"); // iPad
    expect(of(`${MAC} Version/18.0 Safari/605.1.15`)).toBe("mac-safari");
    expect(of(`${MAC} Chrome/140.0.0.0 Safari/537.36`)).toBe("other");
    expect(of("Mozilla/5.0 (Linux; Android 16) Chrome/140.0.0.0 Mobile Safari/537.36", 5)).toBe(
      "other",
    );
  });
});
