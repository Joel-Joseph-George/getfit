import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { LineChart } from "../components/ui/line-chart.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import {
  createBody,
  dateProblem,
  MEASURES,
  movingAverage,
  toShown,
  toStored,
  unitOf,
  valueProblem,
  type BodyData,
  type BodyKind,
  type BodyStore,
  type MeasureKind,
  type Point,
  type Units,
} from "../data/body.ts";
import { getDb, type GritleafDB, type Profile } from "../data/db.ts";
import { goalInView } from "../data/goal-weight.ts";
import { energyDays } from "../data/energy.ts";
import { createFoodLog, type DayTotal } from "../data/food-log.ts";
import { loadHealth, type HealthData } from "../data/health.ts";
import { streak } from "../data/streaks.ts";
import { createRepo } from "../data/repo.ts";
import { loadTraining, type TrainingData } from "../data/training.ts";
import { addDays, shortDate } from "../lib/dates.ts";
import { parseDecimal } from "../lib/numbers.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { useWide } from "../lib/use-wide.ts";
import { useToday } from "../lib/use-today.ts";
import { EnergyCard } from "./energy-card.tsx";
import { FoodCard } from "./food-card.tsx";
import { HealthCard } from "./health-card.tsx";
import { GoalWeight, GoalWeightSheet } from "./goal-weight.tsx";
import { StreaksCard } from "./streaks-card.tsx";
import { TrainingCards } from "./training-cards.tsx";
import { Page } from "./workout-common.tsx";

/**
 * Progress: body weight with its 7-day average, body measurements (#31), Apple Health
 * (#44), training (#32), streaks (#50)
 * and food (#102).
 */

const RANGES = [
  { value: "7", label: "Week" },
  { value: "30", label: "Month" },
  { value: "90", label: "3 mo" },
  { value: "365", label: "Year" },
  { value: "all", label: "All" },
] as const;
type Range = (typeof RANGES)[number]["value"];

/** The first day a range shows. "All" starts at the first entry, but shows a week at least. */
function rangeStart(range: Range, today: string, points: readonly { date: string }[]): string {
  if (range !== "all") return addDays(today, 1 - Number(range));
  const week = addDays(today, -6);
  const first = points[0]?.date ?? week;
  return first < week ? first : week;
}

const number = (n: number) => n.toLocaleString("en-GB", { maximumFractionDigits: 1 });

