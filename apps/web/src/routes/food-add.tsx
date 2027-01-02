import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useSearch } from "@tanstack/react-router";
import { Bar } from "../components/ui/bar.tsx";
import { Button } from "../components/ui/button.tsx";
import { Card, CardTitle } from "../components/ui/card.tsx";
import { Chip } from "../components/ui/chip.tsx";
import { Input, Label } from "../components/ui/input.tsx";
import { Select } from "../components/ui/select.tsx";
import { Sheet, SheetContent } from "../components/ui/sheet.tsx";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../components/ui/tabs.tsx";
import type { CatalogState } from "../data/catalog-loader.ts";
import type { FoodLog, SavedMeal } from "../data/db.ts";
import {
  frequentFoods,
  lastMeal,
  mealSlots,
  recentFoods,
  type FoodDiary,
  type PlateItem,
} from "../data/food-log.ts";
import {
  amountOf,
  defaultAmount,
  foodFromLog,
  formatAmount,
  macrosFor,
  sumMacros,
  type Amount,
  type LoggableFood,
} from "../data/foods.ts";
import { createMyFoods, searchMyFoods, type MyFood, type MyFoods } from "../data/my-foods.ts";
import type { FoodDraft } from "../data/open-food-facts.ts";
import { isNameless, isQuick } from "../data/quick.ts";
import { createSavedMeals, itemsOf, searchMeals } from "../data/saved-meals.ts";
import { useCatalog } from "../data/use-catalog.ts";
import { addDays, dayName } from "../lib/dates.ts";
import { round2 } from "../lib/numbers.ts";
import { useWide } from "../lib/use-wide.ts";
import { ErrorText, useAction } from "../lib/use-action.tsx";
import { cn } from "../lib/utils.ts";
import { usePart } from "../lib/use-part.ts";
import { useSettled } from "../lib/use-settled.ts";
import {
  kcal,
  MacroRow,
  useDiary,
  useFoodPage,
  type DiaryState,
  type FoodPageProps,
} from "./food-common.tsx";
import { MealList, MealSheet, SaveMeal, type ReadyMeal } from "./saved-meals.tsx";
import { QuickSheet } from "./quick-sheet.tsx";
import { ServingSheet } from "./serving-sheet.tsx";
import { BACK_LINK, H2, LINK, Page, plural } from "./workout-common.tsx";

/**
 * Add food (#28), docs/design/README.md "Add-food flow": pick foods for one meal
 * (search, usual, recent, frequent or a past meal), collect them on a plate,
 * review it and log it in one go.
 */

// The editors (#29) are only needed now and then, so they load when opened.
const foodEditors = () => import("./food-editor.tsx");

const scanSheet = () => import("./scan-sheet.tsx").then((m) => m.ScanSheet);

const LIST_LIMIT = 20;

const TITLES = {
  food: { new: "New food", edit: "Edit food" },
  recipe: { new: "New recipe", edit: "Edit recipe" },
};

export function AddFoodPage(props: FoodPageProps) {
  const { db, diary, today, date, meal } = useFoodPage(props);
  const { make, id, q } = useSearch({ strict: false });
  const { state } = useDiary(db, diary, date, "upTo");
  const day = date === today ? {} : { date };
  return (
    // One page for the list and the editors: the plate stays while a food is made.
    <Page title={make ? TITLES[make][id ? "edit" : "new"] : "Add food"}>
      <p className="m-0 mb-3">
        {make ? (
          <Link to="/food/add" search={{ ...day, ...(meal ? { meal } : {}) }} className={BACK_LINK}>
            Add food
          </Link>
        ) : (
          <Link to="/food" search={day} className={BACK_LINK}>
            Food
          </Link>
        )}{" "}
        <span className="text-secondary text-muted">· {dayName(date, today)}</span>
      </p>
      {state.status === "ready" ? (
        <AddFood
          {...props}
          db={db}
          diary={diary}
          data={state}
          today={today}
          date={date}
          initialMeal={meal}
          initialQuery={q ?? ""}
        />
      ) : state.status === "error" ? (
        <ErrorText>Couldn't load your food. Reload to try again.</ErrorText>
      ) : (
        <p className="m-0" role="status">
          Loading your food…
        </p>
      )}
    </Page>
  );
}

