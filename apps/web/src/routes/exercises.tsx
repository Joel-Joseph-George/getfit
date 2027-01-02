import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import { Link, useNavigate, useParams, useSearch } from "@tanstack/react-router";
import { MuscleMap } from "@getfit/muscle-map";
import { Button } from "../components/ui/button.tsx";
import { Chip } from "../components/ui/chip.tsx";
import { Checkbox, Input, Label, SectionLabel, Textarea } from "../components/ui/input.tsx";
import { Select } from "../components/ui/select.tsx";
import { getDb, type CustomExercise, type GritleafDB } from "../data/db.ts";
import {
  EQUIPMENT,
  LEVELS,
  MUSCLE_GROUPS,
  filterExercises,
  fromCustom,
  label,
  type Equipment,
  type ExerciseFilter,
  type ExerciseLibrary,
  type Level,
  type LibraryExercise,
  type MuscleGroup,
} from "../data/exercises.ts";
import { createRepo } from "../data/repo.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { useSettled } from "../lib/use-settled.ts";
import { useCatalog, type CatalogSource } from "../data/use-catalog.ts";
import type { CatalogState } from "../data/catalog-loader.ts";
import { NoteSheet, NoteText, useExerciseNotes } from "./exercise-note.tsx";
import { ExerciseProgress } from "./exercise-progress.tsx";

/**
 * Exercise library (#24): search and filter every catalog exercise offline, open
 * one for its images, steps and muscle map, and add your own.
 */

export interface ExercisePageProps {
  db?: GritleafDB;
  baseUrl?: string;
  fetch?: typeof fetch;
}

function useSource({ db, baseUrl, fetch }: ExercisePageProps): CatalogSource {
  const resolved = db ?? getDb();
  return { db: resolved, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) };
}

/** The user's own exercises; undefined while loading. */
function useCustomExercises(db: GritleafDB): LibraryExercise[] | undefined {
  const [rows, setRows] = useState<LibraryExercise[]>();
  useEffect(() => {
    let live = true;
    void createRepo(db, "custom_exercise")
      .list()
      .then(
        (list) => live && setRows(list.map(fromCustom)),
        (cause: unknown) => {
          // The library itself still works.
          console.error("Loading your exercises failed", cause);
          if (live) setRows([]);
        },
      );
    return () => {
      live = false;
    };
  }, [db]);
  return rows;
}

function Page({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="page" aria-labelledby="page-title">
      <h1 id="page-title" className="page-title">
        {title}
      </h1>
      {children}
    </section>
  );
}

/** Loading / error line while the catalog isn't ready. */
function CatalogStatus({ state }: { state: CatalogState }) {
  return (
    <p className="m-0" role="status">
      {state.status === "error" ? state.message : "Loading exercises…"}
    </p>
  );
}

const BACK_LINK = "text-secondary text-muted underline underline-offset-4";

/** "Chest · Barbell · Beginner" */
function summary(e: LibraryExercise, library: ExerciseLibrary): string {
  const groups = [
    ...new Set(e.primaryMuscles.map((m) => library.muscle(m)?.group).filter(Boolean)),
  ] as string[];
  return [...groups.map(label), ...e.equipment.map(label), ...(e.level ? [label(e.level)] : [])]
    .filter(Boolean)
    .join(" · ");
}

// ---------------------------------------------------------------------------
// List
// ---------------------------------------------------------------------------

