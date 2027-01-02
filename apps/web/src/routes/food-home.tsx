import { useMemo, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Bar } from "../components/ui/bar.tsx";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardTitle } from "../components/ui/card.tsx";
import { Chevron } from "../components/ui/chevron.tsx";
import type { FoodLog } from "../data/db.ts";
import { mealSlots, type LogPlace } from "../data/food-log.ts";
import { amountOf, foodFromLog, formatAmount, sumMacros } from "../data/foods.ts";
import { isQuick } from "../data/quick.ts";
import { createSkips, goalWithout } from "../data/skips.ts";
import { addDays, dayName, isPastOrToday } from "../lib/dates.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { useWide } from "../lib/use-wide.ts";
import { cn } from "../lib/utils.ts";
import { usePart } from "../lib/use-part.ts";
import {
  canSkip,
  DAY_LINK,
  DayPanel,
  kcal,
  useDiary,
  useFoodPage,
  type FoodPageProps,
  type Meal,
} from "./food-common.tsx";
import { InstallHint } from "./install-hint.tsx";
import { BACK_LINK, LINK, Page } from "./workout-common.tsx";

/**
 * Food diary (#28): one day, slot by slot. Opens without the catalog, since each
 * entry keeps its own name and nutrition. The ring panel (#30) sums the day up.
 */

// Only needed once a food is tapped, so it stays out of the first download.
const editParts = async () => {
  const [{ ServingSheet }, { QuickSheet }, { LogPlaceFields }] = await Promise.all([
    import("./serving-sheet.tsx"),
    import("./quick-sheet.tsx"),
    import("./log-place.tsx"),
  ]);
  return { ServingSheet, QuickSheet, LogPlaceFields };
};

// Kept out of the first download, but on screen from the start.
const waterCard = () => import("./water-card.tsx").then((m) => m.WaterCard);

// The laptop layout, so phones don't download it with the first screen.
const foodLedger = () => import("./food-ledger.tsx").then((m) => m.FoodLedger);

const LOADING = (
  <p className="m-0" role="status">
    Loading your food…
  </p>
);

