import "fake-indexeddb/auto";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
  useParams,
} from "@tanstack/react-router";
import {
  act,
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import { createWorkouts } from "../data/workouts.ts";
import { fixtureBundle, offlineFetch, serveBundle } from "../test/catalog-bundle.ts";
import { stubWideWindow } from "../test/wide.ts";
import { seedWorkout } from "../test/workouts.ts";
import { GymHomePage } from "./gym-home.tsx";
import { formatDate, summaryLine, type WorkoutPageProps } from "./workout-common.tsx";
import { WorkoutDetailPage } from "./workout-detail.tsx";
import { WorkoutEditPage } from "./workout-edit.tsx";
import { WorkoutPage } from "./workouts.tsx";

configure({ asyncUtilTimeout: 4000 });
let db: GritleafDB;
let n = 0;
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await db.delete();
});

const BENCH = "Barbell Bench Press";
const BENCH_ID = "ex:barbell-bench-press";

/** Renders the gym pages in a small router at `path`, on a fresh database. */
async function renderAt(path: string, options: { fetch?: typeof fetch; fresh?: boolean } = {}) {
  if (options.fresh !== false) db = openDb(`workouts-route-test-${n++}`);
  const props: WorkoutPageProps = {
    db,
    fetch: options.fetch ?? serveBundle(await fixtureBundle()).fetch,
  };
  const root = createRootRoute({ component: () => <Outlet /> });
  const route = (p: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path: p, component });
  function Detail() {
    const { sessionId = "" } = useParams({ strict: false });
    return <WorkoutDetailPage {...props} sessionId={sessionId} />;
  }
  function Edit() {
    const { sessionId = "" } = useParams({ strict: false });
    return <WorkoutEditPage {...props} sessionId={sessionId} />;
  }
  const router = createRouter({
    routeTree: root.addChildren([
      route("/gym", () => <GymHomePage {...props} />),
      route("/gym/exercises", () => <h1>Exercises</h1>),
      route("/gym/workout", () => <WorkoutPage {...props} />),
      route("/gym/workouts/$sessionId", Detail),
      route("/gym/workouts/$sessionId/edit", Edit),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const view = render(<RouterProvider router={router as never} />);
  return { router, user: userEvent.setup(), view };
}

const h1 = (name: string | RegExp) => screen.findByRole("heading", { level: 1, name });

async function addBench(user: ReturnType<typeof userEvent.setup>) {
  // findBy: the "Workout" heading also shows while the session is loading.
  await user.click(await screen.findByRole("button", { name: "+ Exercise" }));
  await user.type(await screen.findByLabelText("Search exercises"), "bench");
  const list = await screen.findByRole("list", { name: "Exercises to add" });
  // The row also says "Chest · Barbell".
  await user.click(within(list).getByRole("button", { name: /^Barbell Bench Press/ }));
  await screen.findByRole("heading", { level: 2, name: BENCH });
}

describe("a finished workout", () => {
  const day = (d: number) => new Date(2026, 11, d, 9);

  it("shows new bests, the muscles worked and every exercise", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    const custom = await createRepo(db, "custom_exercise").add({
      name: "Band pull",
      equipment: [],
      primary_muscles: ["muscle:chest"],
      secondary_muscles: [],
      instructions: [],
    });
    await seedWorkout(db, day(1), { [BENCH_ID]: [[60, 8]] });
    const id = await seedWorkout(db, day(3), {
      [BENCH_ID]: [
        [40, 10, "W"],
        [62.5, 8],
      ],
      [custom.id]: [[0, 15]],
    });
    // A deleted exercise keeps its name here, but its page is gone.
    await createRepo(db, "custom_exercise").remove(custom.id);
    await renderAt(`/gym/workouts/${id}`, { fresh: false });
    const bests = await screen.findByRole("list", { name: "New bests" });
    expect(await within(bests).findByText(BENCH)).toBeInTheDocument();
    expect(bests).toHaveTextContent("62.5 kg × 8 before 60 kg × 8");
    expect(within(bests).getAllByRole("listitem")).toHaveLength(1);
    const muscles = await screen.findByRole("list", { name: "Sets by muscle" });
    // One set each of the bench press and the band pull.
    expect(muscles).toHaveTextContent("Pectorals 2");
    expect(screen.queryByTestId("missed-muscles")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: BENCH })).toHaveAttribute(
      "href",
      `/gym/exercises/${encodeURIComponent(BENCH_ID)}`,
    );
    expect(screen.getByRole("heading", { name: "Band pull" })).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Band pull" })).not.toBeInTheDocument();
  });

  it("starts the same exercises again, prefilled from last time", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    const gone = await createRepo(db, "custom_exercise").add({
      name: "Gone",
      equipment: [],
      primary_muscles: [],
      secondary_muscles: [],
      instructions: [],
    });
    const id = await seedWorkout(db, new Date(2026, 11, 20, 18), {
      [gone.id]: [[10, 10]],
      [BENCH_ID]: [[60, 8]],
    });
    await createRepo(db, "custom_exercise").remove(gone.id);
    const { user, router } = await renderAt(`/gym/workouts/${id}`, { fresh: false });
    await user.click(await screen.findByRole("button", { name: "Do it again" }));
    expect(await screen.findByLabelText(`${BENCH} set 1 kg`)).toHaveValue("60");
    expect(router.state.location.pathname).toBe("/gym/workout");
    // The exercise deleted since stays out.
    const active = await createWorkouts(db).active();
    expect(active?.exercise_ids).toEqual([BENCH_ID]);
    expect(active?.id).not.toBe(id);
  });

  it("doesn't start another while one is going", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    const id = await seedWorkout(db, new Date(2026, 11, 20, 18), { [BENCH_ID]: [[60, 8]] });
    const going = await createWorkouts(db).start();
    const { router } = await renderAt(`/gym/workouts/${id}`, { fresh: false });
    expect(await screen.findByRole("button", { name: "Do it again" })).toBeDisabled();
    expect(screen.getByText("Finish the workout in progress first.")).toBeInTheDocument();
    await router.navigate({ to: `/gym/workouts/${going.id}` });
    await waitFor(() => expect(screen.queryByText("Do it again")).not.toBeInTheDocument());
  });

  it("leaves out weight and muscles when there are none", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    const id = await seedWorkout(db, day(1), { [BENCH_ID]: [[0, 10, "W"]] });
    await renderAt(`/gym/workouts/${id}`, { fresh: false });
    expect(await screen.findByTestId("workout-summary")).toHaveTextContent(/Sets0/);
    expect(screen.getByTestId("workout-summary")).not.toHaveTextContent("Lifted");
    expect(screen.queryByRole("group", { name: "Muscles worked" })).not.toBeInTheDocument();
  });
});

