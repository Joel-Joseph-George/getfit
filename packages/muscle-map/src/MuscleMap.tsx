import { useId } from "react";
import { defaultName, drawnMuscles, heatLevel, levelOf, shapes, viewBox } from "./map.ts";
import type { View } from "./types.ts";

interface Common {
  view: View;
  /** Display names by muscle id (from the catalog). Missing ids fall back to a readable id. */
  names?: Readonly<Record<string, string>>;
  className?: string;
}

/** Exercise diagram: primary and secondary muscles. */
interface HighlightProps extends Common {
  primary?: readonly string[];
  secondary?: readonly string[];
  heat?: never;
}

/** Heat map: a value per muscle (e.g. sets this week). Shades are relative to the largest value. */
interface HeatProps extends Common {
  heat: Readonly<Record<string, number>>;
  primary?: never;
  secondary?: never;
}

export type MuscleMapProps = HighlightProps | HeatProps;

/**
 * Colours come from CSS custom properties so the app's themes (light, dark, gym) can
 * restyle the map without props: --mm-base, --mm-primary, --mm-secondary, --mm-heat-1…4.
 */
const FILL = {
  none: "var(--mm-base, #d4d4d8)",
  primary: "var(--mm-primary, #e11d48)",
  secondary: "var(--mm-secondary, #fda4af)",
  heat: [
    "var(--mm-base, #d4d4d8)",
    "var(--mm-heat-1, #fecdd3)",
    "var(--mm-heat-2, #fb7185)",
    "var(--mm-heat-3, #e11d48)",
    "var(--mm-heat-4, #881337)",
  ],
} as const;

const VIEW_NAME: Record<View, string> = { front: "Front view", back: "Back view" };

export function MuscleMap(props: MuscleMapProps) {
  const titleId = useId();
  const { view, names = {}, className } = props;
  const name = (id: string) => names[id] ?? defaultName(id);
  const drawn = drawnMuscles(view);
  const list = (ids: readonly string[]) => ids.filter((m) => drawn.has(m)).map(name);

  let fillFor: (muscle: string | null) => { fill: string; level: string };
  let summary: string;

  if (props.heat) {
    const heat = props.heat;
    const max = Math.max(0, ...Object.values(heat).filter(Number.isFinite));
    fillFor = (muscle) => {
      const level = muscle ? heatLevel(heat[muscle] ?? 0, max) : 0;
      return { fill: FILL.heat[level], level: `heat-${level}` };
    };
    const worked = [...drawn]
      .map((m) => [m, heat[m] ?? 0] as const)
      .filter(([, v]) => heatLevel(v, max) > 0)
      .sort((a, b) => b[1] - a[1]);
    summary = worked.length
      ? worked.map(([m, v]) => `${name(m)}: ${v}`).join(", ")
      : "No muscles worked";
  } else {
    const primary = new Set(props.primary ?? []);
    const secondary = new Set(props.secondary ?? []);
    fillFor = (muscle) => {
      const level = levelOf(muscle, primary, secondary);
      return { fill: FILL[level], level };
    };
    const p = list([...primary]);
    const s = list([...secondary].filter((m) => !primary.has(m)));
    const parts = [
      p.length && `Primary: ${p.join(", ")}`,
      s.length && `Secondary: ${s.join(", ")}`,
    ];
    summary = parts.filter(Boolean).join(". ") || "No muscles highlighted";
  }

  return (
    <svg
      role="img"
      aria-labelledby={titleId}
      viewBox={viewBox(view)}
      className={className}
      data-view={view}
    >
      <title id={titleId}>{`${VIEW_NAME[view]}. ${summary}.`}</title>
      {shapes(view).map((shape, i) => {
        const { fill, level } = fillFor(shape.muscle);
        return (
          <path
            key={i}
            d={shape.d}
            style={{ fill }}
            data-muscle={shape.muscle ?? undefined}
            data-level={shape.muscle ? level : undefined}
          />
        );
      })}
    </svg>
  );
}
