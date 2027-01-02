import { useState, type FormEvent } from "react";
import { Button } from "../components/ui/button.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import {
  MAX_DRINK_ML,
  MAX_GOAL_ML,
  MIN_GOAL_ML,
  ml,
  waterProblem,
  type WaterDay,
} from "../data/water.ts";
import { parseDecimal } from "../lib/numbers.ts";
import { ErrorText } from "../lib/use-action.tsx";

/** The day's drinks, another amount, and the goal. */
export function WaterSheet({
  day: { drinks, total, goal },
  busy,
  error,
  onRemove,
  onSave,
  onClose,
}: {
  day: WaterDay;
  busy: boolean;
  error: string | undefined;
  onRemove: (id: string) => void;
  /** `amount` is a drink to add, if any. */
  onSave: (amount: number | undefined, goal: number | undefined) => void;
  onClose: () => void;
}) {
  const [amountText, setAmountText] = useState("");
  const [goalText, setGoalText] = useState(goal === undefined ? "" : String(goal));
  const [problem, setProblem] = useState<string>();

  function submit(e: FormEvent) {
    e.preventDefault();
    const typed = (text: string) => (text.trim() ? parseDecimal(text) : undefined);
    const amount = typed(amountText);
    const newGoal = typed(goalText);
    const wrong =
      (amount !== undefined && waterProblem("amount", amount, 1, MAX_DRINK_ML)) ||
      (newGoal !== undefined && waterProblem("goal", newGoal, MIN_GOAL_ML, MAX_GOAL_ML)) ||
      undefined;
    setProblem(wrong);
    if (!wrong) onSave(amount, newGoal);
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title="Water"
        description={goal === undefined ? `${ml(total)} so far.` : `${ml(total)} of ${ml(goal)}.`}
        footer={
          <Button type="submit" form="water-form" className="flex-1" disabled={busy}>
            Save
          </Button>
        }
      >
        <form id="water-form" noValidate onSubmit={submit} className="flex flex-col gap-4">
          <div className="grid grid-cols-2 gap-3">
            <div className="min-w-0">
              <Label htmlFor="water-amount">Add (ml)</Label>
              <Input
                id="water-amount"
                inputMode="numeric"
                autoComplete="off"
                className="tabular"
                value={amountText}
                onChange={(e) => setAmountText(e.target.value)}
              />
            </div>
            <div className="min-w-0">
              <Label htmlFor="water-goal">Goal for a day (ml)</Label>
              <Input
                id="water-goal"
                inputMode="numeric"
                autoComplete="off"
                className="tabular"
                value={goalText}
                onChange={(e) => setGoalText(e.target.value)}
              />
            </div>
          </div>
          <ErrorText>{problem ?? error}</ErrorText>
          {drinks.length > 0 && (
            <ul className="m-0 flex list-none flex-col p-0" aria-label="Drinks">
              {drinks.map((d, i) => (
                <li
                  key={d.id}
                  className="flex min-h-tap items-center justify-between border-t border-line"
                >
                  <span className="tabular">{ml(d.ml)}</span>
                  <Button
                    type="button"
                    variant="tertiary"
                    className="-mr-4"
                    aria-label={`Remove drink ${i + 1}, ${ml(d.ml)}`}
                    disabled={busy}
                    onClick={() => onRemove(d.id)}
                  >
                    Remove
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </form>
      </SheetContent>
    </Sheet>
  );
}
