import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { showGoogleButton } from "./google.ts";

/** How the button is drawn in real browsers is in e2e/sign-in.spec.ts; jsdom has no sizes. */

const drawn: Record<string, string>[] = [];
let width: number;
let resized: () => void;
let parent: HTMLElement;
let page: AbortController;

beforeEach(() => {
  drawn.length = 0;
  width = 328;
  page = new AbortController();
  parent = document.createElement("div");
  vi.spyOn(parent, "clientWidth", "get").mockImplementation(() => width);
  vi.stubGlobal("google", {
    accounts: {
      id: {
        initialize: () => {},
        renderButton(place: HTMLElement, options: Record<string, string>) {
          drawn.push(options);
          place.append(document.createElement("iframe"));
        },
      },
    },
  });
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(listener: () => void) {
        resized = listener;
      }
      observe() {}
      disconnect() {
        resized = () => {};
      }
    },
  );
  // Google's script "loads" as soon as it's added.
  vi.spyOn(document.head, "append").mockImplementation((script) =>
    queueMicrotask(() => (script as HTMLScriptElement).onload!(new Event("load"))),
  );
});
afterEach(() => {
  page.abort();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const start = () => Promise.resolve({ clientId: "c", nonce: "n" });
const show = () => showGoogleButton(parent, start(), () => {}, page.signal);

it("shows the button once its frame has a size, and draws it again for a new width", async () => {
  const shown = show();
  await vi.waitFor(() => expect(drawn).toHaveLength(1));
  expect(drawn[0]).toMatchObject({ width: "328", locale: "en" });
  expect(parent.style.visibility).toBe("hidden");
  const frame = parent.querySelector("iframe")!;
  vi.spyOn(frame, "offsetHeight", "get").mockReturnValue(44);
  frame.style.height = "44px";
  await shown;
  expect(parent.style.visibility).toBe("");

  resized(); // The same width: nothing to do.
  expect(drawn).toHaveLength(1);
  width = 900;
  resized();
  expect(drawn[1]).toMatchObject({ width: "400" }); // Google's widest.
  expect(parent.querySelectorAll("iframe")).toHaveLength(1);
  page.abort();
  width = 300;
  resized();
  expect(drawn).toHaveLength(2);
});

it("doesn't wait forever for Google's frame", async () => {
  vi.useFakeTimers();
  const shown = show();
  await vi.advanceTimersByTimeAsync(3000);
  expect(parent.style.visibility).toBe("hidden");
  await vi.advanceTimersByTimeAsync(2000);
  await shown;
  expect(parent.style.visibility).toBe("");
});

it("draws nothing when the page is gone already", async () => {
  page.abort();
  await show();
  expect(drawn).toEqual([]);
});
