import "fake-indexeddb/auto";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createFoodLog } from "../data/food-log.ts";
import { createMyFoods, type CustomFoodInput } from "../data/my-foods.ts";
import { fixtureBundle, offlineFetch, serveBundle } from "../test/catalog-bundle.ts";
import { AddFoodPage } from "./food-add.tsx";

configure({ asyncUtilTimeout: 4000 });
let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`food-editor-test-${n++}`);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

const now = () => new Date(2026, 11, 25, 13, 0);
const chips: CustomFoodInput = {
  name: "Banana chips",
  per: "portion",
  portion: { label: "packet", grams: 30 },
  values: { kcal: 150, protein_g: 1, carbs_g: 17, fat_g: 9 },
};

async function renderAt(path: string, fetch?: typeof globalThis.fetch) {
  const props = { db, now, fetch: fetch ?? serveBundle(await fixtureBundle()).fetch };
  const root = createRootRoute({ component: () => <Outlet /> });
  const route = (p: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path: p, component });
  const router = createRouter({
    routeTree: root.addChildren([
      route("/food", () => <h1>Diary</h1>),
      route("/food/add", () => <AddFoodPage {...props} />),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router as never} />);
  return { router, user: userEvent.setup() };
}

const type = async (user: UserEvent, label: string | RegExp, text: string) => {
  const box = await screen.findByLabelText(label);
  await user.clear(box);
  if (text) await user.type(box, text);
};
const heading = (name: string) => screen.findByRole("heading", { level: 1, name });
const save = (user: UserEvent, what: string) =>
  user.click(screen.getByRole("button", { name: `Save ${what}` }));

/** In the recipe editor: search for an ingredient and add it with an amount in grams. */
async function addIngredient(user: UserEvent, name: string, grams: string) {
  await user.click(screen.getByRole("button", { name: "+ Ingredient" }));
  const picker = await screen.findByRole("dialog", { name: "Add ingredient" });
  await user.type(within(picker).getByLabelText("Search ingredients"), name);
  await user.click(await within(picker).findByRole("button", { name: new RegExp(`^${name}`) }));
  const sheet = await screen.findByRole("dialog", { name });
  await user.click(within(sheet).getByRole("radio", { name: "grams" }));
  await type(user, "How much", grams);
  await user.click(within(sheet).getByRole("button", { name: "Add to recipe" }));
}

describe("custom foods", () => {
  it("makes a food from a search that found nothing and keeps the plate", async () => {
    const { user } = await renderAt("/food/add?meal=Lunch");
    await user.type(await screen.findByLabelText(/Search in English/), "coconut");
    await user.click(await screen.findByRole("button", { name: "Coconut, grated on plate" }));
    await type(user, /Search in English/, "Banana chips");
    expect(await screen.findByText("No foods match.")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Create a food" }));

    await heading("New food");
    expect(await screen.findByLabelText("Name")).toHaveValue("Banana chips");
    await save(user, "food");
    expect(screen.getByRole("alert")).toHaveTextContent("Use 0 if there is none");
    await type(user, "Called", "packet");
    await type(user, "Weight of one (g)", "30");
    await user.click(screen.getByRole("radio", { name: "1 packet" }));
    await type(user, "Calories (kcal)", "15");
    await type(user, "Protein (g)", "1");
    await type(user, "Carbs (g)", "17");
    await type(user, "Fat (g)", "9");
    expect(screen.getByText(/add up to about 153 kcal/)).toBeInTheDocument();
    await type(user, "Calories (kcal)", "150");
    expect(screen.queryByText(/add up to/)).not.toBeInTheDocument();
    await save(user, "food");

    await heading("Add food");
    expect(screen.getByRole("button", { name: /Review plate · 2 items/ })).toBeInTheDocument();
    const mine = await screen.findByRole("list", { name: "My foods" });
    expect(within(mine).getByText(/1 packet · 30 g/)).toBeInTheDocument();
    expect(within(mine).getByText("150")).toBeInTheDocument();
    expect(screen.getByLabelText("Adding to")).toHaveValue("Lunch");
  });

  it("edits a food that's on the plate, then deletes it", async () => {
    await createMyFoods(db).saveFood(chips);
    const { user } = await renderAt("/food/add", offlineFetch); // Works with no catalog.
    await user.type(await screen.findByLabelText(/Search in English/), "chips");
    await user.click(await screen.findByRole("button", { name: "Banana chips on plate" }));
    await type(user, /Search in English/, "");
    await user.click(await screen.findByRole("link", { name: "Edit Banana chips" }));
    await heading("Edit food");
    expect(await screen.findByLabelText("Calories (kcal)")).toHaveValue("150");
    await type(user, "Calories (kcal)", "160");
    await type(user, "Weight of one (g)", "32");
    await save(user, "food");
    await heading("Add food");
    expect(screen.getByRole("button", { name: /1 item · 160 kcal/ })).toBeInTheDocument();

    // A renamed unit: the plate keeps the grams.
    await user.click(await screen.findByRole("link", { name: "Edit Banana chips" }));
    await type(user, "Called", "bag");
    await save(user, "food");
    await heading("Add food");
    expect(await screen.findByText(/^ ?32 g$/)).toBeInTheDocument();

    await user.click(await screen.findByRole("link", { name: "Edit Banana chips" }));
    await user.click(await screen.findByRole("button", { name: "Delete food" }));
    let sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Keep" }));
    await user.click(screen.getByRole("button", { name: "Delete food" }));
    sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Delete" }));
    await heading("Add food");
    await waitFor(() =>
      expect(screen.queryByRole("list", { name: "My foods" })).not.toBeInTheDocument(),
    );
    expect(screen.queryByRole("button", { name: /Review plate/ })).not.toBeInTheDocument();
  });

  it("offers a logged food again with today's numbers", async () => {
    const store = createMyFoods(db);
    const food = await store.saveFood(chips);
    await createFoodLog(db).logPlate("2026-12-24", "Lunch", [
      { food, grams: 60, portion_name: "packet", portion_count: 2 },
    ]);
    await store.saveFood({ ...chips, portion: { label: "packet", grams: 40 } }, food.id);
    await renderAt("/food/add?meal=Lunch");
    const usual = await screen.findByRole("list", { name: "Usual at Lunch" });
    expect(await within(usual).findByText(/2 × packet · 80 g/)).toBeInTheDocument();
  });
});

describe("recipes", () => {
  it("builds a recipe from the catalog and the user's foods, and logs a serving", async () => {
    await createMyFoods(db).saveFood(chips);
    const { user, router } = await renderAt("/food/add?make=recipe&meal=Dinner");
    await heading("New recipe");
    await type(user, "Name", "Festive mix");
    await save(user, "recipe");
    expect(screen.getByRole("alert")).toHaveTextContent("at least one ingredient");
    await addIngredient(user, "Rice flour", "200");
    await addIngredient(user, "Banana chips", "100");
    const list = screen.getByRole("list", { name: "Ingredients" });
    expect(within(list).getByText("200 g")).toBeInTheDocument();
    await type(user, "Servings it makes", "2");
    // (2 × 366 + 500) kcal in 2 servings.
    const nutrition = screen.getByTestId("recipe-nutrition");
    expect(nutrition).toHaveTextContent("616 kcal");
    expect(nutrition).toHaveTextContent("1 serving · 150 g");
    await type(user, /Cooked weight/, "400");
    await save(user, "recipe");
    expect(screen.getByRole("alert")).toHaveTextContent("Add the water as an ingredient");
    await type(user, /Cooked weight/, "280");
    await save(user, "recipe");

    await heading("Add food");
    await user.click(await screen.findByRole("button", { name: /Review plate · 1 item · 616/ }));
    await user.click(await screen.findByRole("button", { name: "Log to Dinner" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/food"));
    const [logged] = await createFoodLog(db).day("2026-12-25");
    expect(logged).toMatchObject({ name: "Festive mix", grams: 140, portion_name: "serving" });
  });

  it("changes and removes ingredients, then deletes the recipe", async () => {
    const store = createMyFoods(db);
    const food = await store.saveFood(chips);
    await store.saveRecipe({ name: "Snack", servings: 1, ingredients: [{ food, grams: 60 }] });
    const { user } = await renderAt("/food/add");
    await user.click(await screen.findByRole("link", { name: "Edit Snack" }));
    await heading("Edit recipe");
    await user.click(await screen.findByRole("button", { name: /^Banana chips.*60 g/ }));
    const sheet = await screen.findByRole("dialog", { name: "Banana chips" });
    await type(user, "How much", "90");
    await user.click(within(sheet).getByRole("button", { name: "Update recipe" }));
    expect(screen.getByTestId("recipe-nutrition")).toHaveTextContent("450 kcal");
    await user.click(screen.getByRole("button", { name: "Remove Banana chips" }));
    expect(screen.queryByTestId("recipe-nutrition")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Delete recipe" }));
    await user.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }),
    );
    await heading("Add food");
    await waitFor(() =>
      expect(screen.queryByRole("link", { name: "Edit Snack" })).not.toBeInTheDocument(),
    );
    expect(screen.getByRole("link", { name: "Edit Banana chips" })).toBeInTheDocument();
  });

  it("says when ingredients can't be searched or don't match", async () => {
    const { user } = await renderAt("/food/add?make=recipe", offlineFetch);
    await user.click(await screen.findByRole("button", { name: "+ Ingredient" }));
    expect(await screen.findByText(/not available offline yet/)).toBeInTheDocument();
  });
});

describe("when something is wrong", () => {
  it("says when the food in the link isn't there", async () => {
    await renderAt("/food/add?make=food&id=nope");
    expect(await screen.findByText("That food isn't on this device.")).toBeInTheDocument();
  });

  it("keeps the form when saving fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.custom_food.hook("creating", () => {
      throw new Error("QuotaExceededError");
    });
    const { user } = await renderAt("/food/add?make=food");
    await type(user, "Name", "Podi");
    for (const box of ["Calories (kcal)", "Protein (g)", "Carbs (g)", "Fat (g)"])
      await type(user, box, "0");
    await type(user, /^Fibre/, "0");
    await save(user, "food");
    expect(await screen.findByRole("alert")).toHaveTextContent("wasn't saved");
    expect(screen.getByLabelText("Name")).toHaveValue("Podi");
  });

  it("says when the user's foods can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db.table("custom_food"), "filter").mockImplementation(() => {
      throw new Error("broken");
    });
    await renderAt("/food/add?make=food");
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your foods");
  });
});
