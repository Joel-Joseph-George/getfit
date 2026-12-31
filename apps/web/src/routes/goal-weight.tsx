import { useState, type FormEvent } from "react";
import { Link } from "@tanstack/react-router";
import { Bar } from "../components/ui/bar.tsx";
import { Button } from "../components/ui/button.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import {
  toShown,
  toStored,
  unitOf,
  valueProblem,
  type BodyStore,
  type Point,
} from "../data/body.ts";
import type { Profile } from "../data/db.ts";
import { caloriesFor, goalProblem, goalProgress, goalSince } from "../data/goal-weight.ts";
import { shortDate } from "../lib/dates.ts";
import { parseDecimal } from "../lib/numbers.ts";
import type { Goal } from "../lib/targets.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { LINK } from "./workout-common.tsx";

/** The goal weight on Progress › Body weight (#102): how far it is, and the sheet to set it. */

const CALORIES_FOR: Record<Goal, string> = {
  lose: "losing weight",
  maintain: "keeping your weight",
  gain: "gaining weight",
};

export function GoalWeight({
  profile,
  weight,
  today,
  onEdit,
}: {
  profile: Profile | undefined;
  weight: readonly Point[];
  today: string;
  onEdit: () => void;
}) {
  if (profile?.target_weight_kg === undefined) return null;
  const units = profile.units ?? "metric";
  const unit = unitOf("weight", units);
  const progress = goalProgress(profile, weight, units);
  const calories = progress && caloriesFor(profile, progress);
  const since = profile.target_weight_on;

  return (
    <div role="group" aria-label="Goal weight" className="border-t border-line pt-3">
      <div className="flex items-center justify-between gap-3">
        <p className="m-0">
          Goal{" "}
          <strong className="tabular font-head text-row-lg">
            {toShown(profile.target_weight_kg, "weight", units)}
          </strong>{" "}
          <span className="text-muted">{unit}</span>
        </p>
        <Button
          variant="tertiary"
          className="-my-2 -mr-4"
          aria-label="Edit goal weight"
          onClick={onEdit}
        >
          Edit
        </Button>
      </div>
      {progress && (
        <>
          {progress.start !== progress.target && (
            <Bar
              className="my-2"
              label="Way to your goal weight"
              value={wayDone(progress)}
              goal={Math.round(Math.abs(progress.target - progress.start) * 10) / 10}
            />
          )}
          <p className="m-0 text-secondary">
            <strong>{progress.reached ? "Goal reached" : `${progress.left} ${unit} to go`}</strong>
            {progress.change !== 0 && since && (
              <span className="text-muted">
                {" · "}
                {progress.change > 0 ? "+" : "−"}
                {Math.abs(progress.change)} {unit} since {shortDate(since, today)}
              </span>
            )}
          </p>
        </>
      )}
      {calories && (
        <p className="m-0 mt-1 text-secondary text-muted">
          Your calories are set for {CALORIES_FOR[calories]}.{" "}
          <Link to="/profile" className={`${LINK} inline-flex min-h-tap items-center`}>
            Change your targets
          </Link>
        </p>
      )}
    </div>
  );
}

/** How much of the way is behind them: nothing when they went the other way, all of it at most. */
function wayDone({ start, target, change }: { start: number; target: number; change: number }) {
  const forward = target > start ? change : -change;
  return Math.min(Math.max(0, forward), Math.round(Math.abs(target - start) * 10) / 10);
}

export function GoalWeightSheet({
  profile,
  weight,
  today,
  store,
  onClose,
  onSaved,
}: {
  profile: Profile | undefined;
  weight: readonly Point[];
  today: string;
  store: BodyStore;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { run, error, setError, busy } = useAction();
  const units = profile?.units ?? "metric";
  const old = profile?.target_weight_kg;
  const [saved] = useState(old === undefined ? "" : String(toShown(old, "weight", units)));
  const [text, setText] = useState(saved);

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!text.trim()) return setError("Enter your goal weight.");
    // Untouched, it keeps the stored value, not its rounded copy.
    if (text.trim() === saved) return onClose();
    const typed = parseDecimal(text);
    const kg = toStored(typed, "weight", units);
    const problem =
      valueProblem(typed, "weight", units) ?? goalProblem(kg, profile?.height_cm, weight, units);
    if (problem) return setError(problem);
    void run(async () => {
      await store.setGoalWeight({ kg, on: goalSince(profile, weight, kg, units, today) });
      await onSaved();
    }, "That wasn't saved. Try again.");
  }
  const remove = () =>
    void run(async () => {
      await store.setGoalWeight(undefined);
      await onSaved();
    }, "That wasn't removed. Try again.");

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title="Goal weight"
        description="Progress goes by your 7-day average, so one heavy day doesn't matter."
        footer={
          <>
            {old !== undefined && (
              <Button variant="secondary" className="flex-1" disabled={busy} onClick={remove}>
                Remove
              </Button>
            )}
            <Button type="submit" form="goal-weight" className="flex-[2]" disabled={busy}>
              Save
            </Button>
          </>
        }
      >
        <form id="goal-weight" className="flex flex-col gap-4" onSubmit={submit} noValidate>
          <div>
            <Label htmlFor="goal-weight-value">Goal weight ({unitOf("weight", units)})</Label>
            <Input
              id="goal-weight-value"
              inputMode="decimal"
              autoComplete="off"
              className="tabular"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <ErrorText>{error}</ErrorText>
        </form>
      </SheetContent>
    </Sheet>
  );
}
