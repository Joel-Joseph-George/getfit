import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { render } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GritleafDB } from "../data/db.ts";
import type { LoggableFood } from "../data/foods.ts";
import { createRepo } from "../data/repo.ts";
import { AddFoodPage } from "../routes/food-add.tsx";
import { FoodHomePage } from "../routes/food-home.tsx";
import { FoodWeekPage } from "../routes/food-week.tsx";
import { fixtureBundle, serveBundle } from "./catalog-bundle.ts";

/** The food pages with a test database, at lunchtime on TODAY. */

export const TODAY = "2026-12-25";
const now = () => new Date(2026, 11, 25, 13, 0);

export async function renderFoodPages(
  db: GritleafDB,
  path: string,
  fetch?: typeof globalThis.fetch,
) {
  const props = { db, now, fetch: fetch ?? serveBundle(await fixtureBundle()).fetch };
  const root = createRootRoute({ component: () => <Outlet /> });
  const route = (p: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path: p, component });
  const router = createRouter({
    routeTree: root.addChildren([
      route("/food", () => <FoodHomePage {...props} />),
      route("/food/add", () => <AddFoodPage {...props} />),
      route("/food/week", () => <FoodWeekPage {...props} />),
      route("/profile", () => <h1>Profile</h1>),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router as never} />);
  return { router, user: userEvent.setup() };
}

/** 1,000 kcal a day: 400 for lunch, 600 for dinner. */
export const addTargets = (db: GritleafDB) =>
  createRepo(db, "profile").add({
    macro_targets: { kcal: 1000, protein_g: 100, carbs_g: 100, fat_g: 30, fibre_g: 20 },
    meal_slots: [
      { name: "Lunch", kcal: 400 },
      { name: "Dinner", kcal: 600 },
    ],
  });

export const appam: LoggableFood = {
  id: "food:old:appam",
  name: "Appam",
  per100g: { kcal: 200, protein_g: 4, carbs_g: 40, fat_g: 2 },
  portions: [{ label: "piece", grams: 60 }],
};
/** 240 kcal */
export const twoAppam = { food: appam, grams: 120, portion_name: "piece", portion_count: 2 };
