import { useState, type FormEvent } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { Card } from "../components/ui/card.tsx";
import { Input, Label, Textarea } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import type { WorkoutSession } from "../data/db.ts";
import { useCatalog } from "../data/use-catalog.ts";
import { exerciseIds } from "../data/workouts.ts";
import { isIsoDate, isoDate } from "../lib/dates.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { useSettled } from "../lib/use-settled.ts";
import { ExerciseBlock } from "./exercise-block.tsx";
import { ExerciseMenu } from "./exercise-menu.tsx";
import { AddExerciseSheet } from "./exercise-picker.tsx";
import {
  formatDate,
  LINK,
  Page,
  useWorkouts,
  WORKOUT_NOT_LOADED,
  type WorkoutPageProps,
} from "./workout-common.tsx";
import { useExerciseNames, useSession } from "./workout-hooks.ts";

/**
 * Corrects a finished workout (#102): its time, exercises, sets and notes. Each change is
 * saved when it's made, like while logging.
 */

const NOT_SAVED = "That change wasn't saved. Try again.";
const clock = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit" });
/** Longer than anyone trains, short enough to catch a wrong number. */
const MAX_MINUTES = 24 * 60;

const minutesOf = ({ started_at, ended_at }: WorkoutSession) =>
  ended_at ? Math.max(1, Math.round((Date.parse(ended_at) - Date.parse(started_at)) / 60_000)) : 1;

export function WorkoutEditPage({ sessionId, ...props }: WorkoutPageProps & { sessionId: string }) {
  const navigate = useNavigate();
  const { db, workouts } = useWorkouts(props);
  const { baseUrl, fetch, now = () => new Date() } = props;
  const { data, load } = useSession(workouts, sessionId);
  const { run, error } = useAction();
  const catalog = useCatalog({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) });
  const { name, custom, ready } = useExerciseNames(db, catalog);
  const settled = useSettled(ready);
  const [sheet, setSheet] = useState<"exercise" | "time">();
  /** What's typed; until then, what's saved. */
  const [typedNotes, setNotes] = useState<string>();

  if (data.status !== "done" || !data.value || !settled)
    return (
      <Page title="Edit workout">
        {data.status === "loading" || !settled ? (
          <p className="m-0" role="status">
            Loading workout…
          </p>
        ) : data.status === "error" ? (
          <ErrorText>{WORKOUT_NOT_LOADED}</ErrorText>
        ) : (
          <p className="m-0">
            That workout isn't on this device.{" "}
            <Link to="/gym" className={LINK}>
              Gym
            </Link>
          </p>
        )}
      </Page>
    );

  const { session, sets, previous, targets } = data.value;
  const ids = exerciseIds(session, sets);
  const start = new Date(session.started_at);
  const notes = typedNotes ?? session.notes ?? "";
  /** A change to the workout, then a re-read. */
  const change = (action: () => Promise<unknown>) => run(() => action().then(load), NOT_SAVED);
  const saveNotes = async () => {
    if (typedNotes !== undefined) await workouts.setNotes(session.id, typedNotes);
  };

  return (
    <Page title="Edit workout">
      <div className="flex max-w-3xl flex-col gap-4">
        <ErrorText>{error}</ErrorText>
        <Card className="flex items-center justify-between gap-3">
          <p className="m-0">
            <strong>{formatDate(session.started_at)}</strong>, {clock.format(start)}
            <span className="block text-secondary text-muted">{minutesOf(session)} min</span>
          </p>
          <Button variant="secondary" onClick={() => setSheet("time")}>
            Change time
          </Button>
        </Card>
        <p className="m-0 text-secondary text-muted">Tap a set's number to change or delete it.</p>
        {ids.map((id, i) => (
          <ExerciseBlock
            key={id}
            name={name(id)}
            sets={sets.filter((s) => s.exercise_id === id)}
            previous={previous[id] ?? []}
            target={targets[id]}
            onLog={(draft) =>
              change(() => workouts.logSet(session.id, { exercise_id: id, ...draft }))
            }
            onUpdate={(setId, changes) => void change(() => workouts.updateSet(setId, changes))}
            onDelete={(setId) => void change(() => workouts.deleteSet(setId))}
            menu={
              <ExerciseMenu
                name={name(id)}
                sets={sets.filter((s) => s.exercise_id === id).length}
                place={i + 1}
                of={ids.length}
                onMove={(by) => void change(() => workouts.moveExercise(session.id, id, by))}
                onRemove={() => void change(() => workouts.removeExercise(session.id, id))}
              />
            }
          />
        ))}
        <Button
          variant="secondary"
          className="w-full md:w-auto md:self-start"
          onClick={() => setSheet("exercise")}
        >
          + Exercise
        </Button>
        <div>
          <Label htmlFor="session-notes">Session notes</Label>
          <Textarea
            id="session-notes"
            value={notes}
            rows={3}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => void run(saveNotes, "Your notes weren't saved.")}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button
            onClick={() =>
              void run(async () => {
                await saveNotes();
                await navigate({
                  to: "/gym/workouts/$sessionId",
                  params: { sessionId },
                  replace: true,
                });
              }, NOT_SAVED)
            }
          >
            Done
          </Button>
          <p className="m-0 text-secondary text-muted">Each change is saved as you make it.</p>
        </div>
      </div>
      <AddExerciseSheet
        open={sheet === "exercise"}
        onOpenChange={(open) => setSheet(open ? "exercise" : undefined)}
        recent={workouts.recentExercises}
        state={catalog}
        custom={custom}
        onPick={(id) => {
          setSheet(undefined);
          void change(() => workouts.addExercise(session.id, id));
        }}
      />
      {sheet === "time" && (
        <TimeSheet
          session={session}
          now={now}
          onClose={() => setSheet(undefined)}
          onSave={async (at, minutes) => {
            await workouts.setTimes(session.id, at, minutes);
            await load();
          }}
        />
      )}
    </Page>
  );
}