describe("correcting a workout", () => {
  const at = new Date(2026, 11, 3, 18, 30);
  /** A bench press on 1 December, and the one to correct on the 3rd. */
  async function seeded() {
    db = openDb(`workouts-route-test-${n++}`);
    await seedWorkout(db, new Date(2026, 11, 1, 9), { [BENCH_ID]: [[55, 8]] });
    const id = await seedWorkout(db, at, { [BENCH_ID]: [[600, 8]] });
    await createWorkouts(db).setTimes(id, at, 300);
    // Later ones aren't "last time" for it.
    await seedWorkout(db, new Date(2026, 11, 5, 9), { [BENCH_ID]: [[70, 8]] });
    return id;
  }

  it("changes a set, adds one, and saves the notes", async () => {
    const id = await seeded();
    const { user, router } = await renderAt(`/gym/workouts/${id}`, { fresh: false });
    await user.click(await screen.findByRole("link", { name: "Edit workout" }));
    await h1("Edit workout");
    expect(await screen.findByRole("cell", { name: "55 × 8" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Edit set 1" }));
    await user.clear(await screen.findByLabelText("kg"));
    await user.type(screen.getByLabelText("kg"), "60");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("cell", { name: "60" })).toBeInTheDocument();
    await user.type(await screen.findByLabelText(/set 2 reps/), "{Control>}a{/Control}6");
    await user.click(screen.getByRole("button", { name: /^Log .* set 2/ }));
    await screen.findByRole("button", { name: "Edit set 2" });
    // Straight from the notes to Done.
    await user.type(screen.getByLabelText("Session notes"), "Belt on");
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(await screen.findByTestId("workout-summary")).toHaveTextContent(/Sets2/);
    expect(screen.getByText("Belt on")).toBeInTheDocument();
    expect(router.state.location.pathname).toBe(`/gym/workouts/${id}`);
  });

  it("changes when it was, and refuses times that can't be", async () => {
    const id = await seeded();
    const { user } = await renderAt(`/gym/workouts/${id}/edit`, { fresh: false });
    expect(await screen.findByText("300 min")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Change time" }));
    const set = async (label: string, value: string) => {
      fireEvent.change(await screen.findByLabelText(label), { target: { value } });
    };
    const refused = async (message: string) => {
      await user.click(screen.getByRole("button", { name: "Save" }));
      expect(screen.getByRole("alert")).toHaveTextContent(message);
    };
    expect(await screen.findByLabelText("Started")).toHaveValue("18:30");
    await set("Minutes", "0");
    await refused("Minutes should be from 1 to 1440.");
    await set("Minutes", "50");
    await set("Date", "2099-01-01");
    await refused("That ends in the future.");
    await set("Date", "");
    await refused("Choose a date.");
    await set("Date", "2026-12-02");
    await set("Started", "");
    await refused("Choose when it started.");
    await set("Started", "07:15");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("50 min")).toBeInTheDocument();
    expect(screen.getByText("Wed 2 Dec")).toBeInTheDocument();
    expect(await createWorkouts(db).get(id)).toMatchObject({
      started_at: new Date(2026, 11, 2, 7, 15).toISOString(),
      ended_at: new Date(2026, 11, 2, 8, 5).toISOString(),
    });
  });

  it("deletes a workout only after asking", async () => {
    const id = await seeded();
    const { user, router } = await renderAt(`/gym/workouts/${id}`, { fresh: false });
    await user.click(await screen.findByRole("button", { name: "Delete workout" }));
    await user.click(await screen.findByRole("button", { name: "Keep it" }));
    expect(await createWorkouts(db).get(id)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Delete workout" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/gym"));
    expect(await createWorkouts(db).get(id)).toBeUndefined();
    expect(await createWorkouts(db).setsOf(id)).toEqual([]);
  });

  it("keeps the whole workout when deleting fails halfway", async () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const id = await seeded();
    const { user } = await renderAt(`/gym/workouts/${id}`, { fresh: false });
    await user.click(await screen.findByRole("button", { name: "Delete workout" }));
    // The set goes, then the session doesn't.
    const add = db.outbox.add.bind(db.outbox);
    const queue = vi.spyOn(db.outbox, "add").mockImplementationOnce(add as never);
    queue.mockRejectedValue(new Error("disk full"));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The workout is still there.");
    expect(await createWorkouts(db).setsOf(id)).toHaveLength(1);
  });

  it("throws away a workout started by mistake", async () => {
    const { user, router } = await renderAt("/gym");
    // The button waits for the page's data.
    await screen.findByText("No workouts yet.");
    await user.click(screen.getByRole("button", { name: "Start workout" }));
    await user.click(await screen.findByRole("button", { name: "Discard workout" }));
    await user.click(await screen.findByRole("button", { name: "Discard" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/gym"));
    expect(await screen.findByText("No workouts yet.")).toBeInTheDocument();
  });

  it("says when the workout to edit isn't there", async () => {
    await renderAt("/gym/workouts/gone/edit");
    expect(await screen.findByText(/isn't on this device/)).toBeInTheDocument();
  });
});

describe("workout logging", () => {
  it("starts, logs, edits, finishes and lists a workout", async () => {
    const { user, router } = await renderAt("/gym");
    expect(await screen.findByText("No workouts yet.")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Exercise library" })).toHaveAttribute(
      "href",
      "/gym/exercises",
    );
    await user.click(screen.getByRole("button", { name: "Start workout" }));
    await h1("Workout");
    expect(router.state.location.pathname).toBe("/gym/workout");
    expect(await screen.findByText("Add your first exercise.")).toBeInTheDocument();

    await addBench(user);
    const log1 = screen.getByRole("button", { name: `Log ${BENCH} set 1` });
    expect(log1).toBeDisabled();
    await user.type(screen.getByLabelText(`${BENCH} set 1 kg`), "60");
    await user.type(screen.getByLabelText(`${BENCH} set 1 reps`), "8");
    await user.click(log1);

    // Rest timer starts on ✓.
    const rest = await screen.findByRole("timer", { name: "Rest timer" });
    expect(rest).toHaveTextContent(/1:(30|29)/);
    await user.click(screen.getByRole("button", { name: "Add 15 seconds" }));
    expect(rest).toHaveTextContent(/1:4[45]/);
    await user.click(screen.getByRole("button", { name: "Skip" }));
    expect(screen.queryByRole("timer", { name: "Rest timer" })).not.toBeInTheDocument();

    // The next row is prefilled from the set just logged; make it a warm-up with RPE.
    expect(screen.getByLabelText(`${BENCH} set 2 kg`)).toHaveValue("60");
    expect(screen.getByLabelText(`${BENCH} set 2 reps`)).toHaveValue("8");
    await user.click(screen.getByRole("button", { name: "Set type for set 2: Working set" }));
    await user.click(await screen.findByRole("radio", { name: "Warm-up" }));
    await user.selectOptions(screen.getByLabelText("RPE (optional)"), "6");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(await screen.findByRole("button", { name: `Log ${BENCH} set W` }));
    await screen.findByRole("button", { name: "Edit set W" });
    expect(screen.getByText("@6")).toBeInTheDocument();

    // Edit set 1's reps, then delete the warm-up.
    await user.click(screen.getByRole("button", { name: "Edit set 1" }));
    await user.clear(await screen.findByLabelText("Reps"));
    await user.type(screen.getByLabelText("Reps"), "10");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.getByText("10")).toBeInTheDocument());
    await user.click(screen.getByRole("button", { name: "Edit set W" }));
    await user.click(await screen.findByRole("button", { name: "Delete set" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Edit set W" })).not.toBeInTheDocument(),
    );
    expect(screen.getByText(/1 exercise · 1 set · 600 kg/)).toBeInTheDocument();

    await user.type(screen.getByLabelText("Session notes"), "Good day");
    await user.click(screen.getByRole("button", { name: "Finish" }));
    await waitFor(() => expect(router.state.location.pathname).toMatch(/^\/gym\/workouts\//));
    await h1(formatDate(new Date().toISOString()));
    expect(screen.getByTestId("workout-summary")).toHaveTextContent(
      /0:0\d min.*Exercises1.*Sets1.*Lifted600 kg/,
    );
    // Nothing to beat the first time.
    expect(screen.queryByRole("group", { name: "New bests" })).not.toBeInTheDocument();
    expect(screen.getByText("Good day")).toBeInTheDocument();
    expect(
      within(screen.getByRole("list", { name: `${BENCH} sets` })).getByText("60 × 10"),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("link", { name: "Gym" }));
    const history = await screen.findByRole("list", { name: "Workout history" });
    expect(within(history).getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("button", { name: "Start workout" })).toBeInTheDocument();
  });

  it("suggests more weight when last time went well, and the next sets follow it", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    const BENCH_ID = "ex:barbell-bench-press";
    await seedWorkout(db, new Date(2026, 11, 1, 9), {
      [BENCH_ID]: [
        [40, 10, "W"],
        [60, 12],
        [60, 12],
      ],
    });
    const w = createWorkouts(db);
    const { id } = await w.start();
    await w.addExercise(id, BENCH_ID);
    const { user } = await renderAt("/gym/workout", { fresh: false });

    // The warm-up comes first, so there's nothing to fill in yet.
    const line = await screen.findByTestId("suggestion");
    expect(line).toHaveTextContent("Try 62.5 kg × 8. You did 12 reps in every set last time.");
    expect(screen.queryByRole("button", { name: /^Use/ })).not.toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: `Log ${BENCH} set W` }));

    // Still prefilled from last time until the suggestion is taken.
    expect(await screen.findByLabelText(`${BENCH} set 1 kg`)).toHaveValue("60");
    await user.click(screen.getByRole("button", { name: "Use 62.5 kg × 8" }));
    expect(screen.getByLabelText(`${BENCH} set 1 kg`)).toHaveValue("62.5");
    expect(screen.getByLabelText(`${BENCH} set 1 reps`)).toHaveValue("8");
    await user.click(screen.getByRole("button", { name: `Log ${BENCH} set 1` }));
    expect(await screen.findByLabelText(`${BENCH} set 2 kg`)).toHaveValue("62.5");
    await waitFor(() => expect(screen.queryByTestId("suggestion")).not.toBeInTheDocument());
  });

  it("shows last time's numbers and prefills from them", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    const w = createWorkouts(db);
    const last = await w.start();
    await w.logSet(last.id, {
      exercise_id: "ex:barbell-bench-press",
      weight_kg: 40,
      reps: 12,
      set_type: "W",
    });
    await w.logSet(last.id, {
      exercise_id: "ex:barbell-bench-press",
      weight_kg: 62.5,
      reps: 6,
      set_type: "working",
    });
    await w.finish(last.id);
    await w.start();

    const { user } = await renderAt("/gym", { fresh: false });
    await user.click(await screen.findByRole("link", { name: "Resume workout" }));
    await h1("Workout");
    await addBench(user);
    expect(screen.getByText("40 × 12")).toBeInTheDocument();
    expect(screen.getByLabelText(`${BENCH} set W kg`)).toHaveValue("40");
    await user.click(screen.getByRole("button", { name: `Log ${BENCH} set W` }));
    await screen.findByRole("button", { name: "Edit set W" });
    expect(screen.getByLabelText(`${BENCH} set 1 kg`)).toHaveValue("62.5");
    expect(screen.getByLabelText(`${BENCH} set 1 reps`)).toHaveValue("6");
  });

  it("moves an exercise, keeping what's typed, and removes it with its sets", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    const w = createWorkouts(db);
    const s = await w.start();
    await w.addExercise(s.id, BENCH_ID);
    await w.addExercise(s.id, "ex:bench-dips");
    for (const reps of [8, 7])
      await w.logSet(s.id, { exercise_id: BENCH_ID, weight_kg: 60, reps, set_type: "working" });
    const { user } = await renderAt("/gym/workout", { fresh: false });
    const names = () => screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    await screen.findByRole("heading", { level: 2, name: BENCH });
    expect(names()).toEqual([BENCH, "Bench dips"]);
    await user.type(screen.getByLabelText("Bench dips set 1 reps"), "12");

    await user.click(screen.getByRole("button", { name: `More for ${BENCH}` }));
    expect(await screen.findByText("Exercise 1 of 2")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Move up" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Move down" }));
    expect(await screen.findByText("Exercise 2 of 2")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Done" }));
    expect(names()).toEqual(["Bench dips", BENCH]);
    expect(screen.getByLabelText("Bench dips set 1 reps")).toHaveValue("12");

    await user.click(screen.getByRole("button", { name: `More for ${BENCH}` }));
    await user.click(await screen.findByRole("button", { name: "Remove with its 2 sets" }));
    await waitFor(() => expect(names()).toEqual(["Bench dips"]));
    expect(await w.setsOf(s.id)).toEqual([]);
    await user.click(screen.getByRole("button", { name: "More for Bench dips" }));
    await user.click(await screen.findByRole("button", { name: "Remove exercise" }));
    expect(await screen.findByText("Add your first exercise.")).toBeInTheDocument();
  });

  it("swaps an exercise for another one for the same muscles", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    const own = (name: string, muscle: string) =>
      createRepo(db, "custom_exercise").add({
        name,
        equipment: [],
        primary_muscles: [muscle],
        secondary_muscles: [],
        instructions: [],
      });
    const press = await own("Machine press", "muscle:chest");
    const dips = await own("Chest dips", "muscle:chest");
    await own("Machine row", "muscle:lats");
    const w = createWorkouts(db);
    const s = await w.start();
    for (const id of [dips.id, press.id]) await w.addExercise(s.id, id);
    const { user } = await renderAt("/gym/workout", { fresh: false });
    await user.click(await screen.findByRole("button", { name: "More for Machine press" }));
    await user.click(await screen.findByRole("button", { name: "Swap exercise" }));
    expect(await screen.findByText("In place of Machine press")).toBeInTheDocument();
    const offered = async () =>
      within(await screen.findByRole("list", { name: "Exercises to add" }))
        .getAllByRole("button")
        .map((b) => b.firstChild?.textContent);
    // Not itself, nor the one that's in the workout already.
    expect(await offered()).toEqual([BENCH]);
    // Typing looks beyond those muscles.
    await user.type(screen.getByLabelText("Search exercises"), "row");
    expect(await offered()).toEqual(["Machine row"]);
    await user.clear(screen.getByLabelText("Search exercises"));
    await user.click(screen.getByRole("button", { name: new RegExp(`^${BENCH}`) }));
    await waitFor(async () =>
      expect((await w.get(s.id))?.exercise_ids).toEqual([dips.id, BENCH_ID]),
    );

    // Once it has a set, it stays.
    await w.logSet(s.id, { exercise_id: dips.id, weight_kg: 0, reps: 9, set_type: "working" });
    cleanup();
    await renderAt("/gym/workout", { fresh: false });
    await user.click(await screen.findByRole("button", { name: "More for Chest dips" }));
    await screen.findByRole("button", { name: "Remove with its set" });
    expect(screen.queryByRole("button", { name: "Swap exercise" })).not.toBeInTheDocument();
  });

  it("keeps a note with an exercise, for the next workout too", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    const w = createWorkouts(db);
    await w.addExercise((await w.start()).id, BENCH_ID);
    const { user } = await renderAt("/gym/workout", { fresh: false });
    const more = () => screen.findByRole("button", { name: `More for ${BENCH}` });
    await user.click(await more());
    await user.click(await screen.findByRole("button", { name: "Add a note" }));
    await user.type(await screen.findByLabelText("Note"), "Seat on 4");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("button", { name: "Edit note: Seat on 4" })).toBeVisible();

    await user.click(screen.getByRole("button", { name: "Finish" }));
    await screen.findByTestId("workout-summary");
    cleanup();
    await w.addExercise((await w.start()).id, BENCH_ID);
    await renderAt("/gym/workout", { fresh: false });
    await user.click(await screen.findByRole("button", { name: "Edit note: Seat on 4" }));
    await user.clear(await screen.findByLabelText("Note"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByText("Seat on 4")).not.toBeInTheDocument());
    await user.click(await more());
    expect(await screen.findByRole("button", { name: "Add a note" })).toBeVisible();
  });

  it("keeps what's typed when a note isn't saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db = openDb(`workouts-route-test-${n++}`);
    const w = createWorkouts(db);
    await w.addExercise((await w.start()).id, BENCH_ID);
    const { user } = await renderAt("/gym/workout", { fresh: false });
    await user.click(await screen.findByRole("button", { name: `More for ${BENCH}` }));
    await user.click(await screen.findByRole("button", { name: "Add a note" }));
    await user.type(await screen.findByLabelText("Note"), "Seat on 4");
    vi.spyOn(db.outbox, "add").mockRejectedValue(new Error("disk full"));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Your note wasn't saved. Try again.")).toBeVisible();
    expect(screen.getByLabelText("Note")).toHaveValue("Seat on 4");
  });

  it("offers to start when nothing is going", async () => {
    const { user } = await renderAt("/gym/workout");
    expect(await screen.findByText("No workout in progress.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start workout" }));
    expect(await screen.findByText("Add your first exercise.")).toBeInTheDocument();
  });

  it("says when the catalog can't load and shows custom exercises by name", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    const own = await createRepo(db, "custom_exercise").add({
      name: "Bench dips",
      equipment: ["bodyweight"],
      primary_muscles: [],
      secondary_muscles: [],
      instructions: [],
    });
    const w = createWorkouts(db);
    const s = await w.start();
    await w.addExercise(s.id, own.id);
    const { user } = await renderAt("/gym/workout", { fresh: false, fetch: offlineFetch });
    expect(
      await screen.findByRole("heading", { level: 2, name: "Bench dips" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "+ Exercise" }));
    const dialog = await screen.findByRole("dialog");
    expect(await within(dialog).findByRole("status")).not.toHaveTextContent("Loading");
  });

  it("says when nothing matches the search", async () => {
    const { user } = await renderAt("/gym/workout");
    await user.click(await screen.findByRole("button", { name: "Start workout" }));
    await user.click(await screen.findByRole("button", { name: "+ Exercise" }));
    await screen.findByRole("list", { name: "Exercises to add" });
    await user.type(screen.getByLabelText("Search exercises"), "zzzzqqq");
    expect(await screen.findByText("No exercises match.")).toBeInTheDocument();
  });

  it("offers recent exercises first and narrows by muscle group", async () => {
    const { user } = await renderAt("/gym");
    const w = createWorkouts(db);
    const past = await w.start();
    await w.addExercise(past.id, "ex:barbell-bench-press");
    await w.addExercise(past.id, "ex:not-in-the-catalog");
    await w.finish(past.id);
    await user.click(await screen.findByRole("button", { name: "Start workout" }));
    await user.click(await screen.findByRole("button", { name: "+ Exercise" }));
    const recent = () => screen.queryByRole("list", { name: "Recent exercises" });
    await waitFor(() => expect(recent()).toBeInTheDocument());
    expect(within(recent()!).getAllByRole("button")).toHaveLength(1);
    // Not listed a second time below.
    expect(screen.getAllByRole("button", { name: /^Barbell Bench Press/ })).toHaveLength(1);

    await user.click(screen.getByRole("radio", { name: "Chest" }));
    expect(recent()).not.toBeInTheDocument();
    const list = screen.getByRole("list", { name: "Exercises to add" });
    expect(within(list).getByRole("button")).toHaveTextContent(
      "Barbell Bench PressPectorals · Barbell",
    );
    await user.click(screen.getByRole("radio", { name: "Legs" }));
    expect(screen.getByText("No exercises match.")).toBeInTheDocument();
    // A second tap takes the filter off again.
    await user.click(screen.getByRole("radio", { name: "Legs" }));
    expect(recent()).toBeInTheDocument();
  });

  it("says when a workout isn't on this device", async () => {
    await renderAt("/gym/workouts/nope");
    expect(await screen.findByText("That workout isn't on this device.")).toBeInTheDocument();
  });

  it("shows an exercise with no sets on a finished workout", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    const w = createWorkouts(db);
    const s = await w.start();
    await w.addExercise(s.id, "ex:barbell-bench-press");
    await w.finish(s.id);
    await renderAt(`/gym/workouts/${s.id}`, { fresh: false });
    expect(await screen.findByText("No sets.")).toBeInTheDocument();
  });
});

