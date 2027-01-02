import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useSearch } from "@tanstack/react-router";
import {
  getDb,
  type FoodLog,
  type GritleafDB,
  type Profile,
  type SkippedMeal,
} from "../data/db.ts";
import { Bar } from "../components/ui/bar.tsx";
import { Card } from "../components/ui/card.tsx";
import { Ring } from "../components/ui/ring.tsx";
import type { Macros } from "../data/foods.ts";
import { createFoodLog, type FoodDiary } from "../data/food-log.ts";
import { createRepo } from "../data/repo.ts";
import { createSkips } from "../data/skips.ts";
import { addDays, weekStart } from "../lib/dates.ts";
import { cn } from "../lib/utils.ts";
import { useToday } from "../lib/use-today.ts";
import { plural } from "./workout-common.tsx";

/** Shared by the food diary and Add food (#28). Kept free of the catalog so the diary stays small. */

export interface FoodPageProps {
  db?: GritleafDB;
  baseUrl?: string;
  fetch?: typeof fetch;
  now?: () => Date;
}

/** One meal of a day, however it's shown. */
export interface Meal {
  name: string;
  goal?: number | undefined;
  logs: FoodLog[];
  /** Where "+ Add" goes; left out for a slot that no longer exists. */
  add?: { meal: string; date?: string } | undefined;
  skipped?: boolean;
}

/** Only an empty meal with a goal can be skipped: without one, nothing would change. */
export const canSkip = (m: Meal) =>
  m.goal !== undefined && m.add !== undefined && m.logs.length === 0;

export const kcal = (n: number) => Math.round(n).toLocaleString("en-GB");
/** ‹ and › beside a day or week. */
export const DAY_LINK = "inline-flex size-tap items-center justify-center text-row-lg";
const grams = (n: number | undefined) => (n === undefined ? "–" : `${Math.round(n * 10) / 10} g`);

/** The database, diary, today's date and the day being shown (never a future one). */
export function useFoodPage({ db, now }: FoodPageProps) {
  const resolved = db ?? getDb();
  const diary = useMemo(() => createFoodLog(resolved, now ? { now } : {}), [resolved, now]);
  const search = useSearch({ strict: false });
  const today = useToday(now);
  const date = search.date && search.date < today ? search.date : today;
  return { db: resolved, diary, today, date, meal: search.meal };
}

export type DiaryState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; profile: Profile | undefined; logs: FoodLog[]; skips: SkippedMeal[] };

/** The profile, the entries `read` returns and the day's (or week's) skipped meals; `reload` re-reads them. */
export function useDiary(
  db: GritleafDB,
  diary: FoodDiary,
  date: string,
  read: "day" | "week" | "upTo",
): { state: DiaryState; reload: () => Promise<void> } {
  const [state, setState] = useState<DiaryState & { date?: string }>({ status: "loading" });
  const load = useCallback(async (): Promise<DiaryState> => {
    try {
      const from = read === "week" ? weekStart(date) : date;
      const [profiles, logs, skips] = await Promise.all([
        createRepo(db, "profile").list(),
        diary[read](date),
        createSkips(db).between(from, read === "week" ? addDays(from, 6) : date),
      ]);
      return { status: "ready", profile: profiles[0], logs, skips };
    } catch (cause) {
      console.error("Loading the food diary failed", cause);
      return { status: "error" };
    }
  }, [db, diary, date, read]);
  const reload = useCallback(async () => setState({ ...(await load()), date }), [load, date]);
  useEffect(() => {
    let live = true;
    void load().then((s) => live && setState({ ...s, date }));
    return () => {
      live = false;
    };
  }, [load, date]);
  // Another day's entries never show under this day's name.
  return { state: state.date === date ? state : { status: "loading" }, reload };
}

const MACROS = [
  ["Protein", "protein_g"],
  ["Carbs", "carbs_g"],
  ["Fat", "fat_g"],
  ["Fibre", "fibre_g"],
] as const;

/**
 * Protein, carbs, fat and fibre. With goals, each is a tile with "of 120 g" and
 * a thin bar that turns yellow once the goal is met (dark panels only).
 */
export function MacroRow({
  macros,
  goals,
  narrow = false,
}: {
  macros: Macros;
  goals?: Macros | undefined;
  narrow?: boolean;
}) {
  return (
    <dl className={cn("m-0 grid gap-2", narrow ? "grid-cols-2 gap-y-3" : "grid-cols-4")}>
      {MACROS.map(([label, key]) => {
        const value = macros[key];
        const goal = goals?.[key];
        return (
          <div key={key}>
            <dt className="text-secondary text-muted">{label}</dt>
            <dd className="m-0 tabular font-head text-row font-bold">
              {grams(value)}{" "}
              {goal !== undefined && value !== undefined && (
                <>
                  <span className="block font-body text-secondary font-normal text-muted">
                    of {grams(goal)}
                  </span>
                  <Bar
                    size="sm"
                    className="mt-1"
                    value={Math.round(value)}
                    goal={goal}
                    met={value >= goal}
                    label={`${label} goal`}
                  />
                </>
              )}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

/** A week's or month's average day against the goals. */
export function AverageCard({
  average,
  days,
  goals,
  over,
  unit = "week",
  children,
}: {
  average: Macros | undefined;
  /** How many days are in the average. */
  days: number;
  goals: Macros | undefined;
  /** The week or month has ended. */
  over: boolean;
  unit?: "week" | "month";
  children?: ReactNode;
}) {
  return (
    <Card data-theme="dark" className="border-0 bg-raised" data-testid="week-average">
      {average ? (
        <>
          <p className="m-0 mb-2">
            <strong className="tabular font-head text-hero">{kcal(average.kcal)}</strong>{" "}
            <span className="text-muted">
              kcal a day{goals ? ` · goal ${kcal(goals.kcal)}` : ""}
            </span>
          </p>
          <MacroRow macros={average} goals={goals} />
          <p className="m-0 mt-2 text-secondary text-muted">
            Average of {plural(days, "day")} with food logged{over ? "" : ", not counting today"}.
          </p>
        </>
      ) : (
        <p className="m-0 text-muted">
          {over
            ? `No food logged in this ${unit}.`
            : "Your average day shows here after a full day of logging."}
        </p>
      )}
      {children}
    </Card>
  );
}

/** The day at a glance: the calorie ring, what's left, and the macros. */
export function DayPanel({
  total,
  goals,
  narrow = false,
}: {
  total: Required<Macros>;
  goals: Macros | undefined;
  /** In a side panel: smaller, with the macros two by two. */
  narrow?: boolean;
}) {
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
            <strong
              className={cn("block tabular font-head text-hero", !narrow && "md:text-hero-lg")}
            >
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
      <MacroRow macros={total} goals={goals} narrow={narrow} />
    </Card>
  );
}
