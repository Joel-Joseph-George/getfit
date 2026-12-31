import { useState, type FormEvent, type ReactNode } from "react";
import { Button } from "../components/ui/button.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import type { PlateItem } from "../data/food-log.ts";
import { macrosFor } from "../data/foods.ts";
import { isNameless, MAX_QUICK_NAME, quickItem, quickProblem } from "../data/quick.ts";
import { parseDecimal } from "../lib/numbers.ts";
import { ErrorText } from "../lib/use-action.tsx";

const MACROS = [
  ["protein_g", "Protein (g)"],
  ["carbs_g", "Carbs (g)"],
  ["fat_g", "Fat (g)"],
] as const;

/** Quick calories (#102): a meal as only a number, new or being changed. */
export function QuickSheet({
  item,
  initialName = "",
  saveLabel,
  busy = false,
  onSave,
  onRemove,
  onClose,
  children,
}: {
  /** The entry being changed; left out for a new one. */
  item?: PlateItem | undefined;
  initialName?: string;
  saveLabel: string;
  busy?: boolean;
  onSave: (item: PlateItem) => void;
  onRemove?: () => void;
  onClose: () => void;
  /** More to choose, below the numbers. */
  children?: ReactNode;
}) {
  const [name, setName] = useState(
    item ? (isNameless(item.food.name) ? "" : item.food.name) : initialName,
  );
  const [texts, setTexts] = useState(() => {
    const was = item && macrosFor(item.food.per100g, item.grams);
    // 0 is what an empty box was saved as.
    const text = (n: number | undefined) => (n ? String(n) : "");
    return {
      kcal: text(was?.kcal),
      protein_g: text(was?.protein_g),
      carbs_g: text(was?.carbs_g),
      fat_g: text(was?.fat_g),
    };
  });
  const [problem, setProblem] = useState<string>();
  const optional = (text: string) => (text.trim() ? parseDecimal(text) : undefined);

  function save(e: FormEvent) {
    e.preventDefault();
    const input = {
      name,
      kcal: parseDecimal(texts.kcal),
      protein_g: optional(texts.protein_g),
      carbs_g: optional(texts.carbs_g),
      fat_g: optional(texts.fat_g),
    };
    const wrong = quickProblem(input);
    setProblem(wrong);
    if (!wrong) onSave(quickItem(input));
  }
  const box = (key: keyof typeof texts) => ({
    id: `quick-${key}`,
    inputMode: "decimal" as const,
    autoComplete: "off",
    value: texts[key],
    onChange: (e: { target: { value: string } }) =>
      setTexts((all) => ({ ...all, [key]: e.target.value })),
  });

  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title="Quick calories"
        description="For a meal you can't find. A good guess is fine."
        footer={
          <>
            {onRemove && (
              <Button variant="secondary" className="flex-1" onClick={onRemove} disabled={busy}>
                Remove
              </Button>
            )}
            <Button type="submit" form="quick-form" className="flex-[2]" disabled={busy}>
              {saveLabel}
            </Button>
          </>
        }
      >
        <form id="quick-form" noValidate onSubmit={save} className="flex flex-col gap-4">
          <div>
            <Label htmlFor="quick-kcal">Calories (kcal)</Label>
            <Input {...box("kcal")} />
          </div>
          <div>
            <Label htmlFor="quick-name">What was it? (optional)</Label>
            <Input
              id="quick-name"
              autoComplete="off"
              maxLength={MAX_QUICK_NAME}
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <div className="grid grid-cols-3 gap-3">
              {MACROS.map(([key, label]) => (
                <div key={key} className="min-w-0">
                  <Label htmlFor={`quick-${key}`}>{label}</Label>
                  <Input {...box(key)} />
                </div>
              ))}
            </div>
            <p className="m-0 mt-2 text-secondary text-muted">
              Leave empty what you don't know. It counts as 0 g in your day.
            </p>
          </div>
          {children}
          <ErrorText>{problem}</ErrorText>
        </form>
      </SheetContent>
    </Sheet>
  );
}
