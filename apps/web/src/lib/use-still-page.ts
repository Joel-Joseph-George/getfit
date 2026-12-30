import { useLayoutEffect } from "react";

/**
 * Holds the page still on touch screens while something lies over it. To show a field
 * above its keyboard, an iPhone scrolls the page behind a sheet, even one that mustn't
 * scroll, and the sheet's own place goes wrong with it. A fixed page can't be scrolled.
 */
export function useStillPage() {
  useLayoutEffect(() => {
    const { style } = document.body;
    if (!window.matchMedia?.("(pointer: coarse)").matches || style.position === "fixed") return;
    const top = window.scrollY;
    const { href } = window.location;
    // Important, because Radix's own scroll lock insists on "relative".
    style.setProperty("position", "fixed", "important");
    Object.assign(style, { top: `${-top}px`, width: "100%" });
    return () => {
      Object.assign(style, { position: "", top: "", width: "" });
      // Another page (after "Delete template") starts at its own place.
      if (window.location.href === href) window.scrollTo(0, top);
    };
  }, []);
}
