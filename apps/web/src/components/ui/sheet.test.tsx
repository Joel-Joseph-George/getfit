import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Checkbox, Input } from "./input.tsx";
import { Sheet, SheetContent } from "./sheet.tsx";

/** A phone screen of 800 px whose keyboard can slide in. */
class FakeViewport extends EventTarget {
  height = 800;
  offsetTop = 0;
  scale = 1;
  show(changes: Partial<Pick<FakeViewport, "height" | "offsetTop" | "scale">>) {
    Object.assign(this, changes);
    act(() => void this.dispatchEvent(new Event("resize")));
  }
}

function open() {
  const viewport = new FakeViewport();
  vi.stubGlobal("visualViewport", viewport);
  const place = (top: number) =>
    vi
      .spyOn(Element.prototype, "getBoundingClientRect")
      .mockReturnValue({ top, bottom: top + 800 } as DOMRect);
  place(0);
  const view = render(
    <Sheet open>
      <SheetContent title="Add exercise">
        <Input aria-label="Search" type="search" />
      </SheetContent>
    </Sheet>,
  );
  return { viewport, place, sheet: screen.getByRole("dialog"), view };
}

// jsdom has no layout to scroll.
const scrollIntoView = vi.fn();
Element.prototype.scrollIntoView = scrollIntoView;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  scrollIntoView.mockClear();
});

describe("a sheet on a phone", () => {
  it("sits on top of the keyboard and goes back down after it", () => {
    const { viewport, sheet } = open();
    expect(sheet.style.bottom).toBe("");
    viewport.show({ height: 500 });
    expect(sheet).toHaveStyle({ bottom: "300px", maxHeight: "488px" });
    expect(scrollIntoView).toHaveBeenCalledWith({ block: "nearest" });
    // Safari may also push the page up.
    viewport.show({ offsetTop: 100 });
    expect(sheet).toHaveStyle({ bottom: "200px", maxHeight: "488px" });
    // As far as the keyboard is tall: still not the whole screen's height.
    viewport.show({ offsetTop: 300 });
    expect(sheet).toHaveStyle({ bottom: "0px", maxHeight: "488px" });
    viewport.show({ height: 800, offsetTop: 0 });
    expect(sheet.style.bottom).toBe("");
  });

  it("fits above an iPhone's keyboard, where the page's position moves too", () => {
    const { viewport, sheet, place } = open();
    place(-168);
    viewport.show({ height: 500, offsetTop: 168 });
    expect(sheet).toHaveStyle({ bottom: "132px", maxHeight: "488px" });
  });

  it("stays put when only the browser's bars move or the page is zoomed", () => {
    const { viewport, sheet } = open();
    viewport.show({ height: 740 });
    expect(sheet.style.bottom).toBe("");
    viewport.show({ height: 400, scale: 2 });
    expect(sheet.style.bottom).toBe("");
  });

  it("holds the page behind it still on touch screens, and lets go after", () => {
    vi.stubGlobal("matchMedia", (query: string) => ({ matches: query === "(pointer: coarse)" }));
    const scrollTo = vi.fn();
    vi.stubGlobal("scrollTo", scrollTo);
    vi.stubGlobal("scrollY", 240);
    const { view } = open();
    expect(document.body).toHaveStyle({ position: "fixed", top: "-240px" });
    view.unmount();
    expect(document.body.style.position).toBe("");
    expect(scrollTo).toHaveBeenCalledWith(0, 240);
  });

  it("leaves the page alone with a mouse", () => {
    open();
    expect(document.body.style.position).toBe("");
  });

  it("stops listening when it closes", () => {
    const { viewport, view } = open();
    const remove = vi.spyOn(viewport, "removeEventListener");
    view.unmount();
    expect(remove).toHaveBeenCalledTimes(2);
  });
});

describe("Input", () => {
  it("keeps phones from correcting what you search for, but not other text", () => {
    render(
      <>
        <Input aria-label="Search" type="search" />
        <Input aria-label="Name" />
      </>,
    );
    const search = screen.getByLabelText("Search");
    expect(search).toHaveAttribute("autocorrect", "off");
    expect(search).toHaveAttribute("spellcheck", "false");
    expect(screen.getByLabelText("Name")).not.toHaveAttribute("autocorrect");
  });
});

describe("Checkbox", () => {
  it("is a real checkbox", () => {
    render(<Checkbox aria-label="Start in Gym mode" defaultChecked />);
    expect(screen.getByRole("checkbox", { name: "Start in Gym mode" })).toBeChecked();
  });
});

describe("number fields", () => {
  it("select their value on the first tap, and leave the cursor alone after it", async () => {
    const user = userEvent.setup();
    render(<Input aria-label="How much" inputMode="decimal" defaultValue="150" />);
    const input = screen.getByRole<HTMLInputElement>("textbox", { name: "How much" });
    await user.click(input);
    expect([input.selectionStart, input.selectionEnd]).toEqual([0, 3]);
    await user.keyboard("2");
    expect(input).toHaveValue("2");
    await user.click(input);
    await user.keyboard("5");
    expect(input).toHaveValue("25");
  });
});
