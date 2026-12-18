/** Energy (kcal) implied by macronutrients using Atwater factors (4/4/9). */
export function kcalFromMacros(proteinG: number, carbsG: number, fatG: number): number {
  return proteinG * 4 + carbsG * 4 + fatG * 9;
}

/**
 * True when a stated kcal value is within `tolerance` (fraction) of the value
 * implied by its macros. Used by catalog spot-checks to flag suspicious rows.
 */
export function kcalIsConsistent(
  kcal: number,
  proteinG: number,
  carbsG: number,
  fatG: number,
  tolerance = 0.15,
): boolean {
  const implied = kcalFromMacros(proteinG, carbsG, fatG);
  if (implied === 0) return kcal === 0;
  return Math.abs(kcal - implied) / implied <= tolerance;
}
