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
import { CalendarPage } from "./calendar.tsx";

let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`calendar-test-${n++}`);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

function setup(search = "") {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <CalendarPage db={db} now={() => new Date(2026, 11, 25, 9)} />,
    }),
    history: createMemoryHistory({ initialEntries: [`/progress/calendar${search}`] }),
  });
  render(<RouterProvider router={router as never} />);
  return { user: userEvent.setup(), router };
}
const eat = (date: string, kcal: number) =>
  createRepo(db, "food_log").add({
    date,
    meal: "Lunch",
    food_id: "f",
    name: "Meals",
    grams: 100,
    nutrition: { kcal, protein_g: 40, carbs_g: 100, fat_g: 20 },
  });
const setGoal = (kcal: number) =>
  createRepo(db, "profile").add({
    macro_targets: { kcal, protein_g: 100, carbs_g: 250, fat_g: 60 },
  });
const chosen = () => screen.findByRole("group", { name: "Chosen day" });
const filled = (day: HTMLElement) =>
  (within(day).getByTestId("food-mark").lastElementChild as HTMLElement).style.width;

it("shows a month's workouts and food, and what the chosen day had", async () => {
  await setGoal(2000);
  await eat("2026-12-21", 900);
  await eat("2026-12-21", 600);
  await eat("2026-12-22", 2600);
  await eat("2026-11-30", 1000);
  await createRepo(db, "weight_entry").add({ date: "2026-12-21", weight_kg: 77.1 });
  await createRepo(db, "health_day").add({ date: "2026-12-21", steps: 8420 });
  await createRepo(db, "water_log").add({ date: "2026-12-21", ml: 1250 });
  const id = await seedWorkout(db, new Date(2026, 11, 21, 18), { "ex:bench": [[60, 8]] });
  const { user } = setup();

  expect(await screen.findByRole("heading", { name: "December 2026" })).toBeInTheDocument();
  expect(await screen.findByText("1 workout · food logged on 2 days")).toBeInTheDocument();
  expect(within(await chosen()).getByText("Today")).toBeInTheDocument();
  expect(within(await chosen()).getByText("Nothing logged")).toBeInTheDocument();
  // Three quarters of the goal; and over it is a full bar, no more.
  const monday = screen.getByRole("link", { name: "Monday 21 December, 1 workout, 1,500 kcal" });
  expect(filled(monday)).toBe("75%");
  expect(filled(screen.getByRole("link", { name: /22 December, 2,600 kcal/ }))).toBe("100%");
  // Days to come can't be opened.
  expect(screen.queryByRole("link", { name: /26 December/ })).not.toBeInTheDocument();

  await user.click(monday);
  const day = await chosen();
  expect(await within(day).findByRole("link", { name: /Food.*1,500 kcal/ })).toHaveAttribute(
    "href",
    "/food?date=2026-12-21",
  );
  expect(within(day).getByText("80 g protein · goal 2,000 kcal")).toBeInTheDocument();
  expect(within(day).getByRole("link", { name: /Workout.*1 set/ })).toHaveAttribute(
    "href",
    `/gym/workouts/${id}`,
  );
  expect(within(day).getByText("77.1 kg")).toBeInTheDocument();
  expect(within(day).getByText("8,420")).toBeInTheDocument();
  expect(within(day).getByText("1,250 ml")).toBeInTheDocument();
  const current = screen.getAllByRole("link").filter((l) => l.hasAttribute("aria-current"));
  expect(current.map((l) => l.textContent)).toEqual(["21"]);
});

it("measures a day with a skipped meal against its lower goal", async () => {
  await setGoal(2000);
  await eat("2026-12-21", 900);
  await createRepo(db, "skipped_meal").add({ date: "2026-12-21", meal: "Snack", kcal: 200 });
  setup("?date=2026-12-21");
  expect(within(await chosen()).getByText("40 g protein · goal 1,800 kcal")).toBeInTheDocument();
  expect(filled(screen.getByRole("link", { name: /21 December, 900 kcal/ }))).toBe("50%");
});

it("goes back a month and on again, never past this one", async () => {
  await eat("2026-11-30", 1000);
  const { user, router } = setup();
  expect(await screen.findByText("0 workouts · food logged on 0 days")).toBeInTheDocument();
  expect(screen.queryByRole("link", { name: "Month after" })).not.toBeInTheDocument();
  await user.click(screen.getByRole("link", { name: "Month before" }));
  // The month's last day, so the newest things show first.
  expect(await screen.findByRole("heading", { name: "November 2026" })).toBeInTheDocument();
  expect(router.state.location.search).toEqual({ date: "2026-11-30" });
  expect(screen.getByText("0 workouts · food logged on 1 day")).toBeInTheDocument();
  await user.click(screen.getByRole("link", { name: "Month after" }));
  expect(await screen.findByRole("heading", { name: "December 2026" })).toBeInTheDocument();
  expect(within(await chosen()).getByText("Today")).toBeInTheDocument();
});

it("marks a day with food fully when there is no goal", async () => {
  await eat("2026-12-24", 300);
  setup();
  expect(filled(await screen.findByRole("link", { name: /24 December, 300 kcal/ }))).toBe("100%");
  expect(screen.getByText("Food logged")).toBeInTheDocument();
});

it("lists two workouts of a day in the order they were done", async () => {
  const evening = await seedWorkout(db, new Date(2026, 11, 21, 18), { "ex:bench": [[60, 8]] });
  const morning = await seedWorkout(db, new Date(2026, 11, 21, 7), { "ex:squat": [[80, 5]] });
  setup("?date=2026-12-21");
  const links = await within(await chosen()).findAllByRole("link", { name: /Workout/ });
  expect(links.map((l) => l.getAttribute("href"))).toEqual([
    `/gym/workouts/${morning}`,
    `/gym/workouts/${evening}`,
  ]);
});

it("treats a day in the future as today", async () => {
  setup("?date=2027-03-01");
  expect(await screen.findByRole("heading", { name: "December 2026" })).toBeInTheDocument();
});

it("says when the data can't be read", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  db.close();
  setup();
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your calendar.");
});
