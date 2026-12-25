/** A typed decimal ("12.5", "12,5"); NaN when it's empty or not a number. */
export const parseDecimal = (text: string): number =>
  text.trim() === "" ? NaN : Number(text.trim().replace(",", "."));

export const round2 = (n: number) => Math.round(n * 100) / 100;
