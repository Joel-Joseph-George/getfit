import "fake-indexeddb/auto";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { act, configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createTemplates } from "../data/templates.ts";
import { createWorkouts } from "../data/workouts.ts";
import { fixtureBundle, serveBundle } from "../test/catalog-bundle.ts";
import { stubWideWindow } from "../test/wide.ts";
import { ExerciseLibraryPage } from "./exercises.tsx";
import { GymHomePage } from "./gym-home.tsx";

configure({ asyncUtilTimeout: 4000 });
const BENCH_ID = "ex:barbell-bench-press";
const NOW = new Date("2026-12-25T18:00:00Z");
let db: GritleafDB;
let n = 0;
let resize: (wide: boolean) => void;
beforeEach(() => {
  db = openDb(`gym-ledger-test-${n++}`);
  resize = stubWideWindow();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await db.delete();
});

async function renderGym() {
  const props = { db, fetch: serveBundle(await fixtureBundle()).fetch };
  const root = createRootRoute({ component: () => <Outlet /> });
  const route = (path: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path, component });
  const router = createRouter({
    routeTree: root.addChildren([
      route("/gym", () => <GymHomePage {...props} now={() => NOW} />),
      route("/gym/exercises", () => <ExerciseLibraryPage {...props} />),
      route("/gym/workout", () => <p>The workout</p>),
      route("/gym/workouts/$sessionId", () => null),
      route("/gym/templates/new", () => null),
      route("/gym/templates/$templateId", () => null),
    ]),
    history: createMemoryHistory({ initialEntries: ["/gym"] }),
  });
  render(<RouterProvider router={router as never} />);
  return { router, user: userEvent.setup() };
}

/** Two sets of bench, an hour long, on that day. */
async function benchOn(day: string) {
  let at = new Date(`${day}T09:00:00Z`);
  const workouts = createWorkouts(db, { now: () => at });
  const session = await workouts.start();
  for (const weight_kg of [60, 65])
    await workouts.logSet(session.id, {
      exercise_id: BENCH_ID,
      weight_kg,
      reps: 8,
      set_type: "working",
    });
  at = new Date(`${day}T10:00:00Z`);
  await workouts.finish(session.id);
}
const pushDay = () =>
  createTemplates(db).save({
    name: "Push day",
    exercises: [{ exercise_id: BENCH_ID, sets: 3, reps: 8 }],
  });

describe("the laptop Gym page", () => {
  it("lists templates and workouts as tables, beside this week's muscles", async () => {
    await pushDay();
    await benchOn("2026-12-10"); // Too long ago for the muscles.
    await benchOn("2026-12-24");
    const { user, router } = await renderGym();

    const templates = await screen.findByRole("table", { name: "Templates" });
    expect(
      within(templates).getByRole("row", { name: /^Push day Barbell bench press 1 3/ }),
    ).toBeVisible();
    const history = screen.getByRole("table", { name: "Workout history" });
    expect(
      within(history).getByRole("row", {
        name: "Thu 24 Dec Barbell bench press 1 2 1,000 kg 1:00:00",
      }),
    ).toBeVisible();
    expect(within(history).getAllByRole("link")).toHaveLength(2);

    const muscles = await screen.findByRole("list", { name: "Sets by muscle" });
    expect(within(muscles).getAllByRole("listitem")[0]).toHaveTextContent(/2$/);

    await user.click(within(templates).getByRole("button", { name: "Start Push day" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/gym/workout"));
  });

  it("says what will show up while there's nothing yet", async () => {
    await renderGym();
    expect(await screen.findByText(/No templates yet/)).toBeVisible();
    expect(screen.getByText(/No workouts yet/)).toBeVisible();
    expect(await screen.findByText(/The muscles you train show up here/)).toBeVisible();
  });

  it("can't start a template while a workout is going", async () => {
    await pushDay();
    await createWorkouts(db).start();
    await renderGym();
    expect(await screen.findByRole("button", { name: "Start Push day" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Resume workout" })).toBeVisible();
  });

  it("opens the exercise library with the words typed", async () => {
    const { user, router } = await renderGym();
    await user.type(await screen.findByLabelText("Search exercises"), " bench {enter}");
    await waitFor(() => expect(router.state.location.pathname).toBe("/gym/exercises"));
    expect(await screen.findByLabelText("Search exercises")).toHaveValue("bench");
  });

  it("goes back to cards when the window gets narrow", async () => {
    await pushDay();
    await renderGym();
    await screen.findByRole("table", { name: "Templates" });
    act(() => resize(false));
    expect(await screen.findByRole("list", { name: "Templates" })).toBeVisible();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("still shows the tables when the last seven days can't be read", async () => {
    await pushDay();
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db.custom_exercise, "toArray").mockRejectedValue(new Error("disk trouble"));
    await renderGym();
    expect(await screen.findByText("Couldn't load the last 7 days.")).toBeVisible();
    expect(screen.getByRole("table", { name: "Templates" })).toBeVisible();
  });
});
