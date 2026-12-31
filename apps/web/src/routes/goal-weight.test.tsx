import "fake-indexeddb/auto";
import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  RouterProvider,
} from "@tanstack/react-router";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { createBody } from "../data/body.ts";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import { offlineFetch } from "../test/catalog-bundle.ts";
import { ProgressPage } from "./progress.tsx";

let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`goal-weight-test-${n++}`);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

function setup() {
  const now = () => new Date(2026, 11, 25, 9);
  const router = createRouter({
    routeTree: createRootRoute({
      component: () => <ProgressPage db={db} fetch={offlineFetch} now={now} />,
    }),
    history: createMemoryHistory({ initialEntries: ["/progress"] }),
  });
  render(<RouterProvider router={router as never} />);
  return userEvent.setup();
}
type User = ReturnType<typeof setup>;
const goal = () => screen.findByRole("group", { name: "Goal weight" });
const profile = async () => (await createRepo(db, "profile").list())[0];
async function enter(user: User, text: string) {
  const box = await screen.findByLabelText("Goal weight (kg)");
  await user.clear(box);
  if (text) await user.type(box, text);
  await user.click(screen.getByRole("button", { name: "Save" }));
}
const closed = () => waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

it("sets, shows, changes and removes a goal", async () => {
  await createRepo(db, "profile").add({ height_cm: 175, goal: "gain" });
  await createBody(db).setWeight("2026-12-24", 78);
  const user = setup();
  await user.click(await screen.findByRole("button", { name: "Set a goal weight" }));
  await enter(user, "");
  expect(screen.getByRole("alert")).toHaveTextContent("Enter your goal weight.");
  await enter(user, "750");
  expect(screen.getByRole("alert")).toHaveTextContent("from 30 to 300 kg");
  await enter(user, "50");
  expect(screen.getByRole("alert")).toHaveTextContent("The healthy range starts at 56.7 kg.");
  await enter(user, "76,5");
  await closed();
  expect(await goal()).toHaveTextContent("Goal 76.5 kg");
  expect(await goal()).toHaveTextContent("1.5 kg to go");
  expect(await goal()).toHaveTextContent("Your calories are set for gaining weight.");
  expect(screen.getByTestId("chart-goal")).toBeInTheDocument();
  expect(await profile()).toMatchObject({ target_weight_kg: 76.5, target_weight_on: "2026-12-25" });
  expect(screen.queryByRole("button", { name: "Set a goal weight" })).not.toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Edit goal weight" }));
  expect(await screen.findByLabelText("Goal weight (kg)")).toHaveValue("76.5");
  await user.click(screen.getByRole("button", { name: "Remove" }));
  await closed();
  expect(await screen.findByRole("button", { name: "Set a goal weight" })).toBeInTheDocument();
  expect((await profile())?.target_weight_kg).toBeUndefined();
});

it("shows the way done, and when it's reached", async () => {
  const fields = { target_weight_kg: 76, target_weight_on: "2026-12-01" };
  await createRepo(db, "profile").add({ ...fields, goal: "lose" });
  const body = createBody(db);
  await body.setWeight("2026-12-01", 80);
  await body.setWeight("2026-12-12", 77);
  const user = setup();
  expect(await goal()).toHaveTextContent("1 kg to go · −3 kg since 1 Dec");
  expect(within(await goal()).getByRole("progressbar")).toHaveAttribute("aria-valuetext", "3 of 4");
  expect(await goal()).not.toHaveTextContent("Your calories");

  await user.click(screen.getByRole("button", { name: "Log weight" }));
  await user.type(await screen.findByLabelText("Weight (kg)"), "76");
  await user.click(screen.getByRole("button", { name: "Save" }));
  await closed();
  expect(await goal()).toHaveTextContent("Goal reached · −4 kg since 1 Dec");
  expect(await goal()).toHaveTextContent("Your calories are set for losing weight.");
});

it("has no way done when the weight went the other way", async () => {
  await createRepo(db, "profile").add({ target_weight_kg: 76, target_weight_on: "2026-12-01" });
  await createBody(db).setWeight("2026-12-01", 80);
  await createBody(db).setWeight("2026-12-20", 81);
  setup();
  expect(await goal()).toHaveTextContent("5 kg to go · +1 kg since 1 Dec");
  expect(within(await goal()).getByRole("progressbar")).toHaveAttribute("aria-valuetext", "0 of 4");
});

it("works without a profile, and keeps the stored value when nothing changed", async () => {
  await createBody(db).setWeight("2026-12-24", 78);
  const user = setup();
  await user.click(await screen.findByRole("button", { name: "Set a goal weight" }));
  await enter(user, "80");
  await closed();
  const before = await profile();
  expect(before).toMatchObject({ target_weight_kg: 80 });
  await user.click(await screen.findByRole("button", { name: "Edit goal weight" }));
  await user.click(await screen.findByRole("button", { name: "Save" }));
  await closed();
  expect(await profile()).toEqual(before);
});

it("keeps the sheet and what was typed when saving fails", async () => {
  vi.spyOn(console, "error").mockImplementation(() => undefined);
  await createBody(db).setWeight("2026-12-24", 78);
  const user = setup();
  await user.click(await screen.findByRole("button", { name: "Set a goal weight" }));
  await screen.findByRole("dialog");
  vi.spyOn(db.outbox, "add").mockRejectedValue(new Error("disk full"));
  await enter(user, "75");
  expect(await screen.findByText("That wasn't saved. Try again.")).toBeInTheDocument();
  expect(screen.getByLabelText("Goal weight (kg)")).toHaveValue("75");
});
