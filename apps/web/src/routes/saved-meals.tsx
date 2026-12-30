import { useId, useState, type FormEvent } from "react";
import { Button } from "../components/ui/button.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import type { SavedMeal } from "../data/db.ts";
import type { PlateItem } from "../data/food-log.ts";
import { formatAmount, macrosFor, sumMacros } from "../data/foods.ts";
import { findMeal, itemsOf, MAX_NAME, suggestName, type SavedMeals } from "../data/saved-meals.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { kcal, MacroRow } from "./food-common.tsx";
import { H2 } from "./workout-common.tsx";

/** Saved meals in Add food (#102): the list, a meal's foods, and saving a plate as one. */

/** A saved meal with today's version of its foods. */
export interface ReadyMeal {
  meal: SavedMeal;
  items: PlateItem[];
}

const totalOf = (items: readonly PlateItem[]) =>
  sumMacros(items.map((i) => macrosFor(i.food.per100g, i.grams)));

export function MealList({
  meals,
  onPlate,
  onOpen,
  onToggle,
}: {
  meals: ReadyMeal[];
  /** Whether all of a meal's foods are on the plate. */
  onPlate: (items: PlateItem[]) => boolean;
  onOpen: (meal: ReadyMeal) => void;
  onToggle: (items: PlateItem[], on: boolean) => void;
}) {
  const id = useId();
  if (meals.length === 0) return null;
  return (
    <section>
      <h2 id={id} className={H2}>
        Saved meals
      </h2>
      <ul className="m-0 flex list-none flex-col p-0" aria-labelledby={id}>
        {meals.map((ready) => {
          const { meal, items } = ready;
          const on = onPlate(items);
          return (
            <li key={meal.id} className="flex items-center gap-3 border-b border-line py-1.5">
              <button
                type="button"
                className="min-h-tap min-w-0 flex-1 cursor-pointer py-1 text-left"
                onClick={() => onOpen(ready)}
              >
                <span className="block text-body-lg break-words">{meal.name}</span>
                {/* The suggested name already says what's in it. */}
                {meal.name !== suggestName(itemsOf(meal)) && (
                  <span className="block truncate text-secondary text-muted">
                    {items.map((i) => i.food.name).join(", ")}
                  </span>
                )}
              </button>
              <span className="tabular font-head text-row font-bold">
                {kcal(totalOf(items).kcal)}
                <span className="sr-only"> kcal</span>
              </span>
              <Button
                variant={on ? "solid" : "secondary"}
                size="icon"
                aria-pressed={on}
                aria-label={`${meal.name} on plate`}
                onClick={() => onToggle(items, !on)}
              >
                {on ? "✓" : "+"}
              </Button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

/** What's in a meal, with a way to delete it. */
export function MealSheet({
  ready: { meal, items },
  store,
  onAdd,
  onDeleted,
  onClose,
}: {
  ready: ReadyMeal;
  store: SavedMeals;
  onAdd: () => void;
  onDeleted: () => void;
  onClose: () => void;
}) {
  const { run, error, busy } = useAction();
  const [deleting, setDeleting] = useState(false);
  const total = totalOf(items);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent
        title={deleting ? "Delete meal?" : meal.name}
        {...(deleting
          ? { description: `"${meal.name}" goes away. What you logged with it stays.` }
          : {})}
        footer={
          deleting ? (
            <>
              <Button variant="secondary" className="flex-1" onClick={() => setDeleting(false)}>
                Keep
              </Button>
              <Button
                className="flex-1"
                disabled={busy}
                onClick={() =>
                  void run(() => store.remove(meal.id), "The meal wasn't deleted. Try again.").then(
                    (done) => done && onDeleted(),
                  )
                }
              >
                Delete
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" onClick={() => setDeleting(true)}>
                Delete
              </Button>
              <Button className="flex-1" onClick={onAdd}>
                Add to plate
              </Button>
            </>
          )
        }
      >
        <ErrorText>{error}</ErrorText>
        {!deleting && (
          <div className="flex flex-col gap-3">
            <p className="m-0">
              <strong className="tabular font-head text-hero">{kcal(total.kcal)}</strong>{" "}
              <span className="text-muted">kcal</span>
            </p>
            <MacroRow macros={total} />
            <ul className="m-0 flex list-none flex-col p-0" aria-label={`In ${meal.name}`}>
              {items.map((i) => (
                <li
                  key={i.food.id}
                  className="flex items-center justify-between gap-3 border-t border-line py-2"
                >
                  <span className="min-w-0">
                    <span className="block text-body-lg break-words">{i.food.name}</span>
                    <span className="block text-secondary text-muted">{formatAmount(i)}</span>
                  </span>
                  <span className="tabular font-head text-row font-bold">
                    {kcal(macrosFor(i.food.per100g, i.grams).kcal)}
                  </span>
                </li>
              ))}
            </ul>
            <p className="m-0 text-secondary text-muted">
              To change it, put it on the plate and save it under the same name.
            </p>
          </div>
        )}
      </SheetContent>
    </Sheet>
  );
}

/** In the plate's review: keeps these foods as a meal for next time. */
export function SaveMeal({
  plate,
  meals,
  store,
  onSaved,
}: {
  plate: PlateItem[];
  meals: SavedMeal[];
  store: SavedMeals;
  onSaved: () => void;
}) {
  const { run, error, busy } = useAction();
  const [name, setName] = useState<string>();
  const [saved, setSaved] = useState<string>();

  if (saved !== undefined)
    return (
      <p className="m-0" role="status">
        Saved as "{saved}". Next time it's one tap in Add food.
      </p>
    );
  if (name === undefined)
    return (
      <Button
        variant="secondary"
        className="self-start"
        onClick={() => {
          const [first, ...others] = meals.filter((m) => sameFoods(m, plate));
          // The meal this plate came from, perhaps with other amounts.
          setName(first && others.length === 0 ? first.name : suggestName(plate));
        }}
      >
        Save as a meal
      </Button>
    );

  function submit(e: FormEvent) {
    e.preventDefault();
    void run(() => store.save(name!, plate), "The meal wasn't saved. Try again.").then((done) => {
      if (!done) return;
      setSaved(name!.trim());
      onSaved();
    });
  }
  return (
    <form onSubmit={submit} className="flex flex-col gap-2">
      <div>
        <Label htmlFor="meal-name">Meal name</Label>
        <div className="flex gap-2">
          <Input
            id="meal-name"
            className="min-w-0 flex-1"
            autoFocus
            autoComplete="off"
            maxLength={MAX_NAME}
            value={name}
            onFocus={(e) => e.currentTarget.select()}
            onChange={(e) => setName(e.target.value)}
          />
          <Button type="submit" variant="secondary" disabled={busy || !name.trim()}>
            Save
          </Button>
        </div>
      </div>
      {findMeal(meals, name) && (
        <p className="m-0 text-secondary text-muted">Replaces your saved meal with this name.</p>
      )}
      <ErrorText>{error}</ErrorText>
    </form>
  );
}

const sameFoods = (meal: SavedMeal, plate: readonly PlateItem[]) =>
  meal.items.length === plate.length &&
  meal.items.every((i) => plate.some((p) => p.food.id === i.food_id));
