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
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createFoodLog } from "../data/food-log.ts";
import type { LoggableFood } from "../data/foods.ts";
import { createRepo } from "../data/repo.ts";
import { fixtureBundle, offlineFetch, serveBundle } from "../test/catalog-bundle.ts";
import { AddFoodPage } from "./food-add.tsx";
import { FoodHomePage } from "./food-home.tsx";
import { FoodWeekPage } from "./food-week.tsx";
import { stepAmount } from "./serving-sheet.tsx";

configure({ asyncUtilTimeout: 4000 });
let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`food-route-test-${n++}`);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

const now = () => new Date(2026, 11, 25, 13, 0);
const TODAY = "2026-12-25";

async function renderAt(path: string, fetch?: typeof globalThis.fetch) {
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

const withTargets = () =>
  createRepo(db, "profile").add({
    macro_targets: { kcal: 1000, protein_g: 100, carbs_g: 100, fat_g: 30, fibre_g: 20 },
    meal_slots: [
      { name: "Lunch", kcal: 400 },
      { name: "Dinner", kcal: 600 },
    ],
  });
const appam: LoggableFood = {
  id: "food:old:appam",
  name: "Appam",
  per100g: { kcal: 200, protein_g: 4, carbs_g: 40, fat_g: 2 },
  portions: [{ label: "piece", grams: 60 }],
};
const twoAppam = { food: appam, grams: 120, portion_name: "piece", portion_count: 2 };
const card = (name: string) => screen.findByRole("group", { name });

describe("food diary", () => {
  it("logs a food from search and updates the slot and the day", async () => {
    await withTargets();
    const { user, router } = await renderAt("/food");
    const lunch = await card("Lunch");
    expect(within(lunch).getByText("Nothing yet")).toBeInTheDocument();
    await user.click(within(lunch).getByRole("link", { name: "Add food to Lunch" }));

    expect(await screen.findByLabelText("Adding to")).toHaveValue("Lunch");
    expect(screen.getByText(/It shows up here next time/)).toBeInTheDocument();
    // Malayalam works, and the usual unit comes first: 1 cup = 120 g of 366 kcal / 100 g.
    await user.type(screen.getByLabelText(/Search in English/), "അരി");
    const results = await screen.findByRole("list", { name: "Search results" });
    expect(within(results).getByText(/1 cup · 120 g/)).toBeInTheDocument();
    expect(within(results).getByText("439")).toBeInTheDocument();
    await user.click(within(results).getByRole("button", { name: "Rice flour on plate" }));
    expect(screen.getByTestId("slot-effect")).toHaveTextContent(
      "0 logged + 439 on plate · goal 400",
    );
    expect(screen.getByText("kcal over")).toBeInTheDocument();

    // Half a cup instead.
    await user.click(within(results).getByRole("button", { name: /Rice flour.*120 g/ }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("radio", { name: "0.5" }));
    expect(within(sheet).getByTestId("serving-nutrition")).toHaveTextContent("220");
    expect(within(sheet).getByText(/Lunch 0 → 220 of 400/)).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "Update plate" }));

    await user.click(screen.getByRole("button", { name: /Review plate · 1 item · 220 kcal/ }));
    await user.click(await screen.findByRole("button", { name: "Log to Lunch" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/food"));
    expect(within(await card("Lunch")).getByText("½ cup · 60 g")).toBeInTheDocument();
    expect(screen.getByTestId("day-total")).toHaveTextContent("220 of 1,000 kcal");
  });

  it("edits and removes an entry", async () => {
    await createFoodLog(db).logPlate(TODAY, "Lunch", [twoAppam]);
    const { user } = await renderAt("/food", offlineFetch); // The diary needs no catalog.
    await user.click(await screen.findByRole("button", { name: /Appam/ }));
    let sheet = await screen.findByRole("dialog");
    expect(within(sheet).getByLabelText("How much")).toHaveValue("2");
    await user.click(within(sheet).getByRole("button", { name: "More" }));
    expect(within(sheet).getByLabelText("How much")).toHaveValue("2.5");
    await user.click(within(sheet).getByRole("button", { name: "Less" }));
    await user.click(within(sheet).getByRole("button", { name: "Less" }));
    await user.click(within(sheet).getByRole("button", { name: "Save" }));
    expect(await screen.findByText("1½ × piece · 90 g")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Appam/ }));
    sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Remove" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Appam/ })).not.toBeInTheDocument(),
    );
  });

  it("keeps the page in place while a day loads, so taps and focus aren't lost", async () => {
    await renderAt("/food");
    const before = await screen.findByRole("link", { name: "Day before" });
    await screen.findByTestId("day-total");
    expect(before).toBeInTheDocument();
  });

  it("moves between days, but not into the future", async () => {
    await createFoodLog(db).logPlate("2026-12-24", "Second breakfast", [twoAppam]);
    const { user, router } = await renderAt("/food?date=2027-01-01");
    expect(await screen.findByRole("heading", { name: "Today" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Day after" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Day before" }));
    expect(await screen.findByRole("heading", { name: "Yesterday" })).toBeInTheDocument();
    // A meal whose slot is gone still shows, with nothing to add to.
    const old = await card("Second breakfast");
    expect(within(old).getByText("Appam")).toBeInTheDocument();
    expect(within(old).queryByRole("link")).not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Day before" }));
    expect(await screen.findByRole("heading", { name: /23 December/ })).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Day after" }));
    await screen.findByRole("heading", { name: "Yesterday" });
    await user.click(screen.getByRole("link", { name: "Day after" }));
    await screen.findByRole("heading", { name: "Today" });
    expect(router.state.location.search).toEqual({});
  });
});

