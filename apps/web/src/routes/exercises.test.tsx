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
import { Catalog, createChunkedBundle } from "@getfit/catalog";
import { sampleCatalog } from "@getfit/catalog/fixtures";
import { configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import { offlineFetch, serveBundle } from "../test/catalog-bundle.ts";
import { seedWorkout } from "../test/workouts.ts";
import { ExerciseProgress } from "./exercise-progress.tsx";
import {
  ExerciseDetailPage,
  ExerciseLibraryPage,
  NewExercisePage,
  type ExercisePageProps,
} from "./exercises.tsx";

configure({ asyncUtilTimeout: 4000 });
let db: GritleafDB;
let n = 0;
afterEach(async () => {
  await db.delete();
});

const BASE = "https://img.example.com/ex/";

/** Fixture catalog with an image base and a second (back) exercise. */
async function bundle() {
  const c = Catalog.parse(sampleCatalog());
  c.sources[0]!.assetBaseUrl = BASE;
  c.muscles.push({ id: "muscle:lats", name: "Lats", group: "back", views: ["back"] });
  c.exercises.push({
    ...c.exercises[0]!,
    id: "ex:pull-up",
    name: "Pull-up",
    aliases: [],
    mechanic: undefined,
    equipment: ["bodyweight"],
    level: "intermediate",
    primaryMuscles: ["muscle:lats"],
    secondaryMuscles: [],
    instructions: [],
    images: [],
    source: { source: "test-data", id: "pull-1" },
  });
  return createChunkedBundle([{ name: "core", lazy: false, catalog: c }], {
    version: 1,
    createdAt: new Date("2026-12-21T00:00:00Z"),
  });
}

/** Renders the exercise pages in a small router at `path`. */
async function renderAt(path: string, fetch?: typeof globalThis.fetch) {
  db = openDb(`exercises-test-${n++}`);
  const props: ExercisePageProps = { db, fetch: fetch ?? serveBundle(await bundle()).fetch };
  const root = createRootRoute({ component: () => <Outlet /> });
  const route = (p: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path: p, component });
  function Detail() {
    const { exerciseId = "" } = useParams({ strict: false });
    return <ExerciseDetailPage {...props} exerciseId={exerciseId} />;
  }
  const router = createRouter({
    routeTree: root.addChildren([
      route("/gym", () => <h1>Gym</h1>),
      route("/gym/exercises", () => <ExerciseLibraryPage {...props} />),
      route("/gym/exercises/new", () => <NewExercisePage {...props} />),
      route("/gym/exercises/$exerciseId", Detail),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router as never} />);
  return { router, user: userEvent.setup() };
}

const list = () => screen.findByRole("list", { name: "Exercises" });
const names = async () =>
  within(await list())
    .queryAllByRole("link")
    .map((a) => a.querySelector("span")!.firstChild!.textContent!.trim());

describe("ExerciseLibraryPage", () => {
  it("lists, searches and filters exercises", async () => {
    const { user } = await renderAt("/gym/exercises");
    await waitFor(async () => expect(await names()).toEqual(["Barbell Bench Press", "Pull-up"]));
    expect(screen.getByTestId("exercise-count")).toHaveTextContent("2 exercises");
    expect(within(await list()).getByText("Chest · Barbell · Beginner")).toBeInTheDocument();

    await user.type(screen.getByLabelText("Search exercises"), "flat bench");
    expect(await names()).toEqual(["Barbell Bench Press"]);
    expect(screen.getByTestId("exercise-count")).toHaveTextContent("1 exercise");
    await user.clear(screen.getByLabelText("Search exercises"));

    await user.selectOptions(screen.getByLabelText("Muscle"), "back");
    expect(await names()).toEqual(["Pull-up"]);
    await user.selectOptions(screen.getByLabelText("Muscle"), "");
    await user.selectOptions(screen.getByLabelText("Equipment"), "barbell");
    expect(await names()).toEqual(["Barbell Bench Press"]);
    await user.selectOptions(screen.getByLabelText("Level"), "expert");
    expect(await names()).toEqual([]);
    expect(screen.getByTestId("exercise-count")).toHaveTextContent("0 exercises");
  });

  it("opens an exercise from the list", async () => {
    const { user, router } = await renderAt("/gym/exercises");
    await user.click(await screen.findByRole("link", { name: /Pull-up/ }));
    expect(await screen.findByRole("heading", { level: 1, name: "Pull-up" })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/gym/exercises/ex%3Apull-up");
    expect(screen.getByText("No steps yet.")).toBeInTheDocument();
  });

  it("says so when the catalog isn't on the device", async () => {
    await renderAt("/gym/exercises", offlineFetch);
    expect(await screen.findByText(/not available offline yet/)).toHaveAttribute("role", "status");
  });
});

describe("ExerciseDetailPage", () => {
  it("shows the subtitle, muscle map, images and steps", async () => {
    await renderAt("/gym/exercises/ex:barbell-bench-press");
    await screen.findByRole("heading", { level: 1, name: "Barbell Bench Press" });
    expect(screen.getByTestId("exercise-subtitle")).toHaveTextContent(
      "Barbell · compound · beginner",
    );
    expect(within(screen.getByRole("list", { name: "Works" })).getByText("Pectorals"));
    const helpers = within(screen.getByRole("list", { name: "Helpers" }));
    expect(helpers.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      "Triceps",
      "Front deltoids",
    ]);
    expect(screen.getAllByRole("img", { name: /view/i }).length).toBeGreaterThanOrEqual(2);
    expect(screen.getByAltText("Barbell Bench Press, position 2")).toHaveAttribute(
      "src",
      `${BASE}barbell-bench-press/1.jpg`,
    );
    // Tailwind's preflight strips list markers; the steps must keep their numbers.
    expect(screen.getByRole("list", { name: "Steps" })).toHaveClass("list-decimal");
    const steps = within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem");
    expect(steps[1]).toHaveTextContent("Lower the bar to mid-chest.");
    expect(screen.queryByRole("button", { name: "Delete exercise" })).not.toBeInTheDocument();
  });

  it("adds a note, and changes it", async () => {
    const { user } = await renderAt("/gym/exercises/ex:barbell-bench-press");
    await user.click(await screen.findByRole("button", { name: "Add a note" }));
    await user.type(await screen.findByLabelText("Note"), "Seat on 4");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await user.click(await screen.findByRole("button", { name: "Edit note: Seat on 4" }));
    expect(await screen.findByLabelText("Note")).toHaveValue("Seat on 4");
  });

  it("says when an exercise isn't in the library", async () => {
    await renderAt("/gym/exercises/ex:nope");
    expect(await screen.findByText("That exercise isn't in the library.")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Exercise" })).toBeInTheDocument();
  });
});

describe("custom exercises", () => {
  it("says when one can't be saved or read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const { user, router } = await renderAt("/gym/exercises/new");
    await user.type(await screen.findByLabelText("Name"), "Bench dips");
    await user.selectOptions(screen.getByLabelText("Main muscle"), "muscle:triceps");
    db.close(); // Every read and write now fails.
    await user.click(screen.getByRole("button", { name: "Save exercise" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Your exercise wasn't saved.");
    await router.navigate({ to: "/gym/exercises/abc" as never });
    expect(await screen.findByText(/Couldn't load that exercise/)).toBeInTheDocument();
    log.mockRestore();
  });

  it("creates one, shows it in the list, and deletes it", async () => {
    const { user, router } = await renderAt("/gym/exercises");
    await user.click(await screen.findByRole("link", { name: "New exercise" }));
    await screen.findByRole("heading", { level: 1, name: "New exercise" });

    await user.click(await screen.findByRole("button", { name: "Save exercise" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Give it a name.");
    await user.type(screen.getByLabelText("Name"), "  Bench dips ");
    await user.click(screen.getByRole("button", { name: "Save exercise" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Choose the main muscle.");

    await user.selectOptions(screen.getByLabelText("Main muscle"), "muscle:triceps");
    expect(screen.queryByRole("checkbox", { name: "Triceps" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("checkbox", { name: "Pectorals" }));
    await user.click(screen.getByRole("checkbox", { name: "Lats" }));
    await user.click(screen.getByRole("checkbox", { name: "Lats" }));
    await user.selectOptions(screen.getByLabelText("Level"), "beginner");
    await user.type(screen.getByLabelText(/Steps/), "Sit on the bench.{enter}{enter}Dip.");
    await user.click(screen.getByRole("button", { name: "Save exercise" }));

    await screen.findByRole("heading", { level: 1, name: "Bench dips" });
    expect(screen.getByTestId("exercise-subtitle")).toHaveTextContent(
      "Bodyweight · beginner custom",
    );
    expect(within(screen.getByRole("list", { name: "Helpers" })).getByText("Pectorals"));
    expect(
      within(screen.getByRole("list", { name: "Steps" })).getAllByRole("listitem"),
    ).toHaveLength(2);
    const [row] = await createRepo(db, "custom_exercise").list();
    expect(row).toMatchObject({
      name: "Bench dips",
      equipment: ["bodyweight"],
      level: "beginner",
      primary_muscles: ["muscle:triceps"],
      secondary_muscles: ["muscle:pectorals"],
      instructions: ["Sit on the bench.", "Dip."],
    });
    expect(await db.outbox.count()).toBe(1);

    await user.click(screen.getByRole("link", { name: "Exercises" }));
    await waitFor(async () =>
      expect(await names()).toEqual(["Barbell Bench Press", "Bench dips", "Pull-up"]),
    );
    await user.click(screen.getByRole("link", { name: /Bench dips/ }));
    await user.click(await screen.findByRole("button", { name: "Delete exercise" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/gym/exercises"));
    await waitFor(async () => expect(await names()).toEqual(["Barbell Bench Press", "Pull-up"]));
  });

  it("can't be made while the catalog isn't on the device", async () => {
    await renderAt("/gym/exercises/new", offlineFetch);
    expect(await screen.findByText(/not available offline yet/)).toHaveAttribute("role", "status");
  });
});

describe("ExerciseProgress", () => {
  const show = () =>
    render(<ExerciseProgress db={db} exerciseId="bench" now={() => new Date(2026, 11, 25)} />);

  it("shows the best set, the estimated 1RM and a chart for each measure", async () => {
    db = openDb(`exercises-test-${n++}`);
    await seedWorkout(db, new Date(2026, 11, 3, 9), { bench: [[60, 10]] });
    await seedWorkout(db, new Date(2026, 11, 10, 9), {
      bench: [
        [70, 5],
        [60, 10],
      ],
    });
    const user = userEvent.setup();
    show();
    const section = await screen.findByRole("region", { name: "Your progress" });
    expect(within(section).getByText("Best set").parentElement).toHaveTextContent("70 kg × 5");
    expect(within(section).getByText("Estimated 1-rep max").parentElement).toHaveTextContent(
      "82 kg",
    );
    expect(within(section).getByRole("slider", { name: "1RM chart" })).toBeInTheDocument();
    await user.click(within(section).getByRole("radio", { name: "Volume" }));
    expect(within(section).getByTestId("chart-readout")).toHaveTextContent("10 Dec 950 kg");
    const days = within(section).getByRole("list", { name: "Latest days" });
    expect(within(days).getAllByRole("listitem")[0]).toHaveTextContent(
      "10 Dec 2 sets · 950 kg 70 kg × 5",
    );
  });

  it("shows reps for an exercise without weight", async () => {
    db = openDb(`exercises-test-${n++}`);
    await seedWorkout(db, new Date(2026, 11, 3, 9), { bench: [[0, 12]] });
    show();
    expect(await screen.findByRole("slider", { name: "Reps chart" })).toBeInTheDocument();
    expect(screen.queryByText("Estimated 1-rep max")).not.toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Chart" })).not.toBeInTheDocument();
  });

  it("says when the workouts can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db = openDb(`exercises-test-${n++}`);
    db.close();
    show();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your progress");
    vi.restoreAllMocks();
  });
});
