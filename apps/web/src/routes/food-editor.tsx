import { useMemo, useState, type FormEvent } from "react";
import { Button } from "../components/ui/button.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Segmented, SegmentedItem } from "../components/ui/segmented.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import type { PlateItem } from "../data/food-log.ts";
import {
  defaultAmount,
  formatAmount,
  macrosFor,
  type LoggableFood,
  type Macros,
} from "../data/foods.ts";
import {
  customFoodProblem,
  energyHint,
  MAX_FOOD_NAME,
  MAX_UNIT_NAME,
  rawWeight,
  recipeNutrition,
  recipeProblem,
  type CustomFoodInput,
  type MyFoodStore,
  type RecipeInput,
} from "../data/my-foods.ts";
import type { FoodDraft } from "../data/open-food-facts.ts";
import { parseDecimal } from "../lib/numbers.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { kcal, MacroRow } from "./food-common.tsx";
import { ServingSheet } from "./serving-sheet.tsx";
import { H2 } from "./workout-common.tsx";

/** Create and edit the user's own foods and recipes (#29). Shown inside Add food. */

interface EditorProps<Input> {
  store: MyFoodStore;
  /** What's being edited; left out for a new one. */
  editing: { id: string; input: Input } | undefined;
  initialName: string;
  onSaved: (food: LoggableFood) => void;
  onDeleted: () => void;
}

/** Delete with a question first: the same for foods and recipes. */
function DeleteButton({
  what,
  name,
  onDelete,
  busy,
}: {
  what: string;
  name: string;
  onDelete: () => Promise<unknown>;
  busy: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="secondary" onClick={() => setOpen(true)}>
        Delete {what}
      </Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          title={`Delete ${what}?`}
          description={`"${name}" goes away. Days you logged it stay as they are.`}
          footer={
            <>
              <Button
                type="button"
                variant="secondary"
                className="flex-1"
                onClick={() => setOpen(false)}
              >
                Keep
              </Button>
              <Button
                type="button"
                className="flex-1"
                disabled={busy}
                onClick={() => void onDelete().then(() => setOpen(false))}
              >
                Delete
              </Button>
            </>
          }
        />
      </Sheet>
    </>
  );
}

// --- Food ------------------------------------------------------------------

const VALUES = [
  ["kcal", "Calories", "kcal"],
  ["protein_g", "Protein", "g"],
  ["carbs_g", "Carbs", "g"],
  ["fat_g", "Fat", "g"],
  ["fibre_g", "Fibre", "g"],
] as const;
type ValueKey = (typeof VALUES)[number][0];

const DRAFT_NOTES: Record<FoodDraft["from"], string> = {
  "open-food-facts":
    "Filled in from Open Food Facts, which anyone can edit. Check the numbers against the pack.",
  "no-numbers": "Open Food Facts has no numbers for this one. Copy them from the pack.",
  unknown: "Open Food Facts doesn't know this one. Fill it in from the pack.",
  pack: "Fill it in from the pack.",
};

