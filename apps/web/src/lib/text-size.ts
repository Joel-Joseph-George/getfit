/**
 * Follows the phone's text size setting (#102). The type scale in styles.css is
 * multiplied by `--text-scale`: 1 at the phone's normal setting.
 */

/** The size of Apple's body text at the normal setting. */
const APPLE_BODY_PX = 17;
const SMALLEST = 0.85;
/** The iPhone's slider ends at 1.35. Past this, numbers no longer fit side by side. */
const LARGEST = 1.4;

/**
 * What the phone asks for. iPhones only tell through the size of Apple's own font,
 * Android through a CSS variable; elsewhere it's 1.
 */
export function measureTextScale(doc: Document): number {
  // Only iPhones and iPads know this one. A Mac has Apple's font too, but in another size.
  const iphone = CSS.supports("-webkit-touch-callout", "none");
  const probe = doc.createElement("div");
  probe.style.cssText =
    "position:absolute;visibility:hidden;font:-apple-system-body;width:calc(100px * env(preferred-text-scale, 1))";
  doc.documentElement.append(probe);
  const { width, fontSize } = getComputedStyle(probe);
  const scale = iphone ? parseFloat(fontSize) / APPLE_BODY_PX : parseFloat(width) / 100;
  probe.remove();
  return Number.isFinite(scale) ? Math.min(LARGEST, Math.max(SMALLEST, scale)) : 1;
}

/** Sets the scale now and whenever the app comes back: the setting is changed outside it. */
export function followTextSize(doc: Document = document): () => void {
  const apply = () => {
    if (doc.visibilityState === "visible")
      doc.documentElement.style.setProperty("--text-scale", String(measureTextScale(doc)));
  };
  apply();
  doc.addEventListener("visibilitychange", apply);
  return () => doc.removeEventListener("visibilitychange", apply);
}
