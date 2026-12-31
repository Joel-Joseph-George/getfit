import { cn } from "../../lib/utils.ts";

/** How much of the bar is filled, and how much is "over", as fractions of the track. */
export function barParts(value: number, goal: number): { fill: number; over: number } {
  if (!(goal > 0) || !(value > 0)) return { fill: 0, over: 0 };
  if (value <= goal) return { fill: value / goal, over: 0 };
  // Over the goal: the track now stands for `value`; the last part is hatched.
  return { fill: goal / value, over: (value - goal) / value };
}

/**
 * Bar: a plain element, as it's in the first download, which slow phones wait for. 6 px, 4 px in tiles, 8 px in tables. The track is
 * `line` and the fill `ink` (`track` / `text` on dark). An amount over the goal
 * is drawn as grey hatching at the end, never red.
 */
export function Bar({
  value,
  goal,
  size = "md",
  met = false,
  label,
  className,
}: {
  value: number;
  goal: number;
  size?: "sm" | "md" | "lg";
  /** Goal met: the fill turns yellow (macro tiles). Use on dark panels only. */
  met?: boolean;
  label: string;
  className?: string;
}) {
  const { fill, over } = barParts(value, goal);
  return (
    <div
      role="progressbar"
      data-slot="bar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={goal > 0 ? goal : 1}
      aria-valuenow={Math.max(0, Math.min(value, goal))}
      aria-valuetext={`${value} of ${goal}`}
      className={cn(
        "relative flex w-full overflow-hidden bg-track",
        size === "sm" ? "h-1" : size === "lg" ? "h-2" : "h-1.5",
        className,
      )}
    >
      <div
        className={cn("h-full", met ? "bg-signal" : "bg-fill")}
        style={{ width: `${fill * 100}%` }}
      />
      {over > 0 && (
        <span data-testid="bar-over" className="hatch h-full" style={{ width: `${over * 100}%` }} />
      )}
    </div>
  );
}
