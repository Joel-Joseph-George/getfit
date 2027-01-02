import { useState } from "react";
import { Link, useNavigate } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { Card, CardTitle } from "../components/ui/card.tsx";
import { Label, Textarea } from "../components/ui/input.tsx";
import type { GritleafDB } from "../data/db.ts";
import { useCatalog } from "../data/use-catalog.ts";
import { formatDuration, summarize, type LogSetInput, type Workouts } from "../data/workouts.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { useWide } from "../lib/use-wide.ts";
import { useSettled } from "../lib/use-settled.ts";
import { ExerciseBlock, SetsHead } from "./exercise-block.tsx";
import { ExerciseMenu } from "./exercise-menu.tsx";
import { NoteSheet, NoteText, useExerciseNotes } from "./exercise-note.tsx";
import { AddExerciseSheet } from "./exercise-picker.tsx";
import { usePlates } from "./plates.tsx";
import { RestButton, useRest } from "./rest.tsx";
import { DeleteWorkout } from "./workout-delete.tsx";
import {
  NoWorkout,
  Page,
  summaryLine,
  useWorkouts,
  WORKOUT_NOT_LOADED,
  type WorkoutPageProps,
} from "./workout-common.tsx";
import { useSession, useClock, useExerciseNames, type LoggerData } from "./workout-hooks.ts";

/**
 * Workout logging (#25): start a session, add exercises, log sets (prefilled from
 * last time, one tap on ✓), rest timer, edit or delete sets, notes, finish, and
 * the history list. Everything is on-device (Dexie + outbox).
 */

// ---------------------------------------------------------------------------
// Logger
// ---------------------------------------------------------------------------

const LoadingWorkout = () => (
  <Page title="Workout">
    <p className="m-0" role="status">
      Loading workout…
    </p>
  </Page>
);

export function WorkoutPage(props: WorkoutPageProps) {
  const { db, workouts } = useWorkouts(props);
  const navigate = useNavigate();
  const { data, load } = useSession(workouts);

  if (data.status === "loading") {
    return <LoadingWorkout />;
  }
  if (data.status === "error") {
    return (
      <Page title="Workout">
        <ErrorText>{WORKOUT_NOT_LOADED}</ErrorText>
      </Page>
    );
  }
  if (!data.value) {
    return (
      <Page title="Workout">
        <NoWorkout workouts={workouts} onStarted={load} />
      </Page>
    );
  }
  return (
    <Logger
      {...props}
      db={db}
      workouts={workouts}
      data={data.value}
      reload={load}
      onFinished={(id) =>
        void navigate({ to: "/gym/workouts/$sessionId", params: { sessionId: id } })
      }
      onDiscarded={() => void navigate({ to: "/gym" })}
    />
  );
}

