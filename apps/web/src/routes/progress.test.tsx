import "fake-indexeddb/auto";
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createBody } from "../data/body.ts";
import { openDb, type GritleafDB } from "../data/db.ts";
import { createRepo } from "../data/repo.ts";
import { ProgressPage } from "./progress.tsx";

configure({ asyncUtilTimeout: 4000 });
let db: GritleafDB;
let n = 0;
beforeEach(() => {
  db = openDb(`progress-route-test-${n++}`);
});
afterEach(async () => {
  vi.restoreAllMocks();
  await db.delete();
});

const TODAY = "2026-12-25";
function setup() {
  render(<ProgressPage db={db} now={() => new Date(2026, 11, 25, 9)} />);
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
