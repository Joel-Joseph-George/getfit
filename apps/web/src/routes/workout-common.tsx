import { useMemo, type ReactNode } from "react";
import { Button } from "../components/ui/button.tsx";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { cn } from "../lib/utils.ts";
import { getDb, type GritleafDB } from "../data/db.ts";
import {
  createWorkouts,
  formatDuration,
  type SessionSummary,
  type Target,
  type Workouts,
} from "../data/workouts.ts";

/** Shared by the Gym home and the workout screens (#25). Kept free of the catalog so the Gym home stays small. */

export interface WorkoutPageProps {
  db?: GritleafDB;
  baseUrl?: string;
  fetch?: typeof fetch;
  now?: () => Date;
}

export function useWorkouts({ db, now }: WorkoutPageProps): { db: GritleafDB; workouts: Workouts } {
  const resolved = db ?? getDb();
  const workouts = useMemo(() => createWorkouts(resolved, now ? { now } : {}), [resolved, now]);
  return { db: resolved, workouts };
}

export function Page({
  title,
  quiet = false,
  actions,
  children,
}: {
  title: string;
  /**
   * The page's own header stands in for the title, which stays for screen readers:
   * on phones only, or "always".
   */
  quiet?: boolean | "always";
  /** Beside the title, at the right edge. */
  actions?: ReactNode;
  children: ReactNode;
}) {
  const heading = (
    <h1
      id="page-title"
      className={cn(
        quiet === "always" ? "sr-only" : "page-title",
        quiet === true && "page-title-quiet",
      )}
    >
      {title}
    </h1>
  );
  return (
    <section className="page" aria-labelledby="page-title">
      {actions ? (
        <div className="mb-2 flex items-start justify-between gap-4">
          {heading}
          <div className="flex items-center gap-4">{actions}</div>
        </div>
      ) : (
        heading
      )}
      {children}
    </section>
  );
}

export const WORKOUT_NOT_LOADED = "Couldn't load your workout. Reload to try again.";

/** For the workout screens when nothing is going: starts one, and says so if that fails. */
export function NoWorkout({
  workouts,
  onStarted,
  size,
}: {
  workouts: Workouts;
  onStarted: () => Promise<void>;
  size?: "lg";
}) {
  const { run, error } = useAction();
  return (
    <>
      <p className="m-0 mb-4">No workout in progress.</p>
      <Button
        {...(size ? { size } : {})}
        onClick={() =>
          void run(() => workouts.start().then(onStarted), "Your workout didn't start. Try again.")
        }
      >
        Start workout
      </Button>
      <ErrorText>{error}</ErrorText>
    </>
  );
}

export const LINK = "underline underline-offset-4";
export const BACK_LINK = "text-secondary text-muted underline underline-offset-4";
export const H2 = "m-0 font-head text-row-lg font-bold uppercase";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
});
/** "Mon 21 Dec" */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso)).replace(",", "");
}

/** "3 sets" */
export const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;

/** "Target: 3 sets of 8" */
export const targetText = (t: Target) => `Target: ${plural(t.sets, "set")} of ${t.reps}`;

/** "3 exercises · 9 sets · 2,514 kg · 45:10" */
export function summaryLine(s: SessionSummary): string {
  return [
    plural(s.exercises, "exercise"),
    plural(s.sets, "set"),
    `${Math.round(s.volume_kg).toLocaleString("en-GB")} kg`,
    ...(s.duration_ms !== undefined ? [formatDuration(s.duration_ms)] : []),
  ].join(" · ");
}