export function FoodHomePage(props: FoodPageProps) {
  const { db, diary, today, date } = useFoodPage(props);
  const { state, reload } = useDiary(db, diary, date, "day");
  const { run, error, busy } = useAction();
  const wide = useWide();
  const WaterCard = usePart(waterCard);
  const FoodLedger = usePart(wide ? foodLedger : undefined);
  const skipping = useMemo(() => createSkips(db), [db]);
  const [editing, setEditing] = useState<FoodLog>();
  const parts = usePart(editing ? editParts : undefined);
  /** Where the entry being edited goes; undefined while it stays. */
  const [place, setPlace] = useState<LogPlace>();
  const edit = (log: FoodLog | undefined) => {
    setEditing(log);
    setPlace(undefined);
  };

  const change = (action: () => Promise<unknown>) =>
    void run(async () => {
      await action();
      await reload();
    }, "That change wasn't saved. Try again.").then(() => edit(undefined));

  const day = (
    // On phones this is the page's header, so it leaves room for the symbol on the right.
    <nav
      className="flex min-h-tap justify-between gap-2 max-md:pr-11 md:items-center"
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
      <div className="flex shrink-0 items-start max-md:-mt-1">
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

  if (state.status !== "ready" || (wide && !FoodLedger)) {
    return (
      <Page title="Food" quiet>
        <div className="flex flex-col gap-3">
          {day}
          {state.status === "error" ? (
            <ErrorText>Couldn't load your food. Reload to try again.</ErrorText>
          ) : (
            LOADING
          )}
        </div>
      </Page>
    );
  }

  const { profile, logs, skips } = state;
  const slots = mealSlots(profile);
  // Meals logged or skipped under a slot that's since been deleted still show.
  const others = [...new Set([...logs, ...skips].map((l) => l.meal))].filter(
    (m) => !slots.some((s) => s.name === m),
  );
  const at = (meal: string) => logs.filter((l) => l.meal === meal);
  const meals: Meal[] = [
    ...slots.map((s) => ({
      name: s.name,
      goal: s.kcal,
      logs: at(s.name),
      add: date === today ? { meal: s.name } : { meal: s.name, date },
    })),
    ...others.map((name) => ({ name, logs: at(name) })),
  ].map((m) => {
    const skip = skips.find((s) => s.meal === m.name);
    return skip ? { ...m, goal: skip.kcal, add: undefined, skipped: true } : m;
  });
  const onSkip = ({ name, goal, skipped }: Meal) =>
    change(() => (skipped ? skipping.undo(date, name) : skipping.skip(date, name, goal!)));
  const total = sumMacros(logs.map((l) => l.nutrition));
  const goals = goalWithout(profile?.macro_targets, skips);

  const eaten = editing && { food: foodFromLog(editing), ...amountOf(editing) };
  const shared = editing &&
    parts && {
      key: editing.id,
      saveLabel: "Save",
      busy: busy || (place !== undefined && !isPastOrToday(place.date, today)),
      onClose: () => edit(undefined),
      onRemove: () => change(() => diary.remove(editing.id)),
      children: (
        <parts.LogPlaceFields
          place={place ?? editing}
          meals={[...new Set([...slots.map((s) => s.name), editing.meal])]}
          today={today}
          onChange={setPlace}
        />
      ),
    };
  const sheet =
    editing &&
    eaten &&
    parts &&
    shared &&
    (isQuick(eaten.food) ? (
      <parts.QuickSheet
        {...shared}
        item={eaten}
        onSave={({ food, ...amount }) =>
          change(() => diary.setAmount(editing.id, food, amount, place))
        }
      />
    ) : (
      <parts.ServingSheet
        {...shared}
        food={eaten.food}
        amount={eaten}
        onSave={(amount) => change(() => diary.setAmount(editing.id, eaten.food, amount, place))}
      />
    ));

  // As tall as the card will be, so nothing below it moves. A goal has a bar.
  const space = (
    <Card
      className={
        profile?.water_goal_ml === undefined ? "min-h-17 md:min-h-18" : "min-h-20.5 md:min-h-21.5"
      }
    />
  );
  const water = WaterCard ? <WaterCard key={date} db={db} date={date} loading={space} /> : space;

  if (FoodLedger && wide)
    return (
      <Page title="Food" quiet="always">
        <FoodLedger
          diary={diary}
          date={date}
          today={today}
          meals={meals}
          logs={logs}
          goals={goals}
          usualKcal={profile?.macro_targets?.kcal}
          error={error}
          onEdit={edit}
          onSkip={onSkip}
          busy={busy}
          water={water}
        />
        {sheet}
      </Page>
    );

  return (
    <Page title="Food" quiet>
      <div className="flex flex-col gap-3">
        {day}
        <ErrorText>{error}</ErrorText>
        <DayPanel total={total} goals={goals} />
        <InstallHint db={db} />
        {meals.map((m) => (
          <SlotCard key={m.name} meal={m} onEdit={edit} onSkip={onSkip} busy={busy} />
        ))}
        {water}
        <p className="m-0">
          <Link to="/profile" className={cn(LINK, "inline-flex min-h-tap items-center")}>
            {profile ? "Your targets and meals" : "Set your targets"}
          </Link>
        </p>
        {sheet}
      </div>
    </Page>
  );
}

function SlotCard({
  meal,
  onEdit,
  onSkip,
  busy,
}: {
  meal: Meal;
  onEdit: (log: FoodLog) => void;
  onSkip: (meal: Meal) => void;
  busy: boolean;
}) {
  const { name, goal, logs, add, skipped } = meal;
  const eaten = sumMacros(logs.map((l) => l.nutrition)).kcal;
  const over = goal !== undefined ? Math.round(eaten) - goal : 0;
  return (
    <Card role="group" aria-label={name} className="py-2.5" state={skipped ? "skipped" : "default"}>
      {/* One row while it's empty, so a whole day fits on a phone. */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="break-words">{name}</CardTitle>
          {logs.length === 0 && (
            <span className="text-secondary text-muted">{skipped ? "Skipped" : "Nothing yet"}</span>
          )}
          {canSkip(meal) && (
            <>
              <span className="text-secondary text-muted"> ·</span>
              {/* Big enough for a thumb without making the card taller. */}
              <button
                type="button"
                className="-my-3 -mr-4 cursor-pointer py-3 pr-4 pl-1 text-secondary text-text underline underline-offset-4"
                aria-label={`Skip ${name}`}
                disabled={busy}
                onClick={() => onSkip(meal)}
              >
                Skip
              </button>
            </>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="tabular">
            <strong className="font-head text-row-lg">{kcal(eaten)}</strong>{" "}
            <span className="text-muted">{goal !== undefined ? `/ ${kcal(goal)}` : "kcal"}</span>
          </span>
          {skipped && (
            <Button
              variant="tertiary"
              size="icon"
              className="text-body"
              aria-label={`Undo skipping ${name}`}
              disabled={busy}
              onClick={() => onSkip(meal)}
            >
              Undo
            </Button>
          )}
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
