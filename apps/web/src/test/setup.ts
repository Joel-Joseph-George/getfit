import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

// jsdom answers media queries for a window of 1024 px, which gets the laptop layout. Tests
// are for the phone (no query matches) unless they stub matchMedia themselves.
Object.defineProperty(window, "matchMedia", {
  value: undefined,
  writable: true,
  configurable: true,
});

afterEach(() => cleanup());
import "fake-indexeddb/auto";
