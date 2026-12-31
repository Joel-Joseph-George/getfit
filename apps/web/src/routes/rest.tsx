import { useState } from "react";
import { Button } from "../components/ui/button.tsx";
import { Checkbox, Label } from "../components/ui/input.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import { formatDuration } from "../data/workouts.ts";
import {
  readRest,
  REST_CHOICES,
  restFor,
  saveRest,
  withRest,
  type RestState,
} from "../lib/rest.ts";

/** The rest timer of the logger and Gym mode, and the button that sets its length (#102). */

/** "1:30", or "off". */
export const restText = (s: number) => (s > 0 ? formatDuration(s * 1000) : "off");

/** `t` is the time now, from `useClock`; `now` reads it at the moment of a tap. */
export function useRest(sessionId: string, t: number, now: () => Date = () => new Date()) {
  const [state, setState] = useState(() => readRest(globalThis.localStorage));
  const change = (next: RestState) => {
    setState(next);
    saveRest(globalThis.localStorage, next);
  };
  const { running, ...lengths } = state;
  const mine = running?.session === sessionId ? running : undefined;
  return {
    /** Whole seconds left; 0 when there's no rest. */
    left: mine ? Math.max(0, Math.ceil((mine.ends_at - t) / 1000)) : 0,
    lengthFor: (exerciseId: string) => restFor(state, exerciseId),
    setLength: (exerciseId: string, value: number, everywhere: boolean) =>
      change(withRest(state, exerciseId, value, everywhere)),
    /** After a set of this exercise. */
    start(exerciseId: string) {
      const length = restFor(state, exerciseId);
      change({
        ...lengths,
        ...(length > 0
          ? { running: { session: sessionId, ends_at: now().getTime() + length * 1000 } }
          : {}),
      });
    },
    add: (more: number) =>
      mine && change({ ...state, running: { ...mine, ends_at: mine.ends_at + more * 1000 } }),
    skip: () => change(lengths),
  };
}

export type Rest = ReturnType<typeof useRest>;

/** "Rest 1:30": opens the choice for this exercise. */
export function RestButton({
  name,
  exerciseId,
  rest,
  gym = false,
}: {
  name: string;
  exerciseId: string;
  rest: Rest;
  /** In Gym mode: its sheet has the same dark look, whatever the app's theme is. */
  gym?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [everywhere, setEverywhere] = useState(false);
  const length = rest.lengthFor(exerciseId);
  return (
    <>
      <button
        type="button"
        aria-label={`Rest ${restText(length)} after ${name}`}
        className="tabular inline-flex min-h-tap shrink-0 cursor-pointer items-center text-secondary underline underline-offset-4"
        onClick={() => {
          setEverywhere(false);
          setOpen(true);
        }}
      >
        Rest {restText(length)}
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          title="Rest between sets"
          description={name}
          {...(gym ? { "data-theme": "gym" } : {})}
          footer={
            <Button className="flex-1" onClick={() => setOpen(false)}>
              Done
            </Button>
          }
        >
          <div className="flex flex-col gap-3">
            <Segmented
              aria-label="Rest"
              className="grid grid-cols-4"
              value={String(length)}
              onValueChange={(v) => v && rest.setLength(exerciseId, Number(v), everywhere)}
            >
              {REST_CHOICES.map((s) => (
                <SegmentedItem key={s} value={String(s)} className="tabular px-1">
                  {s > 0 ? restText(s) : "Off"}
                </SegmentedItem>
              ))}
            </Segmented>
            <Label className="flex min-h-tap cursor-pointer items-center gap-2 text-body text-text">
              <Checkbox
                checked={everywhere}
                onChange={(e) => {
                  setEverywhere(e.target.checked);
                  if (e.target.checked) rest.setLength(exerciseId, length, true);
                }}
              />
              Same for every exercise
            </Label>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
