import { useEffect, useMemo, useState } from "react";
import { Button } from "../components/ui/button.tsx";
import { Label, Textarea } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import type { GritleafDB } from "../data/db.ts";
import { createExerciseNotes, MAX_NOTE } from "../data/exercise-notes.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { cn } from "../lib/utils.ts";

/** The note that stays with an exercise (#102): in the logger, Gym mode and the library. */

export function useExerciseNotes(db: GritleafDB) {
  const store = useMemo(() => createExerciseNotes(db), [db]);
  const [notes, setNotes] = useState<Record<string, string>>();
  useEffect(() => {
    let live = true;
    store.all().then(
      (all) => live && setNotes(all),
      // The workout can go on without them.
      (cause: unknown) => console.error("Loading your exercise notes failed", cause),
    );
    return () => {
      live = false;
    };
  }, [store]);
  return {
    ready: notes !== undefined,
    noteFor: (exerciseId: string): string | undefined => notes?.[exerciseId],
    async save(exerciseId: string, text: string) {
      await store.save(exerciseId, text);
      setNotes(await store.all());
    },
  };
}

/** The note itself; a tap changes it. Nothing when there isn't one. */
export function NoteText({
  note,
  onEdit,
  className,
}: {
  note: string | undefined;
  onEdit: () => void;
  className?: string;
}) {
  if (!note) return null;
  return (
    <button
      type="button"
      className={cn(
        "min-h-tap max-w-full cursor-pointer self-start text-left break-words whitespace-pre-line underline decoration-line-strong underline-offset-4",
        className,
      )}
      onClick={onEdit}
    >
      <span className="sr-only">Edit note:</span> {note}
    </button>
  );
}

export function NoteSheet({
  name,
  note = "",
  onSave,
  onClose,
  gym = false,
}: {
  name: string;
  note?: string | undefined;
  onSave: (text: string) => Promise<void>;
  onClose: () => void;
  /** In Gym mode: the same dark look, whatever the app's theme is. */
  gym?: boolean;
}) {
  const { run, error, busy } = useAction();
  const [text, setText] = useState(note);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={name}
        description="Your note shows each time you do this exercise."
        {...(gym ? { "data-theme": "gym" } : {})}
        footer={
          <Button type="submit" form="exercise-note-form" className="flex-1" disabled={busy}>
            Save
          </Button>
        }
      >
        <form
          id="exercise-note-form"
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(() => onSave(text), "Your note wasn't saved. Try again.").then(
              (saved) => saved && onClose(),
            );
          }}
        >
          <div>
            <Label htmlFor="exercise-note">Note</Label>
            <Textarea
              id="exercise-note"
              rows={3}
              maxLength={MAX_NOTE}
              placeholder="Seat on 4, narrow grip"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <ErrorText>{error}</ErrorText>
        </form>
      </SheetContent>
    </Sheet>
  );
}