export function FoodEditor({
  store,
  editing,
  draft,
  initialName,
  onSaved,
  onDeleted,
}: EditorProps<CustomFoodInput> & {
  /** A scanned food, to check and fill in (#49). */
  draft?: FoodDraft | undefined;
}) {
  const was = editing?.input ?? draft;
  const barcode = was?.barcode;
  const { run, error, setError, busy } = useAction();
  const [name, setName] = useState(was ? was.name : initialName);
  const [per, setPer] = useState<CustomFoodInput["per"]>(editing?.input.per ?? "100g");
  const [unit, setUnit] = useState(was?.portion?.label ?? "");
  const [weight, setWeight] = useState(was?.portion ? String(was.portion.grams) : "");
  const [texts, setTexts] = useState<Record<ValueKey, string>>(() => {
    const text = (key: ValueKey) => String(was?.values[key] ?? "");
    return {
      kcal: text("kcal"),
      protein_g: text("protein_g"),
      carbs_g: text("carbs_g"),
      fat_g: text("fat_g"),
      fibre_g: text("fibre_g"),
    };
  });

  const values: Macros = {
    kcal: parseDecimal(texts.kcal),
    protein_g: parseDecimal(texts.protein_g),
    carbs_g: parseDecimal(texts.carbs_g),
    fat_g: parseDecimal(texts.fat_g),
    // Empty fibre is unknown, not 0.
    ...(texts.fibre_g.trim() ? { fibre_g: parseDecimal(texts.fibre_g) } : {}),
  };
  const input: CustomFoodInput = {
    name,
    per,
    values,
    ...(unit.trim() || weight.trim()
      ? { portion: { label: unit, grams: parseDecimal(weight) } }
      : {}),
    ...(barcode ? { barcode } : {}),
  };
  const hint = energyHint(values);

  function submit(e: FormEvent) {
    e.preventDefault();
    const problem = customFoodProblem(input);
    if (problem) return setError(problem);
    void run(
      async () => onSaved(await store.saveFood(input, editing?.id)),
      "The food wasn't saved. Try again.",
    );
  }

  return (
    <form className="flex max-w-2xl flex-col gap-4.5" onSubmit={submit} noValidate>
      {draft && (
        <p className="m-0" role="status">
          {DRAFT_NOTES[draft.from]}
          {draft.liquid && " For a drink, 100 ml counts as 100 g."}
        </p>
      )}
      <div>
        <Label htmlFor="my-food-name">Name</Label>
        <Input
          id="my-food-name"
          value={name}
          maxLength={MAX_FOOD_NAME}
          autoComplete="off"
          onChange={(e) => setName(e.target.value)}
        />
      </div>
      <fieldset className="m-0 min-w-0 border-0 p-0">
        <legend className="mb-1.5 p-0 text-secondary text-muted">
          Portion {per === "100g" && "(optional)"}
        </legend>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <Label htmlFor="my-food-unit">Called</Label>
            <Input
              id="my-food-unit"
              value={unit}
              maxLength={MAX_UNIT_NAME}
              placeholder="packet"
              autoComplete="off"
              onChange={(e) => setUnit(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="my-food-weight">Weight of one (g)</Label>
            <Input
              id="my-food-weight"
              inputMode="decimal"
              value={weight}
              autoComplete="off"
              onChange={(e) => setWeight(e.target.value)}
            />
          </div>
        </div>
      </fieldset>
      <div>
        <Label id="my-food-per">Nutrition for</Label>
        <Segmented
          aria-labelledby="my-food-per"
          value={per}
          onValueChange={(v) => v && setPer(v as CustomFoodInput["per"])}
        >
          <SegmentedItem value="100g">100 g</SegmentedItem>
          <SegmentedItem value="portion">1 {unit.trim() || "portion"}</SegmentedItem>
        </Segmented>
        <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-5">
          {VALUES.map(([key, label, suffix]) => (
            <div key={key}>
              <Label htmlFor={`my-food-${key}`}>
                {label} ({suffix}){key === "fibre_g" && ", if known"}
              </Label>
              <Input
                id={`my-food-${key}`}
                inputMode="decimal"
                className="tabular"
                value={texts[key]}
                autoComplete="off"
                onChange={(e) => setTexts((all) => ({ ...all, [key]: e.target.value }))}
              />
            </div>
          ))}
        </div>
        {hint && (
          <p className="m-0 mt-2 text-secondary" role="status">
            {hint}
          </p>
        )}
      </div>
      <ErrorText>{error}</ErrorText>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy}>
          Save food
        </Button>
        {editing && (
          <DeleteButton
            what="food"
            name={editing.input.name}
            busy={busy}
            onDelete={() =>
              run(async () => {
                await store.remove("food", editing.id);
                onDeleted();
              }, "The food wasn't deleted. Try again.")
            }
          />
        )}
      </div>
    </form>
  );
}

// --- Recipe ----------------------------------------------------------------

export function RecipeEditor({
  store,
  editing,
  initialName,
  search,
  notice,
  onSaved,
  onDeleted,
}: EditorProps<RecipeInput> & {
  /** Foods that can go in a recipe, best match first. */
  search: (query: string) => LoggableFood[];
  /** Why the search can't find anything yet: loading or offline. */
  notice: string | undefined;
}) {
  const was = editing?.input;
  const { run, error, setError, busy } = useAction();
  const [name, setName] = useState(was?.name ?? initialName);
  const [servings, setServings] = useState(String(was?.servings ?? 1));
  const [cooked, setCooked] = useState(was?.cooked_g !== undefined ? String(was.cooked_g) : "");
  const [items, setItems] = useState<readonly PlateItem[]>(was?.ingredients ?? []);
  const [picking, setPicking] = useState(false);
  const [amountFor, setAmountFor] = useState<PlateItem>();

  const input: RecipeInput = {
    name,
    servings: parseDecimal(servings),
    ...(cooked.trim() ? { cooked_g: parseDecimal(cooked) } : {}),
    ingredients: items,
  };
  const nutrition = recipeNutrition(input);
  const has = (id: string) => items.some((i) => i.food.id === id);

  function submit(e: FormEvent) {
    e.preventDefault();
    const problem = recipeProblem(input);
    if (problem) return setError(problem);
    void run(
      async () => onSaved(await store.saveRecipe(input, editing?.id)),
      "The recipe wasn't saved. Try again.",
    );
  }

  return (
    <>
      <form className="flex max-w-2xl flex-col gap-4.5" onSubmit={submit} noValidate>
        <div>
          <Label htmlFor="recipe-name">Name</Label>
          <Input
            id="recipe-name"
            value={name}
            maxLength={MAX_FOOD_NAME}
            autoComplete="off"
            onChange={(e) => setName(e.target.value)}
          />
        </div>
        <div>
          <h2 className={H2}>Ingredients</h2>
          <p className="m-0 mt-1 text-secondary text-muted">
            Raw weights, with the water and oil you add.
          </p>
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Ingredients">
            {items.map((i) => (
              <li key={i.food.id} className="flex items-center gap-2 border-b border-line py-1.5">
                <button
                  type="button"
                  className="min-h-tap min-w-0 flex-1 cursor-pointer py-1 text-left"
                  onClick={() => setAmountFor(i)}
                >
                  <span className="block text-body-lg break-words">{i.food.name}</span>
                  <span className="block text-secondary text-muted">{formatAmount(i)}</span>
                </button>
                <span className="tabular font-head text-row font-bold">
                  {kcal(macrosFor(i.food.per100g, i.grams).kcal)}
                  <span className="sr-only"> kcal</span>
                </span>
                <Button
                  type="button"
                  variant="tertiary"
                  size="icon"
                  className="no-underline"
                  aria-label={`Remove ${i.food.name}`}
                  onClick={() => setItems((all) => all.filter((x) => x.food.id !== i.food.id))}
                >
                  ✕
                </Button>
              </li>
            ))}
          </ul>
          <Button
            type="button"
            variant="secondary"
            className="mt-3"
            onClick={() => setPicking(true)}
          >
            + Ingredient
          </Button>
        </div>
        <div className="grid grid-cols-2 items-end gap-3">
          <div>
            <Label htmlFor="recipe-servings">Servings it makes</Label>
            <Input
              id="recipe-servings"
              inputMode="numeric"
              value={servings}
              autoComplete="off"
              onChange={(e) => setServings(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="recipe-cooked">Cooked weight (g), if weighed</Label>
            <Input
              id="recipe-cooked"
              inputMode="decimal"
              value={cooked}
              placeholder={items.length > 0 ? String(rawWeight(items)) : ""}
              autoComplete="off"
              onChange={(e) => setCooked(e.target.value)}
            />
          </div>
        </div>
        {nutrition && (
          <div
            data-theme="dark"
            className="flex flex-col gap-2 bg-raised p-3.5 text-text"
            data-testid="recipe-nutrition"
          >
            <p className="m-0 flex items-baseline justify-between gap-3">
              <span>
                <strong className="tabular font-head text-title text-signal">
                  {kcal(macrosFor(nutrition.per100g, nutrition.servingG).kcal)}
                </strong>{" "}
                <span className="text-muted">kcal</span>
              </span>
              <span className="text-right text-secondary text-muted">
                1 serving · {Math.round(nutrition.servingG)} g
              </span>
            </p>
            <MacroRow macros={macrosFor(nutrition.per100g, nutrition.servingG)} />
          </div>
        )}
        <ErrorText>{error}</ErrorText>
        <div className="flex flex-wrap gap-3">
          <Button type="submit" disabled={busy}>
            Save recipe
          </Button>
          {editing && (
            <DeleteButton
              what="recipe"
              name={editing.input.name}
              busy={busy}
              onDelete={() =>
                run(async () => {
                  await store.remove("recipe", editing.id);
                  onDeleted();
                }, "The recipe wasn't deleted. Try again.")
              }
            />
          )}
        </div>
      </form>
      {picking && (
        <IngredientSheet
          search={search}
          notice={notice}
          onClose={() => setPicking(false)}
          onPick={(food) => {
            setPicking(false);
            setAmountFor(
              items.find((i) => i.food.id === food.id) ?? { food, ...defaultAmount(food) },
            );
          }}
        />
      )}
      {amountFor && (
        <ServingSheet
          key={amountFor.food.id}
          food={amountFor.food}
          amount={amountFor}
          saveLabel={has(amountFor.food.id) ? "Update recipe" : "Add to recipe"}
          onClose={() => setAmountFor(undefined)}
          onSave={(amount) => {
            const item = { food: amountFor.food, ...amount };
            setItems((all) =>
              has(item.food.id)
                ? all.map((i) => (i.food.id === item.food.id ? item : i))
                : [...all, item],
            );
            setAmountFor(undefined);
          }}
        />
      )}
    </>
  );
}

function IngredientSheet({
  search,
  notice,
  onClose,
  onPick,
}: {
  search: (query: string) => LoggableFood[];
  notice: string | undefined;
  onClose: () => void;
  onPick: (food: LoggableFood) => void;
}) {
  const [query, setQuery] = useState("");
  const typed = query.trim();
  const results = useMemo(() => (typed ? search(typed) : []), [search, typed]);
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent title="Add ingredient" tall>
        <div className="flex flex-col gap-3">
          <div>
            <Label htmlFor="ingredient-search">Search ingredients</Label>
            <Input
              id="ingredient-search"
              type="search"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {notice && (
            <p className="m-0" role="status">
              {notice}
            </p>
          )}
          {typed && !notice && results.length === 0 && (
            <p className="m-0 text-muted" role="status">
              No foods match.
            </p>
          )}
          <ul className="m-0 flex list-none flex-col p-0" aria-label="Ingredients to add">
            {results.map((f) => (
              <li key={f.id} className="border-b border-line">
                <button
                  type="button"
                  className="block min-h-tap w-full cursor-pointer py-2 text-left"
                  onClick={() => onPick(f)}
                >
                  <span className="block text-body-lg break-words">{f.name}</span>
                  <span className="block text-secondary text-muted">
                    {f.tag} · {kcal(f.per100g.kcal)} kcal per 100 g
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </SheetContent>
    </Sheet>
  );
}
