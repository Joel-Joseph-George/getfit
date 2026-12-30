import { useEffect, useState, type ComponentProps } from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Select } from "../components/ui/select.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import { cn } from "../lib/utils.ts";
import { type GritleafDB, type SetType, type WorkoutSession, type WorkoutSet } from "../data/db.ts";
import { useCatalog } from "../data/use-catalog.ts";
import { createTemplates, exercisesFromWorkout, MAX_NAME } from "../data/templates.ts";
import { nextDraft, suggestNext } from "../data/suggest.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { AddExerciseSheet } from "./exercise-picker.tsx";
import {
  badges,
  countedSets,
  DEFAULT_REST_S,
  formatDuration,
  formatKg,
  formatSet,
  SET_TYPE_NAMES,
  SET_TYPES,
  setTypeOf,
  summarize,
  type LogSetInput,
  type SetChanges,
  type Target,
  type Workouts,
} from "../data/workouts.ts";
import {
  BACK_LINK,
  formatDate,
  H2,
  NoWorkout,
  Page,
  summaryLine,
  targetText,
  useWorkouts,
  WORKOUT_NOT_LOADED,
  type WorkoutPageProps,
} from "./workout-common.tsx";
import { SuggestionLine } from "./suggestion-line.tsx";
import {
  useActiveSession,
  useClock,
  useExerciseNames,
  type Loaded,
  type LoggerData,
} from "./workout-hooks.ts";

/**
 * Workout logging (#25): start a session, add exercises, log sets (prefilled from
 * last time, one tap on ✓), rest timer, edit or delete sets, notes, finish, and
 * the history list. Everything is on-device (Dexie + outbox).
 */

// ---------------------------------------------------------------------------
// Logger
// ---------------------------------------------------------------------------

export function WorkoutPage(props: WorkoutPageProps) {
  const { db, workouts } = useWorkouts(props);
  const navigate = useNavigate();
  const { data, load } = useActiveSession(workouts);

  if (data.status === "loading") {
    return (
      <Page title="Workout">
        <p className="m-0" role="status">
          Loading workout…
        </p>
      </Page>
    );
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
    />
  );
}

function Logger({
  db,
  workouts,
  data,
  reload,
  onFinished,
  baseUrl,
  fetch,
  now,
}: WorkoutPageProps & {
  db: GritleafDB;
  workouts: Workouts;
  data: LoggerData;
  reload: () => Promise<void>;
  onFinished: (id: string) => void;
}) {
  const { session, sets, previous, targets } = data;
  const { run, error } = useAction();
  const catalog = useCatalog({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) });
  const { name, custom } = useExerciseNames(db, catalog);
  const t = useClock(now);
  const [restEndsAt, setRestEndsAt] = useState<number>();
  const [adding, setAdding] = useState(false);
  const [notes, setNotes] = useState(session.notes ?? "");
  const summary = summarize(session, sets);
  const empty = (session.exercise_ids ?? []).length === 0;
  const rest = restEndsAt !== undefined ? Math.ceil((restEndsAt - t) / 1000) : 0;

  async function log(exerciseId: string, draft: Omit<LogSetInput, "exercise_id">) {
    return run(async () => {
      await workouts.logSet(session.id, { exercise_id: exerciseId, ...draft });
      setRestEndsAt((now?.() ?? new Date()).getTime() + DEFAULT_REST_S * 1000);
      await reload();
    }, "That set wasn't saved. Try again.");
  }

  /** A change to the workout, then a re-read. */
  const change = (action: () => Promise<unknown>) =>
    void run(() => action().then(reload), "That change wasn't saved. Try again.");

  return (
    <Page title="Workout" quiet>
      <div className="flex flex-col gap-4.5">
        {/* On phones this is the page's header, like the day on Food. */}
        <div>
          <div className="flex min-h-tap flex-wrap items-center gap-2 max-md:-mt-1 max-md:pr-11">
            <span
              className="mr-auto tabular font-head text-title font-bold"
              aria-label="Session time"
              role="timer"
            >
              {formatDuration(t - Date.parse(session.started_at))}
            </span>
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
          </div>
          <p className="m-0 mt-1 text-secondary text-muted">
            {summaryLine(summary)} · warm-ups not counted
          </p>
        </div>

        <ErrorText>{error}</ErrorText>

        {empty && <p className="m-0 text-muted">Add your first exercise.</p>}
        {(session.exercise_ids ?? []).map((id) => (
          <ExerciseBlock
            key={id}
            name={name(id)}
            sets={sets.filter((s) => s.exercise_id === id)}
            previous={previous[id] ?? []}
            target={targets[id]}
            onLog={(draft) => log(id, draft)}
            onUpdate={(setId, changes) => change(() => workouts.updateSet(setId, changes))}
            onDelete={(setId) => change(() => workouts.deleteSet(setId))}
            onRemove={() => change(() => workouts.removeExercise(session.id, id))}
          />
        ))}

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

        <div>
          <Label htmlFor="session-notes">Session notes</Label>
          <textarea
            id="session-notes"
            value={notes}
            rows={3}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() =>
              void run(() => workouts.setNotes(session.id, notes), "Your notes weren't saved.")
            }
            className="block w-full border-[1.5px] border-text bg-surface p-3 text-body-lg text-text"
          />
        </div>

        {rest > 0 && (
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
              {formatDuration(rest * 1000)}
            </span>
            <Button
              variant="secondary"
              size="sm"
              onClick={() => setRestEndsAt((r) => (r ?? 0) + 15_000)}
              aria-label="Add 15 seconds"
            >
              +15
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setRestEndsAt(undefined)}>
              Skip
            </Button>
          </div>
        )}
      </div>
    </Page>
  );
}

