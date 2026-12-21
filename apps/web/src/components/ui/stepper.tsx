import { cn } from "../../lib/utils.ts";
import { Button } from "./button.tsx";

/** Next value after a − or + press, kept inside [min, max] and free of float noise. */
export function stepValue(value: number, delta: number, min: number, max: number): number {
  const next = Math.round((value + delta) * 1000) / 1000;
  return Math.min(max, Math.max(min, next));
}

/**
 * − value + stepper (serving amount, calorie goal, Gym mode kg and reps).
 * In Gym mode the buttons grow to 56 px with the `tap` token.
 */
export function Stepper({
  label,
  value,
  onChange,
  step = 1,
  min = 0,
  max = Number.MAX_SAFE_INTEGER,
  unit,
  format = String,
  className,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  step?: number;
  min?: number;
  max?: number;
  unit?: string;
  format?: (value: number) => string;
  className?: string;
}) {
  return (
    <div
      role="group"
      aria-label={label}
      data-slot="stepper"
      className={cn("flex items-center justify-between gap-2", className)}
    >
      <Button
        variant="secondary"
        size="icon"
        aria-label={`Less ${label}`}
        disabled={value <= min}
        onClick={() => onChange(stepValue(value, -step, min, max))}
      >
        −
      </Button>
      <output aria-live="polite" className="text-center">
        <span className="tabular font-head text-hero font-bold leading-none gym:text-hero-lg">
          {format(value)}
        </span>
        {unit && <span className="ml-1 text-body text-muted">{unit}</span>}
      </output>
      <Button
        variant="secondary"
        size="icon"
        aria-label={`More ${label}`}
        disabled={value >= max}
        onClick={() => onChange(stepValue(value, step, min, max))}
      >
        +
      </Button>
    </div>
  );
}
