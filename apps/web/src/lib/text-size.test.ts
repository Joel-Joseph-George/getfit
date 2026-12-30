import { afterEach, describe, expect, it, vi } from "vitest";
import { followTextSize, measureTextScale } from "./text-size.ts";

/** What the phone's browser works out for the probe. */
function phone({ fontSize = "16px", width = "100px", iphone = false }) {
  vi.spyOn(window, "getComputedStyle").mockReturnValue({ fontSize, width } as CSSStyleDeclaration);
  vi.stubGlobal("CSS", { supports: () => iphone });
}
const scale = () => document.documentElement.style.getPropertyValue("--text-scale");

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("style");
});

describe("measureTextScale", () => {
  it("reads an iPhone's setting from the size of Apple's font", () => {
    phone({ iphone: true, fontSize: "17px" });
    expect(measureTextScale(document)).toBe(1);
    phone({ iphone: true, fontSize: "21px" });
    expect(measureTextScale(document)).toBeCloseTo(21 / 17, 5);
  });

  it("reads Android's from its CSS variable", () => {
    phone({ width: "115px" });
    expect(measureTextScale(document)).toBe(1.15);
  });

  it("stays within what the screens can show", () => {
    phone({ iphone: true, fontSize: "53px" });
    expect(measureTextScale(document)).toBe(1.4);
    phone({ iphone: true, fontSize: "10px" });
    expect(measureTextScale(document)).toBe(0.85);
  });

  it("is 1 on a computer, or when the browser doesn't tell", () => {
    phone({ fontSize: "13px" }); // A Mac.
    expect(measureTextScale(document)).toBe(1);
    phone({ width: "auto" });
    expect(measureTextScale(document)).toBe(1);
  });

  it("leaves nothing behind in the page", () => {
    phone({});
    const before = document.documentElement.innerHTML;
    measureTextScale(document);
    expect(document.documentElement.innerHTML).toBe(before);
  });
});

describe("followTextSize", () => {
  it("measures at the start and again on coming back", () => {
    phone({ width: "100px" });
    const stop = followTextSize(document);
    expect(scale()).toBe("1");
    phone({ width: "130px" });
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(scale()).toBe("1");
    visibility.mockReturnValue("visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(scale()).toBe("1.3");
    stop();
    phone({ width: "100px" });
    document.dispatchEvent(new Event("visibilitychange"));
    expect(scale()).toBe("1.3");
  });
});
