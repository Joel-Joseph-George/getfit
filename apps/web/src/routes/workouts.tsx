import {
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { Link, useNavigate, useParams } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import { cn } from "../lib/utils.ts";
import {
  getDb,
  type GritleafDB,
  type SetType,
  type WorkoutSession,
  type WorkoutSet,
} from "../data/db.ts";
import { filterExercises, fromCustom, type LibraryExercise } from "../data/exercises.ts";
import { createRepo } from "../data/repo.ts";
import { useCatalog } from "../data/use-catalog.ts";
import type { CatalogState } from "../data/catalog-loader.ts";
import {
  badges,
  createWorkouts,
  DEFAULT_REST_S,
  draftFor,
  formatDuration,
  formatKg,
  formatSet,
  SET_TYPE_NAMES,
  SET_TYPES,
  setTypeOf,
  summarize,
  type SessionSummary,
  type LogSetInput,
  type SetChanges,
  type Workouts,
} from "../data/workouts.ts";

/**
 * Workout logging (#25): start a session, add exercises, log sets (prefilled from
 * last time, one tap on ✓), rest timer, edit or delete sets, notes, finish, and
 * the history list. Everything is on-device (Dexie + outbox).
 */

export interface WorkoutPageProps {
  db?: GritleafDB;
  baseUrl?: string;
  fetch?: typeof fetch;
  now?: () => Date;
}

function useWorkouts({ db, now }: WorkoutPageProps): { db: GritleafDB; workouts: Workouts } {
  const resolved = db ?? getDb();
  const workouts = useMemo(() => createWorkouts(resolved, now ? { now } : {}), [resolved, now]);
  return { db: resolved, workouts };
}

/** The time now; re-renders every second. */
function useClock(now?: () => Date): number {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(timer);
  }, []);
  // Read at render, so a change made between ticks (a new rest) shows at once.
  return (now?.() ?? new Date()).getTime();
}

function Page({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="page" aria-labelledby="page-title">
      <h1 id="page-title" className="page-title">
        {title}
      </h1>
      {children}
    </section>
  );
}

const LINK = "underline underline-offset-4";
const BACK_LINK = "text-secondary text-muted underline underline-offset-4";
const H2 = "m-0 font-head text-row-lg font-bold uppercase";

const dateFormat = new Intl.DateTimeFormat("en-GB", {
  weekday: "short",
  day: "numeric",
  month: "short",
});
/** "Mon 21 Dec" */
export function formatDate(iso: string): string {
  return dateFormat.format(new Date(iso)).replace(",", "");
}

/** "3 exercises · 9 sets · 2,514 kg · 45:10" */
export function summaryLine(s: SessionSummary): string {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return [
    plural(s.exercises, "exercise"),
    plural(s.sets, "set"),
    `${Math.round(s.volume_kg).toLocaleString("en-GB")} kg`,
    ...(s.duration_ms !== undefined ? [formatDuration(s.duration_ms)] : []),
  ].join(" · ");
}

/** Names for exercise ids (catalog + the user's own); the id until the catalog is ready. */
function useExerciseNames(db: GritleafDB, state: CatalogState) {
  const [custom, setCustom] = useState<LibraryExercise[]>([]);
  useEffect(() => {
    let live = true;
    void createRepo(db, "custom_exercise")
      .list()
      .then((rows) => live && setCustom(rows.map(fromCustom)));
    return () => {
      live = false;
    };
  }, [db]);
  const name = useCallback(
    (id: string) =>
      custom.find((e) => e.id === id)?.name ??
      (state.status === "ready" ? state.library.get(id)?.name : undefined) ??
      id,
    [custom, state],
  );
  return { name, custom };
}

// ---------------------------------------------------------------------------
// Gym home: start / resume and history
// ---------------------------------------------------------------------------

export function GymHomePage(props: WorkoutPageProps) {
  const { workouts } = useWorkouts(props);
  const navigate = useNavigate();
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
              <Link to="/gym/workout">Resume workout</Link>
            </Button>
          ) : (
            <Button
              disabled={!data}
              onClick={() => void workouts.start().then(() => navigate({ to: "/gym/workout" }))}
            >
              Start workout
            </Button>
          )}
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

