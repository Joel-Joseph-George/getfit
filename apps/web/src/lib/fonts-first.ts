/** What the first screen is written in. */
const FONTS = ['400 1em "Barlow"', '600 1em "Barlow"', '700 1em "Barlow Condensed"'];

/**
 * Gets the fonts ready before the first screen is drawn: another font in between is wider,
 * so titles wrapped onto two lines and the page jumped. Only when the app is saved on this
 * device, where it takes a few milliseconds; a first visit shows text as soon as it can.
 */
export async function fontsFirst(
  fonts: Pick<FontFaceSet, "load"> | undefined = document.fonts,
  isSaved = !!navigator.serviceWorker?.controller,
  atMost = 200,
): Promise<void> {
  if (!fonts || !isSaved) return;
  await Promise.race([
    Promise.allSettled(FONTS.map((font) => fonts.load(font))),
    new Promise((resolve) => setTimeout(resolve, atMost)),
  ]);
}