export function ProgressPage({
  db = getDb(),
  now = () => new Date(),
  baseUrl,
  fetch,
}: {
  db?: GritleafDB;
  baseUrl?: string;
  fetch?: typeof globalThis.fetch;
  now?: () => Date;
}) {
  const store = useMemo(() => createBody(db), [db]);
  const wide = useWide();
  const today = useToday(now);
  const [data, setData] = useState<
    | {
        body: BodyData;
        training: TrainingData;
        health: HealthData;
        food: DayTotal[];
        profile: Profile | undefined;
      }
    | "error"
  >();
  const [range, setRange] = useState<Range>("90");
  const [kind, setKind] = useState<MeasureKind>();
  const [settingGoal, setSettingGoal] = useState(false);
  /** The sheet that's open, and the day it's for. */
  const [logging, setLogging] = useState<{ what: "weight" | "measurements"; date: string }>();

  const reload = useCallback(async () => {
    try {
      const [body, training, health, food, profiles] = await Promise.all([
        store.load(),
        loadTraining(db),
        loadHealth(db),
        createFoodLog(db).days(),
        createRepo(db, "profile").list(),
      ]);
      setData({ body, training, health, food, profile: profiles[0] });
    } catch (cause) {
      console.error("Loading progress failed", cause);
      setData("error");
    }
  }, [store, db]);
  useEffect(() => {
    void reload();
  }, [reload]);

  const loaded = data === "error" ? undefined : data;
  const derived = useMemo(() => {
    if (!loaded) return undefined;
    const { body, training, health, food, profile } = loaded;
    const dates = (days: readonly { date: string }[]) => days.map((d) => d.date);
    return {
      energy: energyDays(profile ?? {}, body.weight, health.active_kcal, food),
      streaks: {
        food: streak(dates(food), today, "day"),
        training: streak(dates(training.workouts), today, "week"),
      },
    };
  }, [loaded, today]);

  if (!loaded || !derived)
    return (
      <Page title="Progress">
        {data ? (
          <ErrorText>Couldn't load your progress. Reload to try again.</ErrorText>
        ) : (
          <p className="m-0" role="status">
            Loading your progress…
          </p>
        )}
      </Page>
    );

  const { body, training, health, food, profile } = loaded;
  const { energy, streaks } = derived;
  const { units, weight, measurements } = body;
  const measured = MEASURES.filter((m) => measurements[m.kind].length > 0);
  const shown = measured.find((m) => m.kind === kind) ?? measured[0];

  const healthDays = Object.values(health)
    .flat()
    .toSorted((a, b) => a.date.localeCompare(b.date));
  // Laptops show two cards beside each other: Measurements goes with Apple Health's, and
  // takes the row when it's alone, or when that one goes with "Eaten and burned".
  const measurementsAlone = healthDays.length === 0 || health.active_kcal.length > 0;
  const ranges = (weight.length > 0 ||
    shown ||
    food.length > 0 ||
    healthDays.length > 0 ||
    training.workouts.length > 0) && (
    <Segmented
      aria-label="Time range"
      value={range}
      onValueChange={(v) => v && setRange(v as Range)}
    >
      {RANGES.map((r) => (
        <SegmentedItem key={r.value} value={r.value}>
          {r.label}
        </SegmentedItem>
      ))}
    </Segmented>
  );

  return (
    <Page title="Progress" actions={wide && ranges}>
      {/* Laptops (#105): two cards beside each other. */}
      <div className="ledger flex max-w-3xl flex-col gap-3 lg:grid lg:max-w-none lg:grid-cols-2 lg:gap-4">
        <StreaksCard {...streaks} />
        {!wide && ranges}

        <Card role="group" aria-label="Body weight">
          <CardHeader>
            <CardTitle>Body weight</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <Series
              kind="weight"
              units={units}
              points={weight}
              range={range}
              today={today}
              goal={profile?.target_weight_kg}
              onEdit={(date) => setLogging({ what: "weight", date })}
            />
            <GoalWeight
              profile={profile}
              weight={weight}
              today={today}
              onEdit={() => setSettingGoal(true)}
            />
            <div className="flex flex-wrap gap-3">
              <Button onClick={() => setLogging({ what: "weight", date: today })}>
                Log weight
              </Button>
              {weight.length > 0 && profile?.target_weight_kg === undefined && (
                <Button variant="secondary" onClick={() => setSettingGoal(true)}>
                  Set a goal weight
                </Button>
              )}
            </div>
          </CardContent>
        </Card>

        <FoodCard
          days={food}
          goals={profile?.macro_targets}
          from={rangeStart(range, today, food)}
          today={today}
        />

        <Card
          role="group"
          aria-label="Measurements"
          className={measurementsAlone ? "lg:col-span-2" : ""}
        >
          <CardHeader>
            <CardTitle>Measurements</CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            {shown ? (
              <>
                <Segmented
                  aria-label="Measurement"
                  value={shown.kind}
                  onValueChange={(v) => v && setKind(v as MeasureKind)}
                >
                  {measured.map((m) => (
                    <SegmentedItem key={m.kind} value={m.kind}>
                      {m.label}
                    </SegmentedItem>
                  ))}
                </Segmented>
                <Series
                  key={shown.kind}
                  kind={shown.kind}
                  units={units}
                  points={measurements[shown.kind]}
                  range={range}
                  today={today}
                  onEdit={(date) => setLogging({ what: "measurements", date })}
                />
              </>
            ) : (
              <p className="m-0 text-muted">
                Waist, chest, arms, body fat: log the ones you care about.
              </p>
            )}
            <div>
              <Button
                variant="secondary"
                onClick={() => setLogging({ what: "measurements", date: today })}
              >
                Log measurements
              </Button>
            </div>
          </CardContent>
        </Card>

        <HealthCard data={health} from={rangeStart(range, today, healthDays)} today={today} />
        {health.active_kcal.length > 0 && (
          <EnergyCard data={energy} from={rangeStart(range, today, healthDays)} today={today} />
        )}

        <TrainingCards
          data={training}
          source={{ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) }}
          from={rangeStart(range, today, training.workouts)}
          to={today}
        />
      </div>
      {settingGoal && (
        <GoalWeightSheet
          profile={profile}
          weight={weight}
          today={today}
          store={store}
          onClose={() => setSettingGoal(false)}
          onSaved={async () => {
            await reload();
            setSettingGoal(false);
          }}
        />
      )}
      {logging && (
        <LogSheet
          {...logging}
          store={store}
          data={body}
          today={today}
          onClose={() => setLogging(undefined)}
          onSaved={async () => {
            await reload();
            setLogging(undefined);
          }}
        />
      )}
    </Page>
  );
}

