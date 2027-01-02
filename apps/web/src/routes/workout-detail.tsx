import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { Card, CardContent, CardHeader, CardTitle } from "../components/ui/card.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import type { GritleafDB, WorkoutSession, WorkoutSet } from "../data/db.ts";
import { createTemplates, exercisesFromWorkout, MAX_NAME } from "../data/templates.ts";
import {
  bestSetText,
  loadTraining,
  newBests,
  type NewBest,
  type TrainingData,
} from "../data/training.ts";
import { useCatalog } from "../data/use-catalog.ts";
import {
  badges,
  exerciseIds,
  formatDuration,
  formatSet,
  setTypeOf,
  summarize,
  type Workouts,
} from "../data/workouts.ts";
import { isoDate } from "../lib/dates.ts";
import { readGymModePref } from "../lib/gym-mode.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { cn } from "../lib/utils.ts";
import { useSettled } from "../lib/use-settled.ts";
import { nameFromId } from "../lib/label.ts";
import { MuscleCard } from "./training-cards.tsx";
import {
  BACK_LINK,
  formatDate,
  LINK,
  Page,
  useWorkouts,
  WORKOUT_NOT_LOADED,
  type WorkoutPageProps,
} from "./workout-common.tsx";
import { DeleteWorkout } from "./workout-delete.tsx";
import type { Loaded } from "./workout-hooks.ts";

/** A finished workout (#25, #102): its totals, new bests, muscles worked and every set. */

interface Finished {
  session: WorkoutSession;
  sets: WorkoutSet[];
  training: TrainingData;
  /** Another workout is in progress. */
  busy: boolean;
}

export function WorkoutDetailPage(props: WorkoutPageProps & { sessionId: string }) {
  const { db, workouts } = useWorkouts(props);
  const { sessionId, baseUrl, fetch } = props;
  const catalog = useCatalog({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) });
  const [data, setData] = useState<Loaded<Finished>>({ status: "loading" });
  const navigate = useNavigate();
  useEffect(() => {
    let live = true;
    void Promise.all([
      workouts.get(sessionId),
      workouts.setsOf(sessionId),
      loadTraining(db),
      workouts.active(),
    ]).then(
      ([session, sets, training, active]) =>
        live &&
        setData({
          status: "done",
          ...(session ? { value: { session, sets, training, busy: !!active } } : {}),
        }),
      (cause: unknown) => {
        console.error("Loading the workout failed", cause);
        if (live) setData({ status: "error" });
      },
    );
    return () => {
      live = false;
    };
  }, [db, workouts, sessionId]);

  const back = (
    <p className="m-0 mb-4">
      <Link to="/gym" className={BACK_LINK}>
        Gym
      </Link>
    </p>
  );
  const settled = useSettled(catalog.status !== "loading");
  if (data.status !== "done" || !data.value || !settled) {
    return (
      <Page title="Workout">
        {back}
        {data.status === "loading" || !settled ? (
          <p className="m-0" role="status">
            Loading workout…
          </p>
        ) : data.status === "error" ? (
          <ErrorText>{WORKOUT_NOT_LOADED}</ErrorText>
        ) : (
          <p className="m-0">That workout isn't on this device.</p>
        )}
      </Page>
    );
  }
  const { session, sets, training, busy } = data.value;
  const ids = exerciseIds(session, sets);
  const own = (id: string) => training.custom.find((e) => e.id === id);
  const inLibrary = (id: string) =>
    catalog.status === "ready" ? catalog.library.get(id) : undefined;
  const name = (id: string) => (own(id) ?? inLibrary(id))?.name ?? nameFromId(id);
  const counted = sets.filter((s) => setTypeOf(s) !== "W");
  return (
    <Page title={formatDate(session.started_at)}>
      {back}
      <div className="flex flex-col gap-3.5">
        <Totals session={session} sets={sets} />
        <NewBests bests={newBests(training.workouts, session.id)} name={name} />
        {counted.length > 0 && (
          <MuscleCard
            title="Muscles worked"
            workouts={[{ date: isoDate(new Date(session.started_at)), sets: counted }]}
            custom={training.custom}
            catalog={catalog}
          />
        )}
        {session.notes && <p className="m-0 whitespace-pre-line text-muted">{session.notes}</p>}
        {ids.map((id) => (
          <Card key={id}>
            <CardTitle className="mb-2">
              {inLibrary(id) || own(id)?.deleted === false ? (
                <Link to="/gym/exercises/$exerciseId" params={{ exerciseId: id }} className={LINK}>
                  {name(id)}
                </Link>
              ) : (
                name(id)
              )}
            </CardTitle>
            <SetList name={name(id)} sets={sets.filter((s) => s.exercise_id === id)} />
          </Card>
        ))}
        <div className="flex flex-wrap gap-3">
          {session.ended_at && (
            <DoAgain
              workouts={workouts}
              templateId={session.template_id}
              // Their own exercises that they deleted since can't be logged any more.
              ids={ids.filter((id) => !own(id)?.deleted)}
              busy={busy}
            />
          )}
          {/* The one in progress is changed where it's logged. */}
          {session.ended_at && (
            <Button asChild variant="secondary">
              {/* Replaced both ways, so "back" is still Gym after editing. */}
              <Link to="/gym/workouts/$sessionId/edit" params={{ sessionId }} replace>
                Edit workout
              </Link>
            </Button>
          )}
          <SaveAsTemplate db={db} session={session} sets={sets} />
        </div>
        <DeleteWorkout
          name="Delete workout"
          description="Its sets go away too, from your history, bests and charts."
          remove={() => workouts.discard(session.id)}
          onDeleted={() => void navigate({ to: "/gym", replace: true })}
        />
      </div>
    </Page>
  );
}

