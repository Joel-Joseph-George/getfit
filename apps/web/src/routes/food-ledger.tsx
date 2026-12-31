import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { Card, CardTitle } from "../components/ui/card.tsx";
import { Chevron } from "../components/ui/chevron.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import type { FoodLog } from "../data/db.ts";
import { weekSummary, type DayTotal, type FoodDiary } from "../data/food-log.ts";
import { formatAmount, sumMacros, type Macros } from "../data/foods.ts";
import { addDays, dayName, fullDate, shortDay } from "../lib/dates.ts";
import { ErrorText } from "../lib/use-action.tsx";
import { cn } from "../lib/utils.ts";
import { canSkip, DayPanel, kcal, type Meal } from "./food-common.tsx";
import { LINK } from "./workout-common.tsx";

/**
 * The food diary on a laptop (#105, "Ledger"): the day as one table, meal by meal,
 * beside the ring and the last seven days. Phones show the same day as cards.
 */

const HEAD = "px-3 py-2 text-secondary font-medium text-muted";
const CELL = "border-t border-line px-3 py-1";
const NUMBER = "tabular text-right font-head";

export function FoodLedger({
  diary,
  date,
  today,
  meals,
  logs,
  goals,
  usualKcal,
  error,
  onEdit,
  onSkip,
  busy,
  water,
}: {
  diary: FoodDiary;
  date: string;
  today: string;
  meals: Meal[];
  /** Everything logged on `date`. */
  logs: FoodLog[];
  /** This day's goals, without the meals skipped. */
  goals: Macros | undefined;
  /** The goal of a day with nothing skipped. */
  usualKcal: number | undefined;
  error: string | undefined;
  onEdit: (log: FoodLog) => void;
  onSkip: (meal: Meal) => void;
  busy: boolean;
  water: ReactNode;
}) {
  // Today itself is the default, so its links carry no date.
  const day = (d: string) => (d === today ? {} : { date: d });
  const next = nextMeal(meals);
  const title = dayName(date, today);

  return (
    <div className="ledger flex flex-col gap-4">
      <div className="flex items-end justify-between gap-4">
        <div>
          {title !== fullDate(date) && (
            <p className="m-0 text-secondary text-muted">{fullDate(date)}</p>
          )}
          <h2 className="m-0 font-head text-title-lg font-bold uppercase">{title}</h2>
        </div>
        <nav className="flex gap-2" aria-label="Day">
          <Button asChild variant="secondary">
            <Link to="/food" search={day(addDays(date, -1))}>
              <Chevron to="left" />
              <span className="sr-only">Day before: </span>
              {shortDay(addDays(date, -1))}
            </Link>
          </Button>
          {date < today && (
            <Button asChild variant="secondary">
              <Link to="/food" search={day(addDays(date, 1))}>
                <span className="sr-only">Day after: </span>
                {shortDay(addDays(date, 1))}
                <Chevron />
              </Link>
            </Button>
          )}
          <Button asChild variant="secondary">
            <Link to="/food/week" search={day(date)}>
              Week view
            </Link>
          </Button>
        </nav>
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)_300px] items-start gap-6">
        <div className="flex flex-col gap-4">
          <SearchBox search={{ ...day(date), ...(next ? { meal: next } : {}) }} />
          <ErrorText>{error}</ErrorText>
          <table className="w-full border-collapse border border-line bg-surface">
            <caption className="sr-only">Food logged, meal by meal</caption>
            <thead>
              <tr>
                <th scope="col" className={cn(HEAD, "text-left")}>
                  Food
                </th>
                <th scope="col" className={cn(HEAD, "text-right")}>
                  Amount
                </th>
                <th scope="col" className={cn(HEAD, "text-right")}>
                  kcal
                </th>
                <th scope="col" className={cn(HEAD, "w-24")}>
                  <span className="sr-only">Change</span>
                </th>
              </tr>
            </thead>
            {meals.map((m) => (
              <MealRows
                key={m.name}
                meal={m}
                next={m.name === next}
                onEdit={onEdit}
                onSkip={onSkip}
                busy={busy}
              />
            ))}
          </table>
          {water}
          <p className="m-0">
            <Link to="/profile" className={cn(LINK, "inline-flex min-h-tap items-center")}>
              {goals ? "Your targets and meals" : "Set your targets"}
            </Link>
          </p>
        </div>
        <aside className="sticky top-8 flex flex-col gap-4" aria-label="Summary">
          <DayPanel total={sumMacros(logs.map((l) => l.nutrition))} goals={goals} narrow />
          <LastSevenDays diary={diary} date={date} today={today} logs={logs} goal={usualKcal} />
        </aside>
      </div>
    </div>
  );
}

/** The meal to log next: the first empty one after the last one with food in it. */
export function nextMeal(meals: readonly Meal[]): string | undefined {
  const last = meals.findLastIndex((m) => m.logs.length > 0);
  return meals.slice(last + 1).find((m) => m.add)?.name;
}

/** Enter opens Add food with these words already searched. */
function SearchBox({ search }: { search: { date?: string; meal?: string } }) {
  const navigate = useNavigate();
  const [query, setQuery] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const q = query.trim();
    void navigate({ to: "/food/add", search: { ...search, ...(q ? { q } : {}) } });
  };
  return (
    <form role="search" onSubmit={submit}>
      <Label htmlFor="ledger-search">
        Search in English or{" "}
        <span lang="ml" className="font-ml">
          മലയാളം
        </span>
      </Label>
      <div className="flex gap-2">
        <Input
          id="ledger-search"
          type="search"
          autoComplete="off"
          className="min-w-0 flex-1"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <Button type="submit" variant="secondary">
          Search
        </Button>
      </div>
    </form>
  );
}

