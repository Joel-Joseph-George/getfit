import { useCallback, useEffect, useMemo, useState } from "react";
import type { GritleafDB, WorkoutSession, WorkoutSet } from "../data/db.ts";
import { fromCustom, type LibraryExercise } from "../data/exercises.ts";
import type { CatalogState } from "../data/catalog-loader.ts";
import { nameFromId } from "../lib/label.ts";
import { exerciseIds, type Target, type Workouts } from "../data/workouts.ts";

/** Hooks shared by the logger (#25) and Gym mode (#26). */

/** The time now; re-renders every second. */
export function useClock(now?: () => Date): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  // Read at render, so a change made between ticks (a new rest) shows at once.
  return (now?.() ?? new Date()).getTime();
}

const NO_EXERCISES: (LibraryExercise & { deleted: boolean })[] = [];

/**
 * Names for exercise ids (catalog + the user's own); made from the id until the catalog is
 * ready. Deleted ones have a name too, as old workouts and templates still show them.
 */
export function useExerciseNames(db: GritleafDB, state: CatalogState) {
  const [loaded, setAll] = useState<(LibraryExercise & { deleted: boolean })[]>();
  useEffect(() => {
    let live = true;
    db.custom_exercise.toArray().then(
      (rows) => live && setAll(rows.map((row) => ({ ...fromCustom(row), deleted: row.deleted }))),
      // The workout can go on: those exercises show their id instead of a name.
      (cause: unknown) => {
        console.error("Loading your exercises failed", cause);
        if (live) setAll([]);
      },
    );
    return () => {
      live = false;
    };
  }, [db]);
  const all = loaded ?? NO_EXERCISES;
  const name = useCallback(
    (id: string) =>
      all.find((e) => e.id === id)?.name ??
      (state.status === "ready" ? state.library.get(id)?.name : undefined) ??
      nameFromId(id),
    [all, state],
  );
  /** Plates go on it, so the app can say which. */
  const barbell = useCallback(
    (id: string) =>
      (
        all.find((e) => e.id === id) ??
        (state.status === "ready" ? state.library.get(id) : undefined)
      )?.equipment.includes("barbell") ?? false,
    [all, state],
  );
  const custom = useMemo(() => all.filter((e) => !e.deleted), [all]);
  return { name, barbell, custom, ready: loaded !== undefined && state.status !== "loading" };
}

export interface LoggerData {
  session: WorkoutSession;
  sets: WorkoutSet[];
  /** Last time's sets by exercise id. */
  previous: Record<string, WorkoutSet[]>;
  /** Template targets by exercise id; empty without a template (#27). */
  targets: Record<string, Target>;
}

export type Loaded<T> = { status: "loading" } | { status: "done"; value?: T } | { status: "error" };

/** The session in progress, or the one asked for, with its sets and last time's sets; `load` re-reads it. */
export function useSession(workouts: Workouts, sessionId?: string) {
  const [data, setData] = useState<Loaded<LoggerData>>({ status: "loading" });
  const load = useCallback(async () => {
    const session = await (sessionId ? workouts.get(sessionId) : workouts.active());
    if (!session) return setData({ status: "done" });
    const sets = await workouts.setsOf(session.id);
    const targets = await workouts.targets(session);
    const ids = exerciseIds(session, sets);
    const previous = Object.fromEntries(
      await Promise.all(ids.map(async (id) => [id, await workouts.previous(id, session.id)])),
    ) as Record<string, WorkoutSet[]>;
    setData({ status: "done", value: { session, sets, previous, targets } });
  }, [workouts, sessionId]);
  useEffect(() => {
    load().catch((cause: unknown) => {
      console.error("Loading the workout failed", cause);
      setData({ status: "error" });
    });
  }, [load]);
  return { data, load };
}