// ---------------------------------------------------------------------------
// Logger
// ---------------------------------------------------------------------------

interface LoggerData {
  session: WorkoutSession;
  sets: WorkoutSet[];
  /** Last time's sets by exercise id. */
  previous: Record<string, WorkoutSet[]>;
}

type Loaded<T> = { status: "loading" } | { status: "done"; value?: T };

export function WorkoutPage(props: WorkoutPageProps) {
  const { db, workouts } = useWorkouts(props);
  const navigate = useNavigate();
  const [data, setData] = useState<Loaded<LoggerData>>({ status: "loading" });

  const load = useCallback(async () => {
    const session = await workouts.active();
    if (!session) return setData({ status: "done" });
    const sets = await workouts.setsOf(session.id);
    const ids = session.exercise_ids ?? [];
    const previous = Object.fromEntries(
      await Promise.all(ids.map(async (id) => [id, await workouts.previous(id, session.id)])),
    ) as Record<string, WorkoutSet[]>;
    setData({ status: "done", value: { session, sets, previous } });
  }, [workouts]);
  useEffect(() => void load(), [load]);

  if (data.status === "loading") {
    return (
      <Page title="Workout">
        <p className="m-0" role="status">
          Loading workout…
        </p>
      </Page>
    );
  }
  if (!data.value) {
    return (
      <Page title="Workout">
        <p className="m-0 mb-4">No workout in progress.</p>
        <Button onClick={() => void workouts.start().then(load)}>Start workout</Button>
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
  const { session, sets, previous } = data;
  const catalog = useCatalog({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) });
  const { name, custom } = useExerciseNames(db, catalog);
  const t = useClock(now);
  const [restEndsAt, setRestEndsAt] = useState<number>();
  const [adding, setAdding] = useState(false);
  const [notes, setNotes] = useState(session.notes ?? "");
  const summary = summarize(session, sets);
  const rest = restEndsAt !== undefined ? Math.ceil((restEndsAt - t) / 1000) : 0;

  async function log(exerciseId: string, draft: Omit<LogSetInput, "exercise_id">) {
    await workouts.logSet(session.id, { exercise_id: exerciseId, ...draft });
    setRestEndsAt((now?.() ?? new Date()).getTime() + DEFAULT_REST_S * 1000);
    await reload();
  }

  return (
    <Page title="Workout">
      <div className="flex flex-col gap-4.5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <p className="m-0 text-secondary text-muted">{summaryLine(summary)}</p>
            <p className="m-0 text-label uppercase text-muted">warm-ups not counted</p>
          </div>
          <div className="flex items-center gap-3">
            <p className="m-0 text-right">
              <span
                className="block tabular font-head text-row-lg font-bold"
                aria-label="Session time"
                role="timer"
              >
                {formatDuration(t - Date.parse(session.started_at))}
              </span>
            </p>
            <Button
              onClick={() =>
                void workouts
                  .setNotes(session.id, notes)
                  .then(() => workouts.finish(session.id))
                  .then(() => onFinished(session.id))
              }
            >
              Finish
            </Button>
          </div>
        </div>

        {rest > 0 && (
          <div className="flex items-center gap-3 border border-line bg-surface p-3">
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

        {(session.exercise_ids ?? []).length === 0 && (
          <p className="m-0 text-muted">Add your first exercise.</p>
        )}
        {(session.exercise_ids ?? []).map((id) => (
          <ExerciseBlock
            key={id}
            name={name(id)}
            sets={sets.filter((s) => s.exercise_id === id)}
            previous={previous[id] ?? []}
            onLog={(draft) => log(id, draft)}
            onUpdate={(setId, changes) => void workouts.updateSet(setId, changes).then(reload)}
            onDelete={(setId) => void workouts.deleteSet(setId).then(reload)}
            onRemove={() => void workouts.removeExercise(session.id, id).then(reload)}
          />
        ))}

        <div>
          <Button variant="secondary" onClick={() => setAdding(true)}>
            + Exercise
          </Button>
        </div>
        <AddExerciseSheet
          open={adding}
          onOpenChange={setAdding}
          state={catalog}
          custom={custom}
          onPick={(id) => {
            setAdding(false);
            void workouts.addExercise(session.id, id).then(reload);
          }}
        />

        <div>
          <Label htmlFor="session-notes">Session notes</Label>
          <textarea
            id="session-notes"
            value={notes}
            rows={3}
            onChange={(e) => setNotes(e.target.value)}
            onBlur={() => void workouts.setNotes(session.id, notes)}
            className="block w-full border-[1.5px] border-text bg-surface p-3 text-body-lg text-text"
          />
        </div>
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
  onLog,
  onUpdate,
  onDelete,
  onRemove,
}: {
  name: string;
  sets: WorkoutSet[];
  previous: WorkoutSet[];
  onLog: (draft: Omit<LogSetInput, "exercise_id">) => Promise<void>;
  onUpdate: (id: string, changes: SetChanges) => void;
  onDelete: (id: string) => void;
  onRemove: () => void;
}) {
  const prefill = draftFor(sets, previous);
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
    await onLog({
      weight_kg: kgN,
      reps: repsN,
      set_type: type,
      ...(rpe !== undefined ? { rpe } : {}),
    });
    // Prefill the next row from what's next last time (or this set).
    const next = draftFor([...sets, { weight_kg: kgN, reps: repsN } as WorkoutSet], previous);
    setKg(next.weight_kg ? formatKg(next.weight_kg) : "");
    setReps(next.reps !== undefined ? String(next.reps) : "");
    setType(next.set_type);
    setRpe(undefined);
  }

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className={H2}>{name}</h2>
        {sets.length === 0 && (
          <Button variant="tertiary" size="sm" onClick={onRemove} aria-label={`Remove ${name}`}>
            Remove
          </Button>
        )}
      </div>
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
              <Button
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
            <select
              id="set-rpe"
              value={rpe ?? ""}
              onChange={(e) => setRpe(e.target.value ? Number(e.target.value) : undefined)}
              className="block min-h-tap w-full border-[1.5px] border-text bg-surface px-3 text-body-lg text-text"
            >
              <option value="">None</option>
              {RPES.map((r) => (
                <option key={r} value={r}>
                  {r}
                </option>
              ))}
            </select>
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}

function AddExerciseSheet({
  open,
  onOpenChange,
  state,
  custom,
  onPick,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  state: CatalogState;
  custom: LibraryExercise[];
  onPick: (id: string) => void;
}) {
  const [query, setQuery] = useState("");
  const results =
    state.status === "ready"
      ? filterExercises(state.library, custom, { query }, state.search).slice(0, 30)
      : [];
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent title="Add exercise">
        <div className="flex flex-col gap-3">
          <div>
            <Label htmlFor="add-exercise-search">Search exercises</Label>
            <Input
              id="add-exercise-search"
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {state.status !== "ready" ? (
            <p className="m-0" role="status">
              {state.status === "error" ? state.message : "Loading exercises…"}
            </p>
          ) : results.length === 0 ? (
            <p className="m-0 text-muted">No exercises match.</p>
          ) : (
            <ul className="m-0 flex list-none flex-col p-0" aria-label="Exercises to add">
              {results.map((e) => (
                <li key={e.id} className="border-b border-line">
                  <button
                    type="button"
                    className="block min-h-tap w-full cursor-pointer py-2 text-left text-body-lg"
                    onClick={() => onPick(e.id)}
                  >
                    {e.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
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
  if (data.status === "loading" || !data.value) {
    return (
      <Page title="Workout">
        {back}
        {data.status === "loading" ? (
          <p className="m-0" role="status">
            Loading workout…
          </p>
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

/** Route wrapper: reads the id from the URL. */
export function WorkoutDetailRoute() {
  const { sessionId = "" } = useParams({ strict: false });
  return <WorkoutDetailPage sessionId={sessionId} />;
}
