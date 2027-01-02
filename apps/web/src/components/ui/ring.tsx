import { useId, type ReactNode } from "react";
import { cn } from "../../lib/utils.ts";
import { barParts } from "./bar.tsx";

const RADIUS = 44;
/** Slanted lines over the whole ring, 4 apart. */
const STRIPES = Array.from({ length: 51 }, (_, i) => `M0 ${i * 4} ${i * 4} 0`).join("");

/** An arc from `from` to `from + size`, both as fractions of the ring. */
const arc = (from: number, size: number) => ({
  pathLength: 1,
  strokeDasharray: `${size} 1`,
  strokeDashoffset: -from,
});

/**
 * The day ring: a yellow arc on the `track` colour, starting at the top. Over
 * the goal, the ring stands for the whole amount and the extra part is hatched
 * grey, like a Bar. Use on dark panels. The middle shows `children`.
 */
export function Ring({
  value,
  goal,
  label,
  children,
  className,
}: {
  value: number;
  goal: number;
  label: string;
  children: ReactNode;
  className?: string;
}) {
  const hatch = useId();
  const { fill, over } = barParts(value, goal);
  return (
    <div data-slot="ring" className={cn("relative size-32 shrink-0", className)}>
      <svg
        viewBox="0 0 100 100"
        role="img"
        aria-label={label}
        className="block size-full -rotate-90"
        fill="none"
        strokeWidth={9}
      >
        <circle cx="50" cy="50" r={RADIUS} className="stroke-track" />
        {fill > 0 && (
          <circle cx="50" cy="50" r={RADIUS} className="stroke-signal" {...arc(0, fill)} />
        )}
        {over > 0 && (
          <>
            {/* Lines cut to the arc, not a <pattern>: WebKit draws those differently each time. */}
            <mask id={hatch} maskUnits="userSpaceOnUse" x="0" y="0" width="100" height="100">
              <circle
                data-testid="ring-over"
                cx="50"
                cy="50"
                r={RADIUS}
                stroke="#fff"
                {...arc(fill, over)}
              />
            </mask>
            <path d={STRIPES} stroke="#8f8f89" strokeWidth="1.4" mask={`url(#${hatch})`} />
          </>
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children}
      </div>
    </div>
  );
}