/** Re-renders when the catalog's later chunk (world foods) has arrived. */
function useLazyFoods(catalog: CatalogState): number {
  const [loads, setLoads] = useState(0);
  useEffect(() => {
    if (catalog.status !== "ready") return;
    let live = true;
    void catalog.lazy.then(() => live && setLoads((n) => n + 1));
    return () => {
      live = false;
    };
  }, [catalog]);
  return loads;
}

/** What a store lists, like the user's own foods; `reload` re-reads it after a change. */
function useList<T>(store: { list: () => Promise<T> }) {
  const [value, setValue] = useState<T>();
  const [failed, setFailed] = useState(false);
  const reload = useCallback(async () => {
    try {
      setValue(await store.list());
      setFailed(false);
    } catch (cause) {
      console.error("Loading your foods and meals failed", cause);
      setFailed(true);
    }
  }, [store]);
  useEffect(() => {
    // State is only set once the read has finished.
    void reload();
  }, [reload]);
  return { value, failed, reload };
}

const NO_FOODS: MyFood[] = [];
const NO_MEALS: SavedMeal[] = [];

function AddFood({
  db,
  diary,
  data,
  today,
  date,
  initialMeal,
  initialQuery,
  baseUrl,
  fetch,
}: FoodPageProps & {
  db: NonNullable<FoodPageProps["db"]>;
  diary: FoodDiary;
  data: Extract<DiaryState, { status: "ready" }>;
  today: string;
  date: string;
  initialMeal: string | undefined;
  initialQuery: string;
}) {
  const { profile, logs } = data;
  const navigate = useNavigate();
  const catalog = useCatalog({ db, ...(baseUrl ? { baseUrl } : {}), ...(fetch ? { fetch } : {}) });
  const loads = useLazyFoods(catalog);
  const slots = mealSlots(profile);
  const [meal, setMeal] = useState(
    () => slots.find((s) => s.name === initialMeal)?.name ?? slots[0]!.name,
  );
  const [query, setQuery] = useState(initialQuery);
  const deferred = useDeferredValue(query.trim());
  const searching = deferred !== "";
  const searchBox = useRef<HTMLDivElement>(null);
  // On a phone the keyboard takes half the screen, so the results start right below the search.
  useEffect(() => {
    if (searching && window.matchMedia?.("(max-width: 767.98px)").matches)
      searchBox.current?.scrollIntoView?.({ block: "start" });
  }, [searching]);
  const [plate, setPlate] = useState<PlateItem[]>([]);
  const [serving, setServing] = useState<PlateItem>();
  /** Quick calories: the entry that's open, or "new". */
  const [quick, setQuick] = useState<PlateItem | "new">();
  const open = (item: PlateItem) => (isQuick(item.food) ? setQuick(item) : setServing(item));
  const wide = useWide();
  const [reviewing, setReviewing] = useState(false);
  const [scanning, setScanning] = useState(false);
  /** A scanned food that isn't saved yet: what the food form starts with. */
  const [draft, setDraft] = useState<FoodDraft>();
  const ScanSheet = usePart(scanning ? scanSheet : undefined);
  const { run, error, busy } = useAction();
  const store = useMemo(() => createMyFoods(db), [db]);
  const { value: mine, failed, reload } = useList<MyFoods>(store);
  const mealStore = useMemo(() => createSavedMeals(db), [db]);
  const savedMeals = useList<SavedMeal[]>(mealStore);
  const meals = savedMeals.value ?? NO_MEALS;
  // Saved meals come first in the list, so what's below would jump when they arrive.
  const settled = useSettled((!!mine || failed) && (!!savedMeals.value || savedMeals.failed));
  const [openMeal, setOpenMeal] = useState<ReadyMeal>();
  const myFoods = mine?.all ?? NO_FOODS;
  const { make, id: editId } = useSearch({ strict: false });
  const editors = usePart(make ? foodEditors : undefined);

  const known = useMemo(() => logs.filter((l) => !isNameless(l.name)), [logs]);
  const recent = useMemo(() => recentFoods(known), [known]);
  const frequent = useMemo(() => frequentFoods(known), [known]);
  const usual = useMemo(() => frequentFoods(known.filter((l) => l.meal === meal)), [known, meal]);
  const past = useMemo(() => lastMeal(logs, meal, date), [logs, meal, date]);

  /** Something eaten or saved before, with today's version of the food if it's there. */
  const upToDate = ({ food, ...amount }: PlateItem): PlateItem => {
    const now =
      myFoods.find((m) => m.food.id === food.id)?.food ??
      (catalog.status === "ready" ? catalog.foods.get(food.id) : undefined);
    return { food: now ?? food, ...amountIn(now, amount) };
  };
  const again = (log: FoodLog) => upToDate({ food: foodFromLog(log), ...amountOf(log) });
  /** The amount eaten last time, else one of the usual unit. */
  const suggest = useCallback(
    (food: LoggableFood): PlateItem => {
      const last = recent.find((l) => l.food_id === food.id);
      return { food, ...(last ? amountIn(food, amountOf(last)) : defaultAmount(food)) };
    },
    [recent],
  );
  const searchCatalog = useCallback(
    (text: string, rawFirst = false): LoggableFood[] =>
      catalog.status === "ready"
        ? catalog.search
            .search(text, { kind: "food", limit: LIST_LIMIT, rawFirst })
            .flatMap(({ id }) => catalog.foods.get(id) ?? [])
        : [],
    // `loads` re-runs a search once the world foods are in.
    [catalog, loads],
  );
  /** For recipes: the user's foods and the catalog, but not other recipes. */
  const searchIngredients = useCallback(
    (text: string) => [
      ...searchMyFoods(
        myFoods.filter((m) => m.kind === "food"),
        text,
      ),
      ...searchCatalog(text, true),
    ],
    [myFoods, searchCatalog],
  );

  const results = useMemo(
    () =>
      deferred
        ? [...searchMyFoods(myFoods, deferred), ...searchCatalog(deferred)].map(suggest)
        : [],
    [deferred, myFoods, searchCatalog, suggest],
  );

  const slot = slots.find((s) => s.name === meal)!;
  const kcalOf = (i: PlateItem) => macrosFor(i.food.per100g, i.grams).kcal;
  const onPlate = sumMacros(plate.map((i) => macrosFor(i.food.per100g, i.grams)));
  const logged = sumMacros(
    logs.filter((l) => l.date === date && l.meal === meal).map((l) => l.nutrition),
  ).kcal;
  const after = logged + onPlate.kcal;
  const find = (id: string) => plate.find((i) => i.food.id === id);

  /** Puts foods on the plate; one already there gets the new amount. */
  const put = (items: PlateItem[]) =>
    setPlate((all) => [
      ...all.map((i) => items.find((n) => n.food.id === i.food.id) ?? i),
      ...items.filter(
        (n, at) =>
          !all.some((i) => i.food.id === n.food.id) &&
          items.findIndex((x) => x.food.id === n.food.id) === at,
      ),
    ]);
  const take = (...ids: string[]) => {
    const left = plate.filter((i) => !ids.includes(i.food.id));
    setPlate(left);
    if (left.length === 0) setReviewing(false);
  };

  const here = { meal, ...(date === today ? {} : { date }) };
  const scanned = (barcode: string) =>
    myFoods.find((m) => mine?.foods.get(m.food.id)?.barcode === barcode)?.food;
  const back = () => navigate({ to: "/food/add", search: here, replace: true });
  const list = (label: string, items: PlateItem[], editable = false) => (
    <FoodList
      label={label}
      items={items}
      {...(editable
        ? {
            edit: (food: LoggableFood) => ({
              ...here,
              make: mine?.recipes.has(food.id) ? ("recipe" as const) : ("food" as const),
              id: food.id,
            }),
          }
        : {})}
      find={find}
      onOpen={open}
      onToggle={(i) => (find(i.food.id) ? take(i.food.id) : put([i]))}
    />
  );
  const mealList = (
    <MealList
      meals={(deferred ? searchMeals(meals, deferred) : meals).map((meal) => ({
        meal,
        items: itemsOf(meal).map(upToDate),
      }))}
      onPlate={(items) => items.every((i) => find(i.food.id))}
      onOpen={setOpenMeal}
      onToggle={(items, on) => (on ? put(items) : take(...items.map((i) => i.food.id)))}
    />
  );
  const fromLogs = (rows: FoodLog[]) => rows.slice(0, LIST_LIMIT).map(again);

  if (make) {
    if (!mine || !editors)
      return failed ? (
        <ErrorText>Couldn't load your foods. Reload to try again.</ErrorText>
      ) : (
        <p className="m-0" role="status">
          Loading your foods…
        </p>
      );
    const shared = {
      store,
      initialName: query.trim(),
      onSaved: (food: LoggableFood) => {
        // A new food goes on the plate; one already there gets the new numbers.
        const on = find(food.id);
        if (on) put([{ food, ...amountIn(food, amountOf(on)) }]);
        else if (!editId) put([{ food, ...defaultAmount(food) }]);
        setQuery("");
        void reload();
        void back();
      },
      onDeleted: () => {
        if (editId) take(editId);
        void reload();
        void back();
      },
    };
    const food = editId ? mine.foods.get(editId) : undefined;
    const recipe = editId ? mine.recipes.get(editId) : undefined;
    if (editId && !(make === "food" ? food : recipe))
      return <p className="m-0">That {make} isn't on this device.</p>;
    return (
      <>
        {make === "food" ? (
          <editors.FoodEditor
            {...shared}
            editing={editId && food ? { id: editId, input: food } : undefined}
            draft={editId ? undefined : draft}
          />
        ) : (
          <editors.RecipeEditor
            {...shared}
            editing={editId && recipe ? { id: editId, input: recipe } : undefined}
            search={searchIngredients}
            notice={
              catalog.status === "loading"
                ? "Loading foods…"
                : catalog.status === "error"
                  ? catalog.message
                  : undefined
            }
          />
        )}
      </>
    );
  }

  if (!settled)
    return (
      <p className="m-0" role="status">
        Loading your food…
      </p>
    );

  const target = (
    <div data-theme="dark" className="flex flex-col gap-2 bg-raised p-3.5 text-text">
      <div className="flex items-end justify-between gap-3">
        <div className={cn("min-w-0", wide && "flex-1")}>
          <Label htmlFor="add-meal" className="mb-0">
            Adding to
          </Label>
          <Select
            id="add-meal"
            value={meal}
            onChange={(e) => setMeal(e.target.value)}
            className="border-0 bg-raised pl-0 font-head text-row-lg font-bold uppercase"
          >
            {slots.map((s) => (
              <option key={s.name}>{s.name}</option>
            ))}
          </Select>
        </div>
        {slot.kcal !== undefined && (
          <p className="m-0 text-right">
            <strong className="block tabular font-head text-title">
              {kcal(Math.abs(slot.kcal - after))}
            </strong>
            <span className="text-secondary text-muted">
              kcal {after > slot.kcal ? "over" : "left"}
            </span>
          </p>
        )}
      </div>
      {slot.kcal !== undefined && (
        <Bar value={after} goal={slot.kcal} met label={`${meal} calories with this plate`} />
      )}
      <p className="m-0 text-secondary text-muted" data-testid="slot-effect">
        {kcal(logged)} logged + {kcal(onPlate.kcal)} on plate
        {slot.kcal !== undefined ? ` · goal ${kcal(slot.kcal)}` : ""}
      </p>
    </div>
  );
  const plateDetails = (
    <div className="flex flex-col gap-3">
      <ErrorText>{error}</ErrorText>
      <p className="m-0">
        <strong className="tabular font-head text-hero">{kcal(onPlate.kcal)}</strong>{" "}
        <span className="text-muted">kcal</span>
      </p>
      <MacroRow macros={onPlate} />
      <h3 className={H2}>{plural(plate.length, "item")}</h3>
      <ul className="m-0 flex list-none flex-col p-0" aria-label="On your plate">
        {plate.map((i) => (
          <li key={i.food.id} className="flex items-center gap-2 border-t border-line py-1.5">
            <FoodButton item={i} onClick={() => open(i)} />
            <span className="tabular font-head text-row font-bold">{kcal(kcalOf(i))}</span>
            <Button
              variant="tertiary"
              size="icon"
              className="no-underline"
              aria-label={`Remove ${i.food.name}`}
              onClick={() => take(i.food.id)}
            >
              ✕
            </Button>
          </li>
        ))}
      </ul>
      {plate.length > 1 && (
        <SaveMeal
          // Another plate can be saved again.
          key={plate.map((i) => `${i.food.id} ${i.grams}`).join()}
          plate={plate}
          meals={meals}
          store={mealStore}
          onSaved={() => void savedMeals.reload()}
        />
      )}
    </div>
  );
  const logButton = (
    <Button
      className="flex-1"
      size="lg"
      disabled={busy}
      onClick={() =>
        void run(async () => {
          await diary.logPlate(date, meal, plate);
          await navigate({ to: "/food", search: date === today ? {} : { date } });
        }, "Your plate wasn't logged. Try again.")
      }
    >
      Log to {meal}
    </Button>
  );

  return (
    <div
      className={
        wide
          ? "ledger grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6"
          : "flex flex-col gap-4"
      }
    >
      {!wide && target}

      {/* Taller than the screen while searching, so there's room to scroll it to the top. */}
      <div className={cn("flex flex-col gap-4", searching && "max-md:min-h-dvh")}>
        <div ref={searchBox} className="scroll-mt-3">
          <Label htmlFor="food-search">
            Search in English or{" "}
            <span lang="ml" className="font-ml">
              മലയാളം
            </span>
          </Label>
          <div className="flex gap-2">
            <Input
              id="food-search"
              type="search"
              autoComplete="off"
              className="min-w-0 flex-1"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
            {/* Waits for the user's foods, so a saved one is recognised. */}
            <Button variant="secondary" disabled={!mine} onClick={() => setScanning(true)}>
              Scan
            </Button>
          </div>
        </div>
        {catalog.status === "error" && <ErrorText>{catalog.message}</ErrorText>}
        {failed && <ErrorText>Couldn't load your foods. Reload to try again.</ErrorText>}
        {savedMeals.failed && (
          <ErrorText>Couldn't load your saved meals. Reload to try again.</ErrorText>
        )}
        {mealList}

        {deferred ? (
          results.length > 0 ? (
            list("Search results", results)
          ) : catalog.status === "loading" ? (
            <p className="m-0" role="status">
              Loading foods…
            </p>
          ) : (
            catalog.status === "ready" && (
              <p className="m-0 text-muted" role="status">
                No foods match.
              </p>
            )
          )
        ) : recent.length === 0 && myFoods.length === 0 ? (
          <p className="m-0 text-muted">Search for what you ate. It shows up here next time.</p>
        ) : (
          <>
            {past && (
              <div>
                <Button variant="secondary" onClick={() => put(past.items.map(again))}>
                  {past.date === addDays(date, -1) && date === today
                    ? `Copy yesterday's ${meal}`
                    : `Copy last ${meal}`}
                </Button>
                <p className="m-0 mt-1 text-secondary text-muted">
                  {past.items.map((i) => i.name).join(", ")}
                </p>
              </div>
            )}
            <Tabs
              key={meal}
              defaultValue={usual.length > 0 ? "usual" : recent.length > 0 ? "recent" : "mine"}
            >
              <TabsList aria-label="Foods you've had">
                {usual.length > 0 && <TabsTrigger value="usual">Usual</TabsTrigger>}
                {recent.length > 0 && <TabsTrigger value="recent">Recent</TabsTrigger>}
                {recent.length > 0 && <TabsTrigger value="frequent">Frequent</TabsTrigger>}
                {myFoods.length > 0 && <TabsTrigger value="mine">My foods</TabsTrigger>}
              </TabsList>
              <TabsContent value="usual">{list(`Usual at ${meal}`, fromLogs(usual))}</TabsContent>
              <TabsContent value="recent">{list("Recent foods", fromLogs(recent))}</TabsContent>
              <TabsContent value="frequent">
                {list("Frequent foods", fromLogs(frequent))}
              </TabsContent>
              <TabsContent value="mine">
                {list(
                  "My foods",
                  myFoods.map((m) => suggest(m.food)),
                  true,
                )}
              </TabsContent>
            </Tabs>
          </>
        )}

        <p className="m-0 flex flex-wrap items-center gap-x-4">
          <span className="text-secondary text-muted">Not in the list?</span>
          <button
            type="button"
            className={cn(LINK, "inline-flex min-h-tap cursor-pointer items-center")}
            onClick={() => setQuick("new")}
          >
            Quick calories
          </button>
          <Link
            to="/food/add"
            search={{ ...here, make: "food" }}
            onClick={() => setDraft(undefined)}
            className={cn(LINK, "inline-flex min-h-tap items-center")}
          >
            Create a food
          </Link>
          <Link
            to="/food/add"
            search={{ ...here, make: "recipe" }}
            className={cn(LINK, "inline-flex min-h-tap items-center")}
          >
            Create a recipe
          </Link>
        </p>
      </div>

      {/* Laptops (#105): the plate stays in view beside the list, so there's nothing to open. */}
      {wide && (
        <aside
          // As tall as fits below the title, so the Log button is in view before scrolling too.
          className="sticky top-8 flex max-h-[calc(100dvh-164px)] flex-col gap-4"
          aria-label="Your plate"
        >
          {target}
          <Card className="flex min-h-0 flex-col gap-3">
            <CardTitle>Your plate</CardTitle>
            {plate.length > 0 ? (
              <>
                {/* A long plate scrolls here, so the button below stays in view. */}
                <div className="-m-1 min-h-0 overflow-y-auto p-1">{plateDetails}</div>
                <div className="flex">{logButton}</div>
              </>
            ) : (
              <p className="m-0 text-muted">Nothing yet. Press + beside a food to add it.</p>
            )}
          </Card>
        </aside>
      )}

      {!wide && plate.length > 0 && (
        // Above the phone's bottom tabs; at the page's end on larger screens.
        <div className="sticky bottom-[calc(var(--tabs-height)+env(safe-area-inset-bottom))] border-t border-line bg-bg py-3 md:bottom-0">
          <Button className="w-full" size="lg" onClick={() => setReviewing(true)}>
            Review plate · {plural(plate.length, "item")} · {kcal(onPlate.kcal)} kcal
          </Button>
        </div>
      )}

      {scanning && ScanSheet && (
        <ScanSheet
          isSaved={(barcode) => scanned(barcode) !== undefined}
          onSaved={(barcode) => {
            setScanning(false);
            const food = scanned(barcode);
            if (food) setServing(find(food.id) ?? suggest(food));
          }}
          onDraft={(found) => {
            setScanning(false);
            setDraft(found);
            void navigate({ to: "/food/add", search: { ...here, make: "food" } });
          }}
          onClose={() => setScanning(false)}
        />
      )}

      <Sheet open={!wide && reviewing && !serving && !quick} onOpenChange={setReviewing}>
        <SheetContent title="Review your plate" footer={logButton}>
          {plateDetails}
        </SheetContent>
      </Sheet>

      {openMeal && (
        <MealSheet
          ready={openMeal}
          store={mealStore}
          onAdd={() => {
            put(openMeal.items);
            setOpenMeal(undefined);
          }}
          onDeleted={() => {
            setOpenMeal(undefined);
            void savedMeals.reload();
          }}
          onClose={() => setOpenMeal(undefined)}
        />
      )}

      {quick && (
        <QuickSheet
          {...(quick === "new" ? { initialName: query.trim() } : { item: quick })}
          saveLabel={quick !== "new" && find(quick.food.id) ? "Update plate" : "Add to plate"}
          onClose={() => setQuick(undefined)}
          onSave={(item) => {
            // A new name makes it another food, so the one that was opened goes.
            const old = quick === "new" ? undefined : quick.food.id;
            setPlate((all) => [
              ...all.filter((i) => i.food.id !== old && i.food.id !== item.food.id),
              item,
            ]);
            if (quick === "new") setQuery("");
            setQuick(undefined);
          }}
        />
      )}

      {serving && (
        <ServingSheet
          key={serving.food.id}
          food={serving.food}
          amount={serving}
          saveLabel={find(serving.food.id) ? "Update plate" : "Add to plate"}
          slot={{
            name: meal,
            before: after - (find(serving.food.id) ? kcalOf(find(serving.food.id)!) : 0),
            goal: slot.kcal,
          }}
          onClose={() => setServing(undefined)}
          onSave={(amount: Amount) => {
            put([{ food: serving.food, ...amount }]);
            setServing(undefined);
          }}
        />
      )}
    </div>
  );
}

/** An amount in this version of a food: plain grams if its unit is gone. */
function amountIn(food: LoggableFood | undefined, amount: Amount): Amount {
  if (!food || !amount.portion_name || !amount.portion_count) return amount;
  const unit = food.portions.find((p) => p.label === amount.portion_name);
  if (!unit) return { grams: amount.grams };
  // "2 pieces" stays 2 pieces, at what a piece weighs now.
  return { ...amount, grams: round2(unit.grams * amount.portion_count) };
}

/** Name, Malayalam name, source tag and amount; opens the serving sheet. */
function FoodButton({ item, onClick }: { item: PlateItem; onClick: () => void }) {
  const { food } = item;
  return (
    <button
      type="button"
      className="min-h-tap min-w-0 flex-1 cursor-pointer py-1 text-left"
      onClick={onClick}
    >
      <span className="block text-body-lg break-words">
        {food.name}{" "}
        {food.nameMl && (
          <span lang="ml" className="font-ml text-secondary text-muted">
            {food.nameMl}
          </span>
        )}
      </span>
      <span className="block text-secondary text-muted">
        {food.tag && <Chip>{food.tag}</Chip>} {formatAmount(item)}
      </span>
    </button>
  );
}

function FoodList({
  label,
  items,
  find,
  onOpen,
  onToggle,
  edit,
}: {
  label: string;
  items: PlateItem[];
  /** The food's entry on the plate, if it's there. */
  find: (id: string) => PlateItem | undefined;
  onOpen: (item: PlateItem) => void;
  onToggle: (item: PlateItem) => void;
  /** Where "Edit" goes, for the user's own foods. */
  edit?: (food: LoggableFood) => { make: "food" | "recipe"; id: string };
}) {
  return (
    <ul className="m-0 flex list-none flex-col p-0" aria-label={label}>
      {items.map((suggested) => {
        const on = find(suggested.food.id);
        const item = on ?? suggested;
        return (
          <li key={item.food.id} className="flex items-center gap-3 border-b border-line py-1.5">
            <FoodButton item={item} onClick={() => onOpen(item)} />
            {edit && (
              <Link
                to="/food/add"
                search={edit(item.food)}
                aria-label={`Edit ${item.food.name}`}
                className={cn(LINK, "inline-flex min-h-tap min-w-tap items-center justify-center")}
              >
                Edit
              </Link>
            )}
            <span className="tabular font-head text-row font-bold">
              {kcal(macrosFor(item.food.per100g, item.grams).kcal)}
              <span className="sr-only"> kcal</span>
            </span>
            <Button
              variant={on ? "solid" : "secondary"}
              size="icon"
              aria-pressed={on !== undefined}
              aria-label={`${item.food.name} on plate`}
              onClick={() => onToggle(item)}
            >
              {on ? "✓" : "+"}
            </Button>
          </li>
        );
      })}
    </ul>
  );
}