/** The dark panel on top, like the food diary's: the time, then what was done in it. */
function Totals({ session, sets }: { session: WorkoutSession; sets: WorkoutSet[] }) {
  const { duration_ms, exercises, sets: counted, volume_kg } = summarize(session, sets);
  const figures = [
    ["Exercises", String(exercises), ""],
    ["Sets", String(counted), ""],
    // Nothing to add up in a workout without weights.
    ...(volume_kg > 0 ? [["Lifted", Math.round(volume_kg).toLocaleString("en-GB"), "kg"]] : []),
  ];
  return (
    <Card data-theme="dark" className="border-0 bg-raised" data-testid="workout-summary">
      {duration_ms !== undefined && (
        <p className="m-0 mb-3 flex items-baseline gap-2">
          <strong className="tabular font-head text-hero">{formatDuration(duration_ms)}</strong>{" "}
          <span className="text-muted">{duration_ms < 3_600_000 ? "min" : "h"}</span>
        </p>
      )}
      {/* 1fr, not grid-cols-3: a column may grow for a big number in big text. */}
      <dl className="m-0 grid grid-cols-[repeat(3,1fr)] gap-3">
        {figures.map(([label, value, unit]) => (
          <div key={label}>
            <dt className="text-secondary text-muted">{label}</dt>
            <dd className="tabular m-0 font-head text-title font-bold whitespace-nowrap">
              {value}
              {unit && <span className="font-body text-body font-normal text-muted"> {unit}</span>}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

function NewBests({ bests, name }: { bests: NewBest[]; name: (id: string) => string }) {
  if (bests.length === 0) return null;
  return (
    <Card state="next" role="group" aria-label="New bests">
      <CardHeader>
        <CardTitle>{bests.length === 1 ? "New best" : `${bests.length} new bests`}</CardTitle>
      </CardHeader>
      <CardContent>
        <ul className="m-0 flex list-none flex-col p-0" aria-label="New bests">
          {bests.map(({ exercise_id, best, before }) => (
            <li
              key={exercise_id}
              className="flex items-center justify-between gap-3 border-t border-line py-2"
            >
              <span className="min-w-0 break-words">{name(exercise_id)}</span>{" "}
              <span className="shrink-0 text-right">
                <strong className="tabular block font-head text-row">{bestSetText(best)}</strong>{" "}
                <span className="tabular block text-secondary text-muted">
                  before {bestSetText(before)}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function SetList({ name, sets }: { name: string; sets: WorkoutSet[] }) {
  const labels = badges(sets);
  if (sets.length === 0) return <p className="m-0 text-muted">No sets.</p>;
  return (
    <ul className="m-0 flex list-none flex-col gap-1 p-0" aria-label={`${name} sets`}>
      {sets.map((s, i) => (
        <li key={s.id} className={cn("flex gap-3", setTypeOf(s) === "W" && "text-muted")}>
          <span className="w-6 font-head font-bold">{labels[i]}</span>
          <span className="tabular">
            {formatSet(s)}
            {s.rpe !== undefined ? ` · RPE ${s.rpe}` : ""}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** Starts a new workout with the same exercises (#102); each is prefilled from its last time. */
function DoAgain({
  workouts,
  templateId,
  ids,
  busy: other,
}: {
  workouts: Workouts;
  templateId: string | undefined;
  ids: string[];
  busy: boolean;
}) {
  const navigate = useNavigate();
  const { run, error, busy } = useAction();
  if (ids.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      <Button
        variant="secondary"
        className="self-start"
        disabled={busy || other}
        onClick={() =>
          void run(async () => {
            await workouts.start({
              id: templateId,
              exercises: ids.map((exercise_id) => ({ exercise_id })),
            });
            const gymMode = readGymModePref(globalThis.localStorage);
            await navigate({ to: gymMode ? "/gym/mode" : "/gym/workout" });
          }, "Couldn't start the workout. Try again.")
        }
      >
        Do it again
      </Button>
      {/* One workout at a time. */}
      {other && (
        <p className="m-0 text-secondary text-muted">Finish the workout in progress first.</p>
      )}
      <ErrorText>{error}</ErrorText>
    </div>
  );
}

/** "Save as template" (#27): names the workout's exercises, sets and reps as a routine. */
function SaveAsTemplate({
  db,
  session,
  sets,
}: {
  db: GritleafDB;
  session: WorkoutSession;
  sets: WorkoutSet[];
}) {
  const navigate = useNavigate();
  const { run, error, busy } = useAction();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const exercises = exercisesFromWorkout(session, sets);
  if (exercises.length === 0) return null;
  return (
    <div>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Save as template
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          title="Save as template"
          description="Keeps the exercises, sets and reps. Warm-ups are left out."
        >
          <form
            className="flex flex-col gap-4 pb-2"
            onSubmit={(e) => {
              e.preventDefault();
              void run(async () => {
                const saved = await createTemplates(db).save({ name, exercises });
                await navigate({
                  to: "/gym/templates/$templateId",
                  params: { templateId: saved.id },
                });
              }, "The template wasn't saved. Try again.");
            }}
          >
            <div>
              <Label htmlFor="template-name">Template name</Label>
              <Input
                id="template-name"
                value={name}
                maxLength={MAX_NAME}
                onChange={(e) => setName(e.target.value)}
              />
            </div>
            <ErrorText>{error}</ErrorText>
            <Button type="submit" disabled={busy || !name.trim()}>
              Save template
            </Button>
          </form>
        </SheetContent>
      </Sheet>
    </div>
  );
}

/** Route wrapper: reads the id from the URL. */
export function WorkoutDetailRoute() {
  const { sessionId = "" } = useParams({ strict: false });
  return <WorkoutDetailPage sessionId={sessionId} />;
}
