/** Energy (kcal) implied by macronutrients using Atwater factors (4/4/9, fibre 2). */
export function kcalFromMacros(proteinG: number, carbsG: number, fatG: number, fibreG = 0): number {
  return proteinG * 4 + carbsG * 4 + fatG * 9 + fibreG * 2;
}

/**
 * True when a stated kcal value is within `tolerance` (fraction) of the value
 * implied by its macros. Sources differ on whether fibre counts towards
 * energy (USDA: yes, 2 kcal/g; IFCT: no), so either convention is accepted.
 * Used by catalog validation to flag suspicious rows.
 */
export function kcalIsConsistent(
  kcal: number,
  macros: { proteinG: number; carbsG: number; fatG: number; fibreG?: number | undefined },
  tolerance = 0.15,
): boolean {
  const { proteinG, carbsG, fatG, fibreG = 0 } = macros;
  const within = (implied: number) =>
    implied === 0 ? kcal === 0 : Math.abs(kcal - implied) / implied <= tolerance;
  return (
    within(kcalFromMacros(proteinG, carbsG, fatG)) ||
    within(kcalFromMacros(proteinG, carbsG, fatG, fibreG))
  );
}
