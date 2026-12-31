import "fake-indexeddb/auto";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import { seedWorkout } from "../test/workouts.ts";
import { MonthSummaryPage, WeekSummaryPage } from "./summary.tsx";

let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`week-summary-test-${n++}`);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

// Friday 25 December 2026.
function setup(search = "", Summary = WeekSummaryPage) {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <Summary db={db} now={() => new Date(2026, 11, 25, 9)} />,
    }),
    history: createMemoryHistory({ initialEntries: [`/progress/week${search}`] }),
  });
  render(<RouterProvider router={router as never} />);
  return userEvent.setup();
}
const eat = (date: string, kcal: number, protein_g: number) =>
  createRepo(db, "food_log").add({
    date,
    meal: "Lunch",
    food_id: "f",
    name: "Meals",
    grams: 100,
    nutrition: { kcal, protein_g, carbs_g: 100, fat_g: 20 },
  });
const weigh = (date: string, weight_kg: number) =>
  createRepo(db, "weight_entry").add({ date, weight_kg });
const tile = (name: string) => screen.getByText(name, { selector: "dt" }).parentElement!;

it("shows the week next to the one before, and moves between weeks", async () => {
  await eat("2026-12-21", 1800, 90);
  await eat("2026-12-22", 2000, 100);
  await eat("2026-12-15", 2400, 70);
  await weigh("2026-12-14", 77.5);
  await weigh("2026-12-23", 77.1);
  await createRepo(db, "health_day").add({ date: "2026-12-16", steps: 8420 });
  await seedWorkout(db, new Date(2026, 11, 14, 18), { "ex:bench": [[50, 10]] });
  await seedWorkout(db, new Date(2026, 11, 21, 18), {
    "ex:bench": [
      [60, 10],
      [60, 10],
    ],
  });
  const user = setup();

  const food = await screen.findByTestId("week-average");
  expect(food).toHaveTextContent("1,900 kcal a day");
  expect(food).toHaveTextContent("Average of 2 days with food logged, not counting today.");
  expect(food).toHaveTextContent("Week before: 2,400 kcal and 70 g protein a day.");
  expect(tile("Workouts")).toHaveTextContent("1 2 sets1 the week before");
  expect(tile("Lifted")).toHaveTextContent("1,200 kg500 kg the week before");
  expect(tile("Weight")).toHaveTextContent("77.1 kg−0.4 kg from the week before");
  expect(tile("Steps a day")).toHaveTextContent("–8,420 the week before");
  expect(screen.queryByRole("link", { name: "Week after" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("link", { name: "Week before" }));
  expect(await screen.findByRole("heading", { name: "Last week" })).toBeInTheDocument();
  expect(screen.getByTestId("week-average")).toHaveTextContent("with food logged.");
  expect(tile("Weight")).toHaveTextContent("Not logged the week before");
  expect(screen.getByRole("link", { name: "Each day's food" })).toHaveAttribute(
    "href",
    "/food/week?date=2026-12-14",
  );
  await user.click(screen.getByRole("link", { name: "Week after" }));
  expect(await screen.findByRole("heading", { name: "This week" })).toBeInTheDocument();
});

it("compares weights as they are shown, in the person's own unit", async () => {
  await createRepo(db, "profile").add({ units: "imperial" });
  await weigh("2026-12-15", 77);
  await weigh("2026-12-22", 77.5);
  setup();
  // 169.8 and 170.9 lb.
  expect(await screen.findByText("+1.1 lb from the week before")).toBeInTheDocument();
});

it("says when a weight stayed the same", async () => {
  await weigh("2026-12-15", 77);
  await weigh("2026-12-22", 77);
  setup();
  expect(await screen.findByText("Same as the week before")).toBeInTheDocument();
});

it("reads well for weeks without anything", async () => {
  setup("?date=2026-12-09");
  expect(await screen.findByText("No food logged in this week.")).toBeInTheDocument();
  expect(tile("Workouts")).toHaveTextContent(/^Workouts0None the week before$/);
  expect(tile("Weight")).toHaveTextContent("–Not logged");
  expect(screen.queryByText("Steps a day")).not.toBeInTheDocument();
  expect(
    within(screen.getByRole("navigation", { name: "Week" })).getByRole("heading"),
  ).toHaveTextContent("7 – 13 December");
});

it("says when the data can't be read", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  db.close();
  setup();
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your week.");
});

it("shows a month next to the same days of the one before", async () => {
  await eat("2026-12-02", 1800, 90);
  await eat("2026-11-28", 2400, 70);
  await weigh("2026-11-10", 78);
  await weigh("2026-12-10", 77);
  await seedWorkout(db, new Date(2026, 10, 25, 18), { "ex:bench": [[50, 10]] });
  await seedWorkout(db, new Date(2026, 10, 26, 18), { "ex:bench": [[50, 10]] });
  const user = setup("", MonthSummaryPage);

  expect(await screen.findByRole("heading", { name: "December 2026" })).toBeInTheDocument();
  const food = await screen.findByTestId("week-average");
  expect(food).toHaveTextContent("1,800 kcal a day");
  expect(food).toHaveTextContent("Month before: 2,400 kcal and 70 g protein a day.");
  expect(tile("Workouts")).toHaveTextContent(/^Workouts01 by 25 Nov$/);
  expect(tile("Lifted")).toHaveTextContent("0 kg500 kg by 25 Nov");
  expect(tile("Average weight")).toHaveTextContent("77 kg−1 kg from the month before");
  expect(screen.getByRole("link", { name: "Day by day" })).toHaveAttribute(
    "href",
    "/progress/calendar",
  );
  expect(screen.queryByRole("link", { name: "Month after" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("link", { name: "Month before" }));
  expect(await screen.findByRole("heading", { name: "November 2026" })).toBeInTheDocument();
  expect(tile("Workouts")).toHaveTextContent("2 2 setsNone the month before");
  expect(screen.getByRole("link", { name: "Day by day" })).toHaveAttribute(
    "href",
    "/progress/calendar?date=2026-11-30",
  );
  // The other summary opens around the same time.
  const units = within(screen.getByRole("navigation", { name: "Summary of" }));
  expect(units.getByRole("link", { name: "Month" })).toHaveAttribute("aria-current", "page");
  expect(units.getByRole("link", { name: "Week" })).toHaveAttribute(
    "href",
    "/progress/week?date=2026-11-01",
  );
  await user.click(screen.getByRole("link", { name: "Month before" }));
  expect(await screen.findByText("No food logged in this month.")).toBeInTheDocument();
});