export function ExerciseLibraryPage(props: ExercisePageProps) {
  const source = useSource(props);
  const state = useCatalog(source);
  const custom = useCustomExercises(source.db);
  const { q } = useSearch({ strict: false });
  const [filter, setFilter] = useState<Required<Omit<ExerciseFilter, "recent">>>({
    query: q ?? "",
    group: "",
    equipment: "",
    level: "",
  });
  const results = useMemo(
    () =>
      state.status === "ready" && custom
        ? filterExercises(state.library, custom, filter, state.search)
        : [],
    [state, custom, filter],
  );

  return (
    <Page title="Exercises">
      <p className="m-0 mb-4 flex max-w-2xl items-baseline justify-between gap-3">
        <Link to="/gym" className={BACK_LINK}>
          Gym
        </Link>
        <Link to="/gym/exercises/new" className={BACK_LINK}>
          New exercise
        </Link>
      </p>
      {state.status !== "ready" ? (
        <CatalogStatus state={state} />
      ) : (
        <div className="flex max-w-2xl flex-col gap-4">
          <div>
            <Label htmlFor="exercise-search">Search exercises</Label>
            <Input
              id="exercise-search"
              type="search"
              value={filter.query}
              onChange={(e) => setFilter({ ...filter, query: e.target.value })}
            />
          </div>
          <div className="grid grid-cols-3 gap-2 sm:gap-3">
            <div>
              <Label htmlFor="filter-muscle">Muscle</Label>
              <Select
                id="filter-muscle"
                value={filter.group}
                onChange={(e) => setFilter({ ...filter, group: e.target.value as MuscleGroup })}
              >
                <option value="">Any</option>
                {MUSCLE_GROUPS.map((g) => (
                  <option key={g} value={g}>
                    {label(g)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="filter-equipment">Equipment</Label>
              <Select
                id="filter-equipment"
                value={filter.equipment}
                onChange={(e) => setFilter({ ...filter, equipment: e.target.value as Equipment })}
              >
                <option value="">Any</option>
                {EQUIPMENT.map((q) => (
                  <option key={q} value={q}>
                    {label(q)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="filter-level">Level</Label>
              <Select
                id="filter-level"
                value={filter.level}
                onChange={(e) => setFilter({ ...filter, level: e.target.value as Level })}
              >
                <option value="">Any</option>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {label(l)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <p className="m-0 text-secondary text-muted" role="status" data-testid="exercise-count">
            {results.length === 1 ? "1 exercise" : `${results.length} exercises`}
          </p>
          <ul className="m-0 list-none p-0" aria-label="Exercises">
            {results.map((e) => (
              <li key={e.id} className="border-b border-line">
                <Link
                  to="/gym/exercises/$exerciseId"
                  params={{ exerciseId: e.id }}
                  className="flex min-h-tap flex-col justify-center py-2"
                >
                  <span className="text-row font-semibold">
                    {e.name} {e.custom && <Chip>custom</Chip>}
                  </span>
                  <span className="text-secondary text-muted">{summary(e, state.library)}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Page>
  );
}

// ---------------------------------------------------------------------------
// Detail
// ---------------------------------------------------------------------------

function MuscleNames({
  title,
  ids,
  library,
}: {
  title: string;
  ids: string[];
  library: ExerciseLibrary;
}) {
  if (ids.length === 0) return null;
  return (
    <div>
      <SectionLabel>{title}</SectionLabel>
      <ul className="m-0 mt-1 list-none p-0" aria-label={title}>
        {ids.map((id) => (
          <li key={id}>{library.muscle(id)?.name ?? id}</li>
        ))}
      </ul>
    </div>
  );
}

function ExerciseDetail({
  db,
  exercise,
  library,
  onDelete,
}: {
  db: GritleafDB;
  exercise: LibraryExercise;
  library: ExerciseLibrary;
  onDelete?: () => void;
}) {
  const notes = useExerciseNotes(db);
  const [hasProgress, setHasProgress] = useState(false);
  const progressLoaded = useCallback(() => setHasProgress(true), []);
  const settled = useSettled(notes.ready && hasProgress);
  const names = library.muscleNames();
  const secondary = exercise.secondaryMuscles.filter((m) => !exercise.primaryMuscles.includes(m));
  const subtitle = [
    ...exercise.equipment.map(label),
    ...(exercise.mechanic ? [exercise.mechanic] : []),
    ...(exercise.level ? [exercise.level] : []),
  ].join(" · ");
  return (
    <div className="flex max-w-2xl flex-col gap-5">
      <p className="m-0 text-muted" data-testid="exercise-subtitle">
        {subtitle} {exercise.custom && <Chip>custom</Chip>}
      </p>
      <div className="flex flex-wrap items-start gap-4">
        <div className="grid w-full max-w-sm grid-cols-2 gap-2">
          {(["front", "back"] as const).map((view) => (
            <figure key={view} className="m-0">
              <figcaption className="text-center text-label uppercase text-muted">
                {view}
              </figcaption>
              <MuscleMap
                view={view}
                names={names}
                primary={exercise.primaryMuscles}
                secondary={secondary}
              />
            </figure>
          ))}
        </div>
        <div className="flex flex-col gap-3">
          <MuscleNames title="Works" ids={exercise.primaryMuscles} library={library} />
          <MuscleNames title="Helpers" ids={secondary} library={library} />
        </div>
      </div>
      {/* Both come from the device a moment later: what's below waits, so it doesn't jump. */}
      <div className={settled ? "contents" : "hidden"}>
        <YourNote notes={notes} exerciseId={exercise.id} name={exercise.name} />
        <ExerciseProgress db={db} exerciseId={exercise.id} onLoaded={progressLoaded} />
        {exercise.images.length > 0 && (
          <div className="grid grid-cols-2 gap-2">
            {exercise.images.map((src, i) => (
              <img
                key={src}
                src={src}
                alt={`${exercise.name}, position ${i + 1}`}
                loading="lazy"
                // Keeps its place while it loads; most are this shape.
                className="aspect-[auto_3/2] w-full border border-line"
              />
            ))}
          </div>
        )}
        <div>
          <h2 className="m-0 mb-2 font-head text-row-lg font-bold uppercase">How to</h2>
          {exercise.instructions.length > 0 ? (
            <ol className="m-0 flex list-decimal flex-col gap-2 pl-5" aria-label="Steps">
              {exercise.instructions.map((step, i) => (
                <li key={i}>{step}</li>
              ))}
            </ol>
          ) : (
            <p className="m-0 text-muted">No steps yet.</p>
          )}
        </div>
      </div>
      {onDelete && (
        <div>
          <Button variant="secondary" onClick={onDelete}>
            Delete exercise
          </Button>
        </div>
      )}
    </div>
  );
}

function YourNote({
  notes,
  exerciseId,
  name,
}: {
  notes: ReturnType<typeof useExerciseNotes>;
  exerciseId: string;
  name: string;
}) {
  const { ready, noteFor, save } = notes;
  const [open, setOpen] = useState(false);
  const note = noteFor(exerciseId);
  if (!ready) return null;
  return (
    <div className="flex flex-col">
      {note ? (
        <NoteText note={note} onEdit={() => setOpen(true)} />
      ) : (
        <Button variant="secondary" className="self-start" onClick={() => setOpen(true)}>
          Add a note
        </Button>
      )}
      {open && (
        <NoteSheet
          name={name}
          note={note}
          onSave={(text) => save(exerciseId, text)}
          onClose={() => setOpen(false)}
        />
      )}
    </div>
  );
}

type CustomLookup =
  { status: "loading" } | { status: "done"; row?: CustomExercise } | { status: "error" };

export function ExerciseDetailPage(props: ExercisePageProps & { exerciseId: string }) {
  const { exerciseId } = props;
  const source = useSource(props);
  const state = useCatalog(source);
  const navigate = useNavigate();
  const repo = useMemo(() => createRepo(source.db, "custom_exercise"), [source.db]);
  const [own, setOwn] = useState<CustomLookup>({ status: "loading" });
  const { run, error } = useAction();
  useEffect(() => {
    let live = true;
    void repo.get(exerciseId).then(
      (row) => live && setOwn({ status: "done", ...(row ? { row } : {}) }),
      (cause: unknown) => {
        console.error("Loading the exercise failed", cause);
        if (live) setOwn({ status: "error" });
      },
    );
    return () => {
      live = false;
    };
  }, [repo, exerciseId]);

  const exercise =
    state.status === "ready"
      ? (state.library.get(exerciseId) ??
        (own.status === "done" && own.row ? fromCustom(own.row) : undefined))
      : undefined;

  // Nothing under the title yet: a long name takes two lines, and would push it down.
  if (
    state.status === "loading" ||
    (state.status === "ready" && !exercise && own.status === "loading")
  )
    return (
      <Page title="Exercise">
        <p className="m-0" role="status">
          Loading exercise…
        </p>
      </Page>
    );

  return (
    <Page title={exercise?.name ?? "Exercise"}>
      <p className="m-0 mb-4">
        <Link to="/gym/exercises" className={BACK_LINK}>
          Exercises
        </Link>
      </p>
      {state.status !== "ready" ? (
        <CatalogStatus state={state} />
      ) : exercise ? (
        <ExerciseDetail
          db={source.db}
          exercise={exercise}
          library={state.library}
          {...(exercise.custom
            ? {
                onDelete: () =>
                  void run(async () => {
                    await repo.remove(exercise.id);
                    await navigate({ to: "/gym/exercises" });
                  }, "The exercise wasn't deleted. Try again."),
              }
            : {})}
        />
      ) : own.status === "error" ? (
        <ErrorText>Couldn't load that exercise. Reload to try again.</ErrorText>
      ) : (
        <p className="m-0">That exercise isn't in the library.</p>
      )}
      <ErrorText>{error}</ErrorText>
    </Page>
  );
}

/** Route wrapper: reads the id from the URL. */
export function ExerciseDetailRoute() {
  const { exerciseId = "" } = useParams({ strict: false });
  return <ExerciseDetailPage exerciseId={exerciseId} />;
}

// ---------------------------------------------------------------------------
// New custom exercise
// ---------------------------------------------------------------------------

export function NewExercisePage(props: ExercisePageProps) {
  const source = useSource(props);
  const state = useCatalog(source);
  const navigate = useNavigate();
  const repo = useMemo(() => createRepo(source.db, "custom_exercise"), [source.db]);
  const [name, setName] = useState("");
  const [equipment, setEquipment] = useState<Equipment>("bodyweight");
  const [level, setLevel] = useState<Level | "">("");
  const [primary, setPrimary] = useState("");
  const [helpers, setHelpers] = useState<string[]>([]);
  const [steps, setSteps] = useState("");
  const { run, error, setError, busy } = useAction();

  function submit(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return setError("Give it a name.");
    if (!primary) return setError("Choose the main muscle.");
    const input = {
      name: name.trim(),
      equipment: [equipment],
      ...(level ? { level } : {}),
      primary_muscles: [primary],
      secondary_muscles: helpers.filter((m) => m !== primary),
      instructions: steps
        .split("\n")
        .map((s) => s.trim())
        .filter(Boolean),
    };
    void run(async () => {
      const row = await repo.add(input);
      await navigate({ to: "/gym/exercises/$exerciseId", params: { exerciseId: row.id } });
    }, "Your exercise wasn't saved. Try again.");
  }

  return (
    <Page title="New exercise">
      <p className="m-0 mb-4">
        <Link to="/gym/exercises" className={BACK_LINK}>
          Exercises
        </Link>
      </p>
      {state.status !== "ready" ? (
        <CatalogStatus state={state} />
      ) : (
        <form onSubmit={submit} className="flex max-w-xl flex-col gap-4" noValidate>
          <div>
            <Label htmlFor="ex-name">Name</Label>
            <Input id="ex-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="ex-equipment">Equipment</Label>
              <Select
                id="ex-equipment"
                value={equipment}
                onChange={(e) => setEquipment(e.target.value as Equipment)}
              >
                {EQUIPMENT.map((q) => (
                  <option key={q} value={q}>
                    {label(q)}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <Label htmlFor="ex-level">Level</Label>
              <Select
                id="ex-level"
                value={level}
                onChange={(e) => setLevel(e.target.value as Level | "")}
              >
                <option value="">Not set</option>
                {LEVELS.map((l) => (
                  <option key={l} value={l}>
                    {label(l)}
                  </option>
                ))}
              </Select>
            </div>
          </div>
          <div>
            <Label htmlFor="ex-primary">Main muscle</Label>
            <Select id="ex-primary" value={primary} onChange={(e) => setPrimary(e.target.value)}>
              <option value="">Choose…</option>
              {state.library.muscles().map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
            </Select>
          </div>
          <fieldset className="m-0 border-0 p-0">
            <legend className="mb-1.5 text-secondary text-muted">Helper muscles (optional)</legend>
            <div className="grid grid-cols-2 gap-x-3 sm:grid-cols-3">
              {state.library
                .muscles()
                .filter((m) => m.id !== primary)
                .map((m) => (
                  <label key={m.id} className="flex min-h-tap items-center gap-2">
                    <Checkbox
                      checked={helpers.includes(m.id)}
                      onChange={(e) =>
                        setHelpers(
                          e.target.checked ? [...helpers, m.id] : helpers.filter((h) => h !== m.id),
                        )
                      }
                    />
                    {m.name}
                  </label>
                ))}
            </div>
          </fieldset>
          <div>
            <Label htmlFor="ex-steps">Steps (one per line, optional)</Label>
            <Textarea
              id="ex-steps"
              rows={4}
              value={steps}
              onChange={(e) => setSteps(e.target.value)}
            />
          </div>
          {error && (
            <p className="m-0 font-semibold" role="alert">
              {error}
            </p>
          )}
          <div>
            <Button type="submit" disabled={busy}>
              Save exercise
            </Button>
          </div>
        </form>
      )}
    </Page>
  );
}
