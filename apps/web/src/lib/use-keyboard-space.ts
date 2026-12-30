import { useEffect, useState, type RefObject } from "react";

/** Smaller differences are the browser's own bars sliding in and out. */
const KEYBOARD_MIN = 100;

export interface KeyboardSpace {
  /** How much of the page's bottom the on-screen keyboard covers, in px. */
  covered: number;
  /** The height left above it. */
  visible: number;
}

/**
 * Phones draw the keyboard over the page without telling the layout: anything fixed to
 * the bottom ends up behind it. `cover` is an element filling the page (a sheet's
 * backdrop); undefined while there's no keyboard.
 */
export function useKeyboardSpace(cover: RefObject<HTMLElement | null>): KeyboardSpace | undefined {
  const [space, setSpace] = useState<KeyboardSpace>();
  useEffect(() => {
    const viewport = window.visualViewport;
    if (!viewport) return;
    const measure = () => {
      const { top = 0, bottom = 0 } = cover.current?.getBoundingClientRect() ?? {};
      const visible = Math.round(viewport.height);
      // To show a field, phones also slide the view down the page. Most report that as
      // `offsetTop` only; on iPhones an element's own position has moved as well.
      const slid = Math.max(viewport.offsetTop, -top);
      const covered = Math.max(0, Math.round(bottom - top - slid - viewport.height));
      // Zoomed in, the visible part is small without any keyboard.
      if (viewport.scale > 1.01 || bottom - top - visible < KEYBOARD_MIN) setSpace(undefined);
      else
        setSpace((was) =>
          was?.covered === covered && was.visible === visible ? was : { covered, visible },
        );
    };
    measure();
    viewport.addEventListener("resize", measure);
    viewport.addEventListener("scroll", measure);
    return () => {
      viewport.removeEventListener("resize", measure);
      viewport.removeEventListener("scroll", measure);
    };
  }, [cover]);
  return space;
}
