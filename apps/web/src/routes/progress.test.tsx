import "fake-indexeddb/auto";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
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
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBody } from "../data/body.ts";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import { offlineFetch, fixtureBundle, serveBundle } from "../test/catalog-bundle.ts";
import { stubWideWindow } from "../test/wide.ts";
import { seedWorkout } from "../test/workouts.ts";
import { ProgressPage } from "./progress.tsx";

configure({ asyncUtilTimeout: 4000 });
let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`progress-route-test-${n++}`);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await db.delete();
});

const TODAY = "2026-12-25";
function setup(fetch = offlineFetch) {
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <ProgressPage db={db} fetch={fetch} now={() => new Date(2026, 11, 25, 9)} />,
    }),
    history: createMemoryHistory({ initialEntries: ["/progress"] }),
  });
  render(<RouterProvider router={router as never} />);
  return userEvent.setup();
}
const card = (name: string) => screen.findByRole("group", { name });
const type = async (user: UserEvent, label: string, text: string) => {
  const box = screen.getByLabelText(label);
  await user.clear(box);
  if (text) await user.type(box, text);
};
const save = (user: UserEvent) => user.click(screen.getByRole("button", { name: "Save" }));
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

describe("weight", () => {
  it("logs a first weight, then shows the change by 7-day average", async () => {
    const user = setup();
    const weight = await card("Body weight");
    expect(within(weight).getByText(/a few times a week/)).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Time range" })).not.toBeInTheDocument();
    await user.click(within(weight).getByRole("button", { name: "Log weight" }));
    await screen.findByRole("dialog");
    await save(user);
    expect(screen.getByRole("alert")).toHaveTextContent("Enter your weight.");
    await type(user, "Weight (kg)", "771");
    await save(user);
    expect(screen.getByRole("alert")).toHaveTextContent("from 30 to 300 kg");
    await type(user, "Weight (kg)", "77,1");
    await save(user);
    await closed();
    expect(within(weight).getByText("Logged 25 Dec")).toBeInTheDocument();

    // An earlier day.
    await user.click(within(weight).getByRole("button", { name: "Log weight" }));
    await screen.findByRole("dialog");
    expect(screen.getByLabelText("Weight (kg)")).toHaveValue("77.1");
    fireEvent.change(screen.getByLabelText("Date"), { target: { value: "2026-12-01" } });
    expect(screen.getByLabelText("Weight (kg)")).toHaveValue("");
    await type(user, "Weight (kg)", "78.4");
    await save(user);
    await closed();
    expect(within(weight).getByText("−1.3 kg since 1 Dec, by 7-day average")).toBeInTheDocument();
    expect(within(weight).getByRole("slider", { name: "Body weight chart" })).toBeInTheDocument();
  });

  it("filters by range", async () => {
    const body = createBody(db);
    await body.setWeight("2025-06-01", 90);
    await body.setWeight("2026-10-20", 80);
    const user = setup();
    const weight = await card("Body weight");
    expect(within(weight).getByText("Entries (1)")).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "Month" }));
    expect(within(weight).getByText(/Nothing logged in this time/)).toBeInTheDocument();
    await user.click(screen.getByRole("radio", { name: "All" }));
    expect(within(weight).getByText("Entries (2)")).toBeInTheDocument();
    expect(within(weight).getByText(/−10 kg since 1 Jun 2025/)).toBeInTheDocument();
  });

  it("keeps the range, and has it once, when a laptop's window gets narrow", async () => {
    await createBody(db).setWeight("2026-10-20", 80);
    const resize = stubWideWindow();
    const user = setup();
    const weight = await card("Body weight");
    await user.click(screen.getByRole("radio", { name: "Month" }));
    expect(within(weight).getByText(/Nothing logged in this time/)).toBeInTheDocument();
    act(() => resize(false));
    expect(screen.getByRole("radio", { name: "Month" })).toBeChecked();
    expect(within(weight).getByText(/Nothing logged in this time/)).toBeInTheDocument();
  });

  it("changes and removes a day from the list", async () => {
    const body = createBody(db);
    await body.setWeight(TODAY, 77);
    await body.setWeight("2026-12-24", 77);
    const user = setup();
    const weight = await card("Body weight");
    expect(within(weight).getByText(/^No change since 24 Dec/)).toBeInTheDocument();
    await user.click(within(weight).getByText("Entries (2)"));
    await user.click(await within(weight).findByRole("button", { name: /24 Dec.*edit/ }));
    await type(user, "Weight (kg)", "76");
    await save(user);
    await closed();
    await user.click(within(weight).getByRole("button", { name: /24 Dec.*76 kg/ }));
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    await closed();
    expect((await body.load()).weight).toEqual([{ date: TODAY, value: 77 }]);
  });

  it("uses pounds, and re-saving doesn't shift the stored weight", async () => {
    await createRepo(db, "profile").add({ units: "imperial" });
    await createBody(db).setWeight(TODAY, 77.13);
    const user = setup();
    const weight = await card("Body weight");
    expect(within(weight).getByText("170", { selector: "strong" })).toBeInTheDocument();
    await user.click(within(weight).getByRole("button", { name: "Log weight" }));
    expect(await screen.findByLabelText("Weight (lb)")).toHaveValue("170");
    await save(user);
    await closed();
    expect((await createBody(db).load()).weight[0]!.value).toBe(77.13);
  });
});

