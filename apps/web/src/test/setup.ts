import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { clsx, type ClassValue } from "clsx";
import { extendTailwindMerge } from "tailwind-merge";
import { afterEach, vi } from "vitest";

// jsdom answers media queries for a window of 1024 px, which gets the laptop layout. Tests
// are for the phone (no query matches) unless they stub matchMedia themselves.
Object.defineProperty(window, "matchMedia", {
  value: undefined,
  writable: true,
  configurable: true,
});

// The app ships a short list of the Tailwind classes that replace each other. Whatever a
// test puts on screen must come out as with tailwind-merge's full list.
vi.mock("../lib/utils.ts", async (original) => {
  const real = await original<typeof import("../lib/utils.ts")>();
  const full = extendTailwindMerge({
    extend: { classGroups: { "font-size": [{ text: real.FONT_SIZES }] } },
  });
  return {
    ...real,
    cn: (...inputs: ClassValue[]) => {
      const short = real.cn(...inputs);
      const expected = full(clsx(inputs));
      if (short !== expected) {
        throw new Error(
          `src/lib/utils.ts misses a Tailwind class.\nFull list: ${expected}\nOurs:      ${short}`,
        );
      }
      return short;
    },
  };
});

afterEach(() => cleanup());
import "fake-indexeddb/auto";
