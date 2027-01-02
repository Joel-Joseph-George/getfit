import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from "react";
import { Bar } from "../components/ui/bar.tsx";
import { Button } from "../components/ui/button.tsx";
import { Card, CardTitle } from "../components/ui/card.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import type { GritleafDB } from "../data/db.ts";
import {
  createWater,
  MAX_DRINK_ML,
  MAX_GOAL_ML,
  MIN_GOAL_ML,
  ml,
  waterProblem,
  type WaterDay,
} from "../data/water.ts";
import { parseDecimal } from "../lib/numbers.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";

/** Water on the food diary (#102): one tap adds a glass, the sheet has the rest. */

const NOT_SAVED = "That wasn't saved. Try again.";

export function WaterCard({
  db,
  date,
  loading = null,
}: {
  db: GritleafDB;
  date: string;
  /** Keeps its place until it knows what was drunk. */
  loading?: ReactNode;
}) {
  const store = useMemo(() => createWater(db), [db]);
  const [day, setDay] = useState<WaterDay | "error">();
  const [open, setOpen] = useState(false);
  const { run, error, busy } = useAction();

  const load = useCallback(async () => setDay(await store.day(date)), [store, date]);
  useEffect(() => {
    load().catch((cause: unknown) => {
      console.error("Loading water failed", cause);
      setDay("error");
    });
  }, [load]);

  if (day === "error") return <ErrorText>Couldn't load your water. Reload to try again.</ErrorText>;
  if (!day) return loading;

  const { total, goal, glass } = day;
  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action();
      await load();
    }, NOT_SAVED);

  return (
    <Card role="group" aria-label="Water" className="py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <CardTitle>Water</CardTitle>
          {/* Big enough for a thumb without making the card taller. */}
          <button
            type="button"
            className="-my-3 -mr-4 cursor-pointer py-3 pr-4 text-left text-secondary text-text underline underline-offset-4"
            onClick={() => setOpen(true)}
          >
            {goal === undefined ? "Amounts and goal" : "Change"}
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="tabular" data-testid="water-total" aria-live="polite">
            <strong className="font-head text-row-lg">{total.toLocaleString("en-GB")}</strong>{" "}
            <span className="text-muted">{goal === undefined ? "ml" : `/ ${ml(goal)}`}</span>
          </span>
          <Button
            variant="secondary"
            className="px-3"
            aria-label={`+${glass} ml of water`}
            // Never disabled: two quick taps are two glasses.
            onClick={() => void change(() => store.add(date, glass))}
          >
            +{glass}
          </Button>
        </div>
      </div>
      {goal !== undefined && (
        <Bar className="mt-2" value={total} goal={goal} label="Water for the day" />
      )}
      {!open && <ErrorText>{error}</ErrorText>}
      {open && (
        <WaterSheet
          day={day}
          busy={busy}
          error={error}
          onRemove={(id) => void change(() => store.remove(id))}
          onSave={(amount, newGoal) =>
            void change(() => store.save(date, amount, newGoal)).then(
              (saved) => saved && setOpen(false),
            )
          }
          onClose={() => setOpen(false)}
        />
      )}
    </Card>
  );
}

function WaterSheet({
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