describe("measurements", () => {
  it("logs several at once and switches between their charts", async () => {
    const user = setup();
    const card_ = await card("Measurements");
    await user.click(within(card_).getByRole("button", { name: "Log measurements" }));
    await screen.findByRole("dialog");
    await save(user);
    expect(screen.getByRole("alert")).toHaveTextContent("at least one");
    await type(user, "Waist (cm)", "82");
    await type(user, "Body fat (%)", "90");
    await save(user);
    expect(screen.getByRole("alert")).toHaveTextContent("Body fat should be from 2 to 70");
    await type(user, "Body fat (%)", "18.5");
    await save(user);
    await closed();
    expect(within(card_).getByRole("radio", { name: "Waist" })).toBeChecked();
    expect(within(card_).getByText("82", { selector: "strong" })).toBeInTheDocument();
    await user.click(within(card_).getByRole("radio", { name: "Body fat" }));
    expect(within(card_).getByText("18.5", { selector: "strong" })).toBeInTheDocument();
  });

  it("keeps what was typed when the date changes, and refuses the future", async () => {
    await createBody(db).setMeasurements("2026-12-20", { waist: 84, chest: 101 });
    const user = setup();
    await user.click(await screen.findByRole("button", { name: "Log measurements" }));
    await screen.findByRole("dialog");
    await type(user, "Waist (cm)", "83");
    const date = screen.getByLabelText("Date");
    fireEvent.change(date, { target: { value: "2026-12-20" } });
    expect(screen.getByLabelText("Waist (cm)")).toHaveValue("83");
    expect(screen.getByLabelText("Chest (cm)")).toHaveValue("101");
    fireEvent.change(date, { target: { value: "2026-12-26" } });
    expect(screen.getByLabelText("Chest (cm)")).toHaveValue("");
    await save(user);
    expect(screen.getByRole("alert")).toHaveTextContent("future");
  });
});

