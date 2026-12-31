import "fake-indexeddb/auto";
import { fireEvent, act, configure, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createFoodLog } from "../data/food-log.ts";
import { createSavedMeals } from "../data/saved-meals.ts";
import { createSkips } from "../data/skips.ts";
import { offlineFetch } from "../test/catalog-bundle.ts";
import { addTargets, appam, renderFoodPages, TODAY, twoAppam } from "../test/food-pages.tsx";
import { stubWideWindow } from "../test/wide.ts";
import { stepAmount } from "./serving-sheet.tsx";

configure({ asyncUtilTimeout: 4000 });
let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`food-route-test-${n++}`);
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await db.delete();
});

const renderAt = (path: string, fetch?: typeof globalThis.fetch) =>
  renderFoodPages(db, path, fetch);
const withTargets = () => addTargets(db);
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

  it("skips a meal for the day, and undoes it", async () => {
    await withTargets();
    const { user } = await renderAt("/food");
    await user.click(await screen.findByRole("button", { name: "Skip Dinner" }));
    const dinner = await card("Dinner");
    expect(await within(dinner).findByText("Skipped")).toBeInTheDocument();
    expect(within(dinner).queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByTestId("day-total")).toHaveTextContent("0 of 400 kcal");
    // Nothing moves to another meal.
    expect(await card("Lunch")).toHaveTextContent("0 / 400");

    await user.click(within(dinner).getByRole("button", { name: "Undo skipping Dinner" }));
    expect(await within(dinner).findByText("Nothing yet")).toBeInTheDocument();
    expect(screen.getByTestId("day-total")).toHaveTextContent("0 of 1,000 kcal");
  });

  it("offers no skipping for a meal with food in it, or without a goal", async () => {
    await createFoodLog(db).logPlate(TODAY, "Lunch", [twoAppam]);
    await renderAt("/food");
    expect(within(await card("Dinner")).getByText("Nothing yet")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Skip/ })).not.toBeInTheDocument();
  });

  it("still shows a skipped meal that was removed since, and says when a skip fails", async () => {
    await withTargets();
    await createSkips(db).skip(TODAY, "Tea", 100);
    const { user } = await renderAt("/food");
    expect(await card("Tea")).toHaveTextContent("Skipped");
    expect(screen.getByTestId("day-total")).toHaveTextContent("of 900 kcal");
    vi.spyOn(console, "error").mockImplementation(() => {});
    db.skipped_meal.hook("creating", () => {
      throw new Error("disk full");
    });
    await user.click(screen.getByRole("button", { name: "Skip Lunch" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("wasn't saved");
  });

  it("adds a glass of water with one tap, and another amount or a goal in the sheet", async () => {
    await withTargets();
    const { user } = await renderAt("/food", offlineFetch);
    const total = () => screen.getByTestId("water-total");
    await user.dblClick(await screen.findByRole("button", { name: "+250 ml of water" }));
    await waitFor(() => expect(total()).toHaveTextContent("500 ml"));

    await user.click(screen.getByRole("button", { name: "Amounts and goal" }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Remove drink 1, 250 ml" }));
    expect(await within(sheet).findByText("250 ml so far.")).toBeInTheDocument();
    const amount = within(sheet).getByLabelText("Add (ml)");
    const goal = within(sheet).getByLabelText("Goal for a day (ml)");
    const save = within(sheet).getByRole("button", { name: "Save" });
    await user.type(amount, "9000");
    await user.click(save);
    expect(within(sheet).getByRole("alert")).toHaveTextContent("amount must be");
    await user.clear(amount);
    await user.type(amount, "750");
    await user.type(goal, "25");
    await user.click(save);
    expect(within(sheet).getByRole("alert")).toHaveTextContent("goal must be");
    await user.type(goal, "2500"); // Tapping a box selects what is in it.
    await user.click(save);
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    expect(total()).toHaveTextContent("1,000 / 2,500 ml");
    expect(screen.getByRole("progressbar", { name: "Water for the day" })).toHaveAttribute(
      "aria-valuetext",
      "1000 of 2500",
    );
    // One tap now adds what was drunk last.
    await user.click(screen.getByRole("button", { name: "+750 ml of water" }));
    await waitFor(() => expect(total()).toHaveTextContent("1,750 / 2,500 ml"));

    // An empty goal removes it.
    await user.click(screen.getByRole("button", { name: "Change" }));
    await user.clear(await screen.findByLabelText(/Goal for a day/));
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(total()).toHaveTextContent("1,750 ml"));
    expect(total()).not.toHaveTextContent("/");
  });

  it("says when water can't be read or saved", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { user } = await renderAt("/food", offlineFetch);
    db.water_log.hook("creating", () => {
      throw new Error("disk full");
    });
    await user.click(await screen.findByRole("button", { name: "+250 ml of water" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("wasn't saved");
    expect(screen.getByTestId("water-total")).toHaveTextContent("0 ml");
  });

  it("shows the food when only the water can't be read", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.spyOn(db.water_log, "where").mockImplementation(() => {
      throw new Error("broken");
    });
    await renderAt("/food", offlineFetch);
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn't load your water");
    expect(await card("Lunch")).toBeInTheDocument();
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

  it("moves an entry logged at the wrong meal or day", async () => {
    await createFoodLog(db).logPlate(TODAY, "Lunch", [twoAppam]);
    const { user } = await renderAt("/food", offlineFetch);
    await user.click(await screen.findByRole("button", { name: /Appam/ }));
    await user.selectOptions(await screen.findByLabelText("Meal"), "Dinner");
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(async () => expect(await card("Dinner")).toHaveTextContent("Appam"));
    expect(await card("Lunch")).not.toHaveTextContent("Appam");

    await user.click(screen.getByRole("button", { name: /Appam/ }));
    const day = await within(await screen.findByRole("dialog")).findByLabelText("Day");
    for (const bad of ["", "2026-12-26"]) {
      fireEvent.change(day, { target: { value: bad } });
      expect(screen.getByRole("alert")).toHaveTextContent("Choose a day up to today.");
      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    }
    fireEvent.change(day, { target: { value: "2026-12-24" } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => expect(screen.queryByText("Appam")).not.toBeInTheDocument());
    expect(await createFoodLog(db).day("2026-12-24")).toMatchObject([{ meal: "Dinner" }]);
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

  it("measures a day with a skipped meal against its lower goal", async () => {
    await withTargets();
    await createFoodLog(db).logPlate("2026-12-23", "Lunch", [twoAppam]);
    await createSkips(db).skip("2026-12-23", "Dinner", 600);
    await renderAt("/food/week");
    // 240 of 400, not of 1,000.
    expect(await screen.findByRole("progressbar", { name: /Wed 23/ })).toHaveAttribute(
      "aria-valuetext",
      "240 of 400",
    );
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

  it("on a laptop, shows the plate beside the list and logs from there", async () => {
    const resize = stubWideWindow();
    await createFoodLog(db).logPlate("2026-12-24", "Lunch", [twoAppam]);
    const { user, router } = await renderAt("/food/add?meal=Lunch", offlineFetch);
    const plate = await screen.findByRole("complementary", { name: "Your plate" });
    expect(within(plate).getByText(/Nothing yet/)).toBeInTheDocument();
    expect(within(plate).queryByRole("button", { name: /^Log to/ })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Copy yesterday's Lunch" }));
    expect(within(plate).getByRole("heading", { name: "1 item" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Review plate/ })).not.toBeInTheDocument();
    // Changing the amount and emptying the plate work from the panel.
    await user.click(within(plate).getByRole("button", { name: /Appam.*piece/ }));
    const sheet = await screen.findByRole("dialog", { name: "Appam" });
    await user.click(within(sheet).getByRole("radio", { name: "grams" }));
    await user.click(within(sheet).getByRole("button", { name: "Update plate" }));
    expect(within(plate).getByText("120 g")).toBeInTheDocument();
    await user.click(within(plate).getByRole("button", { name: "Remove Appam" }));
    expect(within(plate).getByText(/Nothing yet/)).toBeInTheDocument();

    // A narrower window keeps the plate, with the review instead of the panel.
    await user.click(screen.getByRole("button", { name: "Copy yesterday's Lunch" }));
    act(() => resize(false));
    expect(screen.getByRole("button", { name: /Review plate · 1 item/ })).toBeInTheDocument();
    act(() => resize(true));
    await user.click(screen.getByRole("button", { name: "Log to Lunch" }));
    await waitFor(() => expect(router.state.location.pathname).toBe("/food"));
    expect(await createFoodLog(db).day(TODAY)).toHaveLength(1);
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

describe("saved meals", () => {
  const egg = { food: { ...appam, id: "food:old:egg", name: "Egg curry" }, grams: 50 };
  const lunch = () => createFoodLog(db).logPlate("2026-12-24", "Lunch", [twoAppam, egg]);

  it("saves a plate as a meal and logs it again in one tap", async () => {
    await lunch();
    const { user } = await renderAt("/food/add?meal=Lunch", offlineFetch);
    await user.click(await screen.findByRole("button", { name: "Copy yesterday's Lunch" }));
    expect(screen.queryByRole("heading", { name: "Saved meals" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Review plate · 2 items/ }));
    await user.click(await screen.findByRole("button", { name: "Save as a meal" }));
    const name = screen.getByLabelText("Meal name");
    expect(name).toHaveValue("Appam + Egg curry");
    await user.clear(name);
    expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
    await user.type(name, "Usual lunch{Enter}");
    expect(await screen.findByRole("status")).toHaveTextContent('Saved as "Usual lunch"');
    await user.click(screen.getByRole("button", { name: "Close" }));

    // The meal's foods are all on the plate already; one tap takes them off, another adds them.
    const list = await screen.findByRole("list", { name: "Saved meals" });
    const toggle = within(list).getByRole("button", { name: "Usual lunch on plate" });
    expect(toggle).toHaveAttribute("aria-pressed", "true");
    await user.click(toggle);
    expect(screen.queryByRole("button", { name: /Review plate/ })).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText("Adding to"), "Dinner");
    await user.click(toggle);
    await user.click(screen.getByRole("button", { name: /Review plate · 2 items · 340 kcal/ }));
    await user.click(await screen.findByRole("button", { name: "Log to Dinner" }));
    await waitFor(async () => expect(await createFoodLog(db).day(TODAY)).toHaveLength(2));
  });

  it("changes a meal by saving it under the same name", async () => {
    await createSavedMeals(db).save("Usual lunch", [twoAppam, egg]);
    const { user } = await renderAt("/food/add?meal=Lunch", offlineFetch);
    await user.click(await screen.findByRole("button", { name: /^Usual lunch.*Appam, Egg/ }));
    const sheet = await screen.findByRole("dialog", { name: "Usual lunch" });
    expect(within(sheet).getByText("2 × piece · 120 g")).toBeInTheDocument();
    await user.click(within(sheet).getByRole("button", { name: "Add to plate" }));
    await user.click(screen.getByRole("button", { name: /Review plate/ }));
    await user.click(await screen.findByRole("button", { name: /Appam.*piece/ }));
    await user.click(await screen.findByRole("button", { name: "More" }));
    await user.click(screen.getByRole("button", { name: "Update plate" }));
    await user.click(await screen.findByRole("button", { name: "Save as a meal" }));
    expect(screen.getByLabelText("Meal name")).toHaveValue("Usual lunch");
    expect(screen.getByText(/Replaces your saved meal/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByRole("status");
    const meals = await createSavedMeals(db).list();
    expect(meals).toHaveLength(1);
    expect(meals[0]!.items[0]!.portion_count).toBe(2.5);
  });

  it("doesn't repeat the foods under a name that lists them", async () => {
    await createSavedMeals(db).save("Appam + Egg curry", [twoAppam, egg]);
    await renderAt("/food/add");
    const list = await screen.findByRole("list", { name: "Saved meals" });
    expect(within(list).getByRole("button", { name: "Appam + Egg curry" })).toBeInTheDocument();
    expect(within(list).queryByText("Appam, Egg curry")).not.toBeInTheDocument();
  });

  it("finds a meal by what's in it, and deletes it after asking", async () => {
    await createSavedMeals(db).save("Usual lunch", [twoAppam, egg]);
    const { user } = await renderAt("/food/add");
    await user.type(await screen.findByLabelText(/Search in English/), "egg");
    await user.click(await screen.findByRole("button", { name: /^Usual lunch.*Appam/ }));
    const sheet = await screen.findByRole("dialog");
    await user.click(within(sheet).getByRole("button", { name: "Delete" }));
    await user.click(within(sheet).getByRole("button", { name: "Keep" }));
    await user.click(within(sheet).getByRole("button", { name: "Delete" }));
    expect(sheet).toHaveTextContent("What you logged with it stays.");
    await user.click(within(sheet).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(screen.queryByRole("list", { name: "Saved meals" })).not.toBeInTheDocument(),
    );
    expect(await createSavedMeals(db).list()).toEqual([]);
  });
});

describe("when the device storage fails", () => {
  beforeEach(() => void vi.spyOn(console, "error").mockImplementation(() => {}));

  it("says when a meal can't be saved or deleted", async () => {
    await createSavedMeals(db).save("Tea", [twoAppam]);
    await createFoodLog(db).logPlate("2026-12-24", "Lunch", [
      twoAppam,
      { food: { ...appam, id: "food:old:egg", name: "Egg" }, grams: 50 },
    ]);
    const { user } = await renderAt("/food/add?meal=Lunch", offlineFetch);
    await user.click(await screen.findByRole("button", { name: /^Tea.*Appam/ }));
    const fail = () => {
      throw new Error("QuotaExceededError");
    };
    db.saved_meal.hook("creating", fail);
    db.saved_meal.hook("updating", fail);
    await user.click(await screen.findByRole("button", { name: "Delete" }));
    await user.click(screen.getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("wasn't deleted");
    await user.click(screen.getByRole("button", { name: "Close" }));

    await user.click(await screen.findByRole("button", { name: "Copy yesterday's Lunch" }));
    await user.click(screen.getByRole("button", { name: /Review plate/ }));
    await user.click(await screen.findByRole("button", { name: "Save as a meal" }));
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("The meal wasn't saved. Try again.")).toBeInTheDocument();
    expect(screen.getByLabelText("Meal name")).toHaveValue("Appam + Egg");
  });

  it("says when the saved meals can't be read, and still adds food", async () => {
    const table = db.table.bind(db);
    vi.spyOn(db, "table").mockImplementation(((name: string) =>
      name === "saved_meal"
        ? { filter: () => ({ toArray: () => Promise.reject(new Error("broken")) }) }
        : table(name)) as never);
    await renderAt("/food/add");
    expect(await screen.findByText(/Couldn't load your saved meals/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Search in English/)).toBeInTheDocument();
  });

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