/** What's wrong with a typed time, in words for the user. */
function timeProblem(date: string, time: string, minutes: number, now: Date): string | undefined {
  if (!isIsoDate(date)) return "Choose a date.";
  if (!/^\d{2}:\d{2}$/.test(time)) return "Choose when it started.";
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_MINUTES)
    return `Minutes should be from 1 to ${MAX_MINUTES}.`;
  // To the minute, like the boxes: a workout that has just ended is fine.
  const end = new Date(`${date}T${time}`).getTime() + (minutes - 1) * 60_000;
  return end > now.getTime() ? "That ends in the future." : undefined;
}

function TimeSheet({
  session,
  now,
  onClose,
  onSave,
}: {
  session: WorkoutSession;
  now: () => Date;
  onClose: () => void;
  onSave: (start: Date, minutes: number) => Promise<void>;
}) {
  const { run, error, setError, busy } = useAction();
  const start = new Date(session.started_at);
  const [date, setDate] = useState(isoDate(start));
  const [time, setTime] = useState(clock.format(start));
  const [minutes, setMinutes] = useState(String(minutesOf(session)));

  function submit(e: FormEvent) {
    e.preventDefault();
    const length = Number(minutes);
    const problem = timeProblem(date, time, length, now());
    if (problem) return setError(problem);
    void run(async () => {
      await onSave(new Date(`${date}T${time}`), length);
      onClose();
    }, NOT_SAVED);
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title="Change time"
        footer={
          <Button type="submit" form="workout-time" className="flex-1" disabled={busy}>
            Save
          </Button>
        }
      >
        <form id="workout-time" className="flex flex-col gap-4" onSubmit={submit} noValidate>
          <div>
            <Label htmlFor="workout-date">Date</Label>
            <Input
              id="workout-date"
              type="date"
              max={isoDate(now())}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label htmlFor="workout-start">Started</Label>
              <Input
                id="workout-start"
                type="time"
                value={time}
                onChange={(e) => setTime(e.target.value)}
              />
            </div>
            <div>
              <Label htmlFor="workout-minutes">Minutes</Label>
              <Input
                id="workout-minutes"
                inputMode="numeric"
                autoComplete="off"
                className="tabular"
                value={minutes}
                onChange={(e) => setMinutes(e.target.value)}
              />
            </div>
          </div>
          <ErrorText>{error}</ErrorText>
        </form>
      </SheetContent>
    </Sheet>
  );
}

/** Route wrapper: reads the id from the URL. */
export function WorkoutEditRoute() {
  const { sessionId = "" } = useParams({ strict: false });
  return <WorkoutEditPage sessionId={sessionId} />;
}
