import { useEffect, useState, type ReactNode } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "../components/ui/button.tsx";
import { Stepper } from "../components/ui/stepper.tsx";
import { setBarColor } from "../theme/theme.ts";
import { ThemeScope } from "../theme/ThemeProvider.tsx";
import { cn } from "../lib/utils.ts";
import type { GritleafDB, SetType, WorkoutSet } from "../data/db.ts";
import { useCatalog } from "../data/use-catalog.ts";
import {
  badges,
  countedSets,
  formatDuration,
  formatKg,
  formatSet,
  SET_TYPE_NAMES,
  setTypeOf,
  type SetDraft,
  type Target,
  type Workouts,
} from "../data/workouts.ts";
import { nextDraft, suggestNext, type Suggestion } from "../data/suggest.ts";
import { currentExerciseIndex, exerciseStartedAt, KG_STEP } from "../lib/gym-mode.ts";
import { useWakeLock, type WakeLockState } from "../lib/wake-lock.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { useSettled } from "../lib/use-settled.ts";
import { NoteSheet, NoteText, useExerciseNotes } from "./exercise-note.tsx";
import { PlatesButton, usePlates, type Plates } from "./plates.tsx";
import { RestButton, restText, useRest } from "./rest.tsx";
import { SuggestionLine } from "./suggestion-line.tsx";
import {
  LINK,
  NoWorkout,
  targetText,
  useWorkouts,
  WORKOUT_NOT_LOADED,
  type WorkoutPageProps,
} from "./workout-common.tsx";
import { useSession, useClock, useExerciseNames, type LoggerData } from "./workout-hooks.ts";

/**
 * Gym mode (#26): the current exercise only, in the high-contrast Gym theme, for
 * one-handed use mid-set. Exercise and session clocks, last time's set, up next,
 * big kg / reps steppers, the rest timer front and centre, and one DONE button
 * in the thumb zone. The screen is kept awake while it's open.
 */

const LABEL = "m-0 text-label uppercase text-muted";

/** `wake` is left out while the workout loads. */
function Shell({ wake, children }: { wake?: WakeLockState; children: ReactNode }) {
  // Gym mode is dark whatever the app's theme is, so the bars around it are too.
  useEffect(() => {
    setBarColor(document, "dark");
    return () => {
      const { theme } = document.documentElement.dataset;
      setBarColor(document, theme === "dark" ? "dark" : "light");
    };
  }, []);

  return (
    <ThemeScope theme="gym" className="gym-page -mx-4 min-h-dvh px-4 pt-3 pb-6">
      <section
        className="mx-auto flex max-w-xl flex-col gap-4 short:gap-3"
        aria-labelledby="page-title"
      >
        {children}
        {wake && (
          <p className={cn(LABEL, "text-center")} data-testid="wake-lock">
            {wake === "on"
              ? "Screen stays on"
              : wake === "off"
                ? "Screen may sleep"
                : "This browser can't keep the screen on"}
          </p>
        )}
      </section>
    </ThemeScope>
  );
}

const LoadingGymMode = () => (
  <Shell>
    <h1 id="page-title" className="page-title">
      Gym mode
    </h1>
    <p className="m-0" role="status">
      Loading workout…
    </p>
  </Shell>
);

export function GymModePage(props: WorkoutPageProps & { wakeLock?: WakeLockState }) {
  const { db, workouts } = useWorkouts(props);
  const { data, load } = useSession(workouts);
  const realWake = useWakeLock();
  const wake = props.wakeLock ?? realWake;

  if (data.status === "loading") return <LoadingGymMode />;
  if (data.status !== "done" || !data.value) {
    return (
      <Shell wake={wake}>
        <h1 id="page-title" className="page-title">
          Gym mode
        </h1>
        {data.status === "error" ? (
          <ErrorText>{WORKOUT_NOT_LOADED}</ErrorText>
        ) : (
          <NoWorkout workouts={workouts} onStarted={load} size="lg" />
        )}
        <Link to="/gym" className={cn(LINK, "inline-flex min-h-tap items-center self-start")}>
          Back to Gym
        </Link>
      </Shell>
    );
  }
  if ((data.value.session.exercise_ids ?? []).length === 0) {
    return (
      <Shell wake={wake}>
        <h1 id="page-title" className="page-title">
          Gym mode
        </h1>
        <p className="m-0">Add an exercise to your workout first.</p>
        <Button asChild size="lg">
          <Link to="/gym/workout">Add exercises</Link>
        </Button>
      </Shell>
    );
  }
  return (
    <GymMode {...props} wake={wake} db={db} workouts={workouts} data={data.value} reload={load} />
  );
}

