import { lazy, Suspense, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bar } from "../components/ui/bar.tsx";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import type { FoodLog } from "../data/db.ts";
import { mealSlots } from "../data/food-log.ts";
import { amountOf, foodFromLog, formatAmount, sumMacros } from "../data/foods.ts";
import { addDays, dayName } from "../lib/dates.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { cn } from "../lib/utils.ts";
import { kcal, MacroRow, useDiary, useFoodPage, type FoodPageProps } from "./food-common.tsx";
import { LINK, Page } from "./workout-common.tsx";

/**
 * Food diary (#28): one day, slot by slot. Opens without the catalog, since each
 * entry keeps its own name and nutrition. The ring and week view come with #30.
 */

// Only needed once a food is tapped, so it stays out of the first download.
const ServingSheet = lazy(() =>
  import("./serving-sheet.tsx").then((m) => ({ default: m.ServingSheet })),
);

const DAY_LINK = "inline-flex size-tap items-center justify-center text-row-lg";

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
    <nav className="flex items-center justify-between" aria-label="Day">
      <Link
        to="/food"
        search={{ date: addDays(date, -1) }}
        aria-label="Day before"
        className={DAY_LINK}
      >
        ‹
      </Link>
      <h2 className="m-0 font-head text-row-lg font-bold uppercase">{dayName(date, today)}</h2>
      {date < today ? (
        <Link
          to="/food"
          search={addDays(date, 1) === today ? {} : { date: addDays(date, 1) }}
          aria-label="Day after"
          className={DAY_LINK}
        >
          ›
        </Link>
      ) : (
        <span className="size-tap" />
      )}
    </nav>
  );

  if (state.status !== "ready") {
    return (
      <Page title="Food">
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
  const goal = profile?.macro_targets?.kcal;

  return (
    <Page title="Food">
      <div className="flex flex-col gap-3">
        {day}
        <ErrorText>{error}</ErrorText>
        <Card data-testid="day-total">
          <p className="m-0 mb-2">
            <strong className="tabular font-head text-title">{kcal(total.kcal)}</strong>{" "}
            <span className="text-muted">{goal ? `of ${kcal(goal)} kcal` : "kcal"}</span>
          </p>
          {goal && <Bar value={total.kcal} goal={goal} label="Calories today" className="mb-3" />}
          <MacroRow macros={total} />
        </Card>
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
    <Card role="group" aria-label={name}>
      <CardHeader>
        <CardTitle className="min-w-0 break-words">{name}</CardTitle>
        <span className="shrink-0 tabular">
          <strong className="font-head text-row-lg">{kcal(eaten)}</strong>{" "}
          <span className="text-muted">{goal !== undefined ? `/ ${kcal(goal)}` : "kcal"}</span>
        </span>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        {goal !== undefined && <Bar value={eaten} goal={goal} label={`${name} calories`} />}
        {over > 0 && <p className="m-0 text-secondary font-semibold">{kcal(over)} over</p>}
        {logs.length > 0 && (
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
        )}
        {add && (
          <div className="flex items-center justify-between gap-3">
            <span className="text-secondary text-muted">
              {logs.length === 0 ? "Nothing yet" : ""}
            </span>
            <Button asChild variant="secondary">
              <Link to="/food/add" search={add} aria-label={`Add food to ${name}`}>
                + Add
              </Link>
            </Button>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
