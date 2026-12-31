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
import { configure, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import { readTemplate, templateLink } from "../data/share-template.ts";
import { createTemplates } from "../data/templates.ts";
import { createWorkouts } from "../data/workouts.ts";
import { fixtureBundle, serveBundle } from "../test/catalog-bundle.ts";
import { GymHomePage } from "./gym-home.tsx";
import { GymModePage } from "./gym-mode.tsx";
import { seedWorkout } from "../test/workouts.ts";
import { ReadyTemplatesPage } from "./ready-templates.tsx";
import { SharedTemplatePage } from "./shared-template.tsx";
import { TemplateEditorPage } from "./templates.tsx";
import { WorkoutDetailPage } from "./workout-detail.tsx";
import { WorkoutPage } from "./workouts.tsx";

configure({ asyncUtilTimeout: 4000 });
let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`templates-route-test-${n++}`);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

const BENCH = "Barbell Bench Press";
const BENCH_ID = "ex:barbell-bench-press";

async function renderAt(path: string, fetch?: typeof globalThis.fetch) {
  const props = { db, fetch: fetch ?? serveBundle(await fixtureBundle()).fetch };
  const root = createRootRoute({ component: () => <Outlet /> });
  const route = (p: string, component: () => React.ReactNode) =>
    createRoute({ getParentRoute: () => root, path: p, component });
  function Edit() {
    const { templateId = "" } = useParams({ strict: false });
    return <TemplateEditorPage {...props} templateId={templateId} />;
  }
  function Detail() {
    const { sessionId = "" } = useParams({ strict: false });
    return <WorkoutDetailPage {...props} sessionId={sessionId} />;
  }
  const router = createRouter({
    routeTree: root.addChildren([
      route("/gym", () => <GymHomePage {...props} />),
      route("/gym/exercises", () => null),
      route("/gym/workout", () => <WorkoutPage {...props} />),
      route("/gym/mode", () => <GymModePage {...props} wakeLock="on" />),
      route("/gym/workouts/$sessionId", Detail),
      route("/gym/templates/new", () => <TemplateEditorPage {...props} />),
      route("/gym/templates/shared", () => <SharedTemplatePage {...props} />),
      route("/gym/templates/ready", () => <ReadyTemplatesPage {...props} />),
      route("/gym/templates/$templateId", Edit),
    ]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router as never} />);
  return { router, user: userEvent.setup() };
}

const ownExercise = (name: string) =>
  createRepo(db, "custom_exercise").add({
    name,
    equipment: ["bodyweight"],
    primary_muscles: [],
    secondary_muscles: [],
    instructions: [],
  });

async function pickBench(user: ReturnType<typeof userEvent.setup>) {
  await user.click(await screen.findByRole("button", { name: "+ Exercise" }));
  const list = await screen.findByRole("list", { name: "Exercises to add" });
  await user.click(within(list).getByRole("button", { name: /^Barbell Bench Press/ }));
}
const save = () => screen.getByRole("button", { name: "Save template" });

describe("templates", () => {
  it("creates a template and starts a workout from it", async () => {
    const { user, router } = await renderAt("/gym");
    expect(await screen.findByText("No templates yet.")).toBeInTheDocument();
    await user.click(screen.getByRole("link", { name: "New template" }));

    // Says what's missing, one thing at a time.
    await user.click(await screen.findByRole("button", { name: "Save template" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Give it a name.");
    await user.type(screen.getByLabelText("Name"), "Push day");
    await user.click(save());
    expect(screen.getByRole("alert")).toHaveTextContent("Add at least one exercise.");

    await pickBench(user);
    await pickBench(user); // Picking it again doesn't add it twice.
    const sets = await screen.findByLabelText(`sets for ${BENCH}`);
    expect(sets).toHaveValue("3");
    await user.clear(sets);
    await user.click(save());
    expect(screen.getByRole("alert")).toHaveTextContent("Sets must be");
    await user.type(sets, "4");
    await user.clear(screen.getByLabelText(`reps for ${BENCH}`));
    await user.type(screen.getByLabelText(`reps for ${BENCH}`), "6");
    await user.click(save());

    const list = await screen.findByRole("list", { name: "Templates" });
    expect(within(list).getByText("1 exercise · 4 sets")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Start Push day" }));
    expect(await screen.findByRole("heading", { level: 2, name: BENCH })).toBeInTheDocument();
    expect(router.state.location.pathname).toBe("/gym/workout");
    expect(screen.getByText("Target: 4 sets of 6")).toBeInTheDocument();
    expect(screen.getByLabelText(`${BENCH} set 1 reps`)).toHaveValue("6");
  });

  it("reorders, removes and saves changes", async () => {
    const dips = await ownExercise("Dips");
    const t = await createTemplates(db).save({
      name: "Push day",
      exercises: [
        { exercise_id: BENCH_ID, sets: 3, reps: 8 },
        { exercise_id: dips.id, sets: 2, reps: 12 },
      ],
    });
    const { user, router } = await renderAt(`/gym/templates/${t.id}`);
    await screen.findByLabelText(`sets for ${BENCH}`);
    await screen.findByLabelText("sets for Dips");
    const names = () =>
      within(screen.getByRole("list", { name: "Template exercises" }))
        .getAllByRole("listitem")
        .map((li) => li.firstChild?.textContent);
    expect(screen.getByRole("button", { name: `Move ${BENCH} up` })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Move Dips down" })).toBeDisabled();
    await user.click(screen.getByRole("button", { name: "Move Dips up" }));
    expect(names()).toEqual(["Dips", BENCH]);
    await user.click(screen.getByRole("button", { name: "Move Dips down" }));
    expect(names()).toEqual([BENCH, "Dips"]);
    await user.click(screen.getByRole("button", { name: `Remove ${BENCH}` }));
    await user.click(save());
    await waitFor(() => expect(router.state.location.pathname).toBe("/gym"));
    expect((await createTemplates(db).get(t.id))?.exercises).toEqual([
      { exercise_id: dips.id, sets: 2, reps: 12 },
    ]);
  });

  it("asks before deleting", async () => {
    const t = await createTemplates(db).save({
      name: "Push day",
      exercises: [{ exercise_id: BENCH_ID, sets: 3, reps: 8 }],
    });
    const { user } = await renderAt(`/gym/templates/${t.id}`);
    await user.click(await screen.findByRole("button", { name: "Delete template" }));
    await user.click(await screen.findByRole("button", { name: "Keep" }));
    expect(await createTemplates(db).get(t.id)).toBeDefined();
    await user.click(screen.getByRole("button", { name: "Delete template" }));
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    expect(await screen.findByText("No templates yet.")).toBeInTheDocument();
    expect(await createTemplates(db).get(t.id)).toBeUndefined();
  });

  it("adds ready-made templates, and shows what's in them", async () => {
    const { user } = await renderAt("/gym");
    await user.click(await screen.findByRole("link", { name: "Ready-made templates" }));
    const push = await screen.findByRole("group", { name: "Push" });
    expect(within(push).getAllByRole("listitem")[0]).toHaveTextContent(
      "Barbell bench press medium grip3 × 8",
    );
    await user.click(within(push).getByRole("button", { name: "Add to my templates" }));
    expect(await within(push).findByRole("button", { name: "In your templates" })).toBeDisabled();
    const pull = screen.getByRole("group", { name: "Pull" });
    await user.click(within(pull).getByRole("button", { name: "Add to my templates" }));
    await within(pull).findByRole("button", { name: "In your templates" });

    await user.click(screen.getByRole("link", { name: "Gym" }));
    const list = await screen.findByRole("list", { name: "Templates" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);
    expect(within(list).getByText(/^Barbell bench press medium grip, Dumbbell/)).toBeVisible();

    // It says so on the next visit too.
    await user.click(screen.getByRole("link", { name: "New template" }));
    await user.click(await screen.findByRole("link", { name: "Use a ready-made one" }));
    await waitFor(() =>
      expect(screen.getAllByRole("button", { name: "In your templates" })).toHaveLength(2),
    );
  });

  it("says when a ready-made template isn't added", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { user } = await renderAt("/gym/templates/ready");
    const push = await screen.findByRole("group", { name: "Push" });
    vi.spyOn(db.outbox, "add").mockRejectedValue(new Error("disk full"));
    await user.click(within(push).getByRole("button", { name: "Add to my templates" }));
    expect(await within(push).findByRole("alert")).toHaveTextContent("The template wasn't added.");
    expect(within(push).getByRole("button", { name: "Add to my templates" })).toBeEnabled();
  });

  it("names the exercises of past workouts, own and deleted ones too", async () => {
    const dips = await ownExercise("Ring dips");
    await seedWorkout(db, new Date(2026, 11, 20, 18), {
      [BENCH_ID]: [[60, 8]],
      [dips.id]: [[0, 9]],
    });
    await createRepo(db, "custom_exercise").remove(dips.id);
    await renderAt("/gym");
    const history = await screen.findByRole("list", { name: "Workout history" });
    expect(within(history).getByText("Barbell bench press, Ring dips")).toBeVisible();
  });

  it("saves a finished workout as a template", async () => {
    const w = createWorkouts(db);
    const s = await w.start();
    for (const reps of [8, 8, 6])
      await w.logSet(s.id, { exercise_id: BENCH_ID, weight_kg: 60, reps, set_type: "working" });
    await w.finish(s.id);
    const { user, router } = await renderAt(`/gym/workouts/${s.id}`);
    await user.click(await screen.findByRole("button", { name: "Save as template" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByRole("button", { name: "Save template" })).toBeDisabled();
    await user.type(within(dialog).getByLabelText("Template name"), "Bench only");
    await user.click(within(dialog).getByRole("button", { name: "Save template" }));
    expect(await screen.findByLabelText("Name")).toHaveValue("Bench only");
    expect(router.state.location.pathname).toMatch(/^\/gym\/templates\//);
    expect(await screen.findByLabelText(/^sets for/)).toHaveValue("3");
    expect(screen.getByLabelText(/^reps for/)).toHaveValue("8");
  });

  it("shows the target in Gym mode and prefills its reps", async () => {
    const dips = await ownExercise("Dips");
    const t = await createTemplates(db).save({
      name: "Push day",
      exercises: [
        { exercise_id: BENCH_ID, sets: 3, reps: 8 },
        { exercise_id: dips.id, sets: 1, reps: 12 },
      ],
    });
    await createWorkouts(db).start(t);
    await renderAt("/gym/mode");
    expect(await screen.findByText("Target: 3 sets of 8")).toBeInTheDocument();
    expect(screen.getByTestId("up-next")).toHaveTextContent("0 × 12");
    expect(screen.getByRole("button", { name: /Done · set 1/ })).toBeEnabled();
  });

  it("can't start a template while a workout is going", async () => {
    await createTemplates(db).save({
      name: "Push day",
      exercises: [{ exercise_id: BENCH_ID, sets: 3, reps: 8 }],
    });
    await createWorkouts(db).start();
    await renderAt("/gym");
    expect(await screen.findByRole("button", { name: "Start Push day" })).toBeDisabled();
    expect(screen.getByRole("link", { name: "Resume workout" })).toBeInTheDocument();
  });

  it("still names an exercise that was deleted", async () => {
    const own = await createRepo(db, "custom_exercise").add({
      name: "Towel row",
      equipment: [],
      primary_muscles: [],
      secondary_muscles: [],
      instructions: [],
    });
    const { id } = await createTemplates(db).save({
      name: "Pull day",
      exercises: [{ exercise_id: own.id, sets: 3, reps: 8 }],
    });
    await createRepo(db, "custom_exercise").remove(own.id);
    await renderAt(`/gym/templates/${id}`);
    expect(await screen.findByText("Towel row")).toBeInTheDocument();
  });

  it("says when a template isn't on this device", async () => {
    await renderAt("/gym/templates/nope");
    expect(await screen.findByText("That template isn't on this device.")).toBeInTheDocument();
  });
});

describe("when the device storage fails", () => {
  const breakTable = (table: { hook: (e: "creating", f: () => void) => void }) =>
    table.hook("creating", () => {
      throw new Error("QuotaExceededError");
    });

  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  it("keeps the template form open with an error", async () => {
    const { user, router } = await renderAt("/gym/templates/new");
    await user.type(await screen.findByLabelText("Name"), "Push day");
    await pickBench(user);
    breakTable(db.workout_template as never);
    await user.click(save());
    expect(await screen.findByRole("alert")).toHaveTextContent("The template wasn't saved.");
    expect(screen.getByLabelText("Name")).toHaveValue("Push day");
    expect(router.state.location.pathname).toBe("/gym/templates/new");
  });

  it("says a workout didn't start", async () => {
    breakTable(db.workout_session as never);
    const { user } = await renderAt("/gym");
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Start workout" })).toBeEnabled(),
    );
    await user.click(screen.getByRole("button", { name: "Start workout" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't start the workout.");
  });

  it("keeps an unsaved set in the logger and in Gym mode, ready to retry", async () => {
    const w = createWorkouts(db);
    const s = await w.start();
    await w.addExercise(s.id, BENCH_ID);
    breakTable(db.workout_set as never);
    const { user, router } = await renderAt("/gym/workout");
    await user.type(await screen.findByLabelText(`${BENCH} set 1 kg`), "60");
    await user.type(screen.getByLabelText(`${BENCH} set 1 reps`), "8");
    await user.click(screen.getByRole("button", { name: `Log ${BENCH} set 1` }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That set wasn't saved.");
    expect(screen.getByLabelText(`${BENCH} set 1 kg`)).toHaveValue("60");
    expect(screen.queryByRole("timer", { name: "Rest timer" })).not.toBeInTheDocument();

    await router.navigate({ to: "/gym/mode" as never });
    await user.click(await screen.findByRole("button", { name: "More reps" }));
    const done = screen.getByRole("button", { name: /Done · set 1/ });
    await user.click(done);
    expect(await screen.findByRole("alert")).toHaveTextContent("That set wasn't saved.");
    expect(done).toBeEnabled();
  });

  it("says when workouts or a template can't be read", async () => {
    db.close(); // Every read now fails.
    const { router } = await renderAt("/gym");
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your workouts.");
    await router.navigate({ to: "/gym/templates/abc" as never });
    expect(await screen.findByText(/Couldn't load that template/)).toBeInTheDocument();
  });
});

describe("sharing", () => {
  const push = () =>
    createTemplates(db).save({
      name: "Push day",
      exercises: [{ exercise_id: BENCH_ID, sets: 3, reps: 8 }],
    });
  const shared = (exercises = [{ exercise_id: BENCH_ID, sets: 3, reps: 8 }]) =>
    templateLink({ name: "Push day", exercises }, []);
  const shareWith = (share: unknown) => {
    Object.defineProperty(navigator, "share", { value: share, configurable: true });
  };
  afterEach(() => {
    Reflect.deleteProperty(navigator, "share");
  });

  it("shares what's on the screen with the phone's share sheet", async () => {
    const share = vi.fn<(data: ShareData) => Promise<void>>().mockResolvedValue();
    shareWith(share);
    const { user } = await renderAt(`/gym/templates/${(await push()).id}`);
    const reps = await screen.findByLabelText(/^reps for/i);
    await user.clear(reps);
    await user.click(screen.getByRole("button", { name: "Share" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Reps must be a whole number");
    expect(share).not.toHaveBeenCalled();

    await user.type(reps, "12");
    await user.click(screen.getByRole("button", { name: "Share" }));
    const { title, url } = share.mock.calls[0]![0];
    expect(title).toBe("Push day");
    expect(readTemplate(url!.split("#t=")[1]!)).toEqual({
      name: "Push day",
      exercises: [{ exercise: BENCH_ID, sets: 3, reps: 12 }],
    });
  });

  it("isn't an error when the share sheet is closed, but is when sharing fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const share = vi.fn().mockRejectedValueOnce(new DOMException("closed", "AbortError"));
    share.mockRejectedValueOnce(new Error("no"));
    shareWith(share);
    const { user } = await renderAt(`/gym/templates/${(await push()).id}`);
    const button = await screen.findByRole("button", { name: "Share" });
    await user.click(button);
    await waitFor(() => expect(button).toBeEnabled());
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    await user.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("The template wasn't shared.");
  });

  it("copies the link where there's no share sheet; a friend pastes it and adds it", async () => {
    const { user, router } = await renderAt(`/gym/templates/${(await push()).id}`);
    await user.click(await screen.findByRole("button", { name: "Share" }));
    expect(await screen.findByText(/^Link copied/)).toBeInTheDocument();
    const link = await navigator.clipboard.readText();

    await router.navigate({ to: "/gym/templates/new" });
    await user.click(await screen.findByRole("link", { name: "Add one from a friend" }));
    const box = await screen.findByLabelText("Link from a friend");
    await user.type(box, "hello");
    await user.click(screen.getByRole("button", { name: "Open" }));
    expect(screen.getByRole("alert")).toHaveTextContent("That isn't a whole template link.");
    await user.clear(box);
    await user.click(box);
    await user.paste(`Try this: ${link}`);
    await user.click(screen.getByRole("button", { name: "Open" }));

    const card = await screen.findByRole("group", { name: "Push day" });
    await waitFor(() => expect(card).toHaveTextContent(`${BENCH}3 × 8`));
    await user.click(within(card).getByRole("button", { name: "Add to my templates" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/gym"));
    expect((await createTemplates(db).list()).map((t) => t.name)).toEqual(["Push day", "Push day"]);
  });

  it("has readable names on a first visit, before the library is there", async () => {
    await renderAt(shared().replace(window.location.origin, ""), () => new Promise(() => {}));
    expect(await screen.findByRole("group", { name: "Push day" })).toHaveTextContent(
      "Barbell bench press3 × 8",
    );
  });

  it("says when a link is damaged", async () => {
    await renderAt("/gym/templates/shared#t=broken");
    expect(await screen.findByRole("alert")).toHaveTextContent("Ask your friend to share it again");
  });

  it("says when adding fails, and stays", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.workout_template.hook("creating", () => {
      throw new Error("full");
    });
    const { user } = await renderAt(shared().replace(window.location.origin, ""));
    await user.click(await screen.findByRole("button", { name: "Add to my templates" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("The template wasn't added.");
  });

  it("tells iPhones in Safari how to add it to the Home Screen app", async () => {
    vi.spyOn(navigator, "userAgent", "get").mockReturnValue("iPhone");
    const { user } = await renderAt(shared().replace(window.location.origin, ""));
    const hint = await screen.findByRole("group", { name: "Using the Home Screen app?" });
    await user.click(within(hint).getByRole("button", { name: "Copy link" }));
    expect(await within(hint).findByRole("button", { name: "Copied" })).toBeInTheDocument();
  });
});
