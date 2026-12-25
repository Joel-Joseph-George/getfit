import { Button } from "../components/ui/button.tsx";
import type { Suggestion } from "../data/suggest.ts";
import { formatKg } from "../data/workouts.ts";
import { plural } from "./workout-common.tsx";

/** "Try 62.5 kg × 8. You did 8 reps in every set last time." with a button to fill it in (#51). */
export function SuggestionLine({
  suggestion: { weight_kg, reps, why },
  onUse,
}: {
  suggestion: Suggestion;
  /** Left out while a warm-up is next: the suggestion is for the sets after it. */
  onUse?: (() => void) | undefined;
}) {
  const what = weight_kg > 0 ? `${formatKg(weight_kg)} kg × ${reps}` : plural(reps, "rep");
  return (
    <div className="flex items-center justify-between gap-3 border-l-4 border-text pl-3">
      <p className="m-0" data-testid="suggestion">
        Try <strong className="tabular">{what}</strong>. <span className="text-muted">{why}</span>
      </p>
      {onUse && (
        <Button variant="secondary" size="sm" onClick={onUse} aria-label={`Use ${what}`}>
          Use
        </Button>
      )}
    </div>
  );
}
