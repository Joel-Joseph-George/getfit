import { useState, type ReactNode } from "react";
import { Button } from "../components/ui/button.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import { MAX_GRAMS } from "../data/food-log.ts";
import { formatCount, macrosFor, type Amount, type LoggableFood } from "../data/foods.ts";
import { parseDecimal } from "../lib/numbers.ts";
import { kcal, MacroRow } from "./food-common.tsx";

const COUNT_CHIPS = [0.25, 0.5, 1, 1.5, 2];
const GRAM_CHIPS = [50, 100, 150, 200, 250];
const GRAMS = "grams";

/** The next multiple of `step` up or down, so ¼ goes to ½ and 120 g to 130 g. */
export function stepAmount(value: number, step: number, up: boolean): number {
  const n = up ? Math.floor(value / step) + 1 : Math.ceil(value / step) - 1;
  return n > 0 ? Math.round(n * step * 100) / 100 : value;
}

/** How much: a counted unit or grams, with live nutrition. Counted units come first. */
export function ServingSheet({
  food,
  amount,
  onClose,
  onSave,
  saveLabel,
  slot,
  onRemove,
  busy = false,
  children,
}: {
  food: LoggableFood;
  amount: Amount;
  onClose: () => void;
  onSave: (amount: Amount) => void;
  saveLabel: string;
  /** The meal it goes to, and its kcal without this food. */
  slot?: { name: string; before: number; goal?: number | undefined };
  onRemove?: () => void;
  busy?: boolean;
  /** More to choose, below the amount. */
  children?: ReactNode;
}) {
  const used = food.portions.findIndex((p) => p.label === amount.portion_name);
  const [unit, setUnit] = useState(used >= 0 ? String(used) : GRAMS);
  const [text, setText] = useState(() =>
    String(Math.round((used >= 0 ? (amount.portion_count ?? 1) : amount.grams) * 100) / 100),
  );
  const portion = unit === GRAMS ? undefined : food.portions[Number(unit)];
  const value = parseDecimal(text);
  const total = value * (portion?.grams ?? 1);
  const valid = total > 0 && total <= MAX_GRAMS;
  const macros = macrosFor(food.per100g, valid ? total : 0);
  const step = portion ? 0.5 : 10;

  function changeUnit(next: string) {
    if (!next || next === unit) return;
    // To grams: the same amount. To a counted unit: one of it.
    setText(next === GRAMS && valid ? String(Math.round(total)) : next === GRAMS ? "100" : "1");
    setUnit(next);
  }

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={food.name}
        {...(food.nameMl
          ? {
              description: (
                <span lang="ml" className="font-ml">
                  {food.nameMl}
                </span>
              ),
            }
          : {})}
        footer={
          <>
            {onRemove && (
              <Button variant="secondary" className="flex-1" onClick={onRemove} disabled={busy}>
                Remove
              </Button>
            )}
            <Button
              className="flex-[2]"
              disabled={!valid || busy}
              onClick={() =>
                onSave({
                  grams: Math.round(total * 100) / 100,
                  ...(portion ? { portion_name: portion.label, portion_count: value } : {}),
                })
              }
            >
              {saveLabel}
            </Button>
          </>
        }
      >
        <div className="flex flex-col gap-4">
          <div>
            <Label id="serving-unit">Unit</Label>
            <Segmented aria-labelledby="serving-unit" value={unit} onValueChange={changeUnit}>
              {food.portions.map((p, i) => (
                <SegmentedItem key={i} value={String(i)}>
                  {p.label}
                  <span className="ml-2 font-body text-secondary font-normal">
                    {Math.round(p.grams)} g
                  </span>
                </SegmentedItem>
              ))}
              <SegmentedItem value={GRAMS}>grams</SegmentedItem>
            </Segmented>
          </div>
          <div>
            <Label htmlFor="serving-amount">How much</Label>
            <div className="flex items-center gap-2">
              <Button
                variant="secondary"
                size="icon"
                aria-label="Less"
                disabled={!valid}
                onClick={() => setText(String(stepAmount(value, step, false)))}
              >
                −
              </Button>
              <Input
                id="serving-amount"
                inputMode="decimal"
                className="flex-1 text-center tabular font-head text-row-lg font-bold"
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
              <Button
                variant="secondary"
                size="icon"
                aria-label="More"
                onClick={() => setText(String(stepAmount(valid ? value : 0, step, true)))}
              >
                +
              </Button>
            </div>
            <Segmented
              aria-label="Quick amounts"
              className="mt-2"
              value={text}
              onValueChange={(v) => v && setText(v)}
            >
              {(portion ? COUNT_CHIPS : GRAM_CHIPS).map((c) => (
                <SegmentedItem key={c} value={String(c)} aria-label={String(c)} className="flex-1">
                  {formatCount(c)}
                </SegmentedItem>
              ))}
            </Segmented>
            {!valid && (
              <p role="alert" className="m-0 mt-2 text-secondary">
                Enter an amount up to {MAX_GRAMS / 1000} kg.
              </p>
            )}
          </div>
          {children}
          <div
            data-theme="dark"
            className="flex flex-col gap-2 bg-raised p-3.5 text-text"
            data-testid="serving-nutrition"
          >
            <p className="m-0 flex items-baseline justify-between gap-3">
              <span>
                <strong className="tabular font-head text-title text-signal">
                  {kcal(macros.kcal)}
                </strong>{" "}
                <span className="text-muted">kcal</span>
              </span>
              {slot && (
                <span className="text-right text-secondary text-muted">
                  {slot.name} {kcal(slot.before)} → {kcal(slot.before + macros.kcal)}
                  {slot.goal !== undefined ? ` of ${kcal(slot.goal)}` : ""}
                </span>
              )}
            </p>
            <MacroRow macros={macros} />
          </div>
          {food.origin && (
            <details>
              <summary className="min-h-tap cursor-pointer py-2.5 font-semibold">
                Where this comes from
              </summary>
              <p className="m-0 text-secondary break-words text-muted">{food.origin}</p>
            </details>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