/** "1" working, grey "W" warm-up, ink letters for the other types. */
function Badge({
  label,
  kind,
  ...props
}: { label: string; kind: SetType } & Omit<ComponentProps<"button">, "type">) {
  return (
    <button
      type="button"
      className={cn(
        "inline-flex size-tap cursor-pointer items-center justify-center font-head text-row font-bold",
        kind === "W" ? "bg-line text-muted" : kind === "working" ? "text-text" : "bg-text text-bg",
      )}
      {...props}
    >
      {label}
    </button>
  );
}

const CELL = "px-1 py-1 text-center";
const NUM_INPUT = "min-h-tap w-full max-w-24 px-2 text-center tabular";

function ExerciseBlock({
  name,
  sets,
  previous,
  target,
  onLog,
  onUpdate,
  onDelete,
  onRemove,
}: {
  name: string;
  sets: WorkoutSet[];
  previous: WorkoutSet[];
  /** From the template the workout was started from, if any. */
  target?: Target | undefined;
  /** Resolves to whether the set was saved. */
  onLog: (draft: Omit<LogSetInput, "exercise_id">) => Promise<boolean>;
  onUpdate: (id: string, changes: SetChanges) => void;
  onDelete: (id: string) => void;
  onRemove: () => void;
}) {
  const suggestion = suggestNext(previous, target);
  const prefill = nextDraft(sets, previous, target?.reps, suggestion);
  const [kg, setKg] = useState(String(prefill.weight_kg ? formatKg(prefill.weight_kg) : ""));
  const [reps, setReps] = useState(prefill.reps !== undefined ? String(prefill.reps) : "");
  const [type, setType] = useState<SetType>(prefill.set_type);
  const [rpe, setRpe] = useState<number>();
  const [editing, setEditing] = useState<WorkoutSet | "draft">();
  const labels = badges([...sets, { set_type: type, is_warmup: type === "W" }]);
  const nextLabel = labels.at(-1)!;
  const repsN = Number(reps);
  const kgN = kg === "" ? 0 : Number(kg);
  const valid =
    reps !== "" && Number.isInteger(repsN) && repsN > 0 && Number.isFinite(kgN) && kgN >= 0;

  async function submit() {
    const saved = await onLog({
      weight_kg: kgN,
      reps: repsN,
      set_type: type,
      ...(rpe !== undefined ? { rpe } : {}),
    });
    if (!saved) return;
    // Prefill the next row from what's next last time (or this set).
    const done = { weight_kg: kgN, reps: repsN, set_type: type } as WorkoutSet;
    const next = nextDraft([...sets, done], previous, target?.reps, suggestion);
    setKg(next.weight_kg ? formatKg(next.weight_kg) : "");
    setReps(next.reps !== undefined ? String(next.reps) : "");
    setType(next.set_type);
    setRpe(undefined);
  }

  return (
    <div className="flex flex-col gap-2 border border-line bg-surface p-3">
      <div className="flex items-start justify-between gap-3">
        <h2 className={H2}>{name}</h2>
        {sets.length === 0 && (
          <Button
            variant="tertiary"
            size="icon"
            className="-my-2 -mr-2 text-muted no-underline"
            onClick={onRemove}
            aria-label={`Remove ${name}`}
          >
            ×
          </Button>
        )}
      </div>
      {target && <p className="m-0 text-secondary text-muted">{targetText(target)}</p>}
      {/* Until the first set that counts: after that the rows follow it. */}
      {suggestion && countedSets(sets) === 0 && (
        <SuggestionLine
          suggestion={suggestion}
          onUse={
            type === "W"
              ? undefined
              : () => {
                  setKg(suggestion.weight_kg ? formatKg(suggestion.weight_kg) : "");
                  setReps(String(suggestion.reps));
                }
          }
        />
      )}
      <table className="w-full border-collapse">
        <caption className="sr-only">{name} sets</caption>
        <thead>
          <tr className="text-label uppercase text-muted">
            <th scope="col" className={CELL}>
              Set
            </th>
            <th scope="col" className={CELL}>
              Previous
            </th>
            <th scope="col" className={CELL}>
              kg
            </th>
            <th scope="col" className={CELL}>
              Reps
            </th>
            <th scope="col" className={CELL}>
              <span className="sr-only">Done</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {sets.map((s, i) => (
            <tr
              key={s.id}
              className={cn("border-t border-line", setTypeOf(s) === "W" && "text-muted")}
            >
              <td className={CELL}>
                <Badge
                  label={labels[i]!}
                  kind={setTypeOf(s)}
                  aria-label={`Edit set ${labels[i]}`}
                  onClick={() => setEditing(s)}
                />
              </td>
              <td className={cn(CELL, "text-muted")}>
                {previous[i] ? formatSet(previous[i]) : "–"}
              </td>
              <td className={cn(CELL, "tabular font-head text-row-lg font-bold")}>
                {formatKg(s.weight_kg)}
              </td>
              <td className={cn(CELL, "tabular font-head text-row-lg font-bold")}>
                {s.reps}
                {s.rpe !== undefined && (
                  <span className="ml-1 text-label font-normal text-muted">@{s.rpe}</span>
                )}
              </td>
              <td className={CELL}>
                <span
                  aria-label="Done"
                  className="inline-flex size-tap items-center justify-center bg-signal text-on-signal"
                >
                  ✓
                </span>
              </td>
            </tr>
          ))}
          <tr className="border-t border-line">
            <td className={CELL}>
              <Badge
                label={nextLabel}
                kind={type}
                aria-label={`Set type for set ${nextLabel}: ${SET_TYPE_NAMES[type]}`}
                onClick={() => setEditing("draft")}
              />
            </td>
            <td className={cn(CELL, "text-muted")}>
              {previous[sets.length] ? formatSet(previous[sets.length]!) : "–"}
            </td>
            <td className={CELL}>
              <Input
                aria-label={`${name} set ${nextLabel} kg`}
                inputMode="decimal"
                value={kg}
                onChange={(e) => setKg(e.target.value)}
                className={NUM_INPUT}
              />
            </td>
            <td className={CELL}>
              <Input
                aria-label={`${name} set ${nextLabel} reps`}
                inputMode="numeric"
                value={reps}
                onChange={(e) => setReps(e.target.value)}
                className={NUM_INPUT}
              />
            </td>
            <td className={CELL}>
              {/* Turns yellow once it's done, like the sets above. */}
              <Button
                variant="secondary"
                size="icon"
                aria-label={`Log ${name} set ${nextLabel}`}
                disabled={!valid}
                onClick={() => void submit()}
              >
                ✓
              </Button>
            </td>
          </tr>
        </tbody>
      </table>
      <SetSheet
        key={editing === "draft" ? "draft" : editing?.id}
        open={editing !== undefined}
        onOpenChange={(open) => !open && setEditing(undefined)}
        set={editing === "draft" ? undefined : editing}
        type={editing === "draft" || !editing ? type : setTypeOf(editing)}
        rpe={editing === "draft" || !editing ? rpe : editing.rpe}
        onSave={(changes) => {
          if (editing === "draft") {
            if (changes.set_type) setType(changes.set_type);
            setRpe(changes.rpe);
          } else if (editing) {
            onUpdate(editing.id, changes);
          }
          setEditing(undefined);
        }}
        onDelete={() => {
          if (editing && editing !== "draft") onDelete(editing.id);
          setEditing(undefined);
        }}
      />
    </div>
  );
}

