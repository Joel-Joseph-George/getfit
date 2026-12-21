import { useEffect, useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { readGymModePref, saveGymModePref } from "../lib/gym-mode.ts";
import { cn } from "../lib/utils.ts";
import type { WorkoutSession } from "../data/db.ts";
import type { SessionSummary } from "../data/workouts.ts";
import {
  formatDate,
  H2,
  LINK,
  Page,
  summaryLine,
  useWorkouts,
  type WorkoutPageProps,
} from "./workout-common.tsx";

/**
 * Gym home (#25): start or resume a workout, the exercise library link and the
 * history list. Its own chunk: it needs Dexie but not the catalog.
 */

export function GymHomePage(props: WorkoutPageProps) {
  const { workouts } = useWorkouts(props);
  const navigate = useNavigate();
  // Gym mode on session start (#26): saved on this device.
  const [gymMode, setGymMode] = useState(() => readGymModePref(globalThis.localStorage));
  const workoutPath = gymMode ? "/gym/mode" : "/gym/workout";
  const [data, setData] = useState<{ active?: WorkoutSession; history: SessionSummary[] }>();
  useEffect(() => {
    let live = true;
    void Promise.all([workouts.active(), workouts.history()]).then(
      ([active, history]) => live && setData({ ...(active ? { active } : {}), history }),
    );
    return () => {
      live = false;
    };
  }, [workouts]);

  return (
    <Page title="Gym">
      <div className="flex flex-col gap-4.5">
        <div className="flex flex-wrap items-center gap-4">
          {data?.active ? (
            <Button asChild>
              <Link to={workoutPath}>Resume workout</Link>
            </Button>
          ) : (
            <Button
              disabled={!data}
              onClick={() => void workouts.start().then(() => navigate({ to: workoutPath }))}
            >
              Start workout
            </Button>
          )}
          <label className="inline-flex min-h-tap cursor-pointer items-center gap-2">
            <input
              type="checkbox"
              className="size-5 accent-text"
              checked={gymMode}
              onChange={(e) => {
                setGymMode(e.target.checked);
                saveGymModePref(globalThis.localStorage, e.target.checked);
              }}
            />
            Start in Gym mode
          </label>
          <Link to="/gym/exercises" className={LINK}>
            Exercise library
          </Link>
        </div>
        <div>
          <h2 className={cn(H2, "mb-2")}>History</h2>
          {!data ? (
            <p className="m-0" role="status">
              Loading workouts…
            </p>
          ) : data.history.length === 0 ? (
            <p className="m-0 text-muted">No workouts yet.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0" aria-label="Workout history">
              {data.history.map((s) => (
                <li key={s.session.id} className="border-b border-line py-3">
                  <Link
                    to="/gym/workouts/$sessionId"
                    params={{ sessionId: s.session.id }}
                    className="block"
                  >
                    <span className="block font-head text-row font-bold uppercase">
                      {formatDate(s.session.started_at)}
                    </span>
                    <span className="block text-secondary text-muted">{summaryLine(s)}</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Page>
  );
}