function MealRows({
  meal,
  next,
  onEdit,
  onSkip,
  busy,
}: {
  meal: Meal;
  next: boolean;
  onEdit: (log: FoodLog) => void;
  onSkip: (meal: Meal) => void;
  busy: boolean;
}) {
  const { name, goal, logs, add, skipped } = meal;
  const eaten = sumMacros(logs.map((l) => l.nutrition)).kcal;
  const over = goal !== undefined ? Math.round(eaten) - goal : 0;
  return (
    <tbody aria-label={name}>
      <tr className="bg-bg">
        <th scope="rowgroup" className={cn(CELL, "text-left")}>
          <CardTitle className="break-words">{name}</CardTitle>
        </th>
        <td className={cn(CELL, "text-right text-secondary")}>
          {over > 0 ? (
            <strong>{kcal(over)} over</strong>
          ) : (
            logs.length === 0 && (
              <span className="text-muted">{skipped ? "Skipped" : "Nothing yet"}</span>
            )
          )}
          {canSkip(meal) && (
            <Button
              variant="tertiary"
              size="sm"
              className="-mr-3"
              aria-label={`Skip ${name}`}
              disabled={busy}
              onClick={() => onSkip(meal)}
            >
              Skip
            </Button>
          )}
        </td>
        <td className={cn(CELL, "text-right tabular whitespace-nowrap")}>
          <strong className="font-head text-row-lg">{kcal(eaten)}</strong>
          {goal !== undefined && <span className="text-muted"> / {kcal(goal)}</span>}
        </td>
        <td className={cn(CELL, "text-right")}>
          {skipped && (
            <Button
              variant="tertiary"
              size="sm"
              aria-label={`Undo skipping ${name}`}
              disabled={busy}
              onClick={() => onSkip(meal)}
            >
              Undo
            </Button>
          )}
          {add && (
            <Button asChild size="sm" variant={next ? "primary" : "secondary"}>
              <Link to="/food/add" search={add} aria-label={`Add food to ${name}`}>
                + Add
              </Link>
            </Button>
          )}
        </td>
      </tr>
      {logs.map((l) => (
        <tr key={l.id}>
          <td className={cn(CELL, "pl-6 break-words")}>{l.name}</td>
          <td className={cn(CELL, "text-right text-secondary text-muted")}>{formatAmount(l)}</td>
          <td className={cn(CELL, NUMBER, "text-row font-semibold")}>{kcal(l.nutrition.kcal)}</td>
          <td className={cn(CELL, "text-right")}>
            <Button
              variant="tertiary"
              size="sm"
              aria-label={`Edit ${l.name}`}
              onClick={() => onEdit(l)}
            >
              Edit
            </Button>
          </td>
        </tr>
      ))}
    </tbody>
  );
}

function LastSevenDays({
  diary,
  date,
  today,
  logs,
  goal,
}: {
  diary: FoodDiary;
  date: string;
  today: string;
  logs: FoodLog[];
  goal: number | undefined;
}) {
  const [days, setDays] = useState<DayTotal[] | "error">();
  // `logs` is a new list after every change to the day, so the bars follow it.
  useEffect(() => {
    let live = true;
    const start = addDays(date, -6);
    diary.between(start, date).then(
      (rows) => live && setDays(weekSummary(rows, start, today).days),
      (cause: unknown) => {
        console.error("Loading the last seven days failed", cause);
        if (live) setDays("error");
      },
    );
    return () => {
      live = false;
    };
  }, [diary, date, today, logs]);

  if (!days) return null;
  if (days === "error") return <ErrorText>Couldn't load the last 7 days.</ErrorText>;
  const top = Math.max(goal ?? 0, ...days.map((d) => d.total.kcal)) || 1;
  return (
    <Card>
      <CardTitle>{date === today ? "Last 7 days" : "The 7 days up to here"}</CardTitle>
      <div className="relative mt-3">
        {goal !== undefined && (
          // 96 px is the height of the bars (h-24).
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 border-t border-dashed border-muted"
            style={{ top: `${(1 - goal / top) * 96}px` }}
          />
        )}
        <ul className="m-0 flex list-none gap-1.5 p-0" aria-label="Last 7 days">
          {days.map((d) => (
            <li key={d.date} className="min-w-0 flex-1">
              <Link
                to="/food"
                search={d.date === today ? {} : { date: d.date }}
                aria-label={`${shortDay(d.date)}, ${d.entries ? `${kcal(d.total.kcal)} kcal` : "nothing logged"}`}
                className="flex flex-col items-center gap-1.5 text-text no-underline"
              >
                <span className="flex h-24 w-full items-end border-b border-line-strong">
                  <span
                    className={cn("w-full", d.date === date ? "bg-signal" : "bg-fill")}
                    style={{ height: `${(d.total.kcal / top) * 100}%` }}
                  />
                </span>
                <span className="text-secondary text-muted">{shortDay(d.date).split(" ")[0]}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
      {goal !== undefined && (
        <p className="m-0 mt-2 text-secondary text-muted">The dashed line is your goal.</p>
      )}
    </Card>
  );
}
