import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { Checkbox } from "../components/ui/input.tsx";
import { nameFromId } from "../lib/label.ts";
import { readGymModePref, saveGymModePref } from "../lib/gym-mode.ts";
import { useWide } from "../lib/use-wide.ts";
import { cn } from "../lib/utils.ts";
import type { WorkoutSession, WorkoutTemplate } from "../data/db.ts";
import { createTemplates } from "../data/templates.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { usePart } from "../lib/use-part.ts";
import type { SessionSummary } from "../data/workouts.ts";
import {
  formatDate,
  H2,
  LINK,
  Page,
  plural,
  summaryLine,
  useWorkouts,
  type WorkoutPageProps,
} from "./workout-common.tsx";

/**
 * Gym home (#25): start or resume a workout, templates (#27), the exercise library
 * link and the history list. Its own chunk: it needs Dexie but not the catalog.
 */

// Needs the catalog and the muscle map, which phones don't load here.
const gymLedger = () => import("./gym-ledger.tsx").then((m) => m.GymLedger);

/** At most two lines of exercise names. */
const NAMES = "mt-1 line-clamp-2 text-secondary";

const LOADING = (
  <p className="m-0" role="status">
    Loading workouts…
  </p>
);

export function GymHomePage(props: WorkoutPageProps) {
  const { baseUrl, fetch, now } = props;
  const wide = useWide();
  const GymLedger = usePart(wide ? gymLedger : undefined);
  const { db, workouts } = useWorkouts(props);
  const navigate = useNavigate();
  // Gym mode on session start (#26): saved on this device.
  const [gymMode, setGymMode] = useState(() => readGymModePref(globalThis.localStorage));
  const workoutPath = gymMode ? "/gym/mode" : "/gym/workout";
  const [data, setData] = useState<{
    active?: WorkoutSession;
    history: SessionSummary[];
    templates: WorkoutTemplate[];
    /** Names of the user's own exercises, deleted ones too. */
    own: Map<string, string>;
  }>();
  const { run, error, setError, busy } = useAction();
  useEffect(() => {
    let live = true;
    Promise.all([
      workouts.active(),
      workouts.history(),
      createTemplates(db).list(),
      db.custom_exercise.toArray().catch((cause: unknown) => {
        // The page works without them: those show their id instead of a name.
        console.error("Loading your exercises failed", cause);
        return [];
      }),
    ]).then(
      ([active, history, templates, custom]) =>
        live &&
        setData({
          ...(active ? { active } : {}),
          history,
          templates,
          own: new Map(custom.map((e) => [e.id, e.name])),
        }),
      (cause: unknown) => {
        console.error("Loading workouts failed", cause);
        if (live) setError("Couldn't load your workouts. Reload to try again.");
      },
    );
    return () => {
      live = false;
    };
  }, [workouts, db, setError]);

  // Until then it isn't known whether the first button starts a workout or resumes one.
  if (!error && (!data || (wide && !GymLedger)))
    return (
      <Page title="Gym">
        {/* The same width as the page will have. */}
        <div className={wide ? "ledger" : undefined}>{LOADING}</div>
      </Page>
    );

  const start = (template?: WorkoutTemplate) =>
    void run(async () => {
      await workouts.start(template);
      await navigate({ to: workoutPath });
    }, "Couldn't start the workout. Try again.");

  /** "Barbell squat, Leg press": what's in a template or workout. */
  const names = (ids: readonly string[]) =>
    ids.map((id) => data?.own.get(id) ?? nameFromId(id)).join(", ");

  const startButton = data?.active ? (
    <Button asChild size="lg" className="w-full md:w-auto">
      <Link to={workoutPath}>Resume workout</Link>
    </Button>
  ) : (
    <Button size="lg" className="w-full md:w-auto" disabled={!data || busy} onClick={() => start()}>
      Start workout
    </Button>
  );
  const gymModeBox = (
    <label className="inline-flex min-h-tap cursor-pointer items-center gap-2">
      <Checkbox
        checked={gymMode}
        onChange={(e) => {
          setGymMode(e.target.checked);
          saveGymModePref(globalThis.localStorage, e.target.checked);
        }}
      />
      Start in Gym mode
    </label>
  );

  if (wide)
    return (
      <Page
        title="Gym"
        actions={
          <>
            {gymModeBox}
            {startButton}
          </>
        }
      >
        <ErrorText>{error}</ErrorText>
        {data && GymLedger && (
          <GymLedger
            source={{ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) }}
            templates={data.templates}
            history={data.history}
            names={names}
            canStart={!busy && data.active === undefined}
            onStart={start}
            now={now}
          />
        )}
      </Page>
    );

  return (
    <Page title="Gym">
      <div className="flex flex-col gap-4.5">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 md:justify-start">
          {startButton}
          {gymModeBox}
          <Link to="/gym/exercises" className={cn(LINK, "inline-flex min-h-tap items-center")}>
            Exercise library
          </Link>
        </div>
        <ErrorText>{error}</ErrorText>
        {data && (
          <>
            <div>
              <div className="mb-2 flex items-center justify-between gap-4">
                <h2 className={H2}>Templates</h2>
                <Link
                  to="/gym/templates/new"
                  className={cn(LINK, "inline-flex min-h-tap items-center")}
                >
                  New template
                </Link>
              </div>
              {data.templates.length === 0 && (
                <div className="border border-dashed border-line-strong p-3.5">
                  <p className="m-0">No templates yet.</p>
                  <p className="m-0 text-secondary text-muted">
                    Save the exercises you do together, like a push day, and start them with one
                    tap.
                  </p>
                  <Button asChild variant="secondary" className="mt-3">
                    <Link to="/gym/templates/ready">Ready-made templates</Link>
                  </Button>
                </div>
              )}
              {data.templates.length > 0 && (
                <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Templates">
                  {data.templates.map((t) => (
                    <li
                      key={t.id}
                      className="flex items-center justify-between gap-3 border border-line bg-surface p-3.5"
                    >
                      <Link
                        to="/gym/templates/$templateId"
                        params={{ templateId: t.id }}
                        className="block min-w-0 flex-1"
                      >
                        <span className="block font-head text-row font-bold break-words uppercase">
                          {t.name}
                        </span>
                        <span className="block text-secondary text-muted">
                          {plural(t.exercises.length, "exercise")} ·{" "}
                          {plural(
                            t.exercises.reduce((n, e) => n + e.sets, 0),
                            "set",
                          )}
                        </span>
                        <span className={NAMES}>
                          {names(t.exercises.map((e) => e.exercise_id))}
                        </span>
                      </Link>
                      {/* One workout at a time: resume or finish it first. */}
                      <Button
                        variant="secondary"
                        aria-label={`Start ${t.name}`}
                        disabled={busy || data.active !== undefined}
                        onClick={() => start(t)}
                      >
                        Start
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between gap-4">
                <h2 className={H2}>History</h2>
                {data.history.length > 0 && (
                  <Link
                    to="/progress/calendar"
                    className={cn(LINK, "inline-flex min-h-tap items-center")}
                  >
                    Calendar
                  </Link>
                )}
              </div>
              {data.history.length === 0 ? (
                <p className="m-0 border border-dashed border-line-strong p-3.5">
                  No workouts yet. <span className="text-muted">Finished ones show up here.</span>
                </p>
              ) : (
                <ul className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Workout history">
                  {data.history.map((s) => (
                    <li key={s.session.id} className="border border-line bg-surface">
                      <Link
                        to="/gym/workouts/$sessionId"
                        params={{ sessionId: s.session.id }}
                        className="block p-3.5"
                      >
                        <span className="block font-head text-row font-bold uppercase">
                          {formatDate(s.session.started_at)}
                        </span>
                        <span className="block text-secondary text-muted">{summaryLine(s)}</span>
                        <span className={NAMES}>{names(s.exercise_ids)}</span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </>
        )}
      </div>
    </Page>
  );
}
