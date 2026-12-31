import { useState, type FormEvent } from "react";
import { Button } from "../components/ui/button.tsx";
import { Input } from "../components/ui/input.tsx";
import { MAX_MEAL_NAME, MAX_MEALS, mealsProblem, spreadKcal } from "../data/meals.ts";
import type { EditedMeal } from "../data/meals.ts";
import { MIN_SLOT_KCAL, type SlotGoal } from "../lib/targets.ts";
import { ErrorText } from "../lib/use-action.tsx";

interface Row {
  key: number;
  was?: string;
  name: string;
  /** As typed. */
  kcal: string;
}

/** The banner is yellow in both themes, so its buttons are always dark on it. */
const ON_YELLOW = "border-on-signal text-on-signal";

const count = (n: number) => n.toLocaleString("en-IN");
const valid = (n: number) => Number.isInteger(n) && n >= MIN_SLOT_KCAL;

/** Rename, add, remove and reorder the day's meals, and share the day goal between them (#102). */
export function MealsEditor({
  initial,
  dayKcal,
  busy = false,
  onSave,
  onCancel,
}: {
  initial: readonly SlotGoal[];
  dayKcal: number;
  busy?: boolean;
  onSave: (meals: EditedMeal[], dayKcal: number) => void;
  onCancel: () => void;
}) {
  const [rows, setRows] = useState<Row[]>(() =>
    initial.map((s, key) => ({ key, was: s.name, name: s.name, kcal: String(s.kcal) })),
  );
  const [nextKey, setNextKey] = useState(initial.length);
  const [day, setDay] = useState(dayKcal);
  /** The meal whose calories were typed last: evening out leaves it alone. */
  const [typed, setTyped] = useState<number>();
  const [problem, setProblem] = useState<string>();

  const kcals = rows.map((r) => (r.kcal.trim() ? Number(r.kcal) : NaN));
  const filled = kcals.every(valid);
  const total = kcals.reduce((a, b) => a + b, 0);
  const diff = day - total;

  const change = (key: number, fields: Partial<Row>) => {
    setProblem(undefined);
    setRows((all) => all.map((r) => (r.key === key ? { ...r, ...fields } : r)));
  };
  const swapDown = (i: number) =>
    setRows((all) => [...all.slice(0, i), all[i + 1]!, all[i]!, ...all.slice(i + 2)]);

  function evenOut() {
    const keep = rows.findIndex((r) => r.key === typed);
    const next = spreadKcal(kcals, diff, keep);
    setRows((all) => all.map((r, i) => ({ ...r, kcal: String(next[i]) })));
  }

  function submit(e: FormEvent) {
    e.preventDefault();
    const meals = rows.map((r, i) => ({ was: r.was, name: r.name.trim(), kcal: kcals[i]! }));
    const wrong = mealsProblem(meals, day);
    setProblem(wrong);
    if (!wrong) onSave(meals, day);
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-3" noValidate>
      <p className="m-0">
        Your meals add up to{" "}
        <strong className="tabular">
          {filled ? count(total) : "–"} of {count(day)} kcal
        </strong>
        .
      </p>
      <ol className="m-0 list-none p-0" aria-label="Edit meals">
        {rows.map((r, i) => {
          const label = r.name.trim() || "new meal";
          return (
            <li key={r.key} className="flex flex-col gap-2 border-b border-line py-3">
              <Input
                aria-label={`Name of meal ${i + 1}`}
                autoComplete="off"
                maxLength={MAX_MEAL_NAME}
                placeholder="Name, like Brunch"
                // Only a meal that was just added starts without a name.
                autoFocus={r.was === undefined}
                value={r.name}
                onChange={(e) => change(r.key, { name: e.target.value })}
              />
              <div className="flex items-center gap-2">
                <Input
                  aria-label={`Calories for ${label}`}
                  inputMode="numeric"
                  autoComplete="off"
                  className="w-24 tabular"
                  value={r.kcal}
                  onChange={(e) => {
                    setTyped(r.key);
                    change(r.key, { kcal: e.target.value });
                  }}
                />
                <span aria-hidden="true" className="text-muted">
                  kcal
                </span>
                <div className="ml-auto flex">
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    className="no-underline"
                    aria-label={`Move ${label} up`}
                    disabled={i === 0}
                    onClick={() => swapDown(i - 1)}
                  >
                    ↑
                  </Button>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    className="no-underline"
                    aria-label={`Move ${label} down`}
                    disabled={i === rows.length - 1}
                    onClick={() => swapDown(i)}
                  >
                    ↓
                  </Button>
                  <Button
                    type="button"
                    variant="tertiary"
                    size="icon"
                    className="no-underline"
                    aria-label={`Remove ${label}`}
                    disabled={rows.length === 1}
                    onClick={() => {
                      setProblem(undefined);
                      setRows((all) => all.filter((x) => x.key !== r.key));
                    }}
                  >
                    ✕
                  </Button>
                </div>
              </div>
            </li>
          );
        })}
      </ol>
      {rows.length < MAX_MEALS && (
        <Button
          type="button"
          variant="secondary"
          className="self-start"
          onClick={() => {
            setProblem(undefined);
            setRows((all) => [...all, { key: nextKey, name: "", kcal: "" }]);
            setNextKey((k) => k + 1);
          }}
        >
          Add a meal
        </Button>
      )}
      <div role="status">
        {!filled ? (
          <p className="m-0 text-secondary text-muted">
            Give every meal at least {MIN_SLOT_KCAL} kcal, in whole numbers.
          </p>
        ) : (
          diff !== 0 && (
            <div className="flex flex-col gap-3 bg-signal p-3 text-on-signal">
              <p className="m-0 font-semibold">
                {diff > 0
                  ? `${count(diff)} kcal of your day isn't in a meal yet.`
                  : `Your meals are ${count(-diff)} kcal over your day goal.`}
              </p>
              <div className="flex flex-wrap gap-3">
                <Button type="button" variant="secondary" className={ON_YELLOW} onClick={evenOut}>
                  {diff > 0 ? "Share it out evenly" : "Take it off evenly"}
                </Button>
                {total >= 800 && total <= 10000 && (
                  <Button
                    type="button"
                    variant="secondary"
                    className={ON_YELLOW}
                    onClick={() => setDay(total)}
                  >
                    Make the day {count(total)}
                  </Button>
                )}
              </div>
            </div>
          )
        )}
      </div>
      <p className="m-0 text-secondary text-muted">
        Food you logged stays. It follows a meal you rename, and keeps the old name of one you
        remove.
      </p>
      <ErrorText>{problem}</ErrorText>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy || !filled || diff !== 0}>
          Save meals
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