function GymMode({
  db,
  workouts,
  data,
  reload,
  baseUrl,
  fetch,
  now,
  wake,
}: WorkoutPageProps & {
  wake: WakeLockState;
  db: GritleafDB;
  workouts: Workouts;
  data: LoggerData;
  reload: () => Promise<void>;
}) {
  const { session, sets, previous, targets } = data;
  const { run, error } = useAction();
  const ids = session.exercise_ids ?? [];
  const catalog = useCatalog({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) });
  const { name, barbell, ready } = useExerciseNames(db, catalog);
  const t = useClock(now);
  const [picked, setPicked] = useState(() => currentExerciseIndex(ids, sets));
  const rest = useRest(session.id, t, now);
  const plates = usePlates();
  const notes = useExerciseNotes(db);
  const [noting, setNoting] = useState(false);
  const index = Math.min(picked, ids.length - 1);
  const id = ids[index]!;
  const own = sets.filter((s) => s.exercise_id === id);
  const prev = previous[id] ?? [];
  const nextId = ids[index + 1];
  const suggestion = suggestNext(prev, targets[id]);
  const draft = nextDraft(own, prev, targets[id]?.reps, suggestion);
  // Until the first set that counts: after that the sets follow it.
  const shown = countedSets(own) === 0 ? suggestion : undefined;
  const label = badges([
    ...own,
    { set_type: draft.set_type, is_warmup: draft.set_type === "W" },
  ]).at(-1)!;

  const settled = useSettled(ready && notes.ready);
  if (!settled) return <LoadingGymMode />;

  async function log(input: { weight_kg: number; reps: number; set_type: SetType }) {
    return run(async () => {
      await workouts.logSet(session.id, { exercise_id: id, ...input });
      rest.start(id);
      await reload();
    }, "That set wasn't saved. Try again.");
  }

  return (
    <Shell wake={wake}>
      <div className="flex items-start justify-between gap-4">
        <p className="m-0 text-secondary text-muted">
          Exercise {index + 1} of {ids.length}
        </p>
        <div className="flex gap-4 text-right">
          <Clock label="This exercise" ms={t - exerciseStartedAt(session, sets, id)} />
          <Clock label="Session" ms={t - Date.parse(session.started_at)} />
        </div>
      </div>

      <div>
        <h1
          id="page-title"
          className="m-0 font-head text-title leading-none font-bold uppercase md:text-title-lg"
        >
          {name(id)}
        </h1>
        {targets[id] && (
          <p className="m-0 mt-2 text-body-lg text-muted">{targetText(targets[id])}</p>
        )}
        {prev[own.length] && (
          <p className="m-0 mt-2 text-body-lg text-muted">
            Last time set {own.length + 1}{" "}
            <strong className="tabular text-text">{formatSet(prev[own.length]!)}</strong>
          </p>
        )}
        <NoteText
          note={notes.noteFor(id)}
          onEdit={() => setNoting(true)}
          className="text-body-lg"
        />
        {noting && (
          <NoteSheet
            gym
            name={name(id)}
            note={notes.noteFor(id)}
            onSave={(text) => notes.save(id, text)}
            onClose={() => setNoting(false)}
          />
        )}
      </div>

      <ErrorText>{error}</ErrorText>
      <SetTiles name={name(id)} sets={own} nowLabel={label} />

      {rest.left > 0 ? (
        // One row, so the numbers of the next set stay on the screen of a phone.
        <div className="flex items-center justify-between gap-3 border-[1.5px] border-signal bg-surface p-2 pl-3">
          <p className="m-0">
            <span className={cn(LABEL, "block")}>Rest</span>
            <span
              role="timer"
              aria-label="Rest timer"
              className="tabular font-head text-title-lg font-bold"
            >
              {formatDuration(rest.left * 1000)}
            </span>
          </p>
          <div className="flex gap-2">
            <Button variant="secondary" className="px-3" onClick={() => rest.add(15)}>
              +15 s
            </Button>
            <Button variant="secondary" className="px-3" onClick={rest.skip}>
              Skip rest
            </Button>
          </div>
        </div>
      ) : shown ? null : (
        // Makes way for a suggestion, so DONE stays on the screen of a phone. Last on a short one.
        <div className="border-t border-line pt-3 short:order-last">
          <p className={LABEL}>Up next</p>
          <p className="m-0 mt-1 flex justify-between gap-3 text-body-lg" data-testid="up-next">
            {nextId ? (
              <>
                <span>{name(nextId)}</span>
                <UpNextSet
                  sets={sets.filter((s) => s.exercise_id === nextId)}
                  previous={previous[nextId] ?? []}
                  target={targets[nextId]}
                />
              </>
            ) : (
              <span className="text-muted">Last exercise. Finish from the list.</span>
            )}
          </p>
        </div>
      )}

      {/* Keyed by exercise and set, so the steppers refill from last time after each set. */}
      <SetEntry
        key={`${id}-${own.length}`}
        label={label}
        draft={draft}
        suggestion={shown}
        plates={barbell(id) ? plates : undefined}
        rest_s={rest.lengthFor(id)}
        restButton={<RestButton name={name(id)} exerciseId={id} rest={rest} gym />}
        onDone={log}
      />

      <nav className="flex items-center justify-between gap-2" aria-label="Exercises">
        <Button variant="tertiary" disabled={index === 0} onClick={() => setPicked(index - 1)}>
          <span aria-hidden="true">‹</span> Previous
        </Button>
        <Link to="/gym/workout" className={cn(LINK, "inline-flex min-h-tap items-center px-2")}>
          List
        </Link>
        <Button variant="tertiary" disabled={!nextId} onClick={() => setPicked(index + 1)}>
          Next <span aria-hidden="true">›</span>
        </Button>
      </nav>
    </Shell>
  );
}