function Logger({
  db,
  workouts,
  data,
  reload,
  onFinished,
  onDiscarded,
  baseUrl,
  fetch,
  now,
}: WorkoutPageProps & {
  db: GritleafDB;
  workouts: Workouts;
  data: LoggerData;
  reload: () => Promise<void>;
  onFinished: (id: string) => void;
  onDiscarded: () => void;
}) {
  const { session, sets, previous, targets } = data;
  const { run, error } = useAction();
  const catalog = useCatalog({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) });
  const { name, barbell, custom, ready } = useExerciseNames(db, catalog);
  const t = useClock(now);
  const wide = useWide();
  const rest = useRest(session.id, t, now);
  const plates = usePlates();
  const [adding, setAdding] = useState(false);
  const exerciseNotes = useExerciseNotes(db);
  /** The exercise whose note is being written. */
  const [noting, setNoting] = useState<string>();
  /** The exercise that makes way for another. */
  const [swapping, setSwapping] = useState<string>();
  const [notes, setNotes] = useState(session.notes ?? "");
  const settled = useSettled(ready && exerciseNotes.ready);
  const summary = summarize(session, sets);
  const empty = (session.exercise_ids ?? []).length === 0;

  async function log(exerciseId: string, draft: Omit<LogSetInput, "exercise_id">) {
    return run(async () => {
      await workouts.logSet(session.id, { exercise_id: exerciseId, ...draft });
      rest.start(exerciseId);
      await reload();
    }, "That set wasn't saved. Try again.");
  }

  /** A change to the workout, then a re-read. */
  const change = (action: () => Promise<unknown>) =>
    void run(() => action().then(reload), "That change wasn't saved. Try again.");

  if (!settled) return <LoadingWorkout />;

  const time = formatDuration(t - Date.parse(session.started_at));
  const buttons = (
    <>
      <Button asChild variant="secondary">
        <Link to="/gym/mode">Gym mode</Link>
      </Button>
      <Button
        variant={empty ? "secondary" : "primary"}
        onClick={() =>
          void run(async () => {
            await workouts.setNotes(session.id, notes);
            await workouts.finish(session.id);
            onFinished(session.id);
          }, "Couldn't finish the workout. Try again.")
        }
      >
        Finish
      </Button>
    </>
  );
  const ids = session.exercise_ids ?? [];
  const blocks = ids.map((id, i) => (
    <ExerciseBlock
      key={id}
      inTable={wide}
      rest={<RestButton name={name(id)} exerciseId={id} rest={rest} />}
      plates={barbell(id) ? plates : undefined}
      name={name(id)}
      sets={sets.filter((s) => s.exercise_id === id)}
      previous={previous[id] ?? []}
      target={targets[id]}
      note={
        <NoteText
          note={exerciseNotes.noteFor(id)}
          onEdit={() => setNoting(id)}
          className={wide ? "" : "-my-2"}
        />
      }
      onLog={(draft) => log(id, draft)}
      onUpdate={(setId, changes) => change(() => workouts.updateSet(setId, changes))}
      onDelete={(setId) => change(() => workouts.deleteSet(setId))}
      menu={
        <ExerciseMenu
          name={name(id)}
          sets={sets.filter((s) => s.exercise_id === id).length}
          place={i + 1}
          of={ids.length}
          onMove={(by) => change(() => workouts.moveExercise(session.id, id, by))}
          onRemove={() => change(() => workouts.removeExercise(session.id, id))}
          hasNote={exerciseNotes.noteFor(id) !== undefined}
          onNote={() => setNoting(id)}
          onSwap={() => setSwapping(id)}
        />
      }
    />
  ));
  const addExercise = (
    <>
      <Button
        variant={empty ? "primary" : "secondary"}
        className="w-full md:w-auto md:self-start"
        onClick={() => setAdding(true)}
      >
        + Exercise
      </Button>
      <AddExerciseSheet
        open={adding}
        onOpenChange={setAdding}
        recent={workouts.recentExercises}
        state={catalog}
        custom={custom}
        onPick={(id) => {
          setAdding(false);
          change(() => workouts.addExercise(session.id, id));
        }}
      />
      {swapping && (
        <AddExerciseSheet
          open
          onOpenChange={() => setSwapping(undefined)}
          recent={workouts.recentExercises}
          state={catalog}
          custom={custom}
          swap={{ id: swapping, name: name(swapping) }}
          without={ids}
          onPick={(id) => {
            setSwapping(undefined);
            change(() => workouts.swapExercise(session.id, swapping, id));
          }}
        />
      )}
      {noting && (
        <NoteSheet
          name={name(noting)}
          note={exerciseNotes.noteFor(noting)}
          onSave={(text) => exerciseNotes.save(noting, text)}
          onClose={() => setNoting(undefined)}
        />
      )}
    </>
  );
  const notesBox = (
    <div>
      <Label htmlFor="session-notes">Session notes</Label>
      <Textarea
        id="session-notes"
        value={notes}
        rows={3}
        onChange={(e) => setNotes(e.target.value)}
        onBlur={() =>
          void run(() => workouts.setNotes(session.id, notes), "Your notes weren't saved.")
        }
      />
    </div>
  );
  const discard = (
    <DeleteWorkout
      name="Discard workout"
      description="This workout and its sets go away. It won't be in your history."
      remove={() => workouts.discard(session.id)}
      onDeleted={onDiscarded}
    />
  );
  const restButtons = (
    <>
      <Button
        variant="secondary"
        size="sm"
        onClick={() => rest.add(15)}
        aria-label="Add 15 seconds"
      >
        +15
      </Button>
      <Button variant="secondary" size="sm" onClick={rest.skip}>
        Skip
      </Button>
    </>
  );

  if (wide)
    return (
      <Page title="Workout" actions={buttons}>
        <div className="ledger grid grid-cols-[minmax(0,1fr)_300px] items-start gap-6">
          <div className="flex flex-col gap-4">
            <ErrorText>{error}</ErrorText>
            {empty ? (
              <p className="m-0 border border-dashed border-line-strong p-3.5 text-muted">
                Add your first exercise.
              </p>
            ) : (
              <table className="w-full table-fixed border-collapse border border-line bg-surface">
                <caption className="sr-only">Sets, exercise by exercise</caption>
                <SetsHead />
                {blocks}
              </table>
            )}
            {addExercise}
          </div>
          <aside className="sticky top-8 flex flex-col gap-4" aria-label="Clock and notes">
            <Card>
              <CardTitle>Time</CardTitle>
              <p
                className="tabular m-0 mt-1 font-head text-hero font-bold"
                aria-label="Session time"
                role="timer"
              >
                {time}
              </p>
              <p className="m-0 mt-2 text-secondary text-muted">
                {summaryLine(summary)} · warm-ups not counted
              </p>
            </Card>
            <Card>
              <CardTitle>Rest</CardTitle>
              {rest.left > 0 ? (
                <div className="mt-1 flex items-center gap-2">
                  <span
                    role="timer"
                    aria-label="Rest timer"
                    className="tabular mr-auto font-head text-title-lg font-bold"
                  >
                    {formatDuration(rest.left * 1000)}
                  </span>
                  {restButtons}
                </div>
              ) : (
                <p className="m-0 mt-1 text-muted">Starts when you log a set.</p>
              )}
            </Card>
            {notesBox}
            {discard}
          </aside>
        </div>
      </Page>
    );

  return (
    <Page title="Workout" quiet>
      <div className="flex flex-col gap-4.5">
        {/* On phones this is the page's header, like the day on Food. */}
        <div>
          <div className="flex min-h-tap flex-wrap items-center gap-2 max-md:-mt-1 max-md:pr-11 max-[340px]:gap-1.5 max-[340px]:*:px-2">
            <span
              className="mr-auto tabular font-head text-title font-bold"
              aria-label="Session time"
              role="timer"
            >
              {time}
            </span>
            {buttons}
          </div>
          <p className="m-0 mt-1 text-secondary text-muted">
            {summaryLine(summary)} · warm-ups not counted
          </p>
        </div>

        <ErrorText>{error}</ErrorText>

        {empty && <p className="m-0 text-muted">Add your first exercise.</p>}
        {blocks}
        {addExercise}
        {notesBox}
        {discard}
        {rest.left > 0 && (
          // Stays above the phone's tabs, so starting it doesn't move the rows being tapped.
          <div
            data-theme="dark"
            className="sticky bottom-[calc(var(--tabs-height)+env(safe-area-inset-bottom)+8px)] flex items-center gap-3 bg-raised p-3 text-text md:bottom-4"
          >
            <p className="m-0 flex-1 text-label uppercase text-muted">Rest</p>
            <span
              role="timer"
              aria-label="Rest timer"
              className="tabular font-head text-row-lg font-bold"
            >
              {formatDuration(rest.left * 1000)}
            </span>
            {restButtons}
          </div>
        )}
      </div>
    </Page>
  );
}
