import "fake-indexeddb/auto";
import { configure, screen, waitFor, within } from "@testing-library/react";
import type { UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it } from "vitest";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createFoodLog } from "../data/food-log.ts";
import { quickItem } from "../data/quick.ts";
import { offlineFetch } from "../test/catalog-bundle.ts";
import { renderFoodPages, TODAY } from "../test/food-pages.tsx";

configure({ asyncUtilTimeout: 4000 });
let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`quick-test-${n++}`);
});
afterEach(() => db.delete());

const unknown = { protein_g: undefined, carbs_g: undefined, fat_g: undefined };
const item = (name: string, kcal: number) => quickItem({ name, kcal, ...unknown });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const fill = async (user: UserEvent, label: string, text: string) => {
  const box = await screen.findByLabelText(label);
  await user.clear(box);
  if (text) await user.type(box, text);
};
const lunch = async () => within(await screen.findByRole("group", { name: "Lunch" }));

it("logs a meal by its calories, without the food library", async () => {
  const { user, router } = await renderFoodPages(db, "/food/add?meal=Lunch", offlineFetch);
  // What was searched for in vain becomes the name.
  await user.type(await screen.findByLabelText(/Search in English/), "Office lunch");
  await user.click(button("Quick calories"));
  expect(await screen.findByLabelText("What was it? (optional)")).toHaveValue("Office lunch");
  await user.click(button("Add to plate"));
  expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent(
    "Enter the calories",
  );
  await fill(user, "Calories (kcal)", "700");
  await fill(user, "Protein (g)", "32,5");
  await user.click(button("Add to plate"));

  // Changing it on the plate replaces it, new name and all.
  await user.click(await screen.findByRole("button", { name: /Review plate · 1 item · 700 kcal/ }));
  await user.click(await screen.findByRole("button", { name: /Office lunch.*Quick entry/ }));
  await fill(user, "Calories (kcal)", "750");
  await fill(user, "What was it? (optional)", "Canteen");
  await user.click(button("Update plate"));
  expect(await screen.findByText("1 item")).toBeInTheDocument();
  await user.click(button("Log to Lunch"));
  await waitFor(() => expect(router.state.location.pathname).toBe("/food"));
  expect((await lunch()).getByRole("button", { name: /Canteen.*750/ })).toBeInTheDocument();
  const [log] = await createFoodLog(db).day(TODAY);
  expect(log!.nutrition).toEqual({ kcal: 750, protein_g: 32.5, carbs_g: 0, fat_g: 0 });
});

it("changes and removes an entry in the diary", async () => {
  await createFoodLog(db).logPlate(TODAY, "Lunch", [item("", 700)]);
  const { user } = await renderFoodPages(db, "/food", offlineFetch);
  await user.click((await lunch()).getByRole("button", { name: /Quick calories.*700/ }));
  expect(await screen.findByLabelText("Calories (kcal)")).toHaveValue("700");
  expect(screen.getByLabelText("What was it? (optional)")).toHaveValue("");
  expect(screen.getByLabelText("Protein (g)")).toHaveValue("");
  await fill(user, "Calories (kcal)", "820");
  await fill(user, "What was it? (optional)", "Wedding lunch");
  await user.click(button("Save"));
  await user.click(await screen.findByRole("button", { name: /Wedding lunch.*820/ }));
  await user.click(await screen.findByRole("button", { name: "Remove" }));
  await waitFor(async () => expect(await createFoodLog(db).day(TODAY)).toEqual([]));
});

it("offers named entries again, once each, and leaves nameless ones out", async () => {
  const diary = createFoodLog(db);
  await diary.logPlate("2026-12-22", "Lunch", [item("Office lunch", 650)]);
  await diary.logPlate("2026-12-23", "Lunch", [item("Office lunch", 700)]);
  await diary.logPlate("2026-12-24", "Lunch", [item("", 500)]);
  await renderFoodPages(db, "/food/add?meal=Dinner", offlineFetch);
  const recent = await screen.findByRole("list", { name: "Recent foods" });
  expect(within(recent).getAllByRole("listitem")).toHaveLength(1);
  expect(recent).toHaveTextContent("Office lunch Quick entry700 kcal");
});
