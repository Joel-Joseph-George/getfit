/** The maths behind the line charts (#31), kept apart from the drawing. */

/** Round-numbered ticks (steps of 1, 2 or 5 × 10ⁿ) that cover min…max. */
export function niceTicks(min: number, max: number, intervals = 3): number[] {
  // A flat line still needs some height: 1 either way, or 1% of a big number like steps.
  const middle = (min + max) / 2;
  const room = Math.max(1, middle / 100);
  const [lo, hi] = max - min < 1 ? [middle - room, middle + room] : [min, max];
  const rough = (hi - lo) / intervals;
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= rough)!;
  const first = Math.floor(lo / step + 1e-9);
  const last = Math.ceil(hi / step - 1e-9);
  return Array.from(
    { length: last - first + 1 },
    // Rounded, so 0.1 steps don't show as 77.30000000000001.
    (_, i) => Number(((first + i) * step).toPrecision(12)),
  );
}

/** Index of the position closest to `x`; the positions are in order. */
export function nearest(positions: readonly number[], x: number): number {
  return positions.reduce(
    (best, p, i) => (Math.abs(p - x) < Math.abs(positions[best]! - x) ? i : best),
    0,
  );
}
