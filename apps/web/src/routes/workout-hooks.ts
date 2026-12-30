import { useCallback, useEffect, useState } from "react";
import type { GritleafDB, WorkoutSession, WorkoutSet } from "../data/db.ts";
import { fromCustom, label, type LibraryExercise } from "../data/exercises.ts";
import { createRepo } from "../data/repo.ts";
import type { CatalogState } from "../data/catalog-loader.ts";
import type { Target, Workouts } from "../data/workouts.ts";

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

/** "ex:barbell-bench-press" → "Barbell bench press": close to its name, and readable. */
const nameFromId = (id: string) => (id.startsWith("ex:") ? label(id.slice(3)) : id);

/** Names for exercise ids (catalog + the user's own); made from the id until the catalog is ready. */
export function useExerciseNames(db: GritleafDB, state: CatalogState) {
  const [custom, setCustom] = useState<LibraryExercise[]>([]);
  useEffect(() => {
    let live = true;
    void createRepo(db, "custom_exercise")
      .list()
      .then(
        (rows) => live && setCustom(rows.map(fromCustom)),
        // The workout can go on: those exercises show their id instead of a name.
        (cause: unknown) => console.error("Loading your exercises failed", cause),
      );
    return () => {
      live = false;
    };
  }, [db]);
  const name = useCallback(
    (id: string) =>
      custom.find((e) => e.id === id)?.name ??
      (state.status === "ready" ? state.library.get(id)?.name : undefined) ??
      nameFromId(id),
    [custom, state],
  );
  return { name, custom };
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

/** The session in progress with its sets and last time's sets; `load` re-reads it. */
export function useActiveSession(workouts: Workouts) {
  const [data, setData] = useState<Loaded<LoggerData>>({ status: "loading" });
  const load = useCallback(async () => {
    const session = await workouts.active();
    if (!session) return setData({ status: "done" });
    const sets = await workouts.setsOf(session.id);
    const targets = await workouts.targets(session);
    const ids = session.exercise_ids ?? [];
    const previous = Object.fromEntries(
      await Promise.all(ids.map(async (id) => [id, await workouts.previous(id, session.id)])),
    ) as Record<string, WorkoutSet[]>;
    setData({ status: "done", value: { session, sets, previous, targets } });
  }, [workouts]);
  useEffect(() => {
    load().catch((cause: unknown) => {
      console.error("Loading the workout failed", cause);
      setData({ status: "error" });
    });
  }, [load]);
  return { data, load };
}
