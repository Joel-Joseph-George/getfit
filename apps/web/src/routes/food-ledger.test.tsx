import "fake-indexeddb/auto";
import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createFoodLog } from "../data/food-log.ts";
import type { Meal } from "./food-common.tsx";
import { nextMeal } from "./food-ledger.tsx";
import { stubWideWindow } from "../test/wide.ts";
import { addTargets, appam, renderFoodPages, TODAY, twoAppam } from "../test/food-pages.tsx";

let db: GritleafDB;
let n = 0;
/** Resizes the pretend window. */
let resize: (wide: boolean) => void;

beforeEach(() => {
  db = openDb(`food-ledger-test-${n++}`);
  resize = stubWideWindow();
});
afterEach(async () => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await db.delete();
});

const meal = (name: string) => screen.findByRole("rowgroup", { name });

describe("the laptop diary", () => {
  it("shows the day as a table with totals, and changes an entry", async () => {
    await addTargets(db);
    const diary = createFoodLog(db);
    await diary.logPlate(TODAY, "Lunch", [twoAppam]);
    await diary.logPlate("2026-12-23", "Lunch", [twoAppam]);
    const { user } = await renderFoodPages(db, "/food");

    const lunch = await meal("Lunch");
    expect(within(lunch).getByRole("row", { name: /^Appam 2 × piece · 120 g 240/ })).toBeVisible();
    expect(screen.getByTestId("day-total")).toHaveTextContent("760 kcal left");
    const week = await screen.findByRole("list", { name: "Last 7 days" });
    expect(within(week).getAllByRole("link")).toHaveLength(7);
    expect(within(week).getByRole("link", { name: "Wed 23, 240 kcal" })).toHaveAttribute(
      "href",
      "/food?date=2026-12-23",
    );
    expect(within(week).getByRole("link", { name: "Thu 24, nothing logged" })).toBeVisible();

    // Closing the sheet by keyboard goes back to where it was opened.
    const edit = within(lunch).getByRole("button", { name: "Edit Appam" });
    edit.focus();
    await user.keyboard("{Enter}");
    await screen.findByRole("dialog");
    await user.keyboard("{Escape}");
    await waitFor(() => expect(edit).toHaveFocus());

    await user.click(edit);
    await user.click(await screen.findByRole("button", { name: "Remove" }));
    await waitFor(() => expect(screen.queryByText("Appam")).not.toBeInTheDocument());
    // The bars follow the change.
    expect(
      await within(week).findByRole("link", { name: "Fri 25, nothing logged" }),
    ).toBeInTheDocument();
  });

  it("opens Add food with the words typed, for the next meal", async () => {
    await addTargets(db);
    await createFoodLog(db).logPlate(TODAY, "Lunch", [twoAppam]);
    const { user, router } = await renderFoodPages(db, "/food");
    await user.type(await screen.findByLabelText(/Search in English/), " appam {enter}");
    await waitFor(() => expect(router.state.location.pathname).toBe("/food/add"));
    expect(await screen.findByLabelText(/Search in English/)).toHaveValue("appam");
    expect(screen.getByLabelText("Adding to")).toHaveValue("Dinner");
  });

  it("skips a meal, moves on to the next, and undoes it", async () => {
    await addTargets(db);
    const { user } = await renderFoodPages(db, "/food");
    await user.click(await screen.findByRole("button", { name: "Skip Lunch" }));
    const lunch = await meal("Lunch");
    expect(await within(lunch).findByText("Skipped")).toBeInTheDocument();
    expect(screen.getByTestId("day-total")).toHaveTextContent("0 of 600 kcal");
    await user.click(within(lunch).getByRole("button", { name: "Undo skipping Lunch" }));
    expect(await within(lunch).findByText("Nothing yet")).toBeInTheDocument();
  });

  it("goes back to cards when the window gets narrow", async () => {
    await addTargets(db);
    await renderFoodPages(db, "/food");
    await meal("Lunch");
    resize(false);
    expect(await screen.findByRole("group", { name: "Lunch" })).toBeInTheDocument();
    expect(screen.queryByRole("table")).not.toBeInTheDocument();
  });

  it("still shows the day when the last seven days can't be read", async () => {
    await addTargets(db);
    vi.spyOn(console, "error").mockImplementation(() => {});
    // One day is read from and to the same date; the seven days are not.
    const where = db.food_log.where.bind(db.food_log);
    vi.spyOn(db.food_log, "where").mockImplementation(((index: string) => {
      const clause = where(index);
      const between = clause.between.bind(clause);
      clause.between = (from, to, ...rest) => {
        if (from !== to) throw new Error("disk trouble");
        return between(from, to, ...rest);
      };
      return clause;
    }) as never);
    await renderFoodPages(db, "/food");
    await meal("Lunch");
    expect(await screen.findByText("Couldn't load the last 7 days.")).toBeInTheDocument();
  });
});

describe("nextMeal", () => {
  const m = (name: string, foods: number, open = true): Meal => ({
    name,
    logs: Array.from({ length: foods }, () => ({ name: appam.name }) as Meal["logs"][number]),
    ...(open ? { add: { meal: name } } : {}),
  });
  it("is the first empty meal after the last one with food", () => {
    expect(nextMeal([m("Breakfast", 0), m("Lunch", 1), m("Dinner", 0)])).toBe("Dinner");
    expect(nextMeal([m("Breakfast", 0), m("Lunch", 0)])).toBe("Breakfast");
    expect(nextMeal([m("Breakfast", 1), m("Dinner", 1)])).toBeUndefined();
    expect(nextMeal([m("Lunch", 1), m("Old slot", 0, false)])).toBeUndefined();
  });
});
