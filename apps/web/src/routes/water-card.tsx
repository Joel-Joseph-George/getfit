import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { Bar } from "../components/ui/bar.tsx";
import { Button } from "../components/ui/button.tsx";
import { Card, CardTitle } from "../components/ui/card.tsx";
import type { GritleafDB } from "../data/db.ts";
import { createWater, ml, type WaterDay } from "../data/water.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { usePart } from "../lib/use-part.ts";

/** Water on the food diary (#102): one tap adds a glass, the sheet has the rest. */

// Only on a tap: with the panel it's ten times the card, and Food is the first screen.
const waterSheet = () => import("./water-sheet.tsx").then((m) => m.WaterSheet);

const NOT_SAVED = "That wasn't saved. Try again.";

export function WaterCard({
  db,
  date,
  loading = null,
}: {
  db: GritleafDB;
  date: string;
  /** Keeps its place until it knows what was drunk. */
  loading?: ReactNode;
}) {
  const store = useMemo(() => createWater(db), [db]);
  const [day, setDay] = useState<WaterDay | "error">();
  const [open, setOpen] = useState(false);
  const WaterSheet = usePart(open ? waterSheet : undefined);
  const { run, error, busy } = useAction();

  const load = useCallback(async () => setDay(await store.day(date)), [store, date]);
  useEffect(() => {
    load().catch((cause: unknown) => {
      console.error("Loading water failed", cause);
      setDay("error");
    });
  }, [load]);

  if (day === "error") return <ErrorText>Couldn't load your water. Reload to try again.</ErrorText>;
  if (!day) return loading;

  const { total, goal, glass } = day;
  const change = (action: () => Promise<unknown>) =>
    run(async () => {
      await action();
      await load();
    }, NOT_SAVED);

  return (
    <Card role="group" aria-label="Water" className="py-2.5">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <CardTitle>Water</CardTitle>
          {/* Big enough for a thumb without making the card taller. */}
          <button
            type="button"
            className="-my-3 -mr-4 cursor-pointer py-3 pr-4 text-left text-secondary text-text underline underline-offset-4"
            onClick={() => setOpen(true)}
          >
            {goal === undefined ? "Amounts and goal" : "Change"}
          </button>
        </div>
        <div className="flex shrink-0 items-center gap-3">
          <span className="tabular" data-testid="water-total" aria-live="polite">
            <strong className="font-head text-row-lg">{total.toLocaleString("en-GB")}</strong>{" "}
            <span className="text-muted">{goal === undefined ? "ml" : `/ ${ml(goal)}`}</span>
          </span>
          <Button
            variant="secondary"
            className="px-3"
            aria-label={`+${glass} ml of water`}
            // Never disabled: two quick taps are two glasses.
            onClick={() => void change(() => store.add(date, glass))}
          >
            +{glass}
          </Button>
        </div>
      </div>
      {goal !== undefined && (
        <Bar className="mt-2" value={total} goal={goal} label="Water for the day" />
      )}
      {!open && <ErrorText>{error}</ErrorText>}
      {open && WaterSheet && (
        <WaterSheet
          day={day}
          busy={busy}
          error={error}
          onRemove={(id) => void change(() => store.remove(id))}
          onSave={(amount, newGoal) =>
            void change(() => store.save(date, amount, newGoal)).then(
              (saved) => saved && setOpen(false),
            )
          }
          onClose={() => setOpen(false)}
        />
      )}
    </Card>
  );
}
