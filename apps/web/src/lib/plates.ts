/**
 * Which plates go on a barbell (#102). The bar's weight and the plates there are differ by
 * gym, so both can be changed; they're kept on this device.
 */

export const PLATES_KEY = "gritleaf.plates";

/** In kg. */
export const BARS = [20, 15, 10] as const;
export const PLATES = [25, 20, 15, 10, 5, 2.5, 1.25] as const;

export interface PlateSetup {
  bar: number;
  /** The plates the gym has, heaviest first. */
  plates: number[];
}

const DEFAULTS: PlateSetup = { bar: 20, plates: [...PLATES] };

type PlateStorage = Pick<Storage, "getItem" | "setItem">;

/** What's stored; anything unreadable falls back to the defaults. */
export function readPlates(storage: PlateStorage | undefined): PlateSetup {
  try {
    const raw = JSON.parse(storage?.getItem(PLATES_KEY) ?? "{}") as Partial<PlateSetup> | null;
    const { bar, plates } = raw ?? {};
    return {
      bar: BARS.find((b) => b === bar) ?? DEFAULTS.bar,
      plates: Array.isArray(plates) ? PLATES.filter((p) => plates.includes(p)) : DEFAULTS.plates,
    };
  } catch {
    // Storage can throw (private mode, blocked cookies), or hold something else.
    return DEFAULTS;
  }
}

export function savePlates(storage: PlateStorage | undefined, setup: PlateSetup): void {
  try {
    storage?.setItem(PLATES_KEY, JSON.stringify(setup));
  } catch {
    // Not saved; it still works for this visit.
  }
}

/** Every plate is a whole number of these, so the sums below are exact. */
const UNIT_KG = 0.25;

export interface Loading {
  /** On each side, heaviest first. */
  side: number[];
  /** What bar and plates weigh: less than asked for when the plates can't make it. */
  total_kg: number;
}

/**
 * The fewest plates per side for a weight, or for the nearest one below it.
 * Undefined when it's less than the bar.
 */
export function loadBar(weight_kg: number, { bar, plates }: PlateSetup): Loading | undefined {
  if (weight_kg < bar) return undefined;
  const target = Math.floor((weight_kg - bar) / 2 / UNIT_KG + 1e-6);
  // best[n]: the fewest plates that make n units. Always taking the heaviest plate that
  // fits isn't enough: without a 5, 20 kg is 10 + 10, not 15 and 5 short.
  const best: (number[] | undefined)[] = [[]];
  for (let n = 1; n <= target; n++)
    for (const plate of plates) {
      const rest = best[n - plate / UNIT_KG];
      if (rest && rest.length + 1 < (best[n]?.length ?? Infinity)) best[n] = [plate, ...rest];
    }
  let made = target;
  while (!best[made]) made--;
  return {
    side: [...best[made]!].sort((a, b) => b - a),
    total_kg: bar + 2 * made * UNIT_KG,
  };
}
