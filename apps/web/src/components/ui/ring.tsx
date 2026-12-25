import { useId, type ReactNode } from "react";
import { cn } from "../../lib/utils.ts";
import { barParts } from "./bar.tsx";

const RADIUS = 44;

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
        <pattern id={hatch} width="4" height="4" patternUnits="userSpaceOnUse">
          <path d="M0 4 4 0M-1 1 1-1M3 5 5 3" stroke="#8f8f89" strokeWidth="1.4" />
        </pattern>
        <circle cx="50" cy="50" r={RADIUS} className="stroke-track" />
        {fill > 0 && (
          <circle cx="50" cy="50" r={RADIUS} className="stroke-signal" {...arc(0, fill)} />
        )}
        {over > 0 && (
          <circle
            data-testid="ring-over"
            cx="50"
            cy="50"
            r={RADIUS}
            stroke={`url(#${hatch})`}
            {...arc(fill, over)}
          />
        )}
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {children}
      </div>
    </div>
  );
}
