import { useState } from "react";
import { Button } from "../components/ui/button.tsx";
import { Checkbox, Label } from "../components/ui/input.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import { formatKg } from "../data/workouts.ts";
import { BARS, loadBar, PLATES, readPlates, savePlates, type PlateSetup } from "../lib/plates.ts";

/** "Plates each side: 20 + 5", for a barbell's weight (#102). */
export function platesText(weight_kg: number, setup: PlateSetup): string {
  if (!(weight_kg > 0)) return "Plates for each side";
  const load = loadBar(weight_kg, setup);
  if (!load) return `Less than the ${setup.bar} kg bar`;
  const side =
    load.side.length === 0 ? "Just the bar" : `Plates each side: ${load.side.join(" + ")}`;
  return load.total_kg === weight_kg ? side : `${side}, makes ${formatKg(load.total_kg)} kg`;
}

/** The gym's bar and plates, one for all the exercises on a page. */
export function usePlates() {
  const [setup, setSetup] = useState(() => readPlates(globalThis.localStorage));
  const change = (next: PlateSetup) => {
    setSetup(next);
    savePlates(globalThis.localStorage, next);
  };
  return { setup, change };
}

export type Plates = ReturnType<typeof usePlates>;

/** The plates for a weight; a tap opens which bar and plates the gym has. */
export function PlatesButton({
  weight_kg,
  plates: { setup, change },
  gym = false,
}: {
  weight_kg: number;
  plates: Plates;
  /** In Gym mode: its sheet has the same dark look, whatever the app's theme is. */
  gym?: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        className="tabular inline-flex min-h-tap cursor-pointer items-center text-left text-secondary underline underline-offset-4"
        onClick={() => setOpen(true)}
      >
        {platesText(weight_kg, setup)}
      </button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          title={weight_kg > 0 ? `${formatKg(weight_kg)} kg` : "Plates"}
          description={platesText(weight_kg, setup)}
          {...(gym ? { "data-theme": "gym" } : {})}
          footer={
            <Button className="flex-1" onClick={() => setOpen(false)}>
              Done
            </Button>
          }
        >
          <div className="flex flex-col gap-4">
            <div>
              <Label id="bar-label">Bar, kg</Label>
              <Segmented
                aria-labelledby="bar-label"
                value={String(setup.bar)}
                onValueChange={(v) => v && change({ ...setup, bar: Number(v) })}
              >
                {BARS.map((bar) => (
                  <SegmentedItem key={bar} value={String(bar)} className="tabular">
                    {bar}
                  </SegmentedItem>
                ))}
              </Segmented>
            </div>
            <fieldset className="m-0 border-0 p-0">
              <legend className="mb-1.5 p-0 text-secondary text-muted">
                Plates your gym has, kg
              </legend>
              <div className="grid grid-cols-4 gap-x-3">
                {PLATES.map((plate) => (
                  <Label
                    key={plate}
                    className="tabular flex min-h-tap cursor-pointer items-center gap-2 text-body text-text"
                  >
                    <Checkbox
                      checked={setup.plates.includes(plate)}
                      onChange={(e) =>
                        change({
                          ...setup,
                          plates: PLATES.filter((p) =>
                            p === plate ? e.target.checked : setup.plates.includes(p),
                          ),
                        })
                      }
                    />
                    {plate}
                  </Label>
                ))}
              </div>
            </fieldset>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
