import { useEffect, useState } from "react";
import { Input, Label } from "../components/ui/input.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import type { CatalogState } from "../data/catalog-loader.ts";
import {
  filterExercises,
  label,
  MUSCLE_GROUPS,
  type ExerciseLibrary,
  type LibraryExercise,
  type MuscleGroup,
} from "../data/exercises.ts";
import { H2 } from "./workout-common.tsx";

/** More than anyone scrolls through; a search or a muscle group narrows it down. */
const MOST = 60;

/** Search and pick an exercise, to add or to swap for another: the logger (#25), templates (#27). */
export function AddExerciseSheet({
  open,
  onOpenChange,
  ...props
}: PickerProps & { open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        title={props.swap ? "Swap exercise" : "Add exercise"}
        {...(props.swap ? { description: `In place of ${props.swap.name}` } : {})}
        tall
      >
        <Picker {...props} />
      </SheetContent>
    </Sheet>
  );
}

interface PickerProps {
  state: CatalogState;
  custom: LibraryExercise[];
  /** Ids of the exercises done lately, the latest first. Keep the function stable. */
  recent: () => Promise<string[]>;
  onPick: (id: string) => void;
  /** The exercise to swap: starts with others for the same muscles. */
  swap?: { id: string; name: string };
  /** Ids to leave out: a swap can't be for one that's in the workout already. */
  without?: readonly string[];
}

const NONE: readonly string[] = [];

/** Mounted with the sheet, so every visit starts with an empty search. */
function Picker({ state, custom, recent, onPick, swap, without = NONE }: PickerProps) {
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<MuscleGroup | "">();
  const [recentIds, setRecentIds] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    recent().then(
      (ids) => live && setRecentIds(ids),
      // Only a shortcut: the whole list is still there.
      (cause: unknown) => console.error("Loading recent exercises failed", cause),
    );
    return () => {
      live = false;
    };
  }, [recent]);

  if (state.status !== "ready")
    return (
      <p className="m-0" role="status">
        {state.status === "error" ? state.message : "Loading exercises…"}
      </p>
    );

  const { library, search } = state;
  const swapped = swap && (custom.find((e) => e.id === swap.id) ?? library.get(swap.id));
  const same = swapped?.primaryMuscles.map((id) => library.muscle(id)?.group).find(Boolean) ?? "";
  // Typing looks everywhere, until they pick a group themselves.
  const group = picked ?? (query.trim() ? "" : same);
  const lately =
    query.trim() || group
      ? []
      : recentIds
          .map((id) => custom.find((e) => e.id === id) ?? library.get(id))
          .filter((e): e is LibraryExercise => e !== undefined && !without.includes(e.id));
  const results = filterExercises(
    library,
    custom,
    { query, group, recent: recentIds },
    search,
  ).filter((e) => !lately.includes(e) && !without.includes(e.id));
  return (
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
      {/* While typing, the little room above a phone's keyboard is for the results. */}
      {(!query.trim() || group) && (
        // Bleeds to the sheet's edges, so a cut-off group shows there are more.
        <Segmented
          aria-label="Muscle group"
          className="-mx-4.5 shrink-0 flex-nowrap overflow-x-auto px-4.5 py-1 [scrollbar-width:none]"
          value={group}
          onValueChange={(value) => setPicked(value as MuscleGroup | "")}
        >
          {MUSCLE_GROUPS.map((g) => (
            <SegmentedItem key={g} value={g} className="shrink-0 px-3 text-body">
              {label(g)}
            </SegmentedItem>
          ))}
        </Segmented>
      )}
      {lately.length > 0 && (
        <section aria-labelledby="recent-exercises">
          <h3 id="recent-exercises" className={H2}>
            Recent
          </h3>
          <Rows label="Recent exercises" exercises={lately} library={library} onPick={onPick} />
        </section>
      )}
      {results.length === 0 ? (
        <p className="m-0 text-muted">No exercises match.</p>
      ) : (
        <section>
          {lately.length > 0 && <h3 className={H2}>More exercises</h3>}
          <Rows
            label="Exercises to add"
            exercises={results.slice(0, MOST)}
            library={library}
            onPick={onPick}
          />
          {results.length > MOST && (
            <p className="m-0 mt-3 text-secondary text-muted">
              {results.length - MOST} more. Search or pick a muscle group to find them.
            </p>
          )}
        </section>
      )}
    </div>
  );
}

function Rows({
  label: name,
  exercises,
  library,
  onPick,
}: {
  label: string;
  exercises: LibraryExercise[];
  library: ExerciseLibrary;
  onPick: (id: string) => void;
}) {
  return (
    <ul className="m-0 flex list-none flex-col p-0" aria-label={name}>
      {exercises.map((e) => (
        <li key={e.id} className="border-b border-line">
          <button
            type="button"
            className="block min-h-tap w-full cursor-pointer py-2 text-left"
            onClick={() => onPick(e.id)}
          >
            <span className="block text-body-lg">{e.name}</span>
            <span className="block text-secondary text-muted">{about(e, library)}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** "Chest · Barbell" */
function about(e: LibraryExercise, library: ExerciseLibrary): string {
  const muscles = e.primaryMuscles.map((id) => library.muscle(id)?.name).filter(Boolean);
  return [...muscles, ...e.equipment.map(label)].join(" · ");
}