describe("when the device's storage fails", () => {
  it.each(["/gym/workout", "/gym/workouts/any"])("says so on %s", async (path) => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    db = openDb(`workouts-route-test-${n++}`);
    db.close(); // Every read now fails.
    await renderAt(path, { fresh: false });
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your workout.");
    log.mockRestore();
  });

  it("says when a workout doesn't start", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { user } = await renderAt("/gym/workout");
    const start = await screen.findByRole("button", { name: "Start workout" });
    db.close();
    await user.click(start);
    expect(await screen.findByRole("alert")).toHaveTextContent("Your workout didn't start.");
    log.mockRestore();
  });
});

describe("summaryLine", () => {
  it("pluralizes and adds the duration when finished", () => {
    expect(
      summaryLine({
        session: {} as never,
        exercise_ids: [],
        exercises: 1,
        sets: 2,
        volume_kg: 2514.4,
        duration_ms: 61_000,
      }),
    ).toBe("1 exercise · 2 sets · 2,514 kg · 1:01");
  });
});

describe("the laptop workout page", () => {
  it("has every exercise in one table, and logs a set with Enter", async () => {
    stubWideWindow();
    db = openDb(`workouts-route-test-${n++}`);
    await seedWorkout(db, new Date(2026, 11, 1, 9), { [BENCH_ID]: [[60, 8]] });
    await createWorkouts(db).start();
    const { user } = await renderAt("/gym/workout", { fresh: false });
    expect(await screen.findByText("Add your first exercise.")).toBeInTheDocument();
    expect(screen.getByText("Starts when you log a set.")).toBeInTheDocument();

    await addBench(user);
    expect(screen.getAllByRole("table")).toHaveLength(1);
    const bench = screen.getByRole("rowgroup", { name: BENCH });
    expect(within(bench).getByTestId("suggestion")).toHaveTextContent("Try 60 kg × 9");

    const reps = within(bench).getByLabelText(`${BENCH} set 1 reps`);
    await user.clear(reps);
    await user.keyboard("{Enter}"); // Nothing to log yet.
    expect(within(bench).queryByRole("button", { name: "Edit set 1" })).not.toBeInTheDocument();
    await user.type(reps, "9{Enter}");
    expect(await within(bench).findByRole("button", { name: "Edit set 1" })).toBeInTheDocument();
    expect(screen.getByRole("timer", { name: "Rest timer" })).toBeInTheDocument();
    // Ready for the next set without the mouse.
    expect(within(bench).getByLabelText(`${BENCH} set 2 reps`)).toHaveFocus();
    expect(screen.getByText(/1 exercise · 1 set · 540 kg/)).toBeInTheDocument();
  });

  it("rests as long as chosen for the exercise, also after a reload", async () => {
    globalThis.localStorage.clear();
    db = openDb(`workouts-route-test-${n++}`);
    await createWorkouts(db).start();
    const { user, view } = await renderAt("/gym/workout", { fresh: false });
    await addBench(user);
    await user.click(screen.getByRole("button", { name: `Rest 1:30 after ${BENCH}` }));
    await user.click(await screen.findByRole("radio", { name: "3:00" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.type(screen.getByLabelText(`${BENCH} set 1 reps`), "8{Enter}");
    expect(await screen.findByRole("timer", { name: "Rest timer" })).toHaveTextContent(/3:00|2:59/);
    view.unmount();

    await renderAt("/gym/workout", { fresh: false });
    const rest = await screen.findByRole("timer", { name: "Rest timer" });
    expect(rest).toHaveTextContent(/3:00|2:5/);
    // Off for everything: the next set starts no timer.
    await user.click(await screen.findByRole("button", { name: `Rest 3:00 after ${BENCH}` }));
    await user.click(await screen.findByLabelText("Same for every exercise"));
    await user.click(screen.getByRole("radio", { name: "Off" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    await user.click(screen.getByRole("button", { name: `Log ${BENCH} set 2` }));
    await screen.findByRole("button", { name: "Edit set 2" });
    expect(screen.queryByRole("timer", { name: "Rest timer" })).not.toBeInTheDocument();
    globalThis.localStorage.clear();
  });

  it("says which plates to load, for the gym's own bar and plates", async () => {
    globalThis.localStorage.clear();
    db = openDb(`workouts-route-test-${n++}`);
    await createWorkouts(db).start();
    const { user } = await renderAt("/gym/workout", { fresh: false });
    await addBench(user);
    const plates = (name: string) => screen.findByRole("button", { name });
    await plates("Plates for each side");
    const kg = screen.getByLabelText(`${BENCH} set 1 kg`);
    await user.type(kg, "15");
    await plates("Less than the 20 kg bar");
    await user.clear(kg);
    await user.type(kg, "20");
    await plates("Just the bar");
    await user.clear(kg);
    await user.type(kg, "70");
    await user.click(await plates("Plates each side: 25"));
    await user.click(await screen.findByRole("checkbox", { name: "25" }));
    await user.click(screen.getByRole("radio", { name: "10" }));
    await user.click(screen.getByRole("checkbox", { name: "10" }));
    await user.click(screen.getByRole("checkbox", { name: "2.5" }));
    await user.click(screen.getByRole("checkbox", { name: "5" }));
    await user.click(screen.getByRole("button", { name: "Done" }));
    // 30 on each side of a 10 kg bar, without 25s, 10s and 5s.
    await plates("Plates each side: 15 + 15");
    await user.clear(kg);
    await user.type(kg, "71");
    await plates("Plates each side: 15 + 15, makes 70 kg");
    globalThis.localStorage.clear();
  });

  it("logs a double tap on ✓ once", async () => {
    db = openDb(`workouts-route-test-${n++}`);
    await createWorkouts(db).start();
    const { user } = await renderAt("/gym/workout", { fresh: false });
    await addBench(user);
    await user.type(screen.getByLabelText(`${BENCH} set 1 kg`), "60");
    await user.type(screen.getByLabelText(`${BENCH} set 1 reps`), "8");
    const tick = screen.getByRole("button", { name: `Log ${BENCH} set 1` });
    act(() => {
      tick.click();
      tick.click();
    });
    await screen.findByRole("button", { name: "Edit set 1" });
    expect(await db.workout_set.count()).toBe(1);
  });

  it("logs a held-down Enter once", async () => {
    stubWideWindow();
    db = openDb(`workouts-route-test-${n++}`);
    await createWorkouts(db).start();
    const { user } = await renderAt("/gym/workout", { fresh: false });
    await addBench(user);
    await user.type(screen.getByLabelText(`${BENCH} set 1 kg`), "60");
    await user.type(screen.getByLabelText(`${BENCH} set 1 reps`), "8");
    await user.keyboard("{Enter>5/}");
    await screen.findByRole("button", { name: "Edit set 1" });
    expect(await db.workout_set.count()).toBe(1);
  });
});
