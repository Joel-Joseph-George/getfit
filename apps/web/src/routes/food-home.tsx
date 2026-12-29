import { lazy, Suspense, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bar } from "../components/ui/bar.tsx";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardTitle } from "../components/ui/card.tsx";
import { Chevron } from "../components/ui/chevron.tsx";
import { Ring } from "../components/ui/ring.tsx";
import type { FoodLog } from "../data/db.ts";
import { mealSlots } from "../data/food-log.ts";
import { amountOf, foodFromLog, formatAmount, sumMacros, type Macros } from "../data/foods.ts";
import { addDays, dayName } from "../lib/dates.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { cn } from "../lib/utils.ts";
import {
  DAY_LINK,
  kcal,
  MacroRow,
  useDiary,
  useFoodPage,
  type FoodPageProps,
} from "./food-common.tsx";
import { BACK_LINK, LINK, Page } from "./workout-common.tsx";

/**
 * Food diary (#28): one day, slot by slot. Opens without the catalog, since each
 * entry keeps its own name and nutrition. The ring panel (#30) sums the day up.
 */

// Only needed once a food is tapped, so it stays out of the first download.
const ServingSheet = lazy(() =>
  import("./serving-sheet.tsx").then((m) => ({ default: m.ServingSheet })),
);

export function FoodHomePage(props: FoodPageProps) {
  const { db, diary, today, date } = useFoodPage(props);
  const { state, reload } = useDiary(db, diary, date, "day");
  const { run, error, busy } = useAction();
  const [editing, setEditing] = useState<FoodLog>();

  const change = (action: () => Promise<unknown>) =>
    void run(async () => {
      await action();
      await reload();
    }, "That change wasn't saved. Try again.").then(() => setEditing(undefined));

  const day = (
    // On phones this is the page's header, so it leaves room for the symbol on the right.
    <nav
      className="flex min-h-tap items-center justify-between gap-2 max-md:pr-11"
      aria-label="Day"
    >
      <div className="min-w-0">
        <h2 className="m-0 font-head text-title font-bold uppercase md:text-row-lg">
          {dayName(date, today)}
        </h2>
        <Link to="/food/week" search={date === today ? {} : { date }} className={BACK_LINK}>
          Week view
        </Link>
      </div>
      <div className="flex shrink-0">
        <Link
          to="/food"
          search={{ date: addDays(date, -1) }}
          aria-label="Day before"
          className={DAY_LINK}
        >
          <Chevron to="left" />
        </Link>
        {date < today && (
          <Link
            to="/food"
            search={addDays(date, 1) === today ? {} : { date: addDays(date, 1) }}
            aria-label="Day after"
            className={DAY_LINK}
          >
            <Chevron />
          </Link>
        )}
      </div>
    </nav>
  );

  if (state.status !== "ready") {
    return (
      <Page title="Food" quiet>
        <div className="flex flex-col gap-3">
          {day}
          {state.status === "error" ? (
            <ErrorText>Couldn't load your food. Reload to try again.</ErrorText>
          ) : (
            <p className="m-0" role="status">
              Loading your food…
            </p>
          )}
        </div>
      </Page>
    );
  }

  const { profile, logs } = state;
  const slots = mealSlots(profile);
  // Meals logged under a slot that's since been renamed or deleted still show.
  const others = [...new Set(logs.map((l) => l.meal))].filter(
    (m) => !slots.some((s) => s.name === m),
  );
  const total = sumMacros(logs.map((l) => l.nutrition));

  return (
    <Page title="Food" quiet>
      <div className="flex flex-col gap-3">
        {day}
        <ErrorText>{error}</ErrorText>
        <DayPanel total={total} goals={profile?.macro_targets} />
        {slots.map((s) => (
          <SlotCard
            key={s.name}
            name={s.name}
            goal={s.kcal}
            logs={logs.filter((l) => l.meal === s.name)}
            onEdit={setEditing}
            add={date === today ? { meal: s.name } : { meal: s.name, date }}
          />
        ))}
        {others.map((m) => (
          <SlotCard key={m} name={m} logs={logs.filter((l) => l.meal === m)} onEdit={setEditing} />
        ))}
        <p className="m-0">
          <Link to="/profile" className={cn(LINK, "inline-flex min-h-tap items-center")}>
            {profile ? "Your targets" : "Set your targets"}
          </Link>
        </p>
        {/* Inside the div, so loading → loaded updates the page instead of rebuilding it. */}
        {editing && (
          <Suspense fallback={null}>
            <ServingSheet
              key={editing.id}
              food={foodFromLog(editing)}
              amount={amountOf(editing)}
              saveLabel="Save"
              busy={busy}
              onClose={() => setEditing(undefined)}
              onSave={(amount) =>
                change(() => diary.setAmount(editing.id, foodFromLog(editing), amount))
              }
              onRemove={() => change(() => diary.remove(editing.id))}
            />
          </Suspense>
        )}
      </div>
    </Page>
  );
}