describe("the day panel", () => {
  /** 200 kcal, 4 g protein, 40 g carbs and 2 g fat per 100 g. */
  const eat = (grams: number, date = TODAY) =>
    createFoodLog(db).logPlate(date, "Lunch", [{ food: appam, grams }]);

  it("shows what's left and each macro against its goal", async () => {
    await withTargets();
    await eat(260);
    await renderAt("/food");
    const panel = await screen.findByTestId("day-total");
    expect(within(panel).getByRole("img", { name: "520 of 1,000 kcal" })).toBeInTheDocument();
    expect(panel).toHaveTextContent("480 kcal left");
    expect(panel).toHaveTextContent("Protein10.4 g of 100 g");
    const carbs = within(panel).getByRole("progressbar", { name: "Carbs goal" });
    expect(carbs).toHaveAttribute("aria-valuetext", "104 of 100");
    expect(carbs.firstElementChild).toHaveClass("bg-signal"); // Met.
    const fat = within(panel).getByRole("progressbar", { name: "Fat goal" });
    expect(fat.firstElementChild).not.toHaveClass("bg-signal");
  });

  it("says how much is over", async () => {
    await withTargets();
    await eat(620);
    await renderAt("/food");
    expect(await screen.findByTestId("day-total")).toHaveTextContent("240 kcal over");
    expect(screen.getByTestId("ring-over")).toBeInTheDocument();
  });

  it("just adds up without targets", async () => {
    await eat(100);
    await renderAt("/food");
    const panel = await screen.findByTestId("day-total");
    expect(panel).toHaveTextContent("200 kcal");
    expect(within(panel).queryByRole("img")).not.toBeInTheDocument();
    expect(within(panel).queryByRole("progressbar")).not.toBeInTheDocument();
  });
});