function Clock({ label, ms }: { label: string; ms: number }) {
  return (
    <p className="m-0">
      <span className="block text-label text-muted">{label}</span>
      <span
        role="timer"
        aria-label={`${label} time`}
        className="tabular font-head text-row-lg font-bold"
      >
        {formatDuration(ms)}
      </span>
    </p>
  );
}

/** Logged sets as tiles, then a NOW tile for the set being done. */
function SetTiles({
  name,
  sets,
  nowLabel,
}: {
  name: string;
  sets: WorkoutSet[];
  nowLabel: string;
}) {
  const labels = badges(sets);
  return (
    <ol className="m-0 grid list-none grid-cols-3 gap-2 p-0" aria-label={`${name} sets`}>
      {sets.map((s, i) => (
        <li
          key={s.id}
          className={cn(
            "flex flex-col items-center justify-center bg-surface p-2 text-center",
            setTypeOf(s) === "W" && "text-muted",
          )}
        >
          <span className="text-label">{labels[i]}</span>
          <span className="tabular font-head text-row font-bold">
            {formatKg(s.weight_kg)}×{s.reps}
          </span>
        </li>
      ))}
      <li className="flex flex-col items-center justify-center border-[1.5px] border-signal p-2 text-center">
        <span className="text-label">{nowLabel}</span>
        <span className="font-head text-row font-bold uppercase">Now</span>
      </li>
    </ol>
  );
}

function UpNextSet({
  sets,
  previous,
  target,
}: {
  sets: WorkoutSet[];
  previous: WorkoutSet[];
  target: Target | undefined;
}) {
  const draft = nextDraft(sets, previous, target?.reps, suggestNext(previous, target));
  return (
    <span className="tabular font-head font-bold">
      {draft.reps !== undefined ? formatSet({ weight_kg: draft.weight_kg, reps: draft.reps }) : ""}
    </span>
  );
}

function SetEntry({
  label,
  draft,
  suggestion,
  plates,
  rest_s,
  restButton,
  onDone,
}: {
  label: string;
  draft: SetDraft;
  suggestion: Suggestion | undefined;
  plates: Plates | undefined;
  rest_s: number;
  restButton: ReactNode;
  onDone: (input: { weight_kg: number; reps: number; set_type: SetType }) => Promise<boolean>;
}) {
  const [kg, setKg] = useState(draft.weight_kg);
  const [reps, setReps] = useState(draft.reps ?? 0);
  const [busy, setBusy] = useState(false);

  return (
    <>
      <div className="-mb-1 flex flex-col gap-3 short:mb-0">
        {suggestion && (
          <SuggestionLine
            suggestion={suggestion}
            onUse={
              draft.set_type === "W"
                ? undefined
                : () => {
                    setKg(suggestion.weight_kg);
                    setReps(suggestion.reps);
                  }
            }
          />
        )}
        <div className="-my-2 flex min-h-tap items-center justify-between gap-3">
          <p className="m-0 text-secondary text-muted">
            Set type: <strong className="text-text">{SET_TYPE_NAMES[draft.set_type]}</strong>
          </p>
          {restButton}
        </div>
      </div>
      {/* Always in reach of the thumb, however long the page gets. The numbers stay with DONE,
          so it never covers what it's about to log. */}
      <div className="flex flex-col gap-3 bg-bg short:gap-2 max-md:sticky max-md:bottom-[calc(12px+env(safe-area-inset-bottom))] short:sticky short:bottom-[calc(12px+env(safe-area-inset-bottom))]">
        <div className="grid gap-2 sm:grid-cols-2">
          <div className="bg-surface p-2">
            <Stepper
              label="kg"
              unit="kg"
              value={kg}
              onChange={setKg}
              step={KG_STEP}
              max={500}
              format={formatKg}
            />
            {plates && (
              <div className="-my-2 flex justify-center">
                <PlatesButton weight_kg={kg} plates={plates} gym />
              </div>
            )}
          </div>
          <div className="bg-surface p-2">
            <Stepper label="reps" unit="reps" value={reps} onChange={setReps} max={100} />
          </div>
        </div>
        <Button
          size="lg"
          className="flex min-h-20 w-full flex-col gap-0 text-title short:min-h-16"
          disabled={reps <= 0 || busy}
          onClick={() => {
            setBusy(true);
            // Saved: this entry is replaced by the next set's. Not saved: allow another try.
            void onDone({ weight_kg: kg, reps, set_type: draft.set_type }).then(
              (saved) => !saved && setBusy(false),
            );
          }}
        >
          <span>Done · set {label}</span>
          {rest_s > 0 && (
            <span className="font-body text-body font-semibold normal-case">
              then rest {restText(rest_s)}
            </span>
          )}
        </Button>
      </div>
    </>
  );
}
