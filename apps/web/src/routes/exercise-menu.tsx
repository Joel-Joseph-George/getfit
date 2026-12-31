import { useState } from "react";
import { Button } from "../components/ui/button.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";

/** What can be done with an exercise of a workout (#102): the "⋯" beside its name. */
export function ExerciseMenu({
  name,
  sets,
  place,
  of,
  onMove,
  onRemove,
  hasNote = false,
  onNote,
  onSwap,
}: {
  name: string;
  /** How many are logged; they go when the exercise does. */
  sets: number;
  /** Its place in the workout, from 1, and how many there are. */
  place: number;
  of: number;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
  hasNote?: boolean;
  /** Opens the exercise's note; left out where it isn't shown, in a finished workout. */
  onNote?: () => void;
  /** Chooses another in its place; only offered before its first set. */
  onSwap?: () => void;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        variant="tertiary"
        size="icon"
        className="-mr-2 text-muted no-underline"
        aria-label={`More for ${name}`}
        onClick={() => setOpen(true)}
      >
        ⋯
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          title={name}
          footer={
            <Button className="flex-1" onClick={() => setOpen(false)}>
              Done
            </Button>
          }
        >
          <div className="flex flex-col gap-3">
            <p className="m-0 text-secondary text-muted" role="status">
              Exercise {place} of {of}
            </p>
            {/* Stays open, so it can go up or down more than one place. */}
            <div className="grid grid-cols-2 gap-3">
              <Button variant="secondary" disabled={place === 1} onClick={() => onMove(-1)}>
                Move up
              </Button>
              <Button variant="secondary" disabled={place === of} onClick={() => onMove(1)}>
                Move down
              </Button>
            </div>
            {onNote && (
              <Button
                variant="secondary"
                onClick={() => {
                  setOpen(false);
                  onNote();
                }}
              >
                {hasNote ? "Edit note" : "Add a note"}
              </Button>
            )}
            {onSwap && sets === 0 && (
              <Button
                variant="secondary"
                onClick={() => {
                  setOpen(false);
                  onSwap();
                }}
              >
                Swap exercise
              </Button>
            )}
            <Button
              variant="secondary"
              onClick={() => {
                setOpen(false);
                onRemove();
              }}
            >
              {sets === 0
                ? "Remove exercise"
                : `Remove with its ${sets === 1 ? "set" : `${sets} sets`}`}
            </Button>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