describe("week view", () => {
  const eat = (date: string, grams: number) =>
    createFoodLog(db).logPlate(date, "Lunch", [{ food: appam, grams }]);

  it("shows seven days against the goal and the average, and opens a day", async () => {
    await withTargets();
    await eat("2026-12-21", 600);
    await eat("2026-12-23", 400);
    await eat(TODAY, 50);
    const { user, router } = await renderAt("/food");
    await user.click(await screen.findByRole("link", { name: "Week view" }));
    expect(await screen.findByRole("heading", { name: "This week" })).toBeInTheDocument();
    const average = await screen.findByTestId("week-average");
    expect(average).toHaveTextContent("1,000 kcal a day · goal 1,000");
    expect(average).toHaveTextContent("Average of 2 days");
    const days = within(screen.getByRole("list", { name: "Days" })).getAllByRole("listitem");
    expect(days).toHaveLength(7);
    expect(within(days[0]!).getByRole("progressbar")).toHaveAttribute(
      "aria-valuetext",
      "1200 of 1000",
    );
    expect(days[1]).toHaveTextContent("Nothing logged");
    expect(days[4]).toHaveTextContent("Today");
    expect(within(days[5]!).queryByRole("link")).not.toBeInTheDocument(); // Tomorrow.
    await user.click(within(days[2]!).getByRole("link"));
    expect(await screen.findByRole("heading", { name: /23 December/ })).toBeInTheDocument();
    expect(router.state.location.search).toEqual({ date: "2026-12-23" });
  });

  it("moves between weeks, not into the future, and works without targets", async () => {
    await eat("2026-12-15", 400);
    await eat("2026-12-16", 200);
    const { user, router } = await renderAt("/food/week");
    expect(await screen.findByText(/after a full day of logging/)).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Week after" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Week before" }));
    expect(await screen.findByRole("heading", { name: "Last week" })).toBeInTheDocument();
    expect(await screen.findByTestId("week-average")).toHaveTextContent("600 kcal a day");
    // With no goal, the days are compared with the biggest one.
    expect(screen.getAllByRole("progressbar").map((b) => b.getAttribute("aria-valuetext"))).toEqual(
      ["800 of 800", "400 of 800"],
    );
    await user.click(screen.getByRole("link", { name: "Week after" }));
    expect(await screen.findByRole("heading", { name: "This week" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/food/week");
  });

  it("says when the week can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.close();
    await renderAt("/food/week");
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your food.");
  });
});

