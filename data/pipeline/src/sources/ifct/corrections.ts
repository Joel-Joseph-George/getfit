/**
 * Documented fixes for source values that are clearly wrong. Each correction
 * says why, and the corrected food carries a `notes` field so the change is
 * visible in the catalog and the app.
 */

/** IFCT/FAO-style Atwater factors used when energy must be computed. */
export const energyFromMacros = (p: number, c: number, f: number, fibre = 0): number =>
  4 * p + 4 * c + 9 * f + 2 * fibre;

/** Food codes whose published energy contradicts their own macronutrients. */
export const ENERGY_CORRECTIONS: Readonly<Record<string, string>> = {
  N001: "Source energy (1605 kJ ≈ 384 kcal) is about twice what its own protein and fat give; every other poultry cut in IFCT matches its macros within 1%. Energy computed from macronutrients.",
};

export const ZERO_ENERGY_NOTE =
  "Source lists 0 kJ for this food; energy computed from macronutrients (4/4/9 kcal per g, fibre 2).";
