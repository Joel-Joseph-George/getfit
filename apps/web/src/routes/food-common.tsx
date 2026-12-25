import { useCallback, useEffect, useMemo, useState } from "react";
import { useSearch } from "@tanstack/react-router";
import { getDb, type FoodLog, type GritleafDB, type Profile } from "../data/db.ts";
import { Bar } from "../components/ui/bar.tsx";
import type { Macros } from "../data/foods.ts";
import { createFoodLog, type FoodDiary } from "../data/food-log.ts";
import { createRepo } from "../data/repo.ts";
import { isoDate } from "../lib/dates.ts";

/** Shared by the food diary and Add food (#28). Kept free of the catalog so the diary stays small. */

export interface FoodPageProps {
  db?: GritleafDB;
  baseUrl?: string;
  fetch?: typeof fetch;
  now?: () => Date;
}

export const kcal = (n: number) => Math.round(n).toLocaleString("en-GB");
/** ‹ and › beside a day or week. */
export const DAY_LINK = "inline-flex size-tap items-center justify-center text-row-lg";
const grams = (n: number | undefined) => (n === undefined ? "–" : `${Math.round(n * 10) / 10} g`);

/** The database, diary, today's date and the day being shown (never a future one). */
export function useFoodPage({ db, now }: FoodPageProps) {
  const resolved = db ?? getDb();
  const diary = useMemo(() => createFoodLog(resolved, now ? { now } : {}), [resolved, now]);
  const search = useSearch({ strict: false });
  const today = isoDate(now?.() ?? new Date());
  const date = search.date && search.date < today ? search.date : today;
  return { db: resolved, diary, today, date, meal: search.meal };
}

export type DiaryState =
  | { status: "loading" }
  | { status: "error" }
  | { status: "ready"; profile: Profile | undefined; logs: FoodLog[] };

/** The profile and the entries `read` returns; `reload` re-reads them. */
export function useDiary(
  db: GritleafDB,
  diary: FoodDiary,
  date: string,
  read: "day" | "week" | "upTo",
): { state: DiaryState; reload: () => Promise<void> } {
  const [state, setState] = useState<DiaryState & { date?: string }>({ status: "loading" });
  const load = useCallback(async (): Promise<DiaryState> => {
    try {
      const [profiles, logs] = await Promise.all([
        createRepo(db, "profile").list(),
        diary[read](date),
      ]);
      return { status: "ready", profile: profiles[0], logs };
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
export function MacroRow({ macros, goals }: { macros: Macros; goals?: Macros | undefined }) {
  return (
    <dl className="m-0 grid grid-cols-4 gap-2">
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
