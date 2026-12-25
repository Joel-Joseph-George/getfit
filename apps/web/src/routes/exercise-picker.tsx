import { useState } from "react";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import type { CatalogState } from "../data/catalog-loader.ts";
import { filterExercises, type LibraryExercise } from "../data/exercises.ts";

/** Search and pick an exercise: used by the logger (#25) and templates (#27). */
export function AddExerciseSheet({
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