/** RPE choices: 6–10 in half steps. */
const RPES = [6, 6.5, 7, 7.5, 8, 8.5, 9, 9.5, 10];

/** Set type, RPE and (for a logged set) kg / reps, with Delete. */
function SetSheet({
  open,
  onOpenChange,
  set,
  type: initialType,
  rpe: initialRpe,
  onSave,
  onDelete,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A logged set to edit; undefined for the next (not yet logged) set. */
  set?: WorkoutSet | undefined;
  type: SetType;
  rpe?: number | undefined;
  onSave: (changes: SetChanges) => void;
  onDelete: () => void;
}) {
  const [type, setType] = useState(initialType);
  const [rpe, setRpe] = useState(initialRpe);
  const [kg, setKg] = useState(set ? formatKg(set.weight_kg) : "");
  const [reps, setReps] = useState(set ? String(set.reps) : "");
  const valid =
    !set || (Number.isInteger(Number(reps)) && Number(reps) > 0 && Number(kg) >= 0 && kg !== "");

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={set ? "Edit set" : "Next set"}
        footer={
          <div className="flex gap-3">
            {set && (
              <Button variant="secondary" className="flex-1" onClick={onDelete}>
                Delete set
              </Button>
            )}
            <Button
              className="flex-1"
              disabled={!valid}
              onClick={() =>
                onSave({
                  set_type: type,
                  rpe,
                  ...(set ? { weight_kg: Number(kg), reps: Number(reps) } : {}),
                })
              }
            >
              Save
            </Button>
          </div>
        }
      >
        <div className="flex flex-col gap-4">
          <div>
            <Label id="set-type-label">Set type</Label>
            <Segmented
              aria-labelledby="set-type-label"
              value={type}
              onValueChange={(v) => v && setType(v as SetType)}
            >
              {SET_TYPES.map((t) => (
                <SegmentedItem key={t} value={t} aria-label={SET_TYPE_NAMES[t]}>
                  {t === "working" ? "1" : t}
                </SegmentedItem>
              ))}
            </Segmented>
            <p className="m-0 mt-1 text-secondary text-muted">{SET_TYPE_NAMES[type]}</p>
          </div>
          {set && (
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label htmlFor="edit-kg">kg</Label>
                <Input
                  id="edit-kg"
                  inputMode="decimal"
                  value={kg}
                  onChange={(e) => setKg(e.target.value)}
                />
              </div>
              <div>
                <Label htmlFor="edit-reps">Reps</Label>
                <Input
                  id="edit-reps"
                  inputMode="numeric"
                  value={reps}
                  onChange={(e) => setReps(e.target.value)}
                />
              </div>
            </div>
          )}
          <div>
            <Label htmlFor="set-rpe">RPE (optional)</Label>
            <Select
              id="set-rpe"
              value={rpe ?? ""}
              onChange={(e) => setRpe(e.target.value ? Number(e.target.value) : undefined)}
            >
              <option value="">None</option>
              {RPES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </Select>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Finished session
// ---------------------------------------------------------------------------

export function WorkoutDetailPage(props: WorkoutPageProps & { sessionId: string }) {
  const { db, workouts } = useWorkouts(props);
  const { sessionId, baseUrl, fetch } = props;
  const catalog = useCatalog({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) });
  const { name } = useExerciseNames(db, catalog);
  const [data, setData] = useState<Loaded<{ session: WorkoutSession; sets: WorkoutSet[] }>>({
    status: "loading",
  });
  useEffect(() => {
    let live = true;
    void Promise.all([workouts.get(sessionId), workouts.setsOf(sessionId)]).then(
      ([session, sets]) =>
        live && setData({ status: "done", ...(session ? { value: { session, sets } } : {}) }),
      (cause: unknown) => {
        console.error("Loading the workout failed", cause);
        if (live) setData({ status: "error" });
      },
    );
    return () => {
      live = false;
    };
  }, [workouts, sessionId]);

  const back = (
    <p className="m-0 mb-4">
      <Link to="/gym" className={BACK_LINK}>
        Gym
      </Link>
    </p>
  );
  if (data.status !== "done" || !data.value) {
    return (
      <Page title="Workout">
        {back}
        {data.status === "loading" ? (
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
  const { session, sets } = data.value;
  const ids = [...new Set([...(session.exercise_ids ?? []), ...sets.map((s) => s.exercise_id)])];
  return (
    <Page title={formatDate(session.started_at)}>
      {back}
      <div className="flex flex-col gap-4.5">
        <p className="m-0" data-testid="workout-summary">
          {summaryLine(summarize(session, sets))}
        </p>
        <SaveAsTemplate db={db} session={session} sets={sets} />
        {session.notes && <p className="m-0 whitespace-pre-line text-muted">{session.notes}</p>}
        {ids.map((id) => {
          const own = sets.filter((s) => s.exercise_id === id);
          const labels = badges(own);
          return (
            <div key={id}>
              <h2 className={cn(H2, "mb-2")}>{name(id)}</h2>
              {own.length === 0 ? (
                <p className="m-0 text-muted">No sets.</p>
              ) : (
                <ul
                  className="m-0 flex list-none flex-col gap-1 p-0"
                  aria-label={`${name(id)} sets`}
                >
                  {own.map((s, i) => (
                    <li
                      key={s.id}
                      className={cn("flex gap-3", setTypeOf(s) === "W" && "text-muted")}
                    >
                      <span className="w-6 font-head font-bold">{labels[i]}</span>
                      <span className="tabular">
                        {formatSet(s)}
                        {s.rpe !== undefined ? ` · RPE ${s.rpe}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>
    </Page>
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