/** One thing over time: the latest value, the change, the chart and every entry. */
function Series({
  kind,
  units,
  points: all,
  range,
  today,
  goal,
  onEdit,
}: {
  kind: BodyKind;
  units: Units;
  points: Point[];
  range: Range;
  today: string;
  /** Metric, like the points. */
  goal?: number | undefined;
  onEdit: (date: string) => void;
}) {
  const unit = unitOf(kind, units);
  const [listed, setListed] = useState(false);
  const from = rangeStart(range, today, all);
  const { points, trend } = useMemo(() => {
    const inRange = (list: Point[]) => list.filter((p) => p.date >= from && p.date <= today);
    const show = (p: Point) => ({ ...p, value: toShown(p.value, kind, units) });
    // Averaged before cutting to the range, so its first days use the days before them.
    const average = kind === "weight" ? inRange(movingAverage(all)).map(show) : undefined;
    return { points: inRange(all).map(show), trend: average };
  }, [all, from, today, kind, units]);

  const latest = all.at(-1);
  if (!latest)
    return (
      <p className="m-0 text-muted">
        Log it a few times a week. The 7-day average shows where it's really going.
      </p>
    );
  const line = trend ?? points;
  const [first, end] = [line[0], line.at(-1)];
  const change = first && end ? Math.round((end.value - first.value) * 10) / 10 : 0;
  const withUnit = (n: number) => `${number(n)} ${unit}`;
  const date = (d: string) => shortDate(d, today);

  return (
    <>
      <p className="m-0">
        <strong className="tabular font-head text-hero">
          {number(toShown(latest.value, kind, units))}
        </strong>{" "}
        <span className="text-muted">{unit}</span>
        <span className="block text-secondary text-muted">
          {points.length < 2
            ? `Logged ${date(latest.date)}`
            : change === 0
              ? `No change since ${date(first!.date)}`
              : `${change > 0 ? "+" : "−"}${withUnit(Math.abs(change))} since ${date(first!.date)}`}
          {trend && points.length >= 2 ? ", by 7-day average" : ""}
        </span>
      </p>
      {points.length > 0 ? (
        <LineChart
          points={points}
          {...(trend ? { trend, trendLabel: "7-day average", valueLabel: "Each day" } : {})}
          goal={goalInView(line, goal === undefined ? undefined : toShown(goal, kind, units))}
          from={from}
          to={today}
          label={kind === "weight" ? "Body weight chart" : "Measurement chart"}
          format={withUnit}
          formatDate={date}
        />
      ) : (
        <p className="m-0 text-muted">Nothing logged in this time. Try a longer one.</p>
      )}
      {points.length > 0 && (
        <details onToggle={(e) => setListed(e.currentTarget.open)}>
          <summary className="min-h-tap cursor-pointer py-2.5 font-semibold">
            Entries ({points.length})
          </summary>
          {listed && (
            <ul className="m-0 flex list-none flex-col p-0" aria-label="Entries">
              {points.toReversed().map((p) => (
                <li key={p.date} className="border-t border-line">
                  <button
                    type="button"
                    className="flex min-h-tap w-full cursor-pointer items-center justify-between py-1 text-left"
                    onClick={() => onEdit(p.date)}
                  >
                    {date(p.date)}
                    <span className="tabular font-head text-row font-semibold">
                      {withUnit(p.value)}
                      <span className="sr-only">, edit</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </details>
      )}
    </>
  );
}

/** Log or change one day: the weight, or any of the measurements. */
function LogSheet({
  what,
  date: initialDate,
  store,
  data: { units, weight, measurements },
  today,
  onClose,
  onSaved,
}: {
  what: "weight" | "measurements";
  date: string;
  store: BodyStore;
  data: BodyData;
  today: string;
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { run, error, setError, busy } = useAction();
  const fields: { kind: BodyKind; label: string; points: Point[] }[] =
    what === "weight"
      ? [{ kind: "weight", label: "Weight", points: weight }]
      : MEASURES.map((m) => ({ ...m, points: measurements[m.kind] }));
  /** What's saved for a day, as typed text. */
  const saved = (date: string) =>
    Object.fromEntries(
      fields.flatMap(({ kind, points }) => {
        const p = points.find((x) => x.date === date);
        return p ? [[kind, String(toShown(p.value, kind, units))]] : [];
      }),
    ) as Partial<Record<BodyKind, string>>;
  const [date, setDate] = useState(initialDate);
  const [texts, setTexts] = useState(() => saved(initialDate));
  const exists = Object.keys(saved(date)).length > 0;

  function changeDate(next: string) {
    // What was typed stays; boxes still showing the old day's values follow the date.
    const [before, after] = [saved(date), saved(next)];
    setTexts((typed) => {
      const out = { ...after };
      for (const { kind } of fields)
        if ((typed[kind] ?? "") !== (before[kind] ?? "")) out[kind] = typed[kind] ?? "";
      return out;
    });
    setDate(next);
  }

  const save = (values: Partial<Record<BodyKind, number>>, message: string) =>
    void run(async () => {
      if (what === "weight") await store.setWeight(date, values.weight);
      else await store.setMeasurements(date, values);
      await onSaved();
    }, message);

  function submit(e: FormEvent) {
    e.preventDefault();
    const badDate = dateProblem(date, today);
    if (badDate) return setError(badDate);
    const before = saved(date);
    const values: Partial<Record<BodyKind, number>> = {};
    for (const { kind, points } of fields) {
      const text = texts[kind]?.trim() ?? "";
      if (!text) continue;
      const typed = parseDecimal(text);
      const problem = valueProblem(typed, kind, units);
      if (problem) return setError(problem);
      // An untouched box keeps the stored value, not its rounded copy.
      values[kind] =
        text === before[kind]
          ? points.find((p) => p.date === date)!.value
          : toStored(typed, kind, units);
    }
    if (Object.keys(values).length === 0)
      return setError(what === "weight" ? "Enter your weight." : "Enter at least one measurement.");
    save(values, "That wasn't saved. Try again.");
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={what === "weight" ? "Log weight" : "Log measurements"}
        {...(what === "measurements"
          ? { description: "Leave empty what you didn't measure." }
          : {})}
        footer={
          <>
            {exists && (
              <Button
                variant="secondary"
                className="flex-1"
                disabled={busy}
                onClick={() => save({}, "That wasn't removed. Try again.")}
              >
                Remove
              </Button>
            )}
            <Button type="submit" form="log-body" className="flex-[2]" disabled={busy}>
              Save
            </Button>
          </>
        }
      >
        <form id="log-body" className="flex flex-col gap-4" onSubmit={submit} noValidate>
          <div>
            <Label htmlFor="body-date">Date</Label>
            <Input
              id="body-date"
              type="date"
              max={today}
              value={date}
              onChange={(e) => changeDate(e.target.value)}
            />
          </div>
          <div className={what === "weight" ? "" : "grid grid-cols-2 gap-3"}>
            {fields.map(({ kind, label }) => (
              <div key={kind}>
                <Label htmlFor={`body-${kind}`}>
                  {label} ({unitOf(kind, units)})
                </Label>
                <Input
                  id={`body-${kind}`}
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular"
                  value={texts[kind] ?? ""}
                  onChange={(e) => setTexts((all) => ({ ...all, [kind]: e.target.value }))}
                />
              </div>
            ))}
          </div>
          <ErrorText>{error}</ErrorText>
        </form>
      </SheetContent>
    </Sheet>
  );
}
