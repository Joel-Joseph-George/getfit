import "fake-indexeddb/auto";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { cleanup, configure, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createExerciseNotes } from "../data/exercise-notes.ts";
import { createRepo } from "../data/repo.ts";
import { createWorkouts } from "../data/workouts.ts";
import { GYM_MODE_KEY } from "../lib/gym-mode.ts";
import type { WakeLockState } from "../lib/wake-lock.ts";
import { fixtureBundle, serveBundle } from "../test/catalog-bundle.ts";
import { GymHomePage } from "./gym-home.tsx";
import { GymModePage } from "./gym-mode.tsx";
import type { WorkoutPageProps } from "./workout-common.tsx";
import { WorkoutPage } from "./workouts.tsx";

configure({ asyncUtilTimeout: 4000 });
let db: GritleafDB;
let n = 0;
afterEach(async () => {
  cleanup();
  localStorage.clear();
  await db.delete();
});

const BENCH = "Barbell Bench Press";
const BENCH_ID = "ex:barbell-bench-press";

async function renderAt(path: string, wakeLock?: WakeLockState) {
  const props: WorkoutPageProps = { db, fetch: serveBundle(await fixtureBundle()).fetch };
  const root = createRootRoute({ component: () => <Outlet /> });
  const route = (p: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path: p, component });
  const router = createRouter({
    routeTree: root.addChildren([
      route("/gym", () => <GymHomePage {...props} />),
      route("/gym/workout", () => <WorkoutPage {...props} />),
      route("/gym/mode", () => <GymModePage {...props} {...(wakeLock ? { wakeLock } : {})} />),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router as never} />);
  return { router, user: userEvent.setup() };
}

const h1 = (name: string) => screen.findByRole("heading", { level: 1, name });

/** Last time: bench 60 × 8 twice. Now: bench, then a custom "Bench dips". */
async function seed() {
  db = openDb(`gym-mode-test-${n++}`);
  const w = createWorkouts(db);
  const last = await w.start();
  for (let i = 0; i < 2; i++)
    await w.logSet(last.id, { exercise_id: BENCH_ID, weight_kg: 60, reps: 8, set_type: "working" });
  await w.finish(last.id);
  const dips = await createRepo(db, "custom_exercise").add({
    name: "Bench dips",
    equipment: ["bodyweight"],
    primary_muscles: [],
    secondary_muscles: [],
    instructions: [],
  });
  const s = await w.start();
  await w.addExercise(s.id, BENCH_ID);
  await w.addExercise(s.id, dips.id);
  return { w, session: s };
}

describe("Gym mode", () => {
  it("shows the exercise's note, and changes it", async () => {
    await seed();
    await createExerciseNotes(db).save(BENCH_ID, "Feet flat");
    const { user } = await renderAt("/gym/mode");
    await user.click(await screen.findByRole("button", { name: "Edit note: Feet flat" }));
    await user.type(await screen.findByLabelText("Note"), ", narrow grip");
    await user.click(screen.getByRole("button", { name: "Save" }));
    const changed = "Edit note: Feet flat, narrow grip";
    expect(await screen.findByRole("button", { name: changed })).toBeVisible();
    // It belongs to the bench press only.
    await user.click(screen.getByRole("button", { name: /^Next/ }));
    await h1("Bench dips");
    expect(screen.queryByRole("button", { name: changed })).not.toBeInTheDocument();
  });

  it("logs a set with the steppers, rests, and moves between exercises", async () => {
    const { w, session } = await seed();
    const { user } = await renderAt("/gym/mode", "on");
    await h1(BENCH);
    expect(screen.getByText("Screen stays on")).toBeInTheDocument();
    expect(screen.getByText("Exercise 1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("timer", { name: "Session time" })).toBeInTheDocument();
    expect(screen.getByRole("timer", { name: "This exercise time" })).toBeInTheDocument();
    expect(screen.getByText(/Last time set 1/)).toHaveTextContent("60 × 8");
    // The suggestion takes the place of "Up next" until the first set.
    expect(screen.queryByTestId("up-next")).not.toBeInTheDocument();

    // Prefilled from last time; adjust with the steppers.
    const kg = screen.getByRole("group", { name: "kg" });
    const reps = screen.getByRole("group", { name: "reps" });
    expect(kg).toHaveTextContent("60");
    expect(reps).toHaveTextContent("8");
    // Taking the suggestion fills both in; here it's then changed by hand.
    expect(screen.getByTestId("suggestion")).toHaveTextContent("Try 60 kg × 9.");
    await user.click(screen.getByRole("button", { name: "Use 60 kg × 9" }));
    expect(reps).toHaveTextContent("9");
    await user.click(screen.getByRole("button", { name: "Less reps" }));
    await user.click(screen.getByRole("button", { name: "More kg" }));
    await user.click(screen.getByRole("button", { name: "Less reps" }));
    expect(kg).toHaveTextContent("62.5");
    expect(reps).toHaveTextContent("7");
    await user.click(screen.getByRole("button", { name: /^Done · set 1/ }));

    // Rest takes the middle of the screen; the set shows as a tile.
    const rest = await screen.findByRole("timer", { name: "Rest timer" });
    expect(rest).toHaveTextContent(/1:(30|29)/);
    await user.click(screen.getByRole("button", { name: "+15 s" }));
    expect(rest).toHaveTextContent(/1:4[45]/);
    expect(screen.queryByTestId("up-next")).not.toBeInTheDocument();
    // The set shows as a tile once it's saved.
    expect(await screen.findByText("62.5×7")).toBeInTheDocument();
    expect(screen.queryByTestId("suggestion")).not.toBeInTheDocument();
    expect(await w.setsOf(session.id)).toMatchObject([{ weight_kg: 62.5, reps: 7 }]);
    // The next set refills from last time's set 2.
    expect(screen.getByRole("group", { name: "kg" })).toHaveTextContent("60");
    expect(screen.getByRole("button", { name: /^Done · set 2/ })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Skip rest" }));
    expect(screen.getByTestId("up-next")).toHaveTextContent("Bench dips");
    expect(screen.queryByRole("timer", { name: "Rest timer" })).not.toBeInTheDocument();

    // Next exercise: nothing to prefill, so DONE waits for reps.
    expect(screen.getByRole("button", { name: "Previous" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await h1("Bench dips");
    expect(screen.getByText("Exercise 2 of 2")).toBeInTheDocument();
    expect(screen.getByTestId("up-next")).toHaveTextContent("Last exercise");
    expect(screen.getByRole("button", { name: "Next" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /^Done · set 1/ })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "More reps" }));
    expect(screen.getByRole("button", { name: /^Done · set 1/ })).toBeEnabled();
    await user.click(screen.getByRole("button", { name: "Previous" }));
    await h1(BENCH);
  });

  it("opens on the exercise last logged, and links to the list and back", async () => {
    const { w, session } = await seed();
    const dipsId = (await w.get(session.id))!.exercise_ids![1]!;
    await w.logSet(session.id, { exercise_id: dipsId, weight_kg: 0, reps: 12, set_type: "W" });
    const { user, router } = await renderAt("/gym/mode");
    await h1("Bench dips");
    expect(screen.getByText("This browser can't keep the screen on")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Bench dips sets" })).toHaveTextContent("W");

    await user.click(screen.getByRole("link", { name: "List" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/gym/workout"));
    await user.click(await screen.findByRole("link", { name: "Gym mode" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/gym/mode"));
    await h1("Bench dips");
  });

  it("starts in Gym mode from the Gym page when the toggle is on", async () => {
    db = openDb(`gym-mode-test-${n++}`);
    const { user, router } = await renderAt("/gym", "off");
    const toggle = await screen.findByRole("checkbox", { name: "Start in Gym mode" });
    expect(toggle).not.toBeChecked();
    await user.click(toggle);
    expect(localStorage.getItem(GYM_MODE_KEY)).toBe("on");
    // Enabled once the Gym page has read the database.
    const start = screen.getByRole("button", { name: "Start workout" });
    await waitFor(() => expect(start).toBeEnabled());
    await user.click(start);
    await waitFor(() => expect(router.state.location.pathname).toBe("/gym/mode"));
    expect(await screen.findByText("Add an exercise to your workout first.")).toBeInTheDocument();
    expect(screen.getByText("Screen may sleep")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "Add exercises" }));
    expect(await screen.findByText("Add your first exercise.")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/gym/workout");
  });

  it("resumes into Gym mode when the toggle is saved on", async () => {
    await seed();
    localStorage.setItem(GYM_MODE_KEY, "on");
    await renderAt("/gym");
    expect(await screen.findByRole("checkbox", { name: "Start in Gym mode" })).toBeChecked();
    expect(await screen.findByRole("link", { name: "Resume workout" })).toHaveAttribute(
      "href",
      "/gym/mode",
    );
  });

  it("says when the workout can't be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await seed();
    db.close();
    await renderAt("/gym/mode");
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your workout.");
    log.mockRestore();
  });

  it("offers to start when nothing is going", async () => {
    db = openDb(`gym-mode-test-${n++}`);
    const { user } = await renderAt("/gym/mode");
    expect(await screen.findByText("No workout in progress.")).toBeInTheDocument();
    // Gym mode hides the tabs on phones, so it needs its own way out.
    expect(screen.getByRole("link", { name: "Back to Gym" })).toHaveAttribute("href", "/gym");
    await user.click(screen.getByRole("button", { name: "Start workout" }));
    expect(await screen.findByText("Add an exercise to your workout first.")).toBeInTheDocument();
  });
});