/** The day at a glance: the calorie ring, what's left, and the macros. */
function DayPanel({ total, goals }: { total: Required<Macros>; goals: Macros | undefined }) {
  const eaten = kcal(total.kcal);
  // From the rounded number on screen, so "eaten" and "left" always add up.
  const left = goals ? goals.kcal - Math.round(total.kcal) : 0;
  return (
    <Card data-theme="dark" className="border-0 bg-raised" data-testid="day-total">
      {goals ? (
        <div className="mb-3 flex items-center gap-4.5">
          <Ring value={total.kcal} goal={goals.kcal} label={`${eaten} of ${kcal(goals.kcal)} kcal`}>
            <strong className="tabular font-head text-ring-value">{eaten}</strong>{" "}
            <span className="text-secondary text-muted">of {kcal(goals.kcal)} kcal</span>
          </Ring>
          <p className="m-0">
            <strong className="block tabular font-head text-hero md:text-hero-lg">
              {kcal(Math.abs(left))}
            </strong>{" "}
            <span className="text-muted">kcal {left < 0 ? "over" : "left"}</span>
          </p>
        </div>
      ) : (
        <p className="m-0 mb-2">
          <strong className="tabular font-head text-hero">{eaten}</strong>{" "}
          <span className="text-muted">kcal</span>
        </p>
      )}
      <MacroRow macros={total} goals={goals} />
    </Card>
  );
}

function SlotCard({
  name,
  goal,
  logs,
  onEdit,
  add,
}: {
  name: string;
  goal?: number | undefined;
  logs: FoodLog[];
  onEdit: (log: FoodLog) => void;
  /** Where "+ Add" goes; left out for a slot that no longer exists. */
  add?: { meal: string; date?: string };
}) {
  const eaten = sumMacros(logs.map((l) => l.nutrition)).kcal;
  const over = goal !== undefined ? Math.round(eaten) - goal : 0;
  return (
    <Card role="group" aria-label={name} className="py-2.5">
      {/* One row while it's empty, so a whole day fits on a phone. */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="break-words">{name}</CardTitle>
          {logs.length === 0 && <span className="text-secondary text-muted">Nothing yet</span>}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="tabular">
            <strong className="font-head text-row-lg">{kcal(eaten)}</strong>{" "}
            <span className="text-muted">{goal !== undefined ? `/ ${kcal(goal)}` : "kcal"}</span>
          </span>
          {add && (
            <Button asChild variant="secondary" size="icon">
              <Link to="/food/add" search={add} aria-label={`Add food to ${name}`}>
                <span aria-hidden="true" className="text-row-lg">
                  +
                </span>
              </Link>
            </Button>
          )}
        </div>
      </div>
      {logs.length > 0 && (
        <CardContent className="flex flex-col gap-2">
          {goal !== undefined && <Bar value={eaten} goal={goal} label={`${name} calories`} />}
          {over > 0 && <p className="m-0 text-secondary font-semibold">{kcal(over)} over</p>}
          <ul className="m-0 flex list-none flex-col p-0" aria-label={`${name} foods`}>
            {logs.map((l) => (
              <li key={l.id}>
                <button
                  type="button"
                  className="flex min-h-tap w-full cursor-pointer items-center justify-between gap-3 py-1 text-left"
                  onClick={() => onEdit(l)}
                >
                  <span className="min-w-0 break-words">
                    {l.name}
                    <span className="block text-secondary text-muted">{formatAmount(l)}</span>
                  </span>
                  <span className="tabular font-head text-row font-semibold">
                    {kcal(l.nutrition.kcal)} <span className="sr-only">kcal, edit</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </CardContent>
      )}
    </Card>
  );
}