describe("add food", () => {
  it("copies yesterday's meal, remembers amounts and edits the plate", async () => {
    await createFoodLog(db).logPlate("2026-12-24", "Lunch", [
      twoAppam,
      { food: { ...appam, id: "food:old:egg", name: "Egg" }, grams: 50 },
    ]);
    const { user } = await renderAt("/food/add?meal=Lunch", offlineFetch);
    await user.click(await screen.findByRole("button", { name: "Copy yesterday's Lunch" }));
    // Copying again doesn't double it.
    await user.click(screen.getByRole("button", { name: "Copy yesterday's Lunch" }));
    const usual = screen.getByRole("list", { name: "Usual at Lunch" });
    expect(within(usual).getByText(/2 × piece · 120 g/)).toBeInTheDocument();
    await user.click(within(usual).getByRole("button", { name: "Egg on plate" }));
    await user.click(screen.getByRole("button", { name: /Review plate · 1 item/ }));
    let review = await screen.findByRole("dialog", { name: "Review your plate" });
    await user.click(within(review).getByRole("button", { name: /Appam.*piece/ }));
    const sheet = await screen.findByRole("dialog", { name: "Appam" });
    await user.click(within(sheet).getByRole("radio", { name: "grams" }));
    expect(within(sheet).getByLabelText("How much")).toHaveValue("120");
    await user.click(within(sheet).getByRole("button", { name: "Update plate" }));
    review = await screen.findByRole("dialog", { name: "Review your plate" });
    expect(within(review).getByText("120 g")).toBeInTheDocument();
    await user.click(within(review).getByRole("button", { name: "Remove Appam" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.queryByRole("button", { name: /Review plate/ })).not.toBeInTheDocument();

    // Another meal: nothing usual there yet, but recent foods are.
    await user.selectOptions(screen.getByLabelText("Adding to"), "Dinner");
    expect(screen.queryByRole("button", { name: /^Copy/ })).not.toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Recent foods" })).toBeInTheDocument();
    await user.click(screen.getByRole("tab", { name: "Frequent" }));
    expect(screen.getByRole("list", { name: "Frequent foods" })).toBeInTheDocument();
  });

  it("logs to a past day and goes back to it", async () => {
    await createFoodLog(db).logPlate("2026-12-20", "Dinner", [twoAppam]);
    const { user, router } = await renderAt("/food/add?date=2026-12-22&meal=Dinner");
    await user.click(await screen.findByRole("button", { name: "Copy last Dinner" }));
    await user.click(screen.getByRole("button", { name: /Review plate/ }));
    await user.click(await screen.findByRole("button", { name: "Log to Dinner" }));
    await waitFor(() => expect(router.state.location.search).toEqual({ date: "2026-12-22" }));
    expect(await createFoodLog(db).day("2026-12-22")).toHaveLength(1);
  });

  it("refuses amounts that can't be right", async () => {
    const { user } = await renderAt("/food/add");
    await user.type(await screen.findByLabelText(/Search in English/), "coconut");
    await user.click(await screen.findByRole("button", { name: /Coconut, grated.*100 g/ }));
    const sheet = await screen.findByRole("dialog");
    const amount = within(sheet).getByLabelText("How much");
    for (const bad of ["0", "abc", "5001"]) {
      await user.clear(amount);
      await user.type(amount, bad);
      expect(within(sheet).getByRole("alert")).toHaveTextContent("up to 5 kg");
      expect(within(sheet).getByRole("button", { name: "Add to plate" })).toBeDisabled();
    }
    await user.clear(amount);
    await user.type(amount, "12,5"); // A decimal comma is fine.
    expect(within(sheet).getByRole("button", { name: "Add to plate" })).toBeEnabled();
  });

  it("finds foods from the later catalog chunk and says when nothing matches", async () => {
    const { user } = await renderAt("/food/add");
    const search = await screen.findByLabelText(/Search in English/);
    await user.type(search, "water");
    expect(await screen.findByRole("button", { name: "Water on plate" })).toBeInTheDocument();
    await user.clear(search);
    await user.type(search, "zzzzqqq");
    expect(await screen.findByText("No foods match.")).toBeInTheDocument();
  });

  it("says when the catalog isn't on the device yet", async () => {
    await renderAt("/food/add", offlineFetch);
    expect(await screen.findByRole("alert")).toHaveTextContent("not available offline yet");
  });
});

describe("when the device storage fails", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  it("keeps the plate when logging fails", async () => {
    await createFoodLog(db).logPlate("2026-12-24", "Lunch", [twoAppam]);
    const { user } = await renderAt("/food/add?meal=Lunch");
    await user.click(await screen.findByRole("button", { name: "Copy yesterday's Lunch" }));
    db.food_log.hook("creating", () => {
      throw new Error("QuotaExceededError");
    });
    await user.click(screen.getByRole("button", { name: /Review plate/ }));
    await user.click(await screen.findByRole("button", { name: "Log to Lunch" }));
    const review = await screen.findByRole("dialog");
    expect(await within(review).findByRole("alert")).toHaveTextContent("wasn't logged");
    expect(within(review).getByText(/Appam/)).toBeInTheDocument();
  });

  it("says when the diary can't be read", async () => {
    db.close();
    const { router } = await renderAt("/food");
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your food.");
    await router.navigate({ to: "/food/add" as never });
    expect(await screen.findByRole("heading", { name: "Add food" })).toBeInTheDocument();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your food.");
  });
});

describe("stepAmount", () => {
  it("goes to the next step and never to zero", () => {
    expect(stepAmount(1, 0.5, true)).toBe(1.5);
    expect(stepAmount(0.25, 0.5, true)).toBe(0.5);
    expect(stepAmount(120, 10, false)).toBe(110);
    expect(stepAmount(125, 10, true)).toBe(130);
    expect(stepAmount(0.5, 0.5, false)).toBe(0.5);
  });
});
