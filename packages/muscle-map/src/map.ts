import { BACK, FRONT, VIEW_BOX } from "./body-data.ts";
import type { BodyShape, View } from "./types.ts";

export type Level = "primary" | "secondary" | "none";

/** Heat buckets: 0 = not worked, 4 = most worked. */
export type HeatLevel = 0 | 1 | 2 | 3 | 4;

const SHAPES: Record<View, readonly BodyShape[]> = { front: FRONT, back: BACK };

export const VIEWS: readonly View[] = ["front", "back"];

export function viewBox(view: View): string {
  return VIEW_BOX[view];
}

export function shapes(view: View): readonly BodyShape[] {
  return SHAPES[view];
}

/** Every muscle id the drawing can highlight, per view. */
export function drawnMuscles(view: View): ReadonlySet<string> {
  return new Set(SHAPES[view].flatMap((s) => (s.muscle ? [s.muscle] : [])));
}

/** The views that show at least one of these muscles, front first. */
export function viewsFor(muscles: Iterable<string>): View[] {
  const wanted = new Set(muscles);
  return VIEWS.filter((v) => [...drawnMuscles(v)].some((m) => wanted.has(m)));
}

/** Ids the drawing doesn't know (a typo or a muscle added to the catalog later). */
export function unknownMuscles(muscles: Iterable<string>): string[] {
  const known = new Set([...drawnMuscles("front"), ...drawnMuscles("back")]);
  return [...new Set(muscles)].filter((m) => !known.has(m));
}

/** Primary wins when a muscle is listed as both. */
export function levelOf(
  muscle: string | null,
  primary: ReadonlySet<string>,
  secondary: ReadonlySet<string>,
): Level {
  if (!muscle) return "none";
  if (primary.has(muscle)) return "primary";
  if (secondary.has(muscle)) return "secondary";
  return "none";
}

/**
 * Bucket a muscle's value (e.g. sets this week) against the highest value shown.
 * Anything above zero is at least level 1, so a muscle worked once is still visible.
 * Negative, NaN and infinite values count as 0.
 */
export function heatLevel(value: number, max: number): HeatLevel {
  if (!Number.isFinite(value) || !Number.isFinite(max) || value <= 0 || max <= 0) return 0;
  const ratio = Math.min(value / max, 1);
  return Math.max(1, Math.ceil(ratio * 4)) as HeatLevel;
}

/** "muscle:lower-back" → "Lower back" when no name is supplied. */
export function defaultName(id: string): string {
  const slug = id.replace(/^muscle:/, "").replace(/-/g, " ");
  return slug.charAt(0).toUpperCase() + slug.slice(1);
}