describe("training", () => {
  const BENCH = "ex:barbell-bench-press";
  const day = (d: number) => new Date(2026, 11, d, 9);

  it("points to the Gym before the first workout", async () => {
    setup();
    const training = await card("Training");
    expect(within(training).getByRole("link", { name: "Gym" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Best sets" })).not.toBeInTheDocument();
  });

  it("shows correct numbers for logged workouts, in the chosen range", async () => {
    await seedWorkout(db, day(5), {
      [BENCH]: [
        [40, 10, "W"],
        [60, 8],
        [60, 8],
        [60, 8],
      ],
    });
    await seedWorkout(db, day(22), {
      [BENCH]: [
        [65, 8],
        [65, 6],
      ],
      "ex:missing": [[10, 10]],
    });
    const user = setup(serveBundle(await fixtureBundle()).fetch);
    const training = await card("Training");
    const figure = (name: string) =>
      within(training).getByText(name).parentElement!.querySelector("dd")!.textContent;
    // 5–25 December is three weeks.
    expect([figure("Workouts"), figure("A week"), figure("Exercises")]).toEqual(["2", "0.7", "2"]);

    const muscles = await screen.findByRole("list", { name: "Sets by muscle" });
    const rows = () => within(muscles).getAllByRole("listitem");
    // 5 sets over 3 weeks; helpers count half.
    expect(rows()[0]).toHaveTextContent("Pectorals 1.7");
    expect(rows()[1]).toHaveTextContent("0.8");
    expect(screen.getByRole("img", { name: /^Front view\. Pectorals: 1\.7/ })).toBeInTheDocument();
    expect(screen.getByText(/1 set left out/)).toBeInTheDocument();

    const best = screen.getByRole("list", { name: "Best sets" });
    const [bench, missing] = within(best).getAllByRole("listitem");
    expect(bench).toHaveTextContent("Barbell Bench Press 60 →to 65 kg × 8");
    expect(within(bench!).getByRole("link")).toHaveAttribute(
      "href",
      expect.stringContaining("bench"),
    );
    expect(missing).toHaveTextContent("Unknown exercise 10 kg × 10");

    await user.click(screen.getByRole("radio", { name: "Week" }));
    expect(figure("Workouts")).toBe("1");
    expect(screen.getByRole("list", { name: "Sets by muscle" })).toHaveTextContent("Pectorals 2");
    expect(within(best).getAllByRole("listitem")[0]).toHaveTextContent(
      "Barbell Bench Press 65 kg × 8",
    );
  });

  it("lists muscles that got nothing, and a deleted custom exercise by name", async () => {
    const repo = createRepo(db, "custom_exercise");
    const row = await repo.add({
      name: "Neck curl",
      equipment: ["bodyweight"],
      primary_muscles: ["muscle:neck"],
      secondary_muscles: [],
      instructions: [],
    });
    await seedWorkout(db, day(24), {
      [row.id]: [
        [0, 12],
        [0, 10],
      ],
    });
    await seedWorkout(db, day(25), { [row.id]: [[0, 15]] });
    await repo.remove(row.id);
    setup(serveBundle(await fixtureBundle()).fetch);
    expect(await screen.findByTestId("missed-muscles")).toHaveTextContent(
      "Not trained: Front deltoids, Pectorals, Triceps",
    );
    const item = within(screen.getByRole("list", { name: "Best sets" })).getByRole("listitem");
    expect(item).toHaveTextContent("Neck curl × 12 →to 15 reps");
    expect(within(item).queryByRole("link")).not.toBeInTheDocument();
  });

  it("still shows workouts when the library was never downloaded", async () => {
    await seedWorkout(db, day(1), { [BENCH]: [[60, 8]] });
    const user = setup();
    expect(await screen.findByText(/Go online once/)).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Best sets" })).toHaveTextContent("60 kg × 8");
    await user.click(screen.getByRole("radio", { name: "Week" }));
    expect(screen.getByText("No workouts in this time. Try a longer one.")).toBeInTheDocument();
  });
});

describe("when the device storage fails", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  it("keeps the sheet and what was typed", async () => {
    const user = setup();
    await user.click(await screen.findByRole("button", { name: "Log weight" }));
    await screen.findByRole("dialog");
    db.weight_entry.hook("creating", () => {
      throw new Error("QuotaExceededError");
    });
    await type(user, "Weight (kg)", "77");
    await save(user);
    expect(await screen.findByRole("alert")).toHaveTextContent("wasn't saved");
    expect(screen.getByLabelText("Weight (kg)")).toHaveValue("77");
  });

  it("says when nothing can be read", async () => {
    db.close();
    setup();
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your progress");
  });
});

describe("Apple Health", () => {
  const seed = (days: Record<string, { steps?: number; resting_hr?: number }>) =>
    db.health_day.bulkPut(
      Object.entries(days).map(([date, numbers]) => ({
        id: date,
        user_id: "local",
        created_at: `${date}T10:00:00.000Z`,
        updated_at: `${date}T10:00:00.000Z`,
        deleted: false,
        date,
        ...numbers,
      })),
    );

  it("isn't there until something came", async () => {
    setup();
    await card("Body weight");
    expect(screen.queryByRole("group", { name: "Apple Health" })).not.toBeInTheDocument();
  });

  it("shows today, and averages without today because it isn't over", async () => {
    await seed({
      "2026-12-23": { steps: 8000, resting_hr: 62 },
      "2026-12-24": { steps: 12000, resting_hr: 60 },
      [TODAY]: { steps: 1500 },
    });
    const user = setup();
    const health = await card("Apple Health");
    expect(health).toHaveTextContent("1,500 stepsToday · 10,000 steps on an average day");
    expect(within(health).getByTestId("chart-readout")).toHaveTextContent(
      "Today 1,500 steps · 7-day average 10,000 steps",
    );
    expect(within(health).getByText("5k")).toBeInTheDocument();

    // Only the numbers that came can be chosen.
    const names = within(health).getAllByRole("radio");
    expect(names.map((r) => r.textContent)).toEqual(["Steps", "Resting heart rate"]);
    await user.click(names[1]!);
    expect(health).toHaveTextContent("60 bpm24 Dec · 61 bpm on an average day");
  });

  it("has one number on the first day, with no choice to make", async () => {
    await seed({ [TODAY]: { steps: 1500 } });
    setup();
    const health = await card("Apple Health");
    expect(health).toHaveTextContent("1,500 stepsToday");
    expect(health).not.toHaveTextContent("average day");
    expect(within(health).queryByRole("radio")).not.toBeInTheDocument();
  });

  it("says so when the chosen time has nothing", async () => {
    await seed({ "2026-10-20": { steps: 8000 } });
    const user = setup();
    const health = await card("Apple Health");
    await user.click(screen.getByRole("radio", { name: "Week" }));
    expect(within(health).getByText(/Nothing came in this time/)).toBeInTheDocument();
  });
});

describe("Eaten and burned", () => {
  const at = `${TODAY}T01:00:00.000Z`;
  const base = { user_id: "local", created_at: at, updated_at: at, deleted: false };
  const active = (days: Record<string, number>) =>
    db.health_day.bulkPut(
      Object.entries(days).map(([date, active_kcal]) => ({ ...base, id: date, date, active_kcal })),
    );
  const eat = (date: string, kcal: number, deleted = false) =>
    db.food_log.put({
      ...base,
      id: `${date}-${kcal}`,
      deleted,
      date,
      meal: "Lunch",
      food_id: "f1",
      name: "Rice",
      grams: 100,
      nutrition: { kcal, protein_g: 0, carbs_g: 0, fat_g: 0 },
    });
  /** 10 × 80 + 6.25 × 180 − 5 × 30 + 5 = 1,780 kcal at rest. */
  const person = async () => {
    const basics = { sex: "male", birth_date: "1996-01-01", height_cm: 180 } as const;
    await db.profile.put({ ...base, id: "p1", ...basics });
    await db.weight_entry.put({ ...base, id: "w1", date: "2026-12-01", weight_kg: 80 });
  };
  const rows = (energy: HTMLElement) =>
    within(energy)
      .getAllByRole("row")
      .map((row) => [...row.children].map((cell) => cell.textContent));

  it("isn't there without active energy", async () => {
    await person();
    await eat("2026-12-24", 2000);
    setup();
    await card("Body weight");
    expect(screen.queryByRole("group", { name: "Eaten and burned" })).not.toBeInTheDocument();
  });

  it("compares full days, newest first, without today and removed food", async () => {
    await person();
    await active({ "2026-12-23": 420, "2026-12-24": 220, [TODAY]: 100 });
    await eat("2026-12-23", 1800);
    await eat("2026-12-23", 500, true);
    await eat("2026-12-24", 2100);
    await eat(TODAY, 300);
    setup();
    const energy = await card("Eaten and burned");
    expect(energy).toHaveTextContent(
      "You ate 150 kcal less than you burnedOn an average day, from 2 days",
    );
    expect(rows(energy)).toEqual([
      ["kcal", "Eaten", "Burned", "Difference"],
      ["Average", "1,950", "2,100", "−150"],
      ["24 Dec", "2,100", "2,000", "+100"],
      ["23 Dec", "1,800", "2,200", "−400"],
    ]);
  });

  it("has no average for a single day, and says when both are equal", async () => {
    await person();
    await active({ "2026-12-24": 220 });
    await eat("2026-12-24", 2000);
    setup();
    const energy = await card("Eaten and burned");
    expect(energy).toHaveTextContent("You ate as much as you burnedOn one day");
    expect(rows(energy).slice(1)).toEqual([["24 Dec", "2,000", "2,000", "0"]]);
  });

  it("asks for the basics, and for food", async () => {
    await active({ "2026-12-24": 220 });
    setup();
    const energy = await card("Eaten and burned");
    expect(within(energy).getByRole("link", { name: "your profile" })).toHaveAttribute(
      "href",
      "/profile",
    );
    cleanup();
    await person();
    setup();
    expect(await card("Eaten and burned")).toHaveTextContent(/Log what you eat/);
  });
});

describe("Streaks", () => {
  const eat = (date: string, deleted = false) =>
    db.food_log.put({
      id: date,
      user_id: "local",
      created_at: `${date}T08:00:00.000Z`,
      updated_at: `${date}T08:00:00.000Z`,
      deleted,
      date,
      meal: "Breakfast",
      food_id: "f1",
      name: "Puttu",
      grams: 100,
      nutrition: { kcal: 200, protein_g: 4, carbs_g: 40, fat_g: 2 },
    });
  const train = (day: number) =>
    seedWorkout(db, new Date(2026, 11, day, 9), { "ex:test-press": [[40, 8]] });
  const tile = async (name: string) => within(await card("Streaks")).getByText(name).parentElement!;

  it("isn't there before the first food or workout", async () => {
    setup();
    await card("Body weight");
    expect(screen.queryByRole("group", { name: "Streaks" })).not.toBeInTheDocument();
  });

  it("counts days of food and weeks of training", async () => {
    await Promise.all(["2026-12-23", "2026-12-24", "2026-12-25"].map((d) => eat(d)));
    await train(16);
    setup();
    const food = await tile("Food logged");
    expect(food).toHaveTextContent("3 days in a row");
    expect(food).toHaveTextContent("Your longest yet");
    expect(food).not.toHaveTextContent("to keep it");
    // Last week's workout holds until this week is over.
    const trained = await tile("Trained");
    expect(trained).toHaveTextContent("1 week in a row");
    expect(trained).toHaveTextContent("Train this week to keep it.");
    expect(trained).not.toHaveTextContent(/longest/i);
  });

  it("shows the longest once a streak is over, without removed food", async () => {
    await Promise.all([eat("2026-12-20"), eat("2026-12-21"), eat("2026-12-24", true)]);
    setup();
    const food = await tile("Food logged");
    expect(food).toHaveTextContent("0 days in a row");
    expect(food).toHaveTextContent("Log food today to start.");
    expect(food).toHaveTextContent("Longest: 2 days");
    expect(await tile("Trained")).toHaveTextContent("Train this week to start.");
  });
});

describe("Food", () => {
  const at = `${TODAY}T01:00:00.000Z`;
  const base = { user_id: "local", created_at: at, updated_at: at, deleted: false };
  const eat = (date: string, kcal: number, protein_g: number) =>
    db.food_log.put({
      ...base,
      id: date,
      date,
      meal: "Lunch",
      food_id: "f1",
      name: "Rice",
      grams: 100,
      nutrition: { kcal, protein_g, carbs_g: 0, fat_g: 0 },
    });
  const goals = { kcal: 2000, protein_g: 93, carbs_g: 234, fat_g: 48 };

  it("points to the diary before the first food", async () => {
    setup();
    expect(within(await card("Food")).getByRole("link", { name: "Food" })).toHaveAttribute(
      "href",
      "/food",
    );
  });

  it("averages full days against the goal, for each number and time", async () => {
    await db.profile.put({ ...base, id: "p1", macro_targets: goals });
    await eat("2026-11-01", 3000, 30);
    await eat("2026-12-23", 1800, 80);
    await eat("2026-12-24", 2100, 101);
    await eat(TODAY, 100, 1);
    const user = setup();
    const food = await card("Food");
    expect(food).toHaveTextContent("2,300 kcal a day · goal 2,000");
    expect(food).toHaveTextContent("Average of 3 days with food logged, not counting today.");
    expect(within(food).getByText("Goal 2,000 kcal")).toBeInTheDocument();
    const chart = within(food).getByRole("slider", { name: "Calories chart" });
    expect(chart).toHaveAttribute("aria-valuetext", "24 Dec: 2,100 kcal, 7-day average 1,950 kcal");

    await user.click(screen.getByRole("radio", { name: "Month" }));
    expect(food).toHaveTextContent("1,950 kcal a day");
    await user.click(within(food).getByRole("radio", { name: "Protein" }));
    expect(food).toHaveTextContent("91 g a day · goal 93");
    // The targets have no fibre here.
    await user.click(within(food).getByRole("radio", { name: "Fibre" }));
    expect(food).toHaveTextContent("0 g a day");
    expect(food).not.toHaveTextContent(/goal/i);
  });

  it("waits for the first full day", async () => {
    await eat(TODAY, 500, 10);
    setup();
    expect(await card("Food")).toHaveTextContent("Today counts from tomorrow.");
  });
});
